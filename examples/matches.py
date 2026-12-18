"""Reproduce the two views and ORB correspondences used in the portfolio.

Run with Python, NumPy and opencv-python-headless. Both images are rectilinear
projections of a single synthetic panorama, so a rotational homography applies.
"""
import json
from pathlib import Path

import cv2 as cv
import numpy as np

ASSETS = Path(__file__).resolve().parents[1] / "assets"
WIDTH, HEIGHT = 720, 496


def project(panorama, heading, pitch=9, fov=86):
    """Project a camera ray at every output pixel into an equirectangular image."""
    h, w = panorama.shape[:2]
    focal = WIDTH / (2 * np.tan(np.deg2rad(fov / 2)))
    y, x = np.indices((HEIGHT, WIDTH))
    x = (x + .5 - WIDTH / 2) / focal
    y = (HEIGHT / 2 - y - .5) / focal
    a = np.deg2rad(pitch)
    forward = np.cos(a) - y * np.sin(a)
    up = np.sin(a) + y * np.cos(a)
    azimuth = np.arctan2(x, forward) + np.deg2rad(heading)
    elevation = np.arctan2(up, np.hypot(x, forward))
    u = (azimuth / (2 * np.pi) + .5) * w - .5
    v = (.5 - elevation / np.pi) * h - .5
    return cv.remap(panorama, u.astype("f"), v.astype("f"),
                    cv.INTER_LINEAR, borderMode=cv.BORDER_WRAP)


def solve(a, b):
    orb = cv.ORB_create(nfeatures=1150, fastThreshold=12)
    ka, da = orb.detectAndCompute(a, None)
    kb, db = orb.detectAndCompute(b, None)
    pairs = cv.BFMatcher(cv.NORM_HAMMING).knnMatch(da, db, k=2)
    good = [m for m, n in pairs if m.distance < .75 * n.distance]
    good.sort(key=lambda m: m.distance)
    x = np.float32([ka[m.queryIdx].pt for m in good])
    y = np.float32([kb[m.trainIdx].pt for m in good])
    fits = {}
    for step in range(1, 17):
        cv.setRNGSeed(7)
        H, inliers = cv.findHomography(x, y, cv.RANSAC, step / 2)
        assert H is not None
        fits[step] = {
            "matrix": H.round(8).tolist(),
            "inliers": np.flatnonzero(inliers).tolist(),
        }
    return {"pairs": np.c_[x, y].astype(float).round(2).tolist(), "fits": fits}


def main():
    frame = cv.imread(str(ASSETS / "views" / "view-2.webp"))
    views = []
    for side, angle in zip(("left", "right"), (15, 44)):
        view = project(frame, angle)
        path = ASSETS / "views" / f"{side}.webp"
        assert cv.imwrite(str(path), view, [cv.IMWRITE_WEBP_QUALITY, 92])
        views.append(cv.imread(str(path), cv.IMREAD_GRAYSCALE))
    data = solve(*views)
    (ASSETS / "labs" / "matches.json").write_text(json.dumps(data, separators=(",", ":")))
    print(len(data["pairs"]), "matches after the ratio test")
    print([len(fit["inliers"]) for fit in data["fits"].values()])


if __name__ == "__main__":
    main()
