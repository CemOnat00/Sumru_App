"""
Generate original, print-ready (300 DPI, colorblind-safe) figures for:
  - T-93 Engineering Design Thesis (Genel Bilgiler / Proje Tasarımı)
  - T-97 A1 Jury Poster

Outputs:
  1) routing/docs/figures/t68_senaryo_kiyaslama.png
     14-scenario distance & detour (%) comparison chart (standart vs hareket_kisitli)
  2) routing/docs/figures/t68_h1_rota_haritasi.png
     KTÜ Kanuni Campus geographic comparison map for H1 (KTU-REK -> KTU-EEMBM)

Usage:
  python routing/scripts/generate_thesis_figures.py
"""

import json
import re
from pathlib import Path
import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import matplotlib.lines as mlines
import matplotlib.patches as mpatches
import numpy as np

ROUTING_ROOT = Path(__file__).resolve().parent.parent
DOCS_DIR = ROUTING_ROOT / "docs"
FIG_DIR = DOCS_DIR / "figures"
DATA_DIR = ROUTING_ROOT / "data" / "ktu-kanuni"
CONFIG_DIR = ROUTING_ROOT / "config"

# Okabe-Ito colorblind-safe palette
C_BLUE = "#0072B2"
C_ORANGE = "#D55E00"
C_RED = "#CC3311"
C_GREEN = "#009E73"
C_GRAY = "#9AA5B1"
C_DARK = "#1F2933"


def parse_t68_report_rows(report_path: Path) -> list[dict]:
    """Parse scenario table rows directly from ROTA_TEST_RAPORU_T68.md (single source of truth)."""
    rows = []
    pattern = re.compile(
        r"^\|\s*`(S\d+)`\s*\|\s*([^|]+?)\s*\|\s*([\d.]+)\s*\|\s*(\d+)\s*\|\s*([\d.]+)\s*\|\s*(\d+)\s*\|\s*([+-]?[\d.]+)\s*m\s*\|\s*([+-]?[\d.]+)%\s*\|\s*(\d+)\s*\|\s*([\d.]+)\s*/\s*([\d.]+)\s*\|"
    )
    for line in report_path.read_text(encoding="utf-8").splitlines():
        m = pattern.match(line.strip())
        if not m:
            continue
        raw_name = m.group(2).strip()
        short_name = (
            raw_name.replace(" (Erişilebilir Giriş)", "")
            .replace(" (Ana H1 Ölçütü)", " (H1)")
            .replace("Bilgisayar Mühendisliği", "BM")
            .replace("İktisadi ve İdari Bilimler Fakültesi", "İİBF")
            .replace("Atatürk Kültür Merkezi", "AKM")
            .replace("Tıp Fakültesi Dekanlığı", "Tıp Dekanlığı")
            .replace("Merkez Kütüphane", "Kütüphane")
            .replace("Farabi Hastanesi", "Farabi Hast.")
            .replace("Mimarlık Fakültesi", "Mimarlık")
            .replace("Makina Fakültesi", "Makina")
            .replace("İnşaat Mühendisliği", "İnşaat Müh.")
            .replace("Orman Fakültesi", "Orman Fak.")
            .replace("Fen Fakültesi", "Fen Fak.")
        )
        rows.append({
            "id": m.group(1),
            "label": f"{m.group(1)}: {short_name}",
            "std_m": float(m.group(3)),
            "std_stairs": int(m.group(4)),
            "acc_m": float(m.group(5)),
            "acc_stairs": int(m.group(6)),
            "delta_m": float(m.group(7)),
            "detour_pct": float(m.group(8)),
            "std_ms": float(m.group(10)),
            "acc_ms": float(m.group(11)),
        })
    return rows


