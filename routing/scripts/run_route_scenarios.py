"""
T-68 Automated Route Scenario Test & Benchmark Runner (10+ KTÜ Kanuni scenarios).

Loads scenarios from `routing/config/test_scenarios_t68.json` and TS 9111 limits from
`routing/config/thresholds_ts9111.json`, executes every pair as `anon` role for both
`standart` and `hareket_kisitli`, verifies accessibility invariants (0 stairs, slope
within TS 9111 impassable threshold, continuous polyline, valid written steps), measures
detour ratios and calculation latency (ms), and writes a thesis/TÜBİTAK-ready Markdown
report to `routing/docs/ROTA_TEST_RAPORU_T68.md`.

Usage:
  python routing/scripts/run_route_scenarios.py
  python routing/scripts/run_route_scenarios.py --repeats 5 --report-out routing/docs/ROTA_TEST_RAPORU_T68.md
"""

import argparse
import json
import os
import statistics
import time
from datetime import datetime, timezone
from pathlib import Path
import psycopg2

ROUTING_ROOT = Path(__file__).resolve().parent.parent
REPO_ROOT = ROUTING_ROOT.parent
DEFAULT_SCENARIOS = ROUTING_ROOT / "config" / "test_scenarios_t68.json"
DEFAULT_THRESHOLDS = ROUTING_ROOT / "config" / "thresholds_ts9111.json"
DEFAULT_REPORT = ROUTING_ROOT / "docs" / "ROTA_TEST_RAPORU_T68.md"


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


def call_scenario_rpc(cur, campus_slug: str, scenario: dict, profile: str) -> tuple[dict, float]:
    t0 = time.perf_counter()
    if scenario["mode"] == "building_pair":
        cur.execute(
            "SELECT public.calculate_route_between_buildings(%s, %s, %s, %s);",
            (campus_slug, scenario["start_code"], scenario["end_code"], profile),
        )
    elif scenario["mode"] == "coordinate_pair":
        s = scenario["start"]
        e = scenario["end"]
        cur.execute(
            "SELECT public.calculate_route(%s, %s, %s, %s, %s, %s);",
            (campus_slug, s["latitude"], s["longitude"], e["latitude"], e["longitude"], profile),
        )
    else:
        raise ValueError(f"Unsupported scenario mode: {scenario['mode']}")
    res = cur.fetchone()[0]
    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    return res, elapsed_ms


def validate_route_invariants(route: dict, profile: str, max_incline_impassable: float) -> list[str]:
    failures = []
    sm = route.get("summary") or {}
    steps = route.get("written_steps") or []
    poly = route.get("polyline") or []

    if sm.get("total_distance_m", 0) <= 0:
        failures.append(f"total_distance_m <= 0 ({sm.get('total_distance_m')})")
    if len(poly) < 2:
        failures.append(f"polyline has < 2 points ({len(poly)})")
    if not steps or steps[-1].get("instruction_key") != "route.step.arrive":
        failures.append("missing terminal route.step.arrive step")

    if profile == "hareket_kisitli":
        if sm.get("steps_segments_count", 0) != 0:
            failures.append(f"stairs used ({sm.get('steps_segments_count')})")
        if any(st.get("is_steps") for st in steps):
            failures.append("written_steps contains is_steps=true")
        max_slope = sm.get("max_slope_pct")
        if max_slope is not None and float(max_slope) >= max_incline_impassable:
            failures.append(f"max_slope_pct {max_slope}% >= {max_incline_impassable}%")

    return failures


