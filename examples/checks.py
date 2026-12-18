"""Check the data behind the figures with Python and OpenCV."""
import json
from pathlib import Path
import unittest

import cv2 as cv
import numpy as np
from pydantic import ValidationError

from api import View, ground_at, surface

ASSETS = Path(__file__).resolve().parents[1] / "assets"


def load(name):
    return json.loads((ASSETS / name).read_text(encoding="utf-8"))


class SurveyExamples(unittest.TestCase):
    def test_curb_profiles(self):
        """Check both probes at every station against an exhaustive search."""
        road, bed = (np.array(p["edge"]) / 1000 for p in load("labs/toposolid.json")["parts"])
        ground, _ = surface()
        self.assertEqual(len(ground), 98_498)
        np.testing.assert_array_equal(road[:, :2], bed[:, :2])
        for i in range(1, len(road) - 1):
            dx, dy = road[i + 1, :2] - road[i - 1, :2]
            normal = np.array([-dy, dx, 0]) / np.hypot(dx, dy)
            for point in (road[i] - .145 * normal, bed[i] + .145 * normal):
                answer = ground_at(*point)
                distances = np.linalg.norm(ground - point, axis=1)
                ids = np.argsort(distances)[:16]
                self.assertEqual(answer["count"], 16)
                self.assertAlmostEqual(answer["radius_m"], distances[ids[-1]], places=6)
                self.assertAlmostEqual(answer["height_m"], np.median(ground[ids, 2]))

    def test_saved_masks(self):
        for row in load("objects/cases.json"):
            with self.subTest(name=row["name"]):
                path = ASSETS / "objects" / row["name"]
                image = cv.imread(str(path.with_suffix(".webp")))
                mask = cv.imread(str(path.with_suffix(".png")), cv.IMREAD_GRAYSCALE)
                self.assertEqual(image.shape[:2], mask.shape)
                self.assertEqual((row["h"], row["w"]), mask.shape)
                self.assertEqual(cv.countNonZero(mask), row["px"])
                self.assertEqual(list(cv.boundingRect(mask)), row["bbox"])

    def test_homographies(self):
        data = load("labs/matches.json")
        pairs = np.array(data["pairs"])
        self.assertEqual(len(pairs), 345)
        self.assertEqual(len(data["fits"]), 16)
        for key, fit in data["fits"].items():
            subset = pairs[fit["inliers"]]
            H = np.array(fit["matrix"])
            projected = cv.perspectiveTransform(subset[:, None, :2].copy(), H)[:, 0]
            errors = np.linalg.norm(projected - subset[:, 2:], axis=1)
            self.assertLess(np.median(errors), int(key) / 2)
        self.assertEqual(len(data["fits"]["4"]["inliers"]), 276)

    def test_camera_bounds(self):
        View(station=4, yaw=359, pitch=-70)
        for args in ((0, 0, 0), (5, 0, 0), (2, 360, 0), (2, 0, 71)):
            with self.assertRaises(ValidationError):
                View(station=args[0], yaw=args[1], pitch=args[2])


if __name__ == "__main__":
    unittest.main(verbosity=2)