def build_scenario_comparison_chart(rows: list[dict], out_path: Path):
    plt.rcParams["font.family"] = "DejaVu Sans"
    fig, (ax1, ax2) = plt.subplots(
        1, 2, figsize=(14.5, 7.6), gridspec_kw={"width_ratios": [2.2, 1.0]}, sharey=True
    )
    fig.patch.set_facecolor("white")

    y = np.arange(len(rows))[::-1]
    h = 0.36

    std_vals = [r["std_m"] for r in rows]
    acc_vals = [r["acc_m"] for r in rows]
    detour_vals = [r["detour_pct"] for r in rows]
    labels = [r["label"] for r in rows]

    bars_std = ax1.barh(y + h / 2, std_vals, height=h, color=C_ORANGE, alpha=0.88, label="Standart rota (1–4 merdivenli)")
    bars_acc = ax1.barh(y - h / 2, acc_vals, height=h, color=C_BLUE, alpha=0.95, label="Hareket kısıtlı rota (0 merdiven)")

    ax1.set_yticks(y)
    ax1.set_yticklabels(labels, fontsize=9.5, color=C_DARK)
    ax1.set_xlabel("Toplam Rota Mesafesi (metre)", fontsize=10.5, fontweight="bold", color=C_DARK)
    ax1.set_title("A) Standart ve Erişilebilir Rota Mesafeleri", fontsize=11.5, fontweight="bold", color=C_DARK, pad=10)
    ax1.set_xlim(0, max(acc_vals) * 1.24)
    ax1.grid(axis="x", linestyle="--", alpha=0.35, color=C_GRAY)
    ax1.set_axisbelow(True)
    ax1.spines["top"].set_visible(False)
    ax1.spines["right"].set_visible(False)

    for b, r in zip(bars_std, rows):
        ax1.text(
            b.get_width() + 14,
            b.get_y() + b.get_height() / 2,
            f"{r['std_m']:.0f} m ({r['std_stairs']} merd.)",
            va="center",
            ha="left",
            fontsize=8,
            color="#9A3B00",
        )
    for b, r in zip(bars_acc, rows):
        ax1.text(
            b.get_width() + 14,
            b.get_y() + b.get_height() / 2,
            f"{r['acc_m']:.0f} m",
            va="center",
            ha="left",
            fontsize=8,
            fontweight="bold",
            color="#004C78",
        )

    ax1.legend(loc="center right", bbox_to_anchor=(0.99, 0.45), frameon=True, facecolor="white", edgecolor="#CBD2D9", fontsize=9)

    colors_d = [C_BLUE if v >= 0 else C_GREEN for v in detour_vals]
    bars_d = ax2.barh(y, detour_vals, height=0.58, color=colors_d, alpha=0.9)
    ax2.axvline(0, color=C_DARK, linewidth=1.0)
    ax2.axvline(16.7, color=C_RED, linestyle="--", linewidth=1.2, label="Ortalama (+%16,7)")
    ax2.set_xlabel("Mesafe Değişimi (%)", fontsize=10.5, fontweight="bold", color=C_DARK)
    ax2.set_title("B) Merdiven Baypas Uzama Oranı", fontsize=11.5, fontweight="bold", color=C_DARK, pad=10)
    ax2.set_xlim(-20, max(detour_vals) * 1.32)
    ax2.grid(axis="x", linestyle="--", alpha=0.35, color=C_GRAY)
    ax2.set_axisbelow(True)
    ax2.spines["top"].set_visible(False)
    ax2.spines["right"].set_visible(False)

    for b, v in zip(bars_d, detour_vals):
        x_pos = v + 1.2 if v >= 0 else v - 1.2
        ha = "left" if v >= 0 else "right"
        sign = "+" if v >= 0 else "-"
        pct_tr = f"{sign}%{abs(v):.1f}".replace(".", ",")
        ax2.text(
            x_pos,
            b.get_y() + b.get_height() / 2,
            pct_tr,
            va="center",
            ha=ha,
            fontsize=8.5,
            fontweight="bold",
            color=C_DARK,
        )

    ax2.legend(loc="lower right", frameon=True, facecolor="white", edgecolor="#CBD2D9", fontsize=8.8)

    fig.suptitle(
        "Sumru (T-68) — Bilgisayar Mühendisliği (KTU-EEMBM) Odaklı 14 Senaryolu Rota Kıyaslaması\n"
        "Merdivensiz Başarı: 14/14 (%100)  |  Uzayan Rotalarda Ort. Uzama: +%22,3  |  Ort. Hesap Süresi: 12,0 ms",
        fontsize=12.5,
        fontweight="bold",
        color=C_DARK,
        y=0.98,
    )
    plt.tight_layout(rect=[0, 0, 1, 0.92])
    out_path.parent.mkdir(parents=True, exist_ok=True)
    fig.savefig(out_path, dpi=300)
    plt.close(fig)
    print(f"Saved: {out_path}")