def run_edge_case_checks(conn, campus_slug: str, checks: list[dict]) -> list[dict]:
    results = []
    cur = conn.cursor()
    for chk in checks:
        kind = chk["kind"]
        passed = False
        detail_msg = ""
        try:
            cur.execute("SET LOCAL ROLE anon;")
            if kind == "invalid_profile":
                try:
                    cur.execute(
                        "SELECT public.calculate_route_between_buildings(%s, 'KTU-REK', 'KTU-EEMBM', 'gorme_engelli');",
                        (campus_slug,),
                    )
                    detail_msg = "Beklenen hata oluşmadı"
                except psycopg2.Error as err:
                    actual = err.diag.message_detail
                    passed = actual == chk["expected_detail"]
                    detail_msg = f"SQLSTATE={err.pgcode}, detail={actual}"
            elif kind == "out_of_campus":
                s, e = chk["start"], chk["end"]
                try:
                    cur.execute(
                        "SELECT public.calculate_route(%s, %s, %s, %s, %s, 'hareket_kisitli');",
                        (campus_slug, s["latitude"], s["longitude"], e["latitude"], e["longitude"]),
                    )
                    detail_msg = "Beklenen hata oluşmadı"
                except psycopg2.Error as err:
                    actual = err.diag.message_detail
                    passed = actual == chk["expected_detail"]
                    detail_msg = f"SQLSTATE={err.pgcode}, detail={actual}"
            elif kind == "same_location":
                cur.execute(
                    "SELECT public.calculate_route_between_buildings(%s, %s, %s, 'hareket_kisitli');",
                    (campus_slug, chk["start_code"], chk["end_code"]),
                )
                res = cur.fetchone()[0]
                passed = (
                    res.get("already_at_destination") is True
                    and res["summary"]["total_distance_m"] == 0.0
                )
                detail_msg = (
                    f"already_at_destination={res.get('already_at_destination')}, "
                    f"distance_m={res['summary']['total_distance_m']}"
                )
        finally:
            conn.rollback()

        results.append({
            "id": chk["id"],
            "name": chk["name"],
            "passed": passed,
            "detail": detail_msg,
        })
    cur.close()
    return results


def run_benchmark(conn, cfg: dict, thresholds_cfg: dict, repeats: int) -> dict:
    campus_slug = cfg["campus_slug"]
    hk_cfg = (thresholds_cfg.get("profiles") or {}).get("hareket_kisitli") or thresholds_cfg.get("routing_thresholds", {})
    max_incline_impassable = float((hk_cfg.get("incline_percent") or {}).get("impassable_min", 8.1))

    cur = conn.cursor()

    # Warmup (plan cache & shared buffers)
    cur.execute("SET LOCAL ROLE anon;")
    call_scenario_rpc(cur, campus_slug, cfg["scenarios"][0], "hareket_kisitli")
    conn.rollback()

    rows = []
    for sc in cfg["scenarios"]:
        std_times = []
        acc_times = []
        std_res = None
        acc_res = None

        for _ in range(repeats):
            cur.execute("SET LOCAL ROLE anon;")
            std_res, t_std = call_scenario_rpc(cur, campus_slug, sc, "standart")
            conn.rollback()
            std_times.append(t_std)

            cur.execute("SET LOCAL ROLE anon;")
            acc_res, t_acc = call_scenario_rpc(cur, campus_slug, sc, "hareket_kisitli")
            conn.rollback()
            acc_times.append(t_acc)

        std_fail = validate_route_invariants(std_res, "standart", max_incline_impassable)
        acc_fail = validate_route_invariants(acc_res, "hareket_kisitli", max_incline_impassable)
        all_failures = [f"standart: {f}" for f in std_fail] + [f"hareket_kisitli: {f}" for f in acc_fail]

        d_std = float(std_res["summary"]["total_distance_m"])
        d_acc = float(acc_res["summary"]["total_distance_m"])
        delta_m = round(d_acc - d_std, 1)
        detour_pct = round(((d_acc - d_std) / d_std) * 100.0, 1) if d_std > 0 else 0.0

        rows.append({
            "id": sc["id"],
            "name": sc["name"],
            "mode": sc["mode"],
            "notes": sc.get("notes", ""),
            "standart_m": d_std,
            "standart_stairs": int(std_res["summary"]["steps_segments_count"]),
            "standart_steps": int(std_res["summary"]["written_step_count"]),
            "standart_ms": round(statistics.median(std_times), 1),
            "accessible_m": d_acc,
            "accessible_duration_min": float(acc_res["summary"]["estimated_duration_min"]),
            "accessible_stairs": int(acc_res["summary"]["steps_segments_count"]),
            "accessible_steps": int(acc_res["summary"]["written_step_count"]),
            "accessible_max_slope_pct": acc_res["summary"].get("max_slope_pct"),
            "accessible_ms": round(statistics.median(acc_times), 1),
            "delta_m": delta_m,
            "detour_pct": detour_pct,
            "passed": len(all_failures) == 0,
            "failures": all_failures,
        })

    cur.close()

    edge_cases = run_edge_case_checks(conn, campus_slug, cfg.get("edge_case_checks") or [])

    stairs_avoided_rows = [r for r in rows if r["standart_stairs"] > 0]
    positive_detours = [r["detour_pct"] for r in rows if r["detour_pct"] > 0]
    all_detours = [r["detour_pct"] for r in rows]
    acc_latencies = [r["accessible_ms"] for r in rows]
    std_latencies = [r["standart_ms"] for r in rows]

    summary = {
        "scenario_count": len(rows),
        "passed_count": sum(1 for r in rows if r["passed"]),
        "zero_stairs_pass_rate_pct": round(
            (sum(1 for r in rows if r["accessible_stairs"] == 0) / max(len(rows), 1)) * 100.0, 1
        ),
        "scenarios_with_stairs_in_standart": len(stairs_avoided_rows),
        "avg_detour_pct_all": round(statistics.mean(all_detours), 1) if all_detours else 0.0,
        "median_detour_pct_all": round(statistics.median(all_detours), 1) if all_detours else 0.0,
        "avg_detour_pct_positive_only": round(statistics.mean(positive_detours), 1) if positive_detours else 0.0,
        "max_detour_pct": max(all_detours) if all_detours else 0.0,
        "avg_accessible_ms": round(statistics.mean(acc_latencies), 1) if acc_latencies else 0.0,
        "max_accessible_ms": max(acc_latencies) if acc_latencies else 0.0,
        "avg_standart_ms": round(statistics.mean(std_latencies), 1) if std_latencies else 0.0,
        "edge_cases_passed": sum(1 for e in edge_cases if e["passed"]),
        "edge_cases_total": len(edge_cases),
    }

    return {
        "campus_slug": campus_slug,
        "generated_at_utc": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC"),
        "repeats_per_scenario": repeats,
        "max_incline_impassable_pct": max_incline_impassable,
        "summary": summary,
        "scenarios": rows,
        "edge_cases": edge_cases,
    }


