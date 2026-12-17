"""T-61: seed_field_data.py birim testleri (CSV, GeoJSON, doğrulama ve idempotent SQL)."""

from __future__ import annotations

import json
import sys
import tempfile
import unittest
from pathlib import Path

SCRIPTS_DIR = Path(__file__).resolve().parents[1] / "scripts"
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

import seed_field_data as sfd  # noqa: E402


class SeedFieldDataTests(unittest.TestCase):
    def test_load_template_csv_files(self) -> None:
        templates = SCRIPTS_DIR / "templates"
        points = sfd.load_points(templates / "points.example.csv")
        pois = sfd.load_pois(templates / "pois.example.csv")

        self.assertEqual(len(points), 4)
        self.assertEqual(points[0].point_type, "ramp")
        self.assertAlmostEqual(points[0].slope_pct or 0.0, 6.2)
        self.assertEqual(len(pois), 5)
        self.assertEqual(pois[0].building_code, "KTU-KUT")

    def test_load_geojson_points_and_pois(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            pts_path = Path(tmp) / "points.geojson"
            pts_path.write_text(
                json.dumps(
                    {
                        "type": "FeatureCollection",
                        "features": [
                            {
                                "type": "Feature",
                                "geometry": {"type": "Point", "coordinates": [39.771, 40.995]},
                                "properties": {
                                    "type": "ramp",
                                    "description": "Kütüphane yan rampa",
                                    "slope_pct": "5,5",
                                    "width_cm": 130,
                                    "photo_storage_path": "seed/ramp1.jpg",
                                },
                            }
                        ],
                    }
                ),
                encoding="utf-8",
            )

            points = sfd.load_points(pts_path)
            self.assertEqual(len(points), 1)
            self.assertAlmostEqual(points[0].lat, 40.995)
            self.assertAlmostEqual(points[0].lng, 39.771)
            self.assertAlmostEqual(points[0].slope_pct or 0.0, 5.5)
            self.assertEqual(points[0].photo_storage_path, "seed/ramp1.jpg")

    def test_rejects_invalid_point_type_or_empty_description(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            bad_type = Path(tmp) / "bad_type.csv"
            bad_type.write_text(
                "type,lat,lng,description\nstairs,40.995,39.771,Merdiven\n",
                encoding="utf-8",
            )
            with self.assertRaises(ValueError):
                sfd.load_points(bad_type)

            empty_desc = Path(tmp) / "empty_desc.csv"
            empty_desc.write_text(
                "type,lat,lng,description\nramp,40.995,39.771,   \n",
                encoding="utf-8",
            )
            with self.assertRaises(ValueError):
                sfd.load_points(empty_desc)

    def test_generate_seed_sql_reset_and_approved_status(self) -> None:
        pts = [
            sfd.SeedPoint(
                point_type="ramp",
                lat=40.995,
                lng=39.771,
                description="O'Brien tarzı tek tırnak testi",
                slope_pct=6.0,
                width_cm=120.0,
                photo_storage_path="seed/1.jpg",
            )
        ]
        pois = [
            sfd.SeedPoi(
                name="Kütüphane",
                category="library",
                lat=40.9981,
                lng=39.7719,
                building_code="KTU-KUT",
            )
        ]

        sql = sfd.generate_seed_sql(pts, pois, reset=True)
        self.assertIn("BEGIN;", sql)
        self.assertIn("COMMIT;", sql)
        self.assertIn("WHERE campus_id = v_campus_id AND created_by IS NULL;", sql)
        self.assertIn("DELETE FROM public.pois WHERE campus_id = v_campus_id;", sql)
        self.assertIn("'approved'", sql)
        self.assertIn("O''Brien tarzı tek tırnak testi", sql)
        self.assertIn("INSERT INTO public.point_photos", sql)
        self.assertIn("WHERE code = 'KTU-KUT'", sql)

    def test_cli_dry_run_and_sql_out(self) -> None:
        templates = SCRIPTS_DIR / "templates"
        rc = sfd.main(
            [
                "--points",
                str(templates / "points.example.csv"),
                "--pois",
                str(templates / "pois.example.csv"),
                "--dry-run",
            ]
        )
        self.assertEqual(rc, 0)

        with tempfile.TemporaryDirectory() as tmp:
            out_sql = Path(tmp) / "out.sql"
            rc2 = sfd.main(
                [
                    "--points",
                    str(templates / "points.example.csv"),
                    "--pois",
                    str(templates / "pois.example.csv"),
                    "--reset",
                    "--sql-out",
                    str(out_sql),
                ]
            )
            self.assertEqual(rc2, 0)
            content = out_sql.read_text(encoding="utf-8")
            self.assertIn("ktu-kanuni", content)
            self.assertEqual(content.count("INSERT INTO public.accessibility_points"), 4)
            self.assertEqual(content.count("INSERT INTO public.pois"), 5)


if __name__ == "__main__":
    unittest.main()
