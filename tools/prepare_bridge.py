"""Reduce the SemanticBridge TLS scan for the browser. Requires Python and NumPy.

Usage: python tools/prepare_bridge.py /path/to/bridge_8_cb_faro.ply
Input: tls_dataset.zip/train/bridge_8_cb_faro.ply from Kellner et al.
https://zenodo.org/records/18738225 (CC BY 4.0). See README.md.
"""

import argparse
import gzip
from pathlib import Path

import numpy as np


def read_scan(path):
    # The authors' PLY has separate element blocks for XYZ, RGB and label.
    with path.open("rb") as stream:
        header = stream.read(1024).split(b"end_header\n", 1)[0].decode("ascii")
        if "format binary_little_endian 1.0" not in header:
            raise ValueError("Expected the little-endian SemanticBridge scan")
        count = int(header.split("element points ")[1].split()[0])
        stream.seek(len(header) + len(b"end_header\n"))
        points = np.fromfile(stream, "<f4", count * 3).reshape(-1, 3)
        colors = np.fromfile(stream, "u1", count * 3).reshape(-1, 3)
        labels = np.fromfile(stream, "u1", count)
        if len(labels) != count or stream.read(1):
            raise ValueError("Unexpected point count or layout")
    return points, colors, labels


def align(xyz, labels):
    # Orient the long axis of the bridge along x. Keep the survey's vertical.
    deck = xyz[(labels == 4) | (labels == 5)]
    center = deck.mean(axis=0, dtype=np.float64)
    _, vectors = np.linalg.eigh(np.cov(deck[:, :2].T))
    x, y = vectors[:, -1]
    if x < 0:
        x, y = -x, -y
    basis = np.array([[x, -y, 0], [y, x, 0], [0, 0, 1]], dtype="f")
    return (xyz - center.astype("f")) @ basis


def sample(xyz, labels):
    # One measured return per occupied voxel. Retain more detail along thin rails.
    lengths = {1: .16, 2: .215, 3: .11, 4: .12, 5: .098, 6: .094, 8: .11}
    keep = []
    for label, length in lengths.items():
        indices = np.flatnonzero(labels == label)
        cells = np.floor((xyz[indices] + 32) / length).astype("u4")
        assert cells.max() < 1024
        key = (cells[:, 0] << 20) | (cells[:, 1] << 10) | cells[:, 2]
        _, first = np.unique(key, return_index=True)
        keep.append(indices[first])
    return np.concatenate(keep)


def morton_order(coords):
    # Neighbouring points usually have small deltas, even on different axes.
    key = np.zeros(len(coords), dtype=np.uint64)
    for axis, values in enumerate(coords.T):
        shifted = (values - int(values.min())).astype(np.uint64)
        for bit in range(13):
            key |= ((shifted >> bit) & 1) << (3 * bit + axis)
    return np.argsort(key, kind="stable")


def encode(xyz, rgb, labels):
    cm = np.rint(xyz * 100).astype("<i2")
    order = morton_order(cm)
    intensity = np.rint(rgb @ [.2126, .7152, .0722]).astype("u1")
    # Three streams of signed centimetre deltas, one of luminance, one of labels.
    delta = np.diff(cm[order], axis=0, prepend=np.zeros((1, 3), dtype="<i2"))
    components = delta.astype("<i2").view("u1").T
    return components.tobytes() + intensity[order].tobytes() + labels[order].tobytes()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("scan", type=Path)
    args = parser.parse_args()
    xyz, rgb, labels = read_scan(args.scan)
    xyz = align(xyz, labels)
    keep = sample(xyz, labels)
    raw = encode(xyz[keep], rgb[keep], labels[keep])
    output = Path(__file__).resolve().parents[1] / "assets/data/bridge.bin"
    output.parent.mkdir(exist_ok=True)
    output.write_bytes(gzip.compress(raw, compresslevel=9, mtime=0))
    print(f"{len(xyz):,} returns -> {len(keep):,} points, {output.stat().st_size:,} bytes")


if __name__ == "__main__":
    main()