def render_markdown_report(report: dict) -> str:
    sm = report["summary"]
    lines = [
        "# Sumru Rota Test Raporu (`T-68` — Bilgisayar Mühendisliği Odaklı 14 Senaryo Kıyaslaması)",
        "",
        f"- **Kampüs:** `{report['campus_slug']}` (KTÜ Kanuni Kampüsü, 13 noktalı poligon + OSM yaya ağı)",
        "- **1. Dönem Odak Binası:** Elektrik-Elektronik ve Bilgisayar Mühendisliği (`KTU-EEMBM`) — tüm senaryolar bu binaya giden (veya ters yönünü doğrulayan) rotalardan oluşur",
        f"- **Test rolü:** `anon` (`SECURITY DEFINER` RPC — mobil istemcinin gerçek çağrı yolu)",
        f"- **Ölçüm tekrarı:** Her senaryo ve profil için `{report['repeats_per_scenario']}` çalıştırmanın ortanca (median) süresi",
        f"- **TS 9111 eğim üst sınırı:** `>= %{report['max_incline_impassable_pct']}` geçilemez, merdivenler tamamen kapalı",
        f"- **Oluşturulma tarihi:** `{report['generated_at_utc']}`",
        "",
        "---",
        "",
        "## 1. Yönetici Özeti (Tez ve TÜBİTAK Metrikleri)",
        "",
        "| Metrik | Değer |",
        "|---|---|",
        f"| Toplam test senaryosu | **{sm['scenario_count']}** (başarılı: **{sm['passed_count']}/{sm['scenario_count']}**) |",
        f"| Merdivensiz erişilebilir rota başarı oranı (`hareket_kisitli`) | **%{sm['zero_stairs_pass_rate_pct']}** (0 merdiven) |",
        f"| `standart` rotada merdiven içeren senaryo sayısı | **{sm['scenarios_with_stairs_in_standart']} / {sm['scenario_count']}** |",
        f"| Ortalama mesafe değişimi (tüm senaryolar, `hareket_kisitli` vs `standart`) | **{sm['avg_detour_pct_all']:+.1f}%** (ortanca: **{sm['median_detour_pct_all']:+.1f}%**) |",
        f"| Uzayan rotalarda ortalama uzama oranı (merdiven baypas maliyeti) | **+{sm['avg_detour_pct_positive_only']:.1f}%** (en yüksek: **+{sm['max_detour_pct']:.1f}%**) |",
        f"| Ortalama rota hesaplama süresi (`hareket_kisitli`) | **{sm['avg_accessible_ms']} ms** (en yüksek: **{sm['max_accessible_ms']} ms**) |",
        f"| Ortalama rota hesaplama süresi (`standart`) | **{sm['avg_standart_ms']} ms** |",
        f"| Uç durum / hata sözleşmesi kontrolleri | **{sm['edge_cases_passed']}/{sm['edge_cases_total']} PASS** |",
        "",
        "> **Not:** Bazı bina çiftlerinde (ör. `KTU-OGR → KTU-KUT` veya `KTU-KUT → KTU-FRB`) `hareket_kisitli` rotası daha kısa görünebilir; bunun nedeni `standart` profilinin merdivenli ana girişten, `hareket_kisitli` profilinin ise yola daha yakın erişilebilir yan/rampa girişinden başlaması veya bitmesidir.",
        "",
        "---",
        "",
        "## 2. Senaryo Bazlı Kıyaslama Tablosu (`standart` vs `hareket_kisitli`)",
        "",
        "| No | Senaryo | Standart (m) | Standart Merdiven | Erişilebilir (m) | Erişilebilir Merdiven | Mesafe Farkı | Uzama (%) | Adım | Süre (ms, std / erş) | Durum |",
        "|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---|",
    ]

    for r in report["scenarios"]:
        status_str = "PASS" if r["passed"] else f"FAIL ({'; '.join(r['failures'])})"
        lines.append(
            f"| `{r['id']}` | {r['name']} "
            f"| {r['standart_m']:.1f} | {r['standart_stairs']} "
            f"| {r['accessible_m']:.1f} | {r['accessible_stairs']} "
            f"| {r['delta_m']:+.1f} m | {r['detour_pct']:+.1f}% "
            f"| {r['accessible_steps']} | {r['standart_ms']:.1f} / {r['accessible_ms']:.1f} "
            f"| {status_str} |"
        )

    lines.extend([
        "",
        "---",
        "",
        "## 3. Uç Durum ve Hata Sözleşmesi Kontrolleri",
        "",
        "| No | Kontrol | Sonuç | Ayrıntı |",
        "|---|---|---|---|",
    ])
    for e in report["edge_cases"]:
        lines.append(f"| `{e['id']}` | {e['name']} | {'PASS' if e['passed'] else 'FAIL'} | `{e['detail']}` |")

    lines.extend([
        "",
        "---",
        "",
        "## 4. Yeniden Üretilebilirlik",
        "",
        "Bu tablo elle yazılmamıştır; aşağıdaki komutla [test_scenarios_t68.json](../config/test_scenarios_t68.json) üzerinden otomatik üretilmiştir:",
        "",
        "```bash",
        "python routing/scripts/run_route_scenarios.py --report-out routing/docs/ROTA_TEST_RAPORU_T68.md",
        "```",
        "",
    ])
    return "\n".join(lines)


