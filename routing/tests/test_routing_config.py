"""Unit tests for TS 9111 edge classification, directional slopes, curb heights, and polygon single-source sync."""

import json
import re
import sys
import unittest
from pathlib import Path

ROUTING_ROOT = Path(__file__).resolve().parent.parent
REPO_ROOT = ROUTING_ROOT.parent
sys.path.insert(0, str(ROUTING_ROOT / "scripts"))

import import_to_pgrouting as imp  # noqa: E402
import run_route_scenarios as rrs  # noqa: E402
import sensitivity_analysis as sa  # noqa: E402


class RoutingConfigAndClassificationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.cfg = json.loads((ROUTING_ROOT / "config" / "thresholds_ts9111.json").read_text(encoding="utf-8"))

    def test_seed_sql_and_geojson_polygon_are_identical(self):
        ring, _ = imp.load_polygon_geojson(ROUTING_ROOT / "config" / "ktu_kanuni_polygon.geojson")
        seed_sql = (REPO_ROOT / "supabase" / "seed.sql").read_text(encoding="utf-8")
        m = re.search(r"POLYGON\(\(([^)]+)\)\)", seed_sql)
        self.assertIsNotNone(m, "POLYGON WKT not found in supabase/seed.sql")
        seed_ring = [
            [round(float(part.split()[0]), 6), round(float(part.split()[1]), 6)]
            for part in m.group(1).split(",")
        ]
        geo_ring = [[round(float(lon), 6), round(float(lat), 6)] for lon, lat in ring]
        self.assertEqual(seed_ring, geo_ring, "supabase/seed.sql and ktu_kanuni_polygon.geojson boundaries diverged!")

    def test_rpc_settings_present_in_config(self):
        rpc = self.cfg["rpc_settings"]
        self.assertGreater(rpc["max_snap_distance_m"], 0)
        self.assertGreater(rpc["walking_speed_m_per_min"]["hareket_kisitli"], 0)
        self.assertGreater(rpc["walking_speed_m_per_min"]["standart"], 0)

    def test_signed_slope_uphill_costs_more_than_downhill(self):
        # +6.5% difficult slope: forward (uphill) > reverse (downhill)
        res_up = imp.classify_edge({"highway": "footway", "incline": "+6.5%"}, self.cfg)
        self.assertEqual(res_up["slope_pct"], 6.5)
        self.assertEqual(res_up["status"], "difficult")
        self.assertGreater(res_up["fwd_mult"], res_up["rev_mult"])

        # -6.5% difficult slope: reverse (uphill) > forward (downhill)
        res_dn = imp.classify_edge({"highway": "footway", "incline": "-6.5%"}, self.cfg)
        self.assertEqual(res_dn["slope_pct"], -6.5)
        self.assertGreater(res_dn["rev_mult"], res_dn["fwd_mult"])

        # >8.0% impassable in both directions (TS 9111)
        res_steep = imp.classify_edge({"highway": "footway", "incline": "+9.5%"}, self.cfg)
        self.assertEqual(res_steep["status"], "impassable")
        self.assertEqual(res_steep["fwd_mult"], -1.0)
        self.assertEqual(res_steep["rev_mult"], -1.0)

    def test_curb_and_step_height_thresholds(self):
        # 5 cm curb without ramp -> impassable (> 3.1 cm)
        res_high = imp.classify_edge({"highway": "footway", "kerb:height": "5 cm"}, self.cfg)
        self.assertEqual(res_high["curb_height_cm"], 5.0)
        self.assertEqual(res_high["status"], "impassable")
        self.assertEqual(res_high["fwd_mult"], -1.0)

        # 2 cm curb without ramp -> difficult (> 1.3 cm, <= 3.0 cm)
        res_mid = imp.classify_edge({"highway": "footway", "kerb:height": "2 cm"}, self.cfg)
        self.assertEqual(res_mid["curb_height_cm"], 2.0)
        self.assertEqual(res_mid["status"], "difficult")

        # 2 cm curb WITH ramp -> passable (<= 3.0 cm with ramp)
        res_ramp = imp.classify_edge({"highway": "footway", "kerb:height": "2 cm", "ramp": "yes"}, self.cfg)
        self.assertEqual(res_ramp["status"], "passable")
        self.assertTrue(res_ramp["has_ramp"])

        # OSM wheelchair=no and limited preserved in classification output
        res_wc_no = imp.classify_edge({"highway": "footway", "wheelchair": "no", "width": "150 cm"}, self.cfg)
        self.assertEqual(res_wc_no["status"], "impassable")
        self.assertEqual(res_wc_no["osm_wheelchair"], "no")
        res_wc_lim = imp.classify_edge({"highway": "footway", "wheelchair": "limited", "width": "150 cm"}, self.cfg)
        self.assertEqual(res_wc_lim["status"], "difficult")
        self.assertEqual(res_wc_lim["osm_wheelchair"], "limited")

        # Qualitative kerb=raised -> 15 cm -> impassable
        res_raised = imp.classify_edge({"highway": "footway", "kerb": "raised"}, self.cfg)
        self.assertEqual(res_raised["curb_height_cm"], 15.0)
        self.assertEqual(res_raised["status"], "impassable")

    def test_profile_parameterized_config_and_standart_profile(self):
        profiles = self.cfg["profiles"]
        self.assertTrue(profiles["hareket_kisitli"]["enabled"])
        self.assertTrue(profiles["standart"]["enabled"])
        self.assertFalse(profiles["gorme_engelli"]["enabled"])
        self.assertEqual(
            profiles["hareket_kisitli"]["incline_percent"],
            self.cfg["routing_thresholds"]["incline_percent"],
        )
        # Same stairs edge is impassable for hareket_kisitli but passable for standart
        res_hk = imp.classify_edge({"highway": "steps"}, self.cfg, profile="hareket_kisitli")
        res_std = imp.classify_edge({"highway": "steps"}, self.cfg, profile="standart")
        self.assertEqual(res_hk["status"], "impassable")
        self.assertEqual(res_std["status"], "passable")
        self.assertEqual(res_std["fwd_mult"], 1.0)

    def test_sensitivity_analysis_plus_minus_20_percent_without_code_change(self):
        # -20% stricter: incline impassable_min drops from 8.1% -> 6.48%, blocking a 6.5% slope
        strict_cfg = sa.scale_profile_thresholds(self.cfg, -0.20)
        self.assertAlmostEqual(
            strict_cfg["profiles"]["hareket_kisitli"]["incline_percent"]["impassable_min"],
            6.48,
            places=2,
        )
        res_base_65 = imp.classify_edge({"highway": "footway", "incline": "+6.5%"}, self.cfg)
        res_strict_65 = imp.classify_edge({"highway": "footway", "incline": "+6.5%"}, strict_cfg)
        self.assertEqual(res_base_65["status"], "difficult")
        self.assertEqual(res_strict_65["status"], "impassable")

        # +20% looser: incline impassable_min rises from 8.1% -> 9.72%, allowing a 9.0% slope as difficult
        loose_cfg = sa.scale_profile_thresholds(self.cfg, 0.20)
        self.assertAlmostEqual(
            loose_cfg["profiles"]["hareket_kisitli"]["incline_percent"]["impassable_min"],
            9.72,
            places=2,
        )
        res_base_90 = imp.classify_edge({"highway": "footway", "incline": "+9.0%"}, self.cfg)
        res_loose_90 = imp.classify_edge({"highway": "footway", "incline": "+9.0%"}, loose_cfg)
        self.assertEqual(res_base_90["status"], "impassable")
        self.assertEqual(res_loose_90["status"], "difficult")

    def test_t68_scenarios_config_has_at_least_10_valid_pairs(self):
        sc_cfg = json.loads((ROUTING_ROOT / "config" / "test_scenarios_t68.json").read_text(encoding="utf-8"))
        bldg_cfg = json.loads((ROUTING_ROOT / "config" / "focus_buildings_ktu_kanuni.json").read_text(encoding="utf-8"))
        ring, _ = imp.load_polygon_geojson(ROUTING_ROOT / "config" / "ktu_kanuni_polygon.geojson")

        valid_codes = {b["code"] for b in bldg_cfg["focus_buildings"]}
        focus_code = sc_cfg.get("focus_building_code", "KTU-EEMBM")
        scenarios = sc_cfg["scenarios"]
        self.assertGreaterEqual(len(scenarios), 10, "T-68 requires at least 10 routing scenarios")

        seen_ids = set()
        lons = [pt[0] for pt in ring]
        lats = [pt[1] for pt in ring]
        min_lon, max_lon = min(lons), max(lons)
        min_lat, max_lat = min(lats), max(lats)

        for sc in scenarios:
            self.assertNotIn(sc["id"], seen_ids)
            seen_ids.add(sc["id"])
            if sc["mode"] == "building_pair":
                self.assertIn(sc["start_code"], valid_codes)
                self.assertIn(sc["end_code"], valid_codes)
                self.assertNotEqual(sc["start_code"], sc["end_code"])
                self.assertIn(focus_code, (sc["start_code"], sc["end_code"]))
            elif sc["mode"] == "coordinate_pair":
                for end_key in ("start", "end"):
                    pt = sc[end_key]
                    self.assertTrue(min_lat <= pt["latitude"] <= max_lat)
                    self.assertTrue(min_lon <= pt["longitude"] <= max_lon)
                self.assertIn("Bilgisayar Mühendisliği", sc["end"]["name"])
            else:
                self.fail(f"Unknown scenario mode: {sc['mode']}")

        # Verify invariant checker catches stairs and steep slopes on hareket_kisitli
        bad_route = {
            "summary": {"total_distance_m": 120.0, "steps_segments_count": 1, "max_slope_pct": 9.5},
            "polyline": [{"latitude": 40.99, "longitude": 39.77}, {"latitude": 40.991, "longitude": 39.771}],
            "written_steps": [{"instruction_key": "route.step.arrive", "is_steps": False}],
        }
        errs = rrs.validate_route_invariants(bad_route, "hareket_kisitli", 8.1)
        self.assertEqual(len(errs), 2)


if __name__ == "__main__":
    unittest.main()
