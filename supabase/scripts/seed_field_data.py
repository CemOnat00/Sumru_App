#!/usr/bin/env python3
"""T-61: KTÜ Kanuni Kampüsü saha verisi (15–20+ nokta) ve POI seed betiği.

CSV veya GeoJSON dosyalarını doğrular, tekrar çalıştırılabilir (idempotent) ve
işlemsel (transactional) SQL üretir veya doğrudan PostgreSQL/Supabase'e yükler.

Özellikler:
- Dosya adı parametre olarak verilir (--points / --pois); bölge parametresi yoktur
  (9 Kasım kararı: yalnızca KTÜ kampüsü).
- Ekip tarafından toplanan saha noktaları 'approved' durumunda ve created_by = NULL
  olarak yüklenir.
- --reset ile demo öncesi başlangıç verileri sıfırlanıp yeniden yüklenebilir.
"""

from __future__ import annotations

import argparse
import csv
import json
import os
import sys
from dataclasses import dataclass
from pathlib import Path
from typing import Iterable

CAMPUS_SLUG = "ktu-kanuni"

VALID_POINT_TYPES = frozenset(
    {"ramp", "elevator", "accessible_wc", "accessible_parking"}
)

VALID_POI_CATEGORIES = frozenset(
    {
        "academic",
        "administrative",
        "library",
        "dining",
        "social",
        "health",
        "sports",
        "transit",
        "parking",
        "other",
    }
)


@dataclass(frozen=True)
class SeedPoint:
    point_type: str
    lat: float
    lng: float
    description: str
    slope_pct: float | None = None
    width_cm: float | None = None
    photo_storage_path: str | None = None


@dataclass(frozen=True)
class SeedPoi:
    name: str
    category: str
    lat: float
    lng: float
    building_code: str | None = None


def _parse_optional_float(raw: object, field: str, row_label: str) -> float | None:
    if raw is None:
        return None
    text = str(raw).strip()
    if not text:
        return None
    try:
        return float(text.replace(",", "."))
    except ValueError as exc:
        raise ValueError(f"{row_label}: '{field}' sayısal olmalıdır (gelen: {raw!r})") from exc


def _parse_required_float(raw: object, field: str, row_label: str) -> float:
    val = _parse_optional_float(raw, field, row_label)
    if val is None:
        raise ValueError(f"{row_label}: '{field}' zorunludur")
    return val


def _validate_coords(lat: float, lng: float, row_label: str) -> None:
    if not (-90.0 <= lat <= 90.0) or not (-180.0 <= lng <= 180.0):
        raise ValueError(f"{row_label}: geçersiz koordinat ({lat}, {lng})")


def _normalize_point(record: dict[str, object], row_label: str) -> SeedPoint:
    point_type = str(record.get("type", "")).strip().lower()
    if point_type not in VALID_POINT_TYPES:
        raise ValueError(
            f"{row_label}: geçersiz nokta türü {point_type!r}. "
            f"İzinliler: {sorted(VALID_POINT_TYPES)}"
        )

    lat = _parse_required_float(record.get("lat"), "lat", row_label)
    lng = _parse_required_float(record.get("lng"), "lng", row_label)
    _validate_coords(lat, lng, row_label)

    description = str(record.get("description", "")).strip()
    if not description:
        raise ValueError(f"{row_label}: 'description' (açıklama) boş olamaz")
    if len(description) > 500:
        raise ValueError(f"{row_label}: 'description' en fazla 500 karakter olabilir")

    slope_pct = _parse_optional_float(record.get("slope_pct"), "slope_pct", row_label)
    if slope_pct is not None and not (0.0 <= slope_pct <= 100.0):
        raise ValueError(f"{row_label}: 'slope_pct' 0 ile 100 arasında olmalıdır")

    width_cm = _parse_optional_float(record.get("width_cm"), "width_cm", row_label)
    if width_cm is not None and width_cm <= 0.0:
        raise ValueError(f"{row_label}: 'width_cm' 0'dan büyük olmalıdır")

    photo_raw = record.get("photo_storage_path") or record.get("storage_path")
    photo_path = str(photo_raw).strip() if photo_raw is not None else ""
    photo_storage_path = photo_path or None

    return SeedPoint(
        point_type=point_type,
        lat=lat,
        lng=lng,
        description=description,
        slope_pct=slope_pct,
        width_cm=width_cm,
        photo_storage_path=photo_storage_path,
    )


def _normalize_poi(record: dict[str, object], row_label: str) -> SeedPoi:
    name = str(record.get("name", "")).strip()
    if not name:
        raise ValueError(f"{row_label}: 'name' zorunludur")

    category = str(record.get("category", "")).strip().lower()
    if category not in VALID_POI_CATEGORIES:
        raise ValueError(
            f"{row_label}: geçersiz POI kategorisi {category!r}. "
            f"İzinliler: {sorted(VALID_POI_CATEGORIES)}"
        )

    lat = _parse_required_float(record.get("lat"), "lat", row_label)
    lng = _parse_required_float(record.get("lng"), "lng", row_label)
    _validate_coords(lat, lng, row_label)

    bcode_raw = record.get("building_code")
    building_code = str(bcode_raw).strip() if bcode_raw is not None else ""
    return SeedPoi(
        name=name,
        category=category,
        lat=lat,
        lng=lng,
        building_code=building_code or None,
    )