def main():
    parser = argparse.ArgumentParser(description="Run T-68 10+ route scenarios benchmark and generate report.")
    parser.add_argument("--scenarios", type=Path, default=DEFAULT_SCENARIOS)
    parser.add_argument("--thresholds", type=Path, default=DEFAULT_THRESHOLDS)
    parser.add_argument("--repeats", type=int, default=None)
    parser.add_argument("--report-out", type=Path, default=DEFAULT_REPORT)
    parser.add_argument("--json-out", type=Path, default=None)
    args = parser.parse_args()

    sc_cfg = json.loads(args.scenarios.read_text(encoding="utf-8"))
    th_cfg = json.loads(args.thresholds.read_text(encoding="utf-8"))
    repeats = args.repeats or int(sc_cfg.get("benchmark_repeats", 3))

    conn = get_connection()
    try:
        report = run_benchmark(conn, sc_cfg, th_cfg, repeats=repeats)
    finally:
        conn.close()

    md = render_markdown_report(report)
    args.report_out.parent.mkdir(parents=True, exist_ok=True)
    args.report_out.write_text(md, encoding="utf-8")
    print(md)
    print(f"Report written to: {args.report_out}")

    if args.json_out:
        args.json_out.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")

    failed = [r for r in report["scenarios"] if not r["passed"]]
    failed_edges = [e for e in report["edge_cases"] if not e["passed"]]
    if failed or failed_edges:
        raise SystemExit(f"T-68 scenario test FAILED: {len(failed)} route(s), {len(failed_edges)} edge case(s).")


if __name__ == "__main__":
    main()
