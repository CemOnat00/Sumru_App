"""
T-66 Sensitivity Analysis (±20% TS 9111 threshold sweep, zero code changes required).

Reads `routing/config/thresholds_ts9111.json`, scales the `hareket_kisitli` thresholds
by each configured delta ratio (default: -20%, 0% baseline, +20%), recomputes edge costs
inside a rolled-back PostgreSQL transaction via `routing.recompute_edge_costs(...)`,
and compares routes across campus building pairs without mutating persistent DB state.

Usage:
  python routing/scripts/sensitivity_analysis.py --campus-slug ktu-kanuni
  python routing/scripts/sensitivity_analysis.py --campus-slug ktu-kanuni --deltas -0.2,0.0,0.2 --json-out report.json
"""

import argparse
import copy
import json
import os
from pathlib import Path
import psycopg2

ROUTING_ROOT = Path(__file__).resolve().parent.parent
REPO_ROOT = ROUTING_ROOT.parent
DEFAULT_THRESHOLDS = ROUTING_ROOT / "config" / "thresholds_ts9111.json"

DEFAULT_PAIRS = [
    ("KTU-REK", "KTU-EEMBM"),
    ("KTU-OGR", "KTU-KUT"),
    ("KTU-KUT", "KTU-FRB"),
    ("KTU-OGR", "KTU-EEMBM"),
]


def load_dotenv(env_path: Path):
    if not env_path.exists():
        return
    for raw_line in env_path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, val = line.split("=", 1)
        os.environ.setdefault(key.strip(), val.strip().strip('"').strip("'"))


def get_connection():
    load_dotenv(ROUTING_ROOT / ".env")
    load_dotenv(REPO_ROOT / ".env")
    db_url = os.environ.get("DATABASE_URL")
    if db_url:
        return psycopg2.connect(db_url)
    return psycopg2.connect(
        host=os.environ.get("PGHOST", "127.0.0.1"),
        port=int(os.environ.get("PGPORT", "5432")),
        dbname=os.environ.get("PGDATABASE", "sumru_local"),
        user=os.environ.get("PGUSER", "postgres"),
        password=os.environ.get("PGPASSWORD", "postgres"),
    )


def scale_profile_thresholds(
    cfg: dict,
    delta_ratio: float,
    profile: str = "hareket_kisitli",
    parameters: list[str] | None = None,
) -> dict:
    """
    Return a deep copy of `cfg` with the target profile's numeric accessibility
    thresholds scaled by `(1.0 + delta_ratio)`.

    Example: delta_ratio = -0.20 scales 5.0% incline -> 4.0% and 8.1% -> 6.48%.
    """
    factor = 1.0 + float(delta_ratio)
    if factor <= 0:
        raise ValueError(f"delta_ratio must be > -1.0 (got {delta_ratio})")

    scaled = copy.deepcopy(cfg)
    params = parameters or (cfg.get("sensitivity_analysis") or {}).get(
        "parameters", ["incline_percent", "width_cm", "step_height_cm"]
    )

    def _scale_group(group: dict):
        for key, val in list(group.items()):
            if isinstance(val, (int, float)) and val > 0:
                group[key] = round(float(val) * factor, 3)

    prof_block = (scaled.get("profiles") or {}).get(profile)
    if prof_block is not None:
        for param in params:
            if isinstance(prof_block.get(param), dict):
                _scale_group(prof_block[param])

    rt_block = scaled.get("routing_thresholds") or {}
    if profile == "hareket_kisitli":
        for param in params:
            if isinstance(rt_block.get(param), dict):
                _scale_group(rt_block[param])

    return scaled