def _read_records(path: Path) -> list[tuple[str, dict[str, object]]]:
    if not path.exists():
        raise FileNotFoundError(f"Dosya bulunamadı: {path}")

    suffix = path.suffix.lower()
    if suffix == ".csv":
        with path.open("r", encoding="utf-8-sig", newline="") as fh:
            reader = csv.DictReader(fh)
            if not reader.fieldnames:
                raise ValueError(f"{path}: CSV başlık satırı eksik")
            return [
                (f"{path.name}:satır {idx}", dict(row))
                for idx, row in enumerate(reader, start=2)
                if any((v or "").strip() for v in row.values())
            ]

    if suffix in {".geojson", ".json"}:
        data = json.loads(path.read_text(encoding="utf-8"))
        if data.get("type") != "FeatureCollection" or not isinstance(
            data.get("features"), list
        ):
            raise ValueError(f"{path}: GeoJSON FeatureCollection bekleniyor")
        records: list[tuple[str, dict[str, object]]] = []
        for idx, feat in enumerate(data["features"], start=1):
            geom = feat.get("geometry") or {}
            if geom.get("type") != "Point":
                raise ValueError(
                    f"{path.name}:özellik {idx}: yalnızca Point geometrisi desteklenir"
                )
            coords = geom.get("coordinates")
            if not isinstance(coords, list) or len(coords) < 2:
                raise ValueError(
                    f"{path.name}:özellik {idx}: geçersiz GeoJSON koordinatı"
                )
            props = dict(feat.get("properties") or {})
            props["lng"] = coords[0]
            props["lat"] = coords[1]
            records.append((f"{path.name}:özellik {idx}", props))
        return records

    raise ValueError(
        f"Desteklenmeyen dosya uzantısı: {path.suffix!r} (yalnızca .csv veya .geojson)"
    )


def load_points(path: Path) -> list[SeedPoint]:
    return [_normalize_point(rec, label) for label, rec in _read_records(path)]


def load_pois(path: Path) -> list[SeedPoi]:
    return [_normalize_poi(rec, label) for label, rec in _read_records(path)]


def _sql_str(value: str) -> str:
    return "'" + value.replace("'", "''") + "'"


def _sql_opt_num(value: float | None) -> str:
    return "NULL" if value is None else f"{value:.2f}"


def _sql_opt_str(value: str | None) -> str:
    return "NULL" if value is None else _sql_str(value)


def generate_seed_sql(
    points: Iterable[SeedPoint],
    pois: Iterable[SeedPoi],
    *,
    reset: bool = False,
    reset_all_points: bool = False,
) -> str:
    points_list = list(points)
    pois_list = list(pois)

    lines: list[str] = [
        "-- T-61: seed_field_data.py tarafından üretilen tekrar çalıştırılabilir KTÜ başlangıç verisi",
        "BEGIN;",
        "",
        "DO $$",
        "DECLARE",
        "  v_campus_id UUID;",
        "  v_point_id UUID;",
        "  v_building_id UUID;",
        "  v_entrance_id UUID;",
        "BEGIN",
        f"  SELECT id INTO v_campus_id FROM public.campuses WHERE slug = {_sql_str(CAMPUS_SLUG)};",
        "  IF v_campus_id IS NULL THEN",
        f"    RAISE EXCEPTION 'Kampüs bulunamadı ({CAMPUS_SLUG}). Önce supabase/seed.sql çalıştırın.';",
        "  END IF;",
        "",
    ]

    if reset:
        if points_list:
            if reset_all_points:
                lines.append("  DELETE FROM public.accessibility_points WHERE campus_id = v_campus_id;")
            else:
                lines.append(
                    "  DELETE FROM public.accessibility_points "
                    "WHERE campus_id = v_campus_id AND created_by IS NULL;"
                )
        if pois_list:
            lines.append("  DELETE FROM public.pois WHERE campus_id = v_campus_id;")
        lines.append("")

    for pt in points_list:
        lines.extend(
            [
                "  INSERT INTO public.accessibility_points (",
                "    campus_id, type, location, description, status, slope_pct, width_cm, created_by",
                "  ) VALUES (",
                f"    v_campus_id, {_sql_str(pt.point_type)},",
                f"    extensions.ST_SetSRID(extensions.ST_MakePoint({pt.lng:.7f}, {pt.lat:.7f}), 4326),",
                f"    {_sql_str(pt.description)}, 'approved', {_sql_opt_num(pt.slope_pct)}, {_sql_opt_num(pt.width_cm)}, NULL",
                "  )",
                "  RETURNING id INTO v_point_id;",
            ]
        )
        if pt.photo_storage_path:
            lines.append(
                "  INSERT INTO public.point_photos (point_id, storage_path, uploaded_by) "
                f"VALUES (v_point_id, {_sql_str(pt.photo_storage_path)}, NULL);"
            )
        lines.append("")

    for poi in pois_list:
        if poi.building_code:
            lines.extend(
                [
                    "  v_building_id := NULL;",
                    "  v_entrance_id := NULL;",
                    f"  SELECT id INTO v_building_id FROM public.buildings WHERE code = {_sql_str(poi.building_code)} LIMIT 1;",
                    "  IF v_building_id IS NOT NULL THEN",
                    "    SELECT id INTO v_entrance_id",
                    "    FROM public.building_entrances",
                    "    WHERE building_id = v_building_id",
                    "    ORDER BY is_accessible DESC, is_main DESC",
                    "    LIMIT 1;",
                    "  END IF;",
                ]
            )
        else:
            lines.append("  v_building_id := NULL; v_entrance_id := NULL;")

        lines.extend(
            [
                "  INSERT INTO public.pois (",
                "    campus_id, building_id, default_entrance_id, name, category, location",
                "  ) VALUES (",
                f"    v_campus_id, v_building_id, v_entrance_id, {_sql_str(poi.name)}, {_sql_str(poi.category)},",
                f"    extensions.ST_SetSRID(extensions.ST_MakePoint({poi.lng:.7f}, {poi.lat:.7f}), 4326)",
                "  );",
                "",
            ]
        )

    lines.extend(["END $$;", "", "COMMIT;", ""])
    return "\n".join(lines)


