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
            self.assertEqual(points[0].photo_storage_paths, ("seed/ramp1.jpg",))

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
                photo_storage_paths=("seed/1.jpg", "seed/2.jpg"),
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
        self.assertEqual(sql.count("INSERT INTO public.point_photos"), 2)
        self.assertIn("'seed/1.jpg', NULL, NOW() + INTERVAL '0 milliseconds'", sql)
        self.assertIn("'seed/2.jpg', NULL, NOW() + INTERVAL '1 milliseconds'", sql)
        self.assertIn("WHERE code = 'KTU-KUT'", sql)

    def test_photo_paths_split_and_validated(self) -> None:
        def load(photos: str) -> tuple[str, ...]:
            with tempfile.TemporaryDirectory() as tmp:
                path = Path(tmp) / "points.csv"
                path.write_text(
                    f"type,lat,lng,description,photo_storage_path\nramp,40.995,39.771,Rampa,{photos}\n",
                    encoding="utf-8",
                )
                return sfd.load_points(path)[0].photo_storage_paths

        self.assertEqual(load(""), ())
        self.assertEqual(load("a/1.jpg; a/2.webp"), ("a/1.jpg", "a/2.webp"))
        for bad in ("a/1.svg", "a/1.jpg;a/1.jpg", ";".join(f"a/{i}.jpg" for i in range(6))):
            with self.subTest(photos=bad), self.assertRaises(ValueError):
                load(bad)

    def test_entrance_type_and_affects_routing(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "points.csv"
            path.write_text(
                "type,lat,lng,description,affects_routing\n"
                "entrance,40.995,39.771,Kapı,\n"
                "ramp,40.996,39.771,Rampa,hayır\n",
                encoding="utf-8",
            )
            points = sfd.load_points(path)
            self.assertEqual([p.affects_routing for p in points], [True, False])
            sql = sfd.generate_seed_sql(points, [])
            self.assertIn("'approved', NULL, NULL, NULL, TRUE", sql)
            self.assertIn("'approved', NULL, NULL, NULL, FALSE", sql)

            path.write_text(
                "type,lat,lng,description,affects_routing\nramp,40.996,39.771,Rampa,belki\n",
                encoding="utf-8",
            )
            with self.assertRaises(ValueError):
                sfd.load_points(path)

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


    def test_load_entrances_template_and_bool_words(self) -> None:
        entrances = sfd.load_entrances(SCRIPTS_DIR / "templates" / "entrances.example.csv")
        self.assertEqual(len(entrances), 2)
        self.assertEqual(entrances[0].building_code, "KTU-EEMBM")
        self.assertTrue(entrances[0].is_main)
        self.assertFalse(entrances[0].is_accessible)
        self.assertFalse(entrances[1].is_main or entrances[1].is_accessible)
        for word, expected in [("Evet", True), ("1", True), ("true", True), ("hayır", False), ("", False)]:
            self.assertIs(sfd._parse_bool(word, "is_main", "t"), expected)
        with self.assertRaises(ValueError):
            sfd._parse_bool("belki", "is_main", "t")

    def test_rejects_bad_entrance_rows(self) -> None:
        bad_rows = [
            "KTU-EEMBM,,40.99,39.77,evet,evet,",  # etiket yok
            ",Giriş,40.99,39.77,evet,evet,",  # bina kodu yok
            "KTU-EEMBM,Giriş,abc,39.77,evet,evet,",  # koordinat bozuk
            "KTU-EEMBM,Giriş,40.99,39.77,belki,evet,",  # boolean bozuk
        ]
        header = "building_code,label,lat,lng,is_main,is_accessible,description\n"
        for row in bad_rows:
            with tempfile.TemporaryDirectory() as tmp:
                path = Path(tmp) / "e.csv"
                path.write_text(header + row + "\n", encoding="utf-8")
                with self.assertRaises(ValueError, msg=row):
                    sfd.load_entrances(path)

        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "dup.csv"
            path.write_text(
                header + "KTU-EEMBM,Giriş,40.99,39.77,evet,evet,\n" * 2, encoding="utf-8"
            )
            with self.assertRaisesRegex(ValueError, "aynı bina ve etiketle"):
                sfd.load_entrances(path)

    def test_poi_entrance_label_requires_building_code(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "p.csv"
            path.write_text(
                "name,category,lat,lng,building_code,entrance_label\n"
                "Amfi 1,academic,40.99,39.77,,Ana Giriş\n",
                encoding="utf-8",
            )
            with self.assertRaisesRegex(ValueError, "building_code"):
                sfd.load_pois(path)

    def test_generate_sql_upserts_entrances_before_pois_and_links_named_entrance(self) -> None:
        entrances = sfd.load_entrances(SCRIPTS_DIR / "templates" / "entrances.example.csv")
        pois = [
            sfd.SeedPoi(
                name="Amfi D-1",
                category="academic",
                lat=40.9928,
                lng=39.7751,
                building_code="KTU-EEMBM",
                entrance_label="EEM/BM İkincil Giriş (1. Kat)",
            ),
            sfd.SeedPoi(name="Ana Kapı", category="other", lat=40.995, lng=39.768),
        ]
        sql = sfd.generate_seed_sql([], pois, entrances=entrances, reset=True)

        self.assertLess(sql.index("UPDATE public.building_entrances"), sql.index("INSERT INTO public.pois"))
        self.assertEqual(sql.count("INSERT INTO public.building_entrances"), 2)
        self.assertIn("RAISE EXCEPTION 'Bina bulunamadı: %', 'KTU-EEMBM';", sql)
        self.assertIn("label = 'EEM/BM İkincil Giriş (1. Kat)';", sql)
        self.assertIn("RAISE EXCEPTION 'Giriş bulunamadı: % / %'", sql)
        # --reset girişleri silmez (rota düğümleri girişlere bağlı).
        self.assertNotIn("DELETE FROM public.building_entrances", sql)

    def test_cli_entrances_only(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            out_sql = Path(tmp) / "e.sql"
            rc = sfd.main(
                [
                    "--entrances",
                    str(SCRIPTS_DIR / "templates" / "entrances.example.csv"),
                    "--sql-out",
                    str(out_sql),
                ]
            )
            self.assertEqual(rc, 0)
            self.assertEqual(
                out_sql.read_text(encoding="utf-8").count("UPDATE public.building_entrances"), 2
            )

if __name__ == "__main__":
    unittest.main()
