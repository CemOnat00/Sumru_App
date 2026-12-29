-- T-67 takibi: binası ve girişi olmayan POI'ye (kapı, durak, otopark) rota istenince
-- calculate_route_to_poi "record v_ent is not assigned yet" (55000) hatası veriyordu.
-- Rota API sözleşmesi (1.2) bu durumda POI konumunun kullanılmasını ister.
-- 20261217120000 içindeki tanımla tek fark v_ent kaydının başta NULL alanlarla
-- doldurulmasıdır. CREATE OR REPLACE mevcut EXECUTE yetkilerini korur; RLS değişmez.

CREATE OR REPLACE FUNCTION public.calculate_route_to_poi(
  p_campus_slug TEXT,
  p_start_lat DOUBLE PRECISION,
  p_start_lng DOUBLE PRECISION,
  p_poi_id UUID,
  p_profile TEXT DEFAULT 'hareket_kisitli'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = routing, public, extensions, pg_temp
AS $$
DECLARE
  v_campus_id UUID;
  v_campus_boundary extensions.geometry;
  v_main_raw BIGINT;
  v_main_wc BIGINT;
  v_max_snap_m DOUBLE PRECISION;
  v_same_tol_m DOUBLE PRECISION;
  v_speed_m_per_min DOUBLE PRECISION;
  v_poi RECORD;
  v_ent RECORD;
  v_start_geom extensions.geometry;
  v_end_geom extensions.geometry;
  v_se RECORD;
  v_ee RECORD;
  v_start_snap_m DOUBLE PRECISION;
  v_end_snap_m DOUBLE PRECISION;
BEGIN
  IF p_profile IS NULL OR p_profile NOT IN ('hareket_kisitli', 'standart') THEN
    RAISE EXCEPTION 'Desteklenmeyen profil: "%". Şu an desteklenen profiller: hareket_kisitli, standart.', COALESCE(p_profile, 'NULL')
      USING ERRCODE = '22023',
            DETAIL = 'route.error.invalid_profile';
  END IF;

  IF p_start_lat IS NULL OR p_start_lng IS NULL
     OR p_start_lat = 'NaN'::double precision OR p_start_lng = 'NaN'::double precision
     OR p_start_lat NOT BETWEEN -90.0 AND 90.0
     OR p_start_lng NOT BETWEEN -180.0 AND 180.0 THEN
    RAISE EXCEPTION 'Başlangıç koordinatları boş veya geçersiz aralıkta.'
      USING ERRCODE = '22023',
            DETAIL = 'route.error.invalid_coordinates';
  END IF;

  IF p_poi_id IS NULL THEN
    RAISE EXCEPTION 'Hedef POI kimliği belirtilmedi.'
      USING ERRCODE = 'P0002',
            DETAIL = 'route.error.poi_not_found';
  END IF;

  SELECT
    c.id,
    c.boundary,
    m.main_raw_component_id,
    m.main_wheelchair_component_id,
    m.max_snap_distance_m,
    m.same_location_tolerance_m,
    (m.profile_speeds_m_per_min ->> p_profile)::double precision
  INTO
    v_campus_id,
    v_campus_boundary,
    v_main_raw,
    v_main_wc,
    v_max_snap_m,
    v_same_tol_m,
    v_speed_m_per_min
  FROM public.campuses c
  JOIN routing.campus_graph_meta m ON m.campus_id = c.id
  WHERE c.slug = p_campus_slug;

  IF v_campus_id IS NULL THEN
    RAISE EXCEPTION 'Kampüs bulunamadı veya rota grafı yüklenmemiş: "%".', COALESCE(p_campus_slug, 'NULL')
      USING ERRCODE = '22023',
            DETAIL = 'route.error.campus_not_found';
  END IF;

  SELECT p.id, p.name, p.category, p.building_id, p.default_entrance_id, p.location
  INTO v_poi
  FROM public.pois p
  WHERE p.id = p_poi_id AND p.campus_id = v_campus_id;

  IF v_poi.id IS NULL THEN
    RAISE EXCEPTION 'Hedef POI (%) "%" kampüsünde bulunamadı.', p_poi_id, p_campus_slug
      USING ERRCODE = 'P0002',
            DETAIL = 'route.error.poi_not_found';
  END IF;

  -- Binası ve girişi olmayan POI'lerde (kapı, durak, otopark) v_ent boş kalır; alanları
  -- okunabilsin diye kayıt burada NULL alanlarla başlatılır ve hedef POI konumuna düşer.
  SELECT NULL::uuid AS id, NULL::text AS label, NULL::extensions.geometry AS location, NULL::boolean AS is_accessible
  INTO v_ent;

  -- Profile uygun hedef giriş seçimi
  IF p_profile = 'hareket_kisitli' THEN
    -- 1) POI'nin varsayılan girişi erişilebilirse doğrudan onu kullan
    IF v_poi.default_entrance_id IS NOT NULL THEN
      SELECT id, label, location, is_accessible
      INTO v_ent
      FROM public.building_entrances
      WHERE id = v_poi.default_entrance_id AND is_accessible = TRUE;
    END IF;
    -- 2) Değilse bağlı binanın erişilebilir girişini ara
    IF v_ent.id IS NULL AND v_poi.building_id IS NOT NULL THEN
      SELECT id, label, location, is_accessible
      INTO v_ent
      FROM public.building_entrances
      WHERE building_id = v_poi.building_id
      ORDER BY is_accessible DESC, is_main DESC
      LIMIT 1;
    END IF;
    -- 3) Hâlâ yoksa POI'nin varsayılan girişine düş
    IF v_ent.id IS NULL AND v_poi.default_entrance_id IS NOT NULL THEN
      SELECT id, label, location, is_accessible
      INTO v_ent
      FROM public.building_entrances
      WHERE id = v_poi.default_entrance_id;
    END IF;
  ELSE
    -- standart profil: önce varsayılan giriş, yoksa binanın ana girişi
    IF v_poi.default_entrance_id IS NOT NULL THEN
      SELECT id, label, location, is_accessible
      INTO v_ent
      FROM public.building_entrances
      WHERE id = v_poi.default_entrance_id;
    END IF;
    IF v_ent.id IS NULL AND v_poi.building_id IS NOT NULL THEN
      SELECT id, label, location, is_accessible
      INTO v_ent
      FROM public.building_entrances
      WHERE building_id = v_poi.building_id
      ORDER BY is_main DESC, is_accessible DESC
      LIMIT 1;
    END IF;
  END IF;

  v_start_geom := extensions.ST_SetSRID(extensions.ST_MakePoint(p_start_lng, p_start_lat), 4326);
  v_end_geom   := COALESCE(v_ent.location, v_poi.location);

  IF NOT extensions.ST_Covers(v_campus_boundary, v_start_geom) THEN
    RAISE EXCEPTION 'Başlangıç konumu "%" kampüs sınırları dışında.', p_campus_slug
      USING ERRCODE = '22023',
            DETAIL = 'route.error.out_of_campus';
  END IF;

  IF NOT extensions.ST_Covers(v_campus_boundary, v_end_geom) THEN
    RAISE EXCEPTION 'Hedef POI "%" kampüs sınırları dışında.', v_poi.name
      USING ERRCODE = '22023',
            DETAIL = 'route.error.out_of_campus';
  END IF;

  IF p_profile = 'hareket_kisitli' THEN
    SELECT
      e.id,
      extensions.ST_LineLocatePoint(e.geom, v_start_geom) AS frac,
      extensions.ST_LineInterpolatePoint(e.geom, extensions.ST_LineLocatePoint(e.geom, v_start_geom)) AS proj_pt
    INTO v_se
    FROM routing.outdoor_edges e
    JOIN routing.outdoor_nodes ns ON ns.id = e.source
    JOIN routing.outdoor_nodes nt ON nt.id = e.target
    WHERE e.campus_id = v_campus_id
      AND (e.wheelchair_cost > 0 OR e.wheelchair_reverse_cost > 0)
      AND ns.wheelchair_component_id = v_main_wc
      AND nt.wheelchair_component_id = v_main_wc
    ORDER BY e.geom <-> v_start_geom
    LIMIT 1;

    SELECT
      e.id,
      extensions.ST_LineLocatePoint(e.geom, v_end_geom) AS frac,
      extensions.ST_LineInterpolatePoint(e.geom, extensions.ST_LineLocatePoint(e.geom, v_end_geom)) AS proj_pt
    INTO v_ee
    FROM routing.outdoor_edges e
    JOIN routing.outdoor_nodes ns ON ns.id = e.source
    JOIN routing.outdoor_nodes nt ON nt.id = e.target
    WHERE e.campus_id = v_campus_id
      AND (e.wheelchair_cost > 0 OR e.wheelchair_reverse_cost > 0)
      AND ns.wheelchair_component_id = v_main_wc
      AND nt.wheelchair_component_id = v_main_wc
    ORDER BY e.geom <-> v_end_geom
    LIMIT 1;
  ELSE
    SELECT
      e.id,
      extensions.ST_LineLocatePoint(e.geom, v_start_geom) AS frac,
      extensions.ST_LineInterpolatePoint(e.geom, extensions.ST_LineLocatePoint(e.geom, v_start_geom)) AS proj_pt
    INTO v_se
    FROM routing.outdoor_edges e
    JOIN routing.outdoor_nodes ns ON ns.id = e.source
    JOIN routing.outdoor_nodes nt ON nt.id = e.target
    WHERE e.campus_id = v_campus_id
      AND ns.raw_component_id = v_main_raw
      AND nt.raw_component_id = v_main_raw
    ORDER BY e.geom <-> v_start_geom
    LIMIT 1;

    SELECT
      e.id,
      extensions.ST_LineLocatePoint(e.geom, v_end_geom) AS frac,
      extensions.ST_LineInterpolatePoint(e.geom, extensions.ST_LineLocatePoint(e.geom, v_end_geom)) AS proj_pt
    INTO v_ee
    FROM routing.outdoor_edges e
    JOIN routing.outdoor_nodes ns ON ns.id = e.source
    JOIN routing.outdoor_nodes nt ON nt.id = e.target
    WHERE e.campus_id = v_campus_id
      AND ns.raw_component_id = v_main_raw
      AND nt.raw_component_id = v_main_raw
    ORDER BY e.geom <-> v_end_geom
    LIMIT 1;
  END IF;

  v_start_snap_m := CASE WHEN v_se.id IS NOT NULL THEN extensions.ST_Distance(v_start_geom::extensions.geography, v_se.proj_pt::extensions.geography) ELSE NULL END;
  v_end_snap_m   := CASE WHEN v_ee.id IS NOT NULL THEN extensions.ST_Distance(v_end_geom::extensions.geography, v_ee.proj_pt::extensions.geography) ELSE NULL END;

  IF v_se.id IS NULL OR v_start_snap_m > v_max_snap_m
     OR v_ee.id IS NULL OR v_end_snap_m > v_max_snap_m THEN
    RAISE EXCEPTION 'Başlangıç veya hedef POI en yakın yaya yoluna çok uzak (sınır: % m).', v_max_snap_m
      USING ERRCODE = '22023',
            DETAIL = 'route.error.too_far_from_path';
  END IF;

  RETURN routing._compute_route_from_edges(
    v_campus_id,
    p_campus_slug,
    v_se.id,
    v_se.frac,
    v_ee.id,
    v_ee.frac,
    jsonb_build_object(
      'latitude', p_start_lat,
      'longitude', p_start_lng,
      'edge_id', v_se.id,
      'edge_fraction', ROUND(v_se.frac::numeric, 5),
      'snap_distance_m', ROUND(v_start_snap_m::numeric, 1),
      'snapped_point', jsonb_build_object(
        'latitude', ROUND(extensions.ST_Y(v_se.proj_pt)::numeric, 7),
        'longitude', ROUND(extensions.ST_X(v_se.proj_pt)::numeric, 7)
      )
    ),
    jsonb_build_object(
      'poi_id', v_poi.id,
      'name', v_poi.name,
      'category', v_poi.category,
      'building_id', v_poi.building_id,
      'entrance_id', v_ent.id,
      'entrance_label', v_ent.label,
      'entrance_is_accessible', v_ent.is_accessible,
      'latitude', ROUND(extensions.ST_Y(v_end_geom)::numeric, 7),
      'longitude', ROUND(extensions.ST_X(v_end_geom)::numeric, 7),
      'edge_id', v_ee.id,
      'edge_fraction', ROUND(v_ee.frac::numeric, 5),
      'snap_distance_m', ROUND(v_end_snap_m::numeric, 1),
      'snapped_point', jsonb_build_object(
        'latitude', ROUND(extensions.ST_Y(v_ee.proj_pt)::numeric, 7),
        'longitude', ROUND(extensions.ST_X(v_ee.proj_pt)::numeric, 7)
      )
    ),
    p_profile,
    v_speed_m_per_min,
    v_same_tol_m
  );
END;
$$;