def run_sensitivity_sweep(
    conn,
    campus_slug: str,
    cfg: dict,
    deltas: list[float],
    pairs: list[tuple[str, str]],
    profile: str = "hareket_kisitli",
) -> dict:
    """Execute each delta scenario inside a rolled-back transaction and collect route metrics."""
    results = []
    cur = conn.cursor()
    cur.execute("SELECT id FROM public.campuses WHERE slug = %s;", (campus_slug,))
    row = cur.fetchone()
    if not row:
        cur.close()
        raise RuntimeError(f"Campus '{campus_slug}' not found in public.campuses.")
    campus_id = row[0]

    for delta in deltas:
        scaled_cfg = scale_profile_thresholds(cfg, delta, profile=profile)
        scenario = {
            "delta_ratio": delta,
            "label": f"{delta:+.0%}" if delta != 0 else "0% (TS 9111)",
            "thresholds": {
                k: scaled_cfg["profiles"][profile][k]
                for k in ("incline_percent", "width_cm", "step_height_cm")
                if k in scaled_cfg.get("profiles", {}).get(profile, {})
            },
            "graph": None,
            "routes": {},
        }
        try:
            cur.execute("SELECT routing.recompute_edge_costs(%s, %s::jsonb, FALSE);", (campus_id, json.dumps(scaled_cfg)))
            scenario["graph"] = cur.fetchone()[0]

            for s_code, e_code in pairs:
                pair_key = f"{s_code}->{e_code}"
                try:
                    cur.execute("SAVEPOINT sp_pair;")
                    cur.execute(
                        "SELECT public.calculate_route_between_buildings(%s, %s, %s, %s);",
                        (campus_slug, s_code, e_code, profile),
                    )
                    route = cur.fetchone()[0]
                    cur.execute("RELEASE SAVEPOINT sp_pair;")
                    sm = route["summary"]
                    edge_ids = [
                        feat["properties"]["edge_id"]
                        for feat in route.get("geojson", {}).get("features", [])
                    ]
                    scenario["routes"][pair_key] = {
                        "status": "ok",
                        "total_distance_m": sm["total_distance_m"],
                        "estimated_duration_min": sm["estimated_duration_min"],
                        "written_step_count": sm["written_step_count"],
                        "ramps_count": sm.get("ramps_count", 0),
                        "edge_ids": edge_ids,
                    }
                except psycopg2.Error as err:
                    cur.execute("ROLLBACK TO SAVEPOINT sp_pair;")
                    scenario["routes"][pair_key] = {
                        "status": "error",
                        "error_detail": err.diag.message_detail,
                        "error_message": err.pgerror.splitlines()[0],
                    }
        finally:
            conn.rollback()

        results.append(scenario)

    cur.close()

    baseline = next((r for r in results if r["delta_ratio"] == 0.0), results[0] if results else None)
    if baseline:
        for sc in results:
            for pair_key, info in sc["routes"].items():
                base_info = baseline["routes"].get(pair_key)
                if not base_info:
                    continue
                if info["status"] != base_info["status"]:
                    info["changed_vs_baseline"] = True
                    info["distance_delta_m"] = None
                elif info["status"] == "ok":
                    dist_delta = round(info["total_distance_m"] - base_info["total_distance_m"], 1)
                    info["distance_delta_m"] = dist_delta
                    info["changed_vs_baseline"] = (
                        dist_delta != 0.0 or info["edge_ids"] != base_info["edge_ids"]
                    )
                else:
                    info["changed_vs_baseline"] = False

    return {
        "campus_slug": campus_slug,
        "profile": profile,
        "scenarios": results,
    }


def format_markdown_report(report: dict) -> str:
    lines = [
        f"### T-66 Duyarlılık Analizi ({report['campus_slug']} — `{report['profile']}`)",
        "",
        "| Senaryo | Eğim Sınırı (geçilebilir / geçilemez) | Genişlik Sınırı (geçilemez) | Erişilebilir Kenar | Rota Özeti |",
        "|---|---|---|---:|---|",
    ]
    for sc in report["scenarios"]:
        inc = sc["thresholds"].get("incline_percent", {})
        wid = sc["thresholds"].get("width_cm", {})
        wc_edges = (sc.get("graph") or {}).get("wheelchair_passable_edges", "-")
        route_parts = []
        for pair_key, r in sc["routes"].items():
            if r["status"] == "ok":
                delta_str = ""
                if r.get("distance_delta_m") not in (None, 0, 0.0):
                    delta_str = f" ({r['distance_delta_m']:+.1f} m)"
                elif r.get("changed_vs_baseline"):
                    delta_str = " (yol değişti)"
                route_parts.append(f"{pair_key}: {r['total_distance_m']} m{delta_str}")
            else:
                route_parts.append(f"{pair_key}: HATA ({r.get('error_detail')})")
        lines.append(
            f"| `{sc['label']}` "
            f"| <=%{inc.get('passable_max', '-')} / >=%{inc.get('impassable_min', '-')} "
            f"| <= {wid.get('impassable_max', '-')} cm "
            f"| {wc_edges} "
            f"| {'; '.join(route_parts)} |"
        )
    return "\n".join(lines)


def main():
    parser = argparse.ArgumentParser(description="Run T-66 ±20% TS 9111 routing sensitivity analysis.")
    parser.add_argument("--campus-slug", type=str, default="ktu-kanuni")
    parser.add_argument("--thresholds", type=Path, default=DEFAULT_THRESHOLDS)
    parser.add_argument("--profile", type=str, default="hareket_kisitli")
    parser.add_argument("--deltas", type=str, default=None, help="Comma-separated ratios, e.g. -0.2,0.0,0.2")
    parser.add_argument("--json-out", type=Path, default=None)
    args = parser.parse_args()

    cfg = json.loads(args.thresholds.read_text(encoding="utf-8"))
    if args.deltas:
        deltas = [float(x.strip()) for x in args.deltas.split(",") if x.strip()]
    else:
        deltas = list((cfg.get("sensitivity_analysis") or {}).get("delta_ratios", [-0.2, 0.0, 0.2]))

    conn = get_connection()
    try:
        report = run_sensitivity_sweep(conn, args.campus_slug, cfg, deltas, DEFAULT_PAIRS, profile=args.profile)
    finally:
        conn.close()

    print(format_markdown_report(report))
    if args.json_out:
        args.json_out.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
        print(f"\nSaved JSON report to {args.json_out}")


if __name__ == "__main__":
    main()