def execute_sql_on_database(sql: str, database_url: str) -> None:
    try:
        import psycopg  # type: ignore[import-not-found]

        with psycopg.connect(database_url) as conn:
            with conn.cursor() as cur:
                cur.execute(sql)
            conn.commit()
        return
    except ImportError:
        pass

    try:
        import psycopg2  # type: ignore[import-not-found]

        conn = psycopg2.connect(database_url)
        try:
            with conn.cursor() as cur:
                cur.execute(sql)
            conn.commit()
        finally:
            conn.close()
        return
    except ImportError as exc:
        raise RuntimeError(
            "Doğrudan veritabanına yüklemek için 'psycopg' veya 'psycopg2' kurulu olmalıdır. "
            "Alternatif olarak --sql-out ile SQL dosyası üretip Supabase SQL Editor'da çalıştırabilirsiniz."
        ) from exc


def build_arg_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="KTÜ Kanuni Kampüsü saha noktası ve POI seed yükleyicisi (T-61)."
    )
    parser.add_argument(
        "--points",
        type=Path,
        help="Erişilebilirlik noktaları dosyası (.csv veya .geojson)",
    )
    parser.add_argument(
        "--pois",
        type=Path,
        help="Hedef noktalar (POI) dosyası (.csv veya .geojson)",
    )
    parser.add_argument(
        "--reset",
        action="store_true",
        help="Yüklemeden önce başlangıç verilerini sıfırlar (demo için tekrar çalıştırılabilir).",
    )
    parser.add_argument(
        "--reset-all-points",
        action="store_true",
        help="--reset ile birlikte kullanıldığında kullanıcıların eklediği noktaları da temizler.",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Yalnızca dosyaları doğrular; veritabanına yazmaz.",
    )
    parser.add_argument(
        "--sql-out",
        type=Path,
        help="Üretilen SQL betiğini belirtilen dosyaya yazar.",
    )
    parser.add_argument(
        "--database-url",
        default=os.environ.get("DATABASE_URL"),
        help="PostgreSQL bağlantı adresi (varsayılan: DATABASE_URL ortam değişkeni).",
    )
    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_arg_parser()
    args = parser.parse_args(argv)

    if not args.points and not args.pois:
        parser.error("En az bir veri dosyası vermelisiniz: --points ve/veya --pois")

    points = load_points(args.points) if args.points else []
    pois = load_pois(args.pois) if args.pois else []

    print(
        f"Doğrulama başarılı: {len(points)} erişilebilirlik noktası, {len(pois)} POI hazır."
    )

    if args.dry_run:
        return 0

    sql = generate_seed_sql(
        points,
        pois,
        reset=args.reset,
        reset_all_points=args.reset_all_points,
    )

    if args.sql_out:
        args.sql_out.parent.mkdir(parents=True, exist_ok=True)
        args.sql_out.write_text(sql, encoding="utf-8")
        print(f"SQL seed dosyası yazıldı: {args.sql_out}")
        return 0

    if not args.database_url:
        print(
            "Hata: --database-url (veya DATABASE_URL) verilmedi. "
            "SQL dosyası üretmek için --sql-out kullanın.",
            file=sys.stderr,
        )
        return 2

    execute_sql_on_database(sql, args.database_url)
    print("Başlangıç verisi veritabanına başarıyla yüklendi (status='approved').")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