def build_h1_route_map(out_path: Path):
    poly_fc = json.loads((CONFIG_DIR / "ktu_kanuni_polygon.geojson").read_text(encoding="utf-8"))
    ways_fc = json.loads((DATA_DIR / "ways.geojson").read_text(encoding="utf-8"))
    std_route = json.loads((DATA_DIR / "sample_routes" / "rektorluk_to_eembm_standart.json").read_text(encoding="utf-8"))
    acc_route = json.loads((DATA_DIR / "sample_routes" / "rektorluk_to_eembm_hareket_kisitli.json").read_text(encoding="utf-8"))
    bldgs_cfg = json.loads((CONFIG_DIR / "focus_buildings_ktu_kanuni.json").read_text(encoding="utf-8"))

    plt.rcParams["font.family"] = "DejaVu Sans"
    fig, ax = plt.subplots(figsize=(10.5, 7.8))
    fig.patch.set_facecolor("white")
    ax.set_facecolor("#F8FAFC")

    # 1. Campus boundary polygon
    ring = poly_fc["features"][0]["geometry"]["coordinates"][0]
    px = [c[0] for c in ring]
    py = [c[1] for c in ring]
    ax.fill(px, py, facecolor="#EEF4FA", edgecolor="#52606D", linewidth=1.2, linestyle=":", zorder=1)

    # 2. Pedestrian network (normal ways vs stairs)
    for feat in ways_fc["features"]:
        coords = feat["geometry"]["coordinates"]
        xs = [c[0] for c in coords]
        ys = [c[1] for c in coords]
        hw = (feat["properties"].get("highway") or "").lower()
        if hw == "steps":
            ax.plot(xs, ys, color="#E15759", linewidth=1.1, alpha=0.55, zorder=2)
        else:
            ax.plot(xs, ys, color="#CBD2D9", linewidth=0.8, alpha=0.8, zorder=2)

    # 3. Routes
    std_pts = std_route["polyline"]
    acc_pts = acc_route["polyline"]
    ax.plot(
        [p["longitude"] for p in std_pts],
        [p["latitude"] for p in std_pts],
        color=C_ORANGE,
        linewidth=2.8,
        linestyle="--",
        zorder=4,
    )
    ax.plot(
        [p["longitude"] for p in acc_pts],
        [p["latitude"] for p in acc_pts],
        color=C_BLUE,
        linewidth=3.4,
        linestyle="-",
        zorder=5,
    )

    # 4. Focus buildings (highlight start & target)
    label_offsets = {
        "KTU-REK": (-0.0021, 0.00055, "Rektörlük (Başlangıç)"),
        "KTU-EEMBM": (-0.0024, -0.00075, "Bilgisayar Müh. (Hedef / EEM-BM)"),
        "KTU-KUT": (0.00045, -0.00065, "Merkez Kütüphane"),
        "KTU-OGR": (-0.0012, 0.00045, "Öğrenci İşleri"),
        "KTU-FRB": (-0.0011, 0.00065, "Farabi Hastanesi"),
    }
    for b in bldgs_cfg["focus_buildings"]:
        code = b["code"]
        lon = b["centroid"]["longitude"]
        lat = b["centroid"]["latitude"]
        dx, dy, lbl = label_offsets.get(code, (0.0002, 0.0002, b["name"]))
        is_main_pair = code in ("KTU-REK", "KTU-EEMBM")
        marker = "s" if code == "KTU-EEMBM" else ("o" if code == "KTU-REK" else "^")
        color = C_GREEN if code == "KTU-EEMBM" else (C_DARK if code == "KTU-REK" else "#616E7C")
        size = 95 if is_main_pair else 45
        ax.scatter([lon], [lat], s=size, c=color, marker=marker, edgecolors="white", linewidths=1.3, zorder=6)
        ax.annotate(
            lbl,
            xy=(lon, lat),
            xytext=(lon + dx, lat + dy),
            fontsize=9.2 if is_main_pair else 8.0,
            fontweight="bold" if is_main_pair else "normal",
            color=C_DARK if is_main_pair else "#52606D",
            bbox=dict(boxstyle="round,pad=0.25", facecolor="white", edgecolor="#CBD2D9", alpha=0.92),
            arrowprops=dict(arrowstyle="-", color="#7B8794", lw=0.8),
            zorder=7,
        )

    # Crop nicely around the H1 corridor + focus buildings
    ax.set_xlim(39.7662, 39.7784)
    ax.set_ylim(40.9912, 40.9996)
    ax.set_aspect(1.0 / np.cos(np.radians(40.995)))
    ax.xaxis.set_major_formatter(matplotlib.ticker.FormatStrFormatter("%.3f"))
    ax.yaxis.set_major_formatter(matplotlib.ticker.FormatStrFormatter("%.3f"))
    ax.set_xlabel("Boylam (°D — WGS84)", fontsize=10, fontweight="bold", color=C_DARK)
    ax.set_ylabel("Enlem (°K — WGS84)", fontsize=10, fontweight="bold", color=C_DARK)
    std_m_tr = f"{std_route['summary']['total_distance_m']:.1f}".replace(".", ",")
    acc_m_tr = f"{acc_route['summary']['total_distance_m']:.1f}".replace(".", ",")
    ax.set_title(
        "KTÜ Kanuni Kampüsü — H1 Rota Kıyaslaması (Rektörlük → Bilgisayar Mühendisliği)\n"
        f"Standart: {std_m_tr} m ({std_route['summary']['steps_segments_count']} merdiven)  vs.  "
        f"Hareket Kısıtlı: {acc_m_tr} m (0 merdiven, +%17,0 uzama)",
        fontsize=11.5,
        fontweight="bold",
        color=C_DARK,
        pad=12,
    )
    ax.grid(True, linestyle=":", alpha=0.35, color=C_GRAY)

    handles = [
        mlines.Line2D([], [], color=C_BLUE, lw=3.2, label=f"Hareket Kısıtlı ({acc_m_tr} m, 0 merdiven)"),
        mlines.Line2D([], [], color=C_ORANGE, lw=2.6, ls="--", label=f"Standart ({std_m_tr} m, {std_route['summary']['steps_segments_count']} merdiven)"),
        mlines.Line2D([], [], color="#E15759", lw=1.4, label="OSM Merdiven Segmentleri (120 adet)"),
        mlines.Line2D([], [], color="#CBD2D9", lw=1.2, label="Kampüs Yaya Ağı (1.068 kenar)"),
        mpatches.Patch(facecolor="#EEF4FA", edgecolor="#52606D", linestyle=":", label="KTÜ Kanuni 13 Noktalı Sınır"),
    ]
    ax.legend(handles=handles, loc="upper right", frameon=True, facecolor="white", edgecolor="#CBD2D9", fontsize=8.6)

    plt.tight_layout()
    out_path.parent.mkdir(parents=True, exist_ok=True)
    fig.savefig(out_path, dpi=300)
    plt.close(fig)
    print(f"Saved: {out_path}")


def main():
    rows = parse_t68_report_rows(DOCS_DIR / "ROTA_TEST_RAPORU_T68.md")
    if len(rows) < 10:
        raise RuntimeError(f"Expected >= 10 parsed scenarios, got {len(rows)}")
    build_scenario_comparison_chart(rows, FIG_DIR / "t68_senaryo_kiyaslama.png")
    build_h1_route_map(FIG_DIR / "t68_h1_rota_haritasi.png")


if __name__ == "__main__":
    main()
