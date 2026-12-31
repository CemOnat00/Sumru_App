-- T-16: Tamamen bağımsız (deterministik fixture), CI-uyumlu rotalama SQL test paketi
-- * Canlı OSM verisine veya kırılgan mesafe aralıklarına bağımlı değildir; kendi sentetik
--   test kampüsünü (`test-routing-fixture`) işlem içinde kurar ve ROLLBACK ile geri alır.
-- * plpgsql.check_asserts = off durumunda dahi sessizce atlanmaması için ASSERT kullanılmaz;
--   tüm kontroller açık IF NOT (...) THEN RAISE EXCEPTION 'FAIL ...'; END IF; biçimindedir.
-- * Test edilenler:
--   0) seed.sql KTÜ 13 noktalı poligon + 5 odak bina + 10 giriş
--   1) anon rolü + RLS izolasyonu (routing.* doğrudan okunamaz)
--   2) Merdiven dışlama + asimetrik eğim yönü (yukarı != aşağı) + ayar tabanlı hız + i18n
--   3) Farklı yol türlerinin (footway -> residential) düz devam edilse bile birleşmemesi
--   4) Kenar ortası bağlanma (mid-edge snap) + gerçek konumdan başlayan polyline
--   5) Makine okunur PG_EXCEPTION_DETAIL hata anahtarları (route.error.*)
--   6) Aynı konum / aynı bina -> 0 m varış yanıtı (already_at_destination = true)
--   7) İsteğe bağlı canlı KTÜ yapısal duman testi
--   9) [T-66] Onaylı rampa/asansör grafa geçiş ekleme (pending/rejected dışlama + dik rampa engeli)
--  10) [T-66] %20 eşik duyarlılık analizi (recompute_edge_costs ile kod değiştirmeden rota değişimi)
--  11) [T-67] calculate_route_to_poi (profile göre erişilebilir giriş seçimi, poi_not_found, yetki)
--  12) [T-68] 10+ deterministik senaryo toplu değişmez testi (0 merdiven, eğim sınırı, varış adımı)
--
-- Çalıştırma: psql -v ON_ERROR_STOP=1 -f supabase/tests/routing_rpc.test.sql

BEGIN;

-- =============================================================================
-- 0. seed.sql doğrulaması (KTÜ 13 noktalı poligon + 5 odak bina + 10 giriş)
-- =============================================================================
DO $$
DECLARE
  v_ktu_id UUID;
  v_npts INT;
  v_focus INT;
  v_entrances INT;
  v_outside_entrances INT;
BEGIN
  SELECT id, extensions.ST_NPoints(extensions.ST_ExteriorRing(boundary))
  INTO v_ktu_id, v_npts
  FROM public.campuses
  WHERE slug = 'ktu-kanuni';

  IF v_ktu_id IS NULL THEN
    RAISE EXCEPTION 'FAIL [0]: ktu-kanuni campus missing from public.campuses (run seed.sql)';
  END IF;
  IF v_npts <> 13 THEN
    RAISE EXCEPTION 'FAIL [0]: ktu-kanuni boundary must be the 13-point polygon (got %)', v_npts;
  END IF;

  SELECT COUNT(*) INTO v_focus FROM public.buildings WHERE campus_id = v_ktu_id AND code LIKE 'KTU-%';
  SELECT COUNT(*) INTO v_entrances
  FROM public.building_entrances e
  JOIN public.buildings b ON b.id = e.building_id
  WHERE b.campus_id = v_ktu_id AND b.code LIKE 'KTU-%';

  SELECT COUNT(*) INTO v_outside_entrances
  FROM public.building_entrances e
  JOIN public.buildings b ON b.id = e.building_id
  JOIN public.campuses c ON c.id = b.campus_id
  WHERE c.id = v_ktu_id AND NOT extensions.ST_Covers(c.boundary, e.location);

  IF v_focus <> 5 THEN
    RAISE EXCEPTION 'FAIL [0]: Expected 5 focus buildings in seed.sql (got %)', v_focus;
  END IF;
  IF v_entrances < 10 THEN
    RAISE EXCEPTION 'FAIL [0]: Expected at least 10 focus building entrances in seed.sql (got %)', v_entrances;
  END IF;
  IF v_outside_entrances <> 0 THEN
    RAISE EXCEPTION 'FAIL [0]: % seeded entrances lie outside ktu-kanuni boundary', v_outside_entrances;
  END IF;
END $$;

-- =============================================================================
-- 1. Deterministik sentetik test kampüsü ve grafı (`test-routing-fixture`)
-- =============================================================================
DO $$
DECLARE
  v_cid UUID;
  v_b_a UUID;
  v_b_b UUID;
  v_n1 BIGINT;
  v_n2 BIGINT;
  v_n3 BIGINT;
  v_n4 BIGINT;
  v_n5 BIGINT;
  v_n6 BIGINT;
  v_n7 BIGINT;
  v_n8 BIGINT;
BEGIN
  INSERT INTO public.campuses (slug, name, boundary, center)
  VALUES (
    'test-routing-fixture',
    'Deterministik Test Kampüsü',
    extensions.ST_GeomFromText(
      'POLYGON((39.7000 40.9000, 39.7100 40.9000, 39.7100 40.9100, 39.7000 40.9100, 39.7000 40.9000))',
      4326
    ),
    extensions.ST_SetSRID(extensions.ST_MakePoint(39.7020, 40.9050), 4326)
  )
  RETURNING id INTO v_cid;

  INSERT INTO public.buildings (campus_id, name, code, centroid)
  VALUES (v_cid, 'Test Bina A', 'TST-A', extensions.ST_SetSRID(extensions.ST_MakePoint(39.7010, 40.9050), 4326))
  RETURNING id INTO v_b_a;

  INSERT INTO public.buildings (campus_id, name, code, centroid)
  VALUES (v_cid, 'Test Bina B', 'TST-B', extensions.ST_SetSRID(extensions.ST_MakePoint(39.7030, 40.9050), 4326))
  RETURNING id INTO v_b_b;

  INSERT INTO public.building_entrances (building_id, label, location, is_main, is_accessible)
  VALUES
    (v_b_a, 'Bina A Giriş', extensions.ST_SetSRID(extensions.ST_MakePoint(39.7010, 40.9050), 4326), TRUE, TRUE),
    (v_b_b, 'Bina B Giriş', extensions.ST_SetSRID(extensions.ST_MakePoint(39.7030, 40.9050), 4326), TRUE, TRUE);

  -- Ana bileşen düğümleri (raw=1, wc=1)
  INSERT INTO routing.outdoor_nodes (campus_id, geom, raw_component_id, wheelchair_component_id)
  VALUES (v_cid, extensions.ST_SetSRID(extensions.ST_MakePoint(39.7010, 40.9050), 4326), 1, 1) RETURNING id INTO v_n1;
  INSERT INTO routing.outdoor_nodes (campus_id, geom, raw_component_id, wheelchair_component_id)
  VALUES (v_cid, extensions.ST_SetSRID(extensions.ST_MakePoint(39.7030, 40.9050), 4326), 1, 1) RETURNING id INTO v_n2;
  INSERT INTO routing.outdoor_nodes (campus_id, geom, raw_component_id, wheelchair_component_id)
  VALUES (v_cid, extensions.ST_SetSRID(extensions.ST_MakePoint(39.7020, 40.9060), 4326), 1, 1) RETURNING id INTO v_n3;
  INSERT INTO routing.outdoor_nodes (campus_id, geom, raw_component_id, wheelchair_component_id)
  VALUES (v_cid, extensions.ST_SetSRID(extensions.ST_MakePoint(39.7020, 40.9040), 4326), 1, 1) RETURNING id INTO v_n4;
  INSERT INTO routing.outdoor_nodes (campus_id, geom, raw_component_id, wheelchair_component_id)
  VALUES (v_cid, extensions.ST_SetSRID(extensions.ST_MakePoint(39.7010, 40.9042), 4326), 1, NULL) RETURNING id INTO v_n5;
  -- Farklı highway türlerini düz hatta test etmek için N2 -> N6 (footway 100m) -> N7 (residential 100m)
  INSERT INTO routing.outdoor_nodes (campus_id, geom, raw_component_id, wheelchair_component_id)
  VALUES (v_cid, extensions.ST_SetSRID(extensions.ST_MakePoint(39.7042, 40.9050), 4326), 1, 1) RETURNING id INTO v_n6;
  INSERT INTO routing.outdoor_nodes (campus_id, geom, raw_component_id, wheelchair_component_id)
  VALUES (v_cid, extensions.ST_SetSRID(extensions.ST_MakePoint(39.7054, 40.9050), 4326), 1, 1) RETURNING id INTO v_n7;
  -- Tek yönlü erişilebilir kenar (no_route testi: N7 -> N8 sadece ileri yön açık, N8 -> N7 kapalı)
  INSERT INTO routing.outdoor_nodes (campus_id, geom, raw_component_id, wheelchair_component_id)
  VALUES (v_cid, extensions.ST_SetSRID(extensions.ST_MakePoint(39.7066, 40.9050), 4326), 1, 1) RETURNING id INTO v_n8;

  -- Kenar 1: Doğrudan merdivenli kestirme (N1 <-> N2, 100 m; hareket_kisitli geçilemez)
  INSERT INTO routing.outdoor_edges (
    campus_id, source, target, geom, length_m, is_stairs, highway, road_name,
    cost, reverse_cost, wheelchair_cost, wheelchair_reverse_cost
  ) VALUES (
    v_cid, v_n1, v_n2,
    extensions.ST_GeomFromText('LINESTRING(39.7010 40.9050, 39.7030 40.9050)', 4326),
    100.0, TRUE, 'steps', 'Merdiven Kestirme',
    100.0, 100.0, -1.0, -1.0
  );

  -- Kenar 2 & 3: Kuzey düz erişilebilir yol (N1 -> N3 -> N2, 100 + 100 = 200 m)
  INSERT INTO routing.outdoor_edges (
    campus_id, source, target, geom, length_m, is_stairs, slope_pct, width_cm, curb_height_cm,
    highway, road_name, cost, reverse_cost, wheelchair_cost, wheelchair_reverse_cost
  ) VALUES
  (
    v_cid, v_n1, v_n3,
    extensions.ST_GeomFromText('LINESTRING(39.7010 40.9050, 39.7020 40.9060)', 4326),
    100.0, FALSE, 0.0, 180.0, 0.0,
    'footway', 'Kuzey Düz Yol', 100.0, 100.0, 100.0, 100.0
  ),
  (
    v_cid, v_n3, v_n2,
    extensions.ST_GeomFromText('LINESTRING(39.7020 40.9060, 39.7030 40.9050)', 4326),
    100.0, FALSE, 0.0, 180.0, 0.0,
    'footway', 'Kuzey Düz Yol', 100.0, 100.0, 100.0, 100.0
  );

  -- Kenar 4 & 5: Güney eğimli koridor (N1 -> N4 -> N2, 70 + 70 = 140 m)
  -- Yokuş yukarı (N1->N4->N2): maliyet 210 + 210 = 420 (> 200 -> kuzey seçilir)
  -- Yokuş aşağı (N2->N4->N1):  maliyet 77 + 77 = 154 (< 200 -> güney seçilir)
  INSERT INTO routing.outdoor_edges (
    campus_id, source, target, geom, length_m, is_stairs, slope_pct, width_cm, curb_height_cm,
    highway, road_name, cost, reverse_cost, wheelchair_cost, wheelchair_reverse_cost
  ) VALUES
  (
    v_cid, v_n1, v_n4,
    extensions.ST_GeomFromText('LINESTRING(39.7010 40.9050, 39.7020 40.9040)', 4326),
    70.0, FALSE, 6.5, 160.0, 0.0,
    'footway', 'Güney Yokuşu', 70.0, 70.0, 210.0, 77.0
  ),
  (
    v_cid, v_n4, v_n2,
    extensions.ST_GeomFromText('LINESTRING(39.7020 40.9040, 39.7030 40.9050)', 4326),
    70.0, FALSE, 6.5, 160.0, 0.0,
    'footway', 'Güney Yokuşu', 70.0, 70.0, 210.0, 77.0
  );

  -- Kenar 6: Yüksek bordürlü (curb_height_cm = 5.0) geçilemez yan yol
  INSERT INTO routing.outdoor_edges (
    campus_id, source, target, geom, length_m, is_stairs, curb_height_cm,
    highway, road_name, cost, reverse_cost, wheelchair_cost, wheelchair_reverse_cost
  ) VALUES (
    v_cid, v_n1, v_n5,
    extensions.ST_GeomFromText('LINESTRING(39.7010 40.9050, 39.7010 40.9042)', 4326),
    50.0, FALSE, 5.0,
    'footway', 'Yüksek Bordürlü Yol', 50.0, 50.0, -1.0, -1.0
  );

  -- Kenar 7 & 8: Aynı düz hat (0° dönüş) ama FARKLI yol türleri: footway (100 m) -> residential (100 m)
  INSERT INTO routing.outdoor_edges (
    campus_id, source, target, geom, length_m, is_stairs, highway, road_name,
    cost, reverse_cost, wheelchair_cost, wheelchair_reverse_cost
  ) VALUES
  (
    v_cid, v_n2, v_n6,
    extensions.ST_GeomFromText('LINESTRING(39.7030 40.9050, 39.7042 40.9050)', 4326),
    100.0, FALSE, 'footway', NULL,
    100.0, 100.0, 100.0, 100.0
  ),
  (
    v_cid, v_n6, v_n7,
    extensions.ST_GeomFromText('LINESTRING(39.7042 40.9050, 39.7054 40.9050)', 4326),
    100.0, FALSE, 'residential', NULL,
    100.0, 100.0, 100.0, 100.0
  );

  -- Kenar 9: Tek yönlü kenar (N7 -> N8 geçilebilir, ters yön N8 -> N7 kapalı -> route.error.no_route testi)
  INSERT INTO routing.outdoor_edges (
    campus_id, source, target, geom, length_m, is_stairs, highway, road_name,
    cost, reverse_cost, wheelchair_cost, wheelchair_reverse_cost
  ) VALUES (
    v_cid, v_n7, v_n8,
    extensions.ST_GeomFromText('LINESTRING(39.7054 40.9050, 39.7066 40.9050)', 4326),
    100.0, FALSE, 'footway', NULL,
    100.0, 100.0, 100.0, -1.0
  );

  -- Ayar tabanlı eşikler: max_snap = 40 m, hareket_kisitli = 40 m/dk, standart = 80 m/dk
  INSERT INTO routing.campus_graph_meta (
    campus_id, thresholds_standard, main_raw_component_id, main_wheelchair_component_id,
    max_snap_distance_m, same_location_tolerance_m, profile_speeds_m_per_min, thresholds_config
  ) VALUES (
    v_cid, 'TS 9111 Test', 1, 1,
    40.0, 1.0, '{"hareket_kisitli": 40.0, "standart": 80.0}'::jsonb,
    '{
      "profiles": {
        "hareket_kisitli": {
          "enabled": true,
          "approved_point_attach_radius_m": 25.0,
          "width_cm": {"passable_min": 100.0, "difficult_min": 76.0, "impassable_max": 75.9},
          "incline_percent": {"passable_max": 5.0, "difficult_max": 8.0, "impassable_min": 8.1},
          "step_height_cm": {"no_ramp_passable_max": 1.3, "with_ramp_passable_max": 3.0, "impassable_min": 3.1},
          "cost_multipliers": {"passable": 1.0, "unknown": 1.2, "difficult": 2.5, "impassable": -1.0, "min_edge_cost_m": 0.1},
          "slope_direction_multipliers": {"uphill_passable": 1.15, "downhill_passable": 1.0, "uphill_difficult": 3.0, "downhill_difficult": 2.0}
        }
      }
    }'::jsonb
  );
END $$;

-- Aşağıdaki tüm API testleri oturum açmamış mobil istemci (`anon`) rolüyle koşar
SET LOCAL ROLE anon;

-- =============================================================================
-- Test 2: Merdiven dışlama + asimetrik eğim yönü + ayar hızı + i18n alanları
-- =============================================================================
DO $$
DECLARE
  v_std JSONB;
  v_up  JSONB;
  v_dn  JSONB;
  v_step0 JSONB;
BEGIN
  v_std := public.calculate_route_between_buildings('test-routing-fixture', 'TST-A', 'TST-B', 'standart');
  IF (v_std->'summary'->>'total_distance_m')::numeric <> 100.0 THEN
    RAISE EXCEPTION 'FAIL [2a]: standart must take 100m stairs shortcut (got %)', v_std->'summary'->>'total_distance_m';
  END IF;
  IF (v_std->'summary'->>'steps_segments_count')::int <> 1 THEN
    RAISE EXCEPTION 'FAIL [2a]: standart shortcut must report 1 stairs segment';
  END IF;
  IF (v_std->'summary'->>'estimated_duration_min')::numeric <> 1.3 THEN
    RAISE EXCEPTION 'FAIL [2a]: standart duration must use config speed 80 m/min (got %)', v_std->'summary'->>'estimated_duration_min';
  END IF;

  v_up := public.calculate_route_between_buildings('test-routing-fixture', 'TST-A', 'TST-B', 'hareket_kisitli');
  IF (v_up->'summary'->>'steps_segments_count')::int <> 0 THEN
    RAISE EXCEPTION 'FAIL [2b]: hareket_kisitli must avoid stairs';
  END IF;
  IF (v_up->'summary'->>'total_distance_m')::numeric <> 200.0 THEN
    RAISE EXCEPTION 'FAIL [2b]: uphill must avoid steep south hill and take 200m north route (got %)', v_up->'summary'->>'total_distance_m';
  END IF;
  IF (v_up->'summary'->>'estimated_duration_min')::numeric <> 5.0 THEN
    RAISE EXCEPTION 'FAIL [2b]: duration must reflect config speed 40 m/min (got %)', v_up->'summary'->>'estimated_duration_min';
  END IF;

  v_dn := public.calculate_route_between_buildings('test-routing-fixture', 'TST-B', 'TST-A', 'hareket_kisitli');
  IF (v_dn->'summary'->>'steps_segments_count')::int <> 0 THEN
    RAISE EXCEPTION 'FAIL [2c]: downhill route must have 0 stairs';
  END IF;
  IF (v_dn->'summary'->>'total_distance_m')::numeric <> 140.0 THEN
    RAISE EXCEPTION 'FAIL [2c]: downhill must prefer lower-cost 140m south slope (got %)', v_dn->'summary'->>'total_distance_m';
  END IF;

  v_step0 := v_up->'written_steps'->0;
  IF NOT (v_up->'polyline'->0 ? 'latitude' AND v_up->'polyline'->0 ? 'longitude') THEN
    RAISE EXCEPTION 'FAIL [2d]: polyline must match MapCoordinate';
  END IF;
  IF NOT (v_step0 ? 'turn' AND v_step0 ? 'distance_m' AND v_step0 ? 'instruction_key' AND v_step0 ? 'instruction_params' AND v_step0 ? 'highway_key') THEN
    RAISE EXCEPTION 'FAIL [2d]: written_steps must include structured i18n fields';
  END IF;
  IF v_step0->>'instruction_key' <> 'route.step.start' THEN
    RAISE EXCEPTION 'FAIL [2d]: first step instruction_key must be route.step.start';
  END IF;
END $$;

-- =============================================================================
-- Test 3: Farklı yol türleri (footway -> residential, 0° düz devam) tek adımda birleşmemeli
-- =============================================================================
DO $$
DECLARE
  v_hw JSONB;
BEGIN
  v_hw := public.calculate_route(
    'test-routing-fixture',
    40.9050, 39.7030,
    40.9050, 39.7054,
    'hareket_kisitli'
  );
  -- Beklenen 3 adım: [0] footway (100m), [1] residential (100m), [2] arrive (0m)
  IF jsonb_array_length(v_hw->'written_steps') <> 3 THEN
    RAISE EXCEPTION 'FAIL [3]: footway -> residential straight segments must NOT merge into 1 step (got % steps: %)',
      jsonb_array_length(v_hw->'written_steps'), v_hw->'written_steps';
  END IF;
  IF (v_hw->'written_steps'->0->>'highway') <> 'footway'
     OR (v_hw->'written_steps'->1->>'highway') <> 'residential' THEN
    RAISE EXCEPTION 'FAIL [3]: expected step[0]=footway and step[1]=residential (got %, %)',
      v_hw->'written_steps'->0->>'highway', v_hw->'written_steps'->1->>'highway';
  END IF;
END $$;

-- =============================================================================
-- Test 4: Kenar ortası (mid-edge) bağlanma + kullanıcının gerçek konumundan başlayan polyline
-- =============================================================================
DO $$
DECLARE
  v_mid JSONB;
  v_first_pt JSONB;
  v_last_pt JSONB;
BEGIN
  v_mid := public.calculate_route(
    'test-routing-fixture',
    40.90552, 39.70148,
    40.90500, 39.70300,
    'hareket_kisitli'
  );
  IF NOT ((v_mid->'summary'->>'total_distance_m')::numeric BETWEEN 145.0 AND 155.0) THEN
    RAISE EXCEPTION 'FAIL [4]: mid-edge snapping must yield ~150m (got %)', v_mid->'summary'->>'total_distance_m';
  END IF;
  IF NOT ((v_mid->'start'->>'edge_fraction')::numeric BETWEEN 0.45 AND 0.55) THEN
    RAISE EXCEPTION 'FAIL [4]: start edge_fraction should be ~0.5 (got %)', v_mid->'start'->>'edge_fraction';
  END IF;
  IF NOT (v_mid->'start' ? 'snapped_point') THEN
    RAISE EXCEPTION 'FAIL [4]: start metadata must include snapped_point';
  END IF;

  v_first_pt := v_mid->'polyline'->0;
  v_last_pt  := v_mid->'polyline'->(jsonb_array_length(v_mid->'polyline') - 1);
  IF ABS((v_first_pt->>'latitude')::numeric - 40.90552) >= 0.00001
     OR ABS((v_first_pt->>'longitude')::numeric - 39.70148) >= 0.00001 THEN
    RAISE EXCEPTION 'FAIL [4]: polyline must start at exact user coordinate (got %)', v_first_pt;
  END IF;
  IF ABS((v_last_pt->>'latitude')::numeric - 40.90500) >= 0.00001
     OR ABS((v_last_pt->>'longitude')::numeric - 39.70300) >= 0.00001 THEN
    RAISE EXCEPTION 'FAIL [4]: polyline must end at exact destination coordinate (got %)', v_last_pt;
  END IF;
END $$;

-- =============================================================================
-- Test 5: Makine okunur hata anahtarları (PG_EXCEPTION_DETAIL = route.error.*)
-- =============================================================================
DO $$
DECLARE
  v_detail TEXT;
  v_msg TEXT;
BEGIN
  -- 5a: route.error.invalid_profile
  BEGIN
    PERFORM public.calculate_route('test-routing-fixture', 40.9050, 39.7010, 40.9050, 39.7030, 'gorme_engelli');
    RAISE EXCEPTION 'FAIL [5a]: Expected invalid_profile to fail';
  EXCEPTION WHEN SQLSTATE '22023' THEN
    GET STACKED DIAGNOSTICS v_detail = PG_EXCEPTION_DETAIL;
    IF v_detail IS DISTINCT FROM 'route.error.invalid_profile' THEN
      RAISE EXCEPTION 'FAIL [5a]: Expected DETAIL route.error.invalid_profile, got "%"', v_detail;
    END IF;
  END;

  -- 5b: route.error.invalid_coordinates (NULL)
  BEGIN
    PERFORM public.calculate_route('test-routing-fixture', NULL, 39.7010, 40.9050, 39.7030, 'hareket_kisitli');
    RAISE EXCEPTION 'FAIL [5b]: Expected NULL coordinate to fail';
  EXCEPTION WHEN SQLSTATE '22023' THEN
    GET STACKED DIAGNOSTICS v_detail = PG_EXCEPTION_DETAIL;
    IF v_detail IS DISTINCT FROM 'route.error.invalid_coordinates' THEN
      RAISE EXCEPTION 'FAIL [5b]: Expected DETAIL route.error.invalid_coordinates, got "%"', v_detail;
    END IF;
  END;

  -- 5c: route.error.invalid_coordinates (NaN)
  BEGIN
    PERFORM public.calculate_route('test-routing-fixture', 'NaN'::double precision, 39.7010, 40.9050, 39.7030, 'hareket_kisitli');
    RAISE EXCEPTION 'FAIL [5c]: Expected NaN coordinate to fail';
  EXCEPTION WHEN SQLSTATE '22023' THEN
    GET STACKED DIAGNOSTICS v_detail = PG_EXCEPTION_DETAIL;
    IF v_detail IS DISTINCT FROM 'route.error.invalid_coordinates' THEN
      RAISE EXCEPTION 'FAIL [5c]: Expected DETAIL route.error.invalid_coordinates, got "%"', v_detail;
    END IF;
  END;

  -- 5d: route.error.campus_not_found
  BEGIN
    PERFORM public.calculate_route('bilinmeyen-kampus', 40.9050, 39.7010, 40.9050, 39.7030, 'hareket_kisitli');
    RAISE EXCEPTION 'FAIL [5d]: Expected unknown campus to fail';
  EXCEPTION WHEN SQLSTATE '22023' THEN
    GET STACKED DIAGNOSTICS v_detail = PG_EXCEPTION_DETAIL;
    IF v_detail IS DISTINCT FROM 'route.error.campus_not_found' THEN
      RAISE EXCEPTION 'FAIL [5d]: Expected DETAIL route.error.campus_not_found, got "%"', v_detail;
    END IF;
  END;

  -- 5e: route.error.out_of_campus (T-107: hata mesajı kullanıcı koordinatını içermemeli)
  BEGIN
    PERFORM public.calculate_route('test-routing-fixture', 41.05, 39.60, 40.9050, 39.7030, 'hareket_kisitli');
    RAISE EXCEPTION 'FAIL [5e]: Expected out-of-campus start to fail';
  EXCEPTION WHEN SQLSTATE '22023' THEN
    GET STACKED DIAGNOSTICS v_detail = PG_EXCEPTION_DETAIL, v_msg = MESSAGE_TEXT;
    IF v_detail IS DISTINCT FROM 'route.error.out_of_campus' THEN
      RAISE EXCEPTION 'FAIL [5e]: Expected DETAIL route.error.out_of_campus, got "%"', v_detail;
    END IF;
    IF POSITION('41.05' IN v_msg) > 0 OR POSITION('39.6' IN v_msg) > 0 THEN
      RAISE EXCEPTION 'FAIL [5e]: out_of_campus message must NOT leak user coordinates: "%"', v_msg;
    END IF;
  END;

  -- 5e-end: route.error.out_of_campus hedef konumu da koordinat sızdırmamalı
  BEGIN
    PERFORM public.calculate_route('test-routing-fixture', 40.9050, 39.7010, 41.05, 39.60, 'hareket_kisitli');
    RAISE EXCEPTION 'FAIL [5e-end]: Expected out-of-campus end to fail';
  EXCEPTION WHEN SQLSTATE '22023' THEN
    GET STACKED DIAGNOSTICS v_detail = PG_EXCEPTION_DETAIL, v_msg = MESSAGE_TEXT;
    IF v_detail IS DISTINCT FROM 'route.error.out_of_campus' THEN
      RAISE EXCEPTION 'FAIL [5e-end]: Expected DETAIL route.error.out_of_campus, got "%"', v_detail;
    END IF;
    IF POSITION('41.05' IN v_msg) > 0 OR POSITION('39.6' IN v_msg) > 0 THEN
      RAISE EXCEPTION 'FAIL [5e-end]: out_of_campus message must NOT leak destination coordinates: "%"', v_msg;
    END IF;
  END;

  -- 5f: route.error.too_far_from_path (> 40m config sınırı)
  BEGIN
    PERFORM public.calculate_route('test-routing-fixture', 40.9090, 39.7090, 40.9050, 39.7030, 'hareket_kisitli');
    RAISE EXCEPTION 'FAIL [5f]: Expected too_far_from_path to fail';
  EXCEPTION WHEN SQLSTATE '22023' THEN
    GET STACKED DIAGNOSTICS v_detail = PG_EXCEPTION_DETAIL;
    IF v_detail IS DISTINCT FROM 'route.error.too_far_from_path' THEN
      RAISE EXCEPTION 'FAIL [5f]: Expected DETAIL route.error.too_far_from_path, got "%"', v_detail;
    END IF;
  END;

  -- 5g: route.error.no_route (tek yönlü kenardan ters yöne dönüş yok: N8 -> N2)
  BEGIN
    PERFORM public.calculate_route('test-routing-fixture', 40.9050, 39.7066, 40.9050, 39.7030, 'hareket_kisitli');
    RAISE EXCEPTION 'FAIL [5g]: Expected no_route on blocked reverse one-way edge';
  EXCEPTION WHEN SQLSTATE 'P0002' THEN
    GET STACKED DIAGNOSTICS v_detail = PG_EXCEPTION_DETAIL;
    IF v_detail IS DISTINCT FROM 'route.error.no_route' THEN
      RAISE EXCEPTION 'FAIL [5g]: Expected DETAIL route.error.no_route, got "%"', v_detail;
    END IF;
  END;

  -- 5h: route.error.building_not_found
  BEGIN
    PERFORM public.calculate_route_between_buildings('test-routing-fixture', 'TST-A', 'YOK-99', 'hareket_kisitli');
    RAISE EXCEPTION 'FAIL [5h]: Expected building_not_found to fail';
  EXCEPTION WHEN SQLSTATE 'P0002' THEN
    GET STACKED DIAGNOSTICS v_detail = PG_EXCEPTION_DETAIL;
    IF v_detail IS DISTINCT FROM 'route.error.building_not_found' THEN
      RAISE EXCEPTION 'FAIL [5h]: Expected DETAIL route.error.building_not_found, got "%"', v_detail;
    END IF;
  END;
END $$;

-- =============================================================================
-- Test 6: Aynı nokta / aynı bina -> hata değil 0 m varış yanıtı
-- =============================================================================
DO $$
DECLARE
  v_same_coord JSONB;
  v_same_bldg  JSONB;
BEGIN
  v_same_coord := public.calculate_route('test-routing-fixture', 40.9055, 39.7015, 40.9055, 39.7015, 'hareket_kisitli');
  IF (v_same_coord->>'already_at_destination')::boolean IS DISTINCT FROM TRUE
     OR (v_same_coord->'summary'->>'total_distance_m')::numeric <> 0
     OR (v_same_coord->'written_steps'->0->>'instruction_key') <> 'route.step.already_at_destination'
     OR (v_same_coord->'written_steps'->0->'instruction_params'->>'destination') IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL [6a]: same coord arrival response mismatch: %', v_same_coord;
  END IF;

  v_same_bldg := public.calculate_route_between_buildings('test-routing-fixture', 'TST-A', 'TST-A', 'hareket_kisitli');
  IF (v_same_bldg->>'already_at_destination')::boolean IS DISTINCT FROM TRUE
     OR (v_same_bldg->'summary'->>'total_distance_m')::numeric <> 0
     OR (v_same_bldg->'written_steps'->0->'instruction_params'->>'destination') <> 'Test Bina A' THEN
    RAISE EXCEPTION 'FAIL [6b]: same building arrival response mismatch: %', v_same_bldg;
  END IF;
END $$;

-- =============================================================================
-- Test 7: `anon` rolü `routing.*` ham graf tablolarını doğrudan okuyamamalı
-- =============================================================================
DO $$
BEGIN
  PERFORM COUNT(*) FROM routing.outdoor_edges;
  RAISE EXCEPTION 'FAIL [7]: anon should not have direct SELECT on routing.outdoor_edges';
EXCEPTION
  WHEN insufficient_privilege THEN NULL;
END $$;

-- =============================================================================
-- Test 8 (İsteğe bağlı): Canlı KTÜ grafı yüklüyse kırılgan olmayan yapısal duman testi
-- =============================================================================
DO $$
DECLARE
  v_has_ktu BOOLEAN;
  v_std JSONB;
  v_acc JSONB;
BEGIN
  SELECT EXISTS (
    SELECT 1 FROM public.campuses c WHERE c.slug = 'ktu-kanuni'
  ) AND EXISTS (
    SELECT 1 FROM public.buildings WHERE code = 'KTU-REK'
  ) INTO v_has_ktu;

  IF v_has_ktu THEN
    BEGIN
      v_std := public.calculate_route_between_buildings('ktu-kanuni', 'KTU-REK', 'KTU-EEMBM', 'standart');
      v_acc := public.calculate_route_between_buildings('ktu-kanuni', 'KTU-REK', 'KTU-EEMBM', 'hareket_kisitli');
      IF (v_acc->'summary'->>'steps_segments_count')::int <> 0 THEN
        RAISE EXCEPTION 'FAIL [8]: live KTU hareket_kisitli used stairs';
      END IF;
      IF (v_std->'summary'->>'total_distance_m')::numeric <= 0
         OR (v_acc->'summary'->>'total_distance_m')::numeric <= 0 THEN
        RAISE EXCEPTION 'FAIL [8]: live KTU distances must be > 0';
      END IF;
    EXCEPTION
      WHEN SQLSTATE '22023' THEN
        -- CI'da OSM grafı yüklenmediğinde ktu-kanuni için campus_graph_meta boş olur; normaldir.
        NULL;
    END;
  END IF;
END $$;

-- =============================================================================
-- Test 9 [T-66]: Onaylı rampa grafa geçiş olarak eklenir; pending/rejected/dik rampa dışlanır
-- =============================================================================
RESET ROLE;

DO $$
DECLARE
  v_cid UUID;
  v_ramp_id UUID;
  v_elev_id UUID;
  v_res_pending JSONB;
  v_res_approved JSONB;
  v_res_steep JSONB;
  v_res_rejected JSONB;
  v_res_elev JSONB;
  v_has_ramp_step BOOLEAN;
BEGIN
  SELECT id INTO v_cid FROM public.campuses WHERE slug = 'test-routing-fixture';

  -- 9a: 'pending' rampa merdiven kestirmesini açmamalı (rota hâlâ 200 m kuzey yolu)
  INSERT INTO public.accessibility_points (campus_id, type, location, description, status, slope_pct, width_cm)
  VALUES (
    v_cid, 'ramp',
    extensions.ST_SetSRID(extensions.ST_MakePoint(39.7020, 40.9050), 4326),
    'Merdiven yanı test rampası', 'pending', 4.0, 130.0
  )
  RETURNING id INTO v_ramp_id;

  v_res_pending := public.calculate_route_between_buildings('test-routing-fixture', 'TST-A', 'TST-B', 'hareket_kisitli');
  IF (v_res_pending->'summary'->>'total_distance_m')::numeric <> 200.0
     OR (v_res_pending->'summary'->>'ramps_count')::int <> 0 THEN
    RAISE EXCEPTION 'FAIL [9a]: pending ramp must NOT be used for routing (got dist=%, ramps=%)',
      v_res_pending->'summary'->>'total_distance_m', v_res_pending->'summary'->>'ramps_count';
  END IF;

  -- 9b: Rampa 'approved' olduğunda tetikleyici grafa doğrulanmış rampa kenarını eklemeli
  UPDATE public.accessibility_points SET status = 'approved' WHERE id = v_ramp_id;

  v_res_approved := public.calculate_route_between_buildings('test-routing-fixture', 'TST-A', 'TST-B', 'hareket_kisitli');
  IF (v_res_approved->'summary'->>'steps_segments_count')::int <> 0 THEN
    RAISE EXCEPTION 'FAIL [9b]: approved ramp route must still have 0 stairs';
  END IF;
  IF (v_res_approved->'summary'->>'ramps_count')::int <> 1 THEN
    RAISE EXCEPTION 'FAIL [9b]: approved ramp route must report ramps_count = 1 (got %)', v_res_approved->'summary'->>'ramps_count';
  END IF;
  IF (v_res_approved->'summary'->>'total_distance_m')::numeric >= 195.0 THEN
    RAISE EXCEPTION 'FAIL [9b]: approved ramp should bypass stairs shortcut (<195m), got %', v_res_approved->'summary'->>'total_distance_m';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(v_res_approved->'written_steps') s
    WHERE s->>'instruction_key' = 'route.step.ramp'
      AND s->>'accessibility_feature' = 'ramp'
      AND s->>'accessibility_point_id' = v_ramp_id::text
  ) INTO v_has_ramp_step;
  IF NOT v_has_ramp_step THEN
    RAISE EXCEPTION 'FAIL [9b]: written_steps must expose dedicated route.step.ramp step: %', v_res_approved->'written_steps';
  END IF;

  -- 9c: Onaylı bile olsa TS 9111 üstü dik rampa (%12.0 >= %8.1) geçilemez kalmalı
  UPDATE public.accessibility_points SET slope_pct = 12.0 WHERE id = v_ramp_id;

  v_res_steep := public.calculate_route_between_buildings('test-routing-fixture', 'TST-A', 'TST-B', 'hareket_kisitli');
  IF (v_res_steep->'summary'->>'ramps_count')::int <> 0
     OR (v_res_steep->'summary'->>'total_distance_m')::numeric <> 200.0 THEN
    RAISE EXCEPTION 'FAIL [9c]: overly steep approved ramp (12%%) must be impassable per TS 9111 (got dist=%, ramps=%)',
      v_res_steep->'summary'->>'total_distance_m', v_res_steep->'summary'->>'ramps_count';
  END IF;

  -- 9d: Rampa reddedildiğinde sentetik geçiş kenarı tamamen temizlenmeli
  UPDATE public.accessibility_points SET status = 'rejected', slope_pct = 4.0 WHERE id = v_ramp_id;

  v_res_rejected := public.calculate_route_between_buildings('test-routing-fixture', 'TST-A', 'TST-B', 'hareket_kisitli');
  IF (v_res_rejected->'summary'->>'ramps_count')::int <> 0
     OR EXISTS (SELECT 1 FROM routing.outdoor_edges WHERE accessibility_point_id = v_ramp_id) THEN
    RAISE EXCEPTION 'FAIL [9d]: rejected ramp edge must be removed from routing.outdoor_edges';
  END IF;

  -- 9d2 [T-59]: affects_routing = FALSE olan onaylı ve uygun rampa merdiveni geçilebilir YAPMAMALI
  UPDATE public.accessibility_points SET status = 'approved', affects_routing = FALSE WHERE id = v_ramp_id;

  v_res_rejected := public.calculate_route_between_buildings('test-routing-fixture', 'TST-A', 'TST-B', 'hareket_kisitli');
  IF (v_res_rejected->'summary'->>'total_distance_m')::numeric <> 200.0
     OR EXISTS (SELECT 1 FROM routing.outdoor_edges WHERE accessibility_point_id = v_ramp_id) THEN
    RAISE EXCEPTION 'FAIL [9d2]: affects_routing=false ramp must NOT create a bypass edge';
  END IF;

  UPDATE public.accessibility_points SET affects_routing = TRUE WHERE id = v_ramp_id;
  IF NOT EXISTS (SELECT 1 FROM routing.outdoor_edges WHERE accessibility_point_id = v_ramp_id) THEN
    RAISE EXCEPTION 'FAIL [9d2]: affects_routing=true must restore the bypass edge';
  END IF;
  UPDATE public.accessibility_points SET status = 'rejected' WHERE id = v_ramp_id;

  -- 9e [T-107]: Bina içi onaylı asansör (type='elevator') dışarıdaki merdiveni geçilebilir YAPMAMALI
  INSERT INTO public.accessibility_points (campus_id, type, location, description, status)
  VALUES (
    v_cid, 'elevator',
    extensions.ST_SetSRID(extensions.ST_MakePoint(39.7020, 40.9050), 4326),
    'Bina içi asansör (dış merdivenle 0 m mesafede)', 'approved'
  )
  RETURNING id INTO v_elev_id;

  PERFORM routing.recompute_edge_costs(v_cid);

  IF EXISTS (SELECT 1 FROM routing.outdoor_edges WHERE accessibility_point_id = v_elev_id) THEN
    RAISE EXCEPTION 'FAIL [9e]: indoor approved elevator must NOT create an outdoor bypass edge';
  END IF;

  v_res_elev := public.calculate_route_between_buildings('test-routing-fixture', 'TST-A', 'TST-B', 'hareket_kisitli');
  IF (v_res_elev->'summary'->>'total_distance_m')::numeric <> 200.0
     OR (v_res_elev->'summary'->>'steps_segments_count')::int <> 0
     OR (v_res_elev->'summary'->>'elevators_count')::int <> 0 THEN
    RAISE EXCEPTION 'FAIL [9e]: approved elevator must NOT unlock outdoor stairs shortcut (got dist=%, stairs=%, elev=%)',
      v_res_elev->'summary'->>'total_distance_m',
      v_res_elev->'summary'->>'steps_segments_count',
      v_res_elev->'summary'->>'elevators_count';
  END IF;

  -- 9f [T-66 PR #40 inceleme]: Eğimi boş (slope_pct IS NULL) onaylı rampa merdiveni açmamalı
  UPDATE public.accessibility_points
  SET status = 'approved', slope_pct = NULL
  WHERE id = v_ramp_id;

  IF EXISTS (SELECT 1 FROM routing.outdoor_edges WHERE accessibility_point_id = v_ramp_id) THEN
    RAISE EXCEPTION 'FAIL [9f]: approved ramp with NULL slope_pct must NOT create a bypass edge';
  END IF;

  v_res_pending := public.calculate_route_between_buildings('test-routing-fixture', 'TST-A', 'TST-B', 'hareket_kisitli');
  IF (v_res_pending->'summary'->>'total_distance_m')::numeric <> 200.0
     OR (v_res_pending->'summary'->>'ramps_count')::int <> 0 THEN
    RAISE EXCEPTION 'FAIL [9f]: approved ramp with NULL slope_pct must NOT be routed (got dist=%, ramps=%)',
      v_res_pending->'summary'->>'total_distance_m',
      v_res_pending->'summary'->>'ramps_count';
  END IF;

  DELETE FROM public.accessibility_points WHERE id IN (v_ramp_id, v_elev_id);
END $$;

-- =============================================================================
-- Test 10 [T-66]: %20 eşik duyarlılık analizi (recompute_edge_costs ile kod değiştirmeden)
-- =============================================================================
DO $$
DECLARE
  v_cid UUID;
  v_strict_cfg JSONB;
  v_loose_cfg JSONB;
  v_south_edge_count INT;
  v_strict_res JSONB;
  v_loose_res JSONB;
  v_dn_strict JSONB;
  v_dn_loose JSONB;
BEGIN
  SELECT id INTO v_cid FROM public.campuses WHERE slug = 'test-routing-fixture';

  -- Güney yokuşu (%6.5 eğim, toplam 140m). Kıyas için güney kenarını 45m+45m=90m'ye çekip
  -- 0% bazında iniş maliyetini 90*2.0=180 (< 200 kuzey), -20% sıkı eşikte (impassable_min=6.48%) geçilemez yap.
  UPDATE routing.outdoor_edges
  SET length_m = 45.0
  WHERE campus_id = v_cid AND road_name = 'Güney Yokuşu';

  -- Baz TS 9111 (0%): %6.5 <= 8.0% -> iniş (TST-B -> TST-A) güneyi seçer (90 m)
  PERFORM routing.recompute_edge_costs(v_cid);
  v_dn_loose := public.calculate_route_between_buildings('test-routing-fixture', 'TST-B', 'TST-A', 'hareket_kisitli');
  IF (v_dn_loose->'summary'->>'total_distance_m')::numeric <> 90.0 THEN
    RAISE EXCEPTION 'FAIL [10a]: baseline TS 9111 downhill should pick 90m south slope (got %)', v_dn_loose->'summary'->>'total_distance_m';
  END IF;

  -- -20% sıkı eşik: incline impassable_min = 6.48% -> %6.5 eğim geçilemez olur -> rota 200m kuzeye kayar!
  v_strict_cfg := '{
    "profiles": {
      "hareket_kisitli": {
        "width_cm": {"passable_min": 80.0, "difficult_min": 60.8, "impassable_max": 60.72},
        "incline_percent": {"passable_max": 4.0, "difficult_max": 6.4, "impassable_min": 6.48},
        "step_height_cm": {"no_ramp_passable_max": 1.04, "with_ramp_passable_max": 2.4, "impassable_min": 2.48},
        "cost_multipliers": {"passable": 1.0, "unknown": 1.2, "difficult": 2.5, "impassable": -1.0, "min_edge_cost_m": 0.1},
        "slope_direction_multipliers": {"uphill_passable": 1.15, "downhill_passable": 1.0, "uphill_difficult": 3.0, "downhill_difficult": 2.0}
      }
    }
  }'::jsonb;

  v_strict_res := routing.recompute_edge_costs(v_cid, v_strict_cfg, FALSE);
  v_dn_strict := public.calculate_route_between_buildings('test-routing-fixture', 'TST-B', 'TST-A', 'hareket_kisitli');
  IF (v_dn_strict->'summary'->>'total_distance_m')::numeric <> 200.0 THEN
    RAISE EXCEPTION 'FAIL [10b]: -20%% stricter threshold must block 6.5%% slope and reroute to 200m north (got %)',
      v_dn_strict->'summary'->>'total_distance_m';
  END IF;

  -- +20% gevşek eşik: incline passable_max = 6.0%, impassable_min = 9.72% -> 6.5% tekrar açılır (90 m)
  v_loose_cfg := '{
    "profiles": {
      "hareket_kisitli": {
        "width_cm": {"passable_min": 120.0, "difficult_min": 91.2, "impassable_max": 91.08},
        "incline_percent": {"passable_max": 6.0, "difficult_max": 9.6, "impassable_min": 9.72},
        "step_height_cm": {"no_ramp_passable_max": 1.56, "with_ramp_passable_max": 3.6, "impassable_min": 3.72},
        "cost_multipliers": {"passable": 1.0, "unknown": 1.2, "difficult": 2.5, "impassable": -1.0, "min_edge_cost_m": 0.1},
        "slope_direction_multipliers": {"uphill_passable": 1.15, "downhill_passable": 1.0, "uphill_difficult": 3.0, "downhill_difficult": 2.0}
      }
    }
  }'::jsonb;

  v_loose_res := routing.recompute_edge_costs(v_cid, v_loose_cfg, FALSE);
  SELECT COUNT(*) INTO v_south_edge_count
  FROM routing.outdoor_edges
  WHERE campus_id = v_cid AND road_name = 'Güney Yokuşu' AND wheelchair_cost > 0;
  IF v_south_edge_count <> 2 THEN
    RAISE EXCEPTION 'FAIL [10c]: +20%% relaxed threshold must reopen both south edges';
  END IF;

  -- Baz eşiğe geri dön
  PERFORM routing.recompute_edge_costs(v_cid);

  -- 10d [T-66 PR #40 inceleme]: osm_wheelchair='no' ve 'limited' yeniden hesaplamada korunmalı
  DECLARE
    v_n1 BIGINT;
    v_n3 BIGINT;
    v_e_wc_no BIGINT;
    v_e_wc_lim BIGINT;
    v_e_ramp_stairs BIGINT;
    v_c_no DOUBLE PRECISION;
    v_c_lim DOUBLE PRECISION;
    v_c_rs_strict DOUBLE PRECISION;
    v_c_rs_base DOUBLE PRECISION;
  BEGIN
    SELECT source, target INTO v_n1, v_n3
    FROM routing.outdoor_edges
    WHERE campus_id = v_cid AND road_name = 'Kuzey Düz Yol'
    LIMIT 1;

    -- Genişlik/eğim/bordür tamamen rahat ama OSM wheelchair=no -> yeniden hesaplamada -1 kalmalı
    INSERT INTO routing.outdoor_edges (
      campus_id, source, target, geom, length_m,
      is_stairs, has_ramp, osm_wheelchair, slope_pct, width_cm, curb_height_cm,
      highway, road_name, cost, reverse_cost, wheelchair_cost, wheelchair_reverse_cost
    ) VALUES (
      v_cid, v_n1, v_n3,
      extensions.ST_GeomFromText('LINESTRING(39.7010 40.9050, 39.7020 40.9060)', 4326),
      100.0, FALSE, FALSE, 'no', 0.0, 150.0, 0.0,
      'footway', 'OSM Wheelchair No Test', 100.0, 100.0, -1.0, -1.0
    ) RETURNING id INTO v_e_wc_no;

    -- OSM wheelchair=limited -> yeniden hesaplamada difficult (100 * 2.5 = 250) kalmalı
    INSERT INTO routing.outdoor_edges (
      campus_id, source, target, geom, length_m,
      is_stairs, has_ramp, osm_wheelchair, slope_pct, width_cm, curb_height_cm,
      highway, road_name, cost, reverse_cost, wheelchair_cost, wheelchair_reverse_cost
    ) VALUES (
      v_cid, v_n1, v_n3,
      extensions.ST_GeomFromText('LINESTRING(39.7010 40.9050, 39.7020 40.9060)', 4326),
      100.0, FALSE, FALSE, 'limited', 0.0, 150.0, 0.0,
      'footway', 'OSM Wheelchair Limited Test', 100.0, 100.0, 250.0, 250.0
    ) RETURNING id INTO v_e_wc_lim;

    -- 10e: ramp=yes (has_ramp=TRUE) olan merdiven sıkı eşikte kapanıp baz eşikte tekrar açılmalı
    INSERT INTO routing.outdoor_edges (
      campus_id, source, target, geom, length_m,
      is_stairs, has_ramp, osm_wheelchair, slope_pct, width_cm, curb_height_cm,
      highway, road_name, cost, reverse_cost, wheelchair_cost, wheelchair_reverse_cost
    ) VALUES (
      v_cid, v_n1, v_n3,
      extensions.ST_GeomFromText('LINESTRING(39.7010 40.9050, 39.7020 40.9060)', 4326),
      50.0, TRUE, TRUE, NULL, 6.5, 130.0, 0.0,
      'steps', 'Rampalı Merdiven Test', 50.0, 50.0, 150.0, 100.0
    ) RETURNING id INTO v_e_ramp_stairs;

    PERFORM routing.recompute_edge_costs(v_cid);
    SELECT wheelchair_cost INTO v_c_no FROM routing.outdoor_edges WHERE id = v_e_wc_no;
    SELECT wheelchair_cost INTO v_c_lim FROM routing.outdoor_edges WHERE id = v_e_wc_lim;

    IF v_c_no <> -1.0 THEN
      RAISE EXCEPTION 'FAIL [10d]: osm_wheelchair=no edge reopened after recompute_edge_costs (got %)', v_c_no;
    END IF;
    IF v_c_lim <> 250.0 THEN
      RAISE EXCEPTION 'FAIL [10d]: osm_wheelchair=limited edge lost difficult penalty (expected 250, got %)', v_c_lim;
    END IF;

    -- Sıkı -20% eşikte (impassable_min=6.48%) rampalı %6.5 merdiven kapanmalı
    PERFORM routing.recompute_edge_costs(v_cid, v_strict_cfg, FALSE);
    SELECT wheelchair_cost INTO v_c_rs_strict FROM routing.outdoor_edges WHERE id = v_e_ramp_stairs;
    IF v_c_rs_strict <> -1.0 THEN
      RAISE EXCEPTION 'FAIL [10e]: ramped 6.5%% stairs should close under -20%% strict threshold (got %)', v_c_rs_strict;
    END IF;

    -- Baz eşiğe dönülünce has_ramp=TRUE sütunu sayesinde tekrar açılmalı!
    PERFORM routing.recompute_edge_costs(v_cid);
    SELECT wheelchair_cost INTO v_c_rs_base FROM routing.outdoor_edges WHERE id = v_e_ramp_stairs;
    IF v_c_rs_base <= 0 THEN
      RAISE EXCEPTION 'FAIL [10e]: ramped stairs must reopen when baseline threshold is restored (got %)', v_c_rs_base;
    END IF;

    DELETE FROM routing.outdoor_edges WHERE id IN (v_e_wc_no, v_e_wc_lim, v_e_ramp_stairs);
    PERFORM routing.recompute_edge_costs(v_cid);
  END;
END $$;

-- =============================================================================
-- Test 11 [T-67]: calculate_route_to_poi + erişilebilir giriş seçimi + poi_not_found + yetkiler
-- =============================================================================
DO $$
DECLARE
  v_cid UUID;
  v_b_b UUID;
  v_main_ent UUID;
  v_acc_ent UUID;
  v_poi_id UUID;
BEGIN
  SELECT id INTO v_cid FROM public.campuses WHERE slug = 'test-routing-fixture';
  SELECT id INTO v_b_b FROM public.buildings WHERE campus_id = v_cid AND code = 'TST-B';

  DELETE FROM public.building_entrances WHERE building_id = v_b_b;

  INSERT INTO public.building_entrances (building_id, label, location, is_main, is_accessible)
  VALUES (
    v_b_b, 'Ana Giriş (Merdivenli)',
    extensions.ST_SetSRID(extensions.ST_MakePoint(39.7030, 40.9050), 4326),
    TRUE, FALSE
  ) RETURNING id INTO v_main_ent;

  INSERT INTO public.building_entrances (building_id, label, location, is_main, is_accessible)
  VALUES (
    v_b_b, 'Erişilebilir Yan Giriş',
    extensions.ST_SetSRID(extensions.ST_MakePoint(39.7029, 40.9051), 4326),
    FALSE, TRUE
  ) RETURNING id INTO v_acc_ent;

  INSERT INTO public.pois (campus_id, building_id, default_entrance_id, name, category, location)
  VALUES (
    v_cid, v_b_b, v_main_ent, 'Test Kütüphanesi POI', 'library',
    extensions.ST_SetSRID(extensions.ST_MakePoint(39.7030, 40.9050), 4326)
  ) RETURNING id INTO v_poi_id;

  PERFORM set_config('app.test_poi_id', v_poi_id::text, TRUE);

  -- 11f: Binası ve girişi olmayan POI (kapı, durak, otopark gibi)
  INSERT INTO public.pois (campus_id, name, category, location)
  VALUES (
    v_cid, 'Test Durağı POI', 'transit',
    extensions.ST_SetSRID(extensions.ST_MakePoint(39.7030, 40.9050), 4326)
  ) RETURNING id INTO v_poi_id;

  PERFORM set_config('app.test_poi_no_entrance_id', v_poi_id::text, TRUE);
END $$;

SET LOCAL ROLE anon;

DO $$
DECLARE
  v_poi_id UUID := current_setting('app.test_poi_id')::uuid;
  v_hk JSONB;
  v_std JSONB;
  v_last_step JSONB;
  v_detail TEXT;
  v_msg TEXT;
  v_profile TEXT;
  v_res JSONB;
BEGIN
  -- 11a: hareket_kisitli POI'nin varsayılan girişi erişilebilir olmasa bile binanın erişilebilir girişini seçmeli
  v_hk := public.calculate_route_to_poi('test-routing-fixture', 40.9050, 39.7010, v_poi_id, 'hareket_kisitli');
  IF (v_hk->'end'->>'poi_id') <> v_poi_id::text
     OR (v_hk->'end'->>'entrance_label') <> 'Erişilebilir Yan Giriş'
     OR (v_hk->'end'->>'entrance_is_accessible')::boolean IS DISTINCT FROM TRUE THEN
    RAISE EXCEPTION 'FAIL [11a]: hareket_kisitli calculate_route_to_poi must select accessible entrance (got %)', v_hk->'end';
  END IF;

  v_last_step := v_hk->'written_steps'->(jsonb_array_length(v_hk->'written_steps') - 1);
  IF v_last_step->>'instruction_key' <> 'route.step.arrive'
     OR (v_last_step->'instruction_params'->>'entrance_label') <> 'Erişilebilir Yan Giriş'
     OR POSITION('Erişilebilir Yan Giriş' IN v_last_step->>'instruction') = 0 THEN
    RAISE EXCEPTION 'FAIL [11a]: arrive step must announce selected entrance: %', v_last_step;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_hk->'important_points') p
    WHERE p->>'type' = 'entrance' AND p->>'label' = 'Erişilebilir Yan Giriş'
  ) THEN
    RAISE EXCEPTION 'FAIL [11a]: important_points must include destination entrance: %', v_hk->'important_points';
  END IF;

  -- 11b: standart profil POI'nin varsayılan (ana) girişini seçmeli
  v_std := public.calculate_route_to_poi('test-routing-fixture', 40.9050, 39.7010, v_poi_id, 'standart');
  IF (v_std->'end'->>'entrance_label') <> 'Ana Giriş (Merdivenli)' THEN
    RAISE EXCEPTION 'FAIL [11b]: standart calculate_route_to_poi should use default entrance (got %)', v_std->'end';
  END IF;

  -- 11c: Bilinmeyen POI UUID -> P0002 / route.error.poi_not_found
  BEGIN
    PERFORM public.calculate_route_to_poi(
      'test-routing-fixture', 40.9050, 39.7010,
      '00000000-0000-0000-0000-000000000099'::uuid, 'hareket_kisitli'
    );
    RAISE EXCEPTION 'FAIL [11c]: Expected poi_not_found to fail';
  EXCEPTION WHEN SQLSTATE 'P0002' THEN
    GET STACKED DIAGNOSTICS v_detail = PG_EXCEPTION_DETAIL;
    IF v_detail IS DISTINCT FROM 'route.error.poi_not_found' THEN
      RAISE EXCEPTION 'FAIL [11c]: Expected DETAIL route.error.poi_not_found, got "%"', v_detail;
    END IF;
  END;

  -- 11e [T-107]: calculate_route_to_poi kampüs dışı hata mesajı da kullanıcı koordinatı içermemeli
  BEGIN
    PERFORM public.calculate_route_to_poi(
      'test-routing-fixture', 41.05, 39.60, v_poi_id, 'hareket_kisitli'
    );
    RAISE EXCEPTION 'FAIL [11e]: Expected out_of_campus on calculate_route_to_poi to fail';
  EXCEPTION WHEN SQLSTATE '22023' THEN
    GET STACKED DIAGNOSTICS v_detail = PG_EXCEPTION_DETAIL, v_msg = MESSAGE_TEXT;
    IF v_detail IS DISTINCT FROM 'route.error.out_of_campus' THEN
      RAISE EXCEPTION 'FAIL [11e]: Expected DETAIL route.error.out_of_campus, got "%"', v_detail;
    END IF;
    IF POSITION('41.05' IN v_msg) > 0 OR POSITION('39.6' IN v_msg) > 0 THEN
      RAISE EXCEPTION 'FAIL [11e]: calculate_route_to_poi out_of_campus must NOT leak coordinates: "%"', v_msg;
    END IF;
  END;

  -- 11f: Binası ve girişi olmayan POI'ye rota iki profilde de POI konumuna gitmeli
  FOREACH v_profile IN ARRAY ARRAY['hareket_kisitli', 'standart'] LOOP
    v_res := public.calculate_route_to_poi(
      'test-routing-fixture', 40.9050, 39.7010,
      current_setting('app.test_poi_no_entrance_id')::uuid, v_profile
    );
    IF (v_res->'summary'->>'total_distance_m')::numeric <= 0
       OR (v_res->'end'->>'entrance_id') IS NOT NULL
       OR (v_res->'end'->>'latitude')::numeric <> 40.9050
       OR (v_res->'end'->>'longitude')::numeric <> 39.7030 THEN
      RAISE EXCEPTION 'FAIL [11f]: % route to POI without entrance must end at POI location (got %)', v_profile, v_res->'end';
    END IF;
    v_last_step := v_res->'written_steps'->(jsonb_array_length(v_res->'written_steps') - 1);
    IF v_last_step->>'instruction_key' IS DISTINCT FROM 'route.step.arrive'
       OR COALESCE(v_last_step->>'instruction', '') = '' THEN
      RAISE EXCEPTION 'FAIL [11f]: arrive step must have text without entrance: %', v_last_step;
    END IF;
  END LOOP;
END $$;

RESET ROLE;

-- 11d: İç rotalama fonksiyonları anon/authenticated tarafından doğrudan çağrılamamalı
DO $$
BEGIN
  IF has_function_privilege('anon', 'routing.recompute_edge_costs(uuid,jsonb,boolean)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'routing.recompute_edge_costs(uuid,jsonb,boolean)', 'EXECUTE')
     OR has_function_privilege('anon', 'routing.sync_approved_accessibility_points(uuid,jsonb)', 'EXECUTE')
     OR has_function_privilege('anon', 'routing._trg_sync_accessibility_point_to_graph()', 'EXECUTE') THEN
    RAISE EXCEPTION 'FAIL [11d]: internal routing functions must NOT be executable by anon/authenticated';
  END IF;
END $$;

-- =============================================================================
-- Test 12 [T-68]: 10 deterministik senaryo toplu değişmez kontrolü (CI garantisi)
-- =============================================================================
SET LOCAL ROLE anon;

DO $$
DECLARE
  v_pairs DOUBLE PRECISION[][] := ARRAY[
    ARRAY[40.9050, 39.7010, 40.9050, 39.7030], -- 1: N1 -> N2 (merdiven baypas)
    ARRAY[40.9050, 39.7030, 40.9050, 39.7010], -- 2: N2 -> N1 (ters yön eğim)
    ARRAY[40.9050, 39.7010, 40.9060, 39.7020], -- 3: N1 -> N3
    ARRAY[40.9060, 39.7020, 40.9050, 39.7030], -- 4: N3 -> N2
    ARRAY[40.9050, 39.7010, 40.9050, 39.7042], -- 5: N1 -> N6 (kuzey + footway)
    ARRAY[40.9050, 39.7010, 40.9050, 39.7054], -- 6: N1 -> N7 (footway + residential)
    ARRAY[40.9050, 39.7010, 40.9050, 39.7066], -- 7: N1 -> N8 (tek yönlü kenar dahil)
    ARRAY[40.9050, 39.7054, 40.9050, 39.7010], -- 8: N7 -> N1 (uzun ters yön)
    ARRAY[40.9055, 39.7015, 40.9050, 39.7054], -- 9: mid-edge -> N7
    ARRAY[40.9050, 39.7042, 40.9060, 39.7020]  -- 10: N6 -> N3
  ];
  v_i INT;
  v_res JSONB;
  v_last JSONB;
BEGIN
  FOR v_i IN 1..array_length(v_pairs, 1) LOOP
    v_res := public.calculate_route(
      'test-routing-fixture',
      v_pairs[v_i][1], v_pairs[v_i][2],
      v_pairs[v_i][3], v_pairs[v_i][4],
      'hareket_kisitli'
    );
    IF (v_res->'summary'->>'total_distance_m')::numeric <= 0 THEN
      RAISE EXCEPTION 'FAIL [12.%]: distance must be > 0', v_i;
    END IF;
    IF (v_res->'summary'->>'steps_segments_count')::int <> 0 THEN
      RAISE EXCEPTION 'FAIL [12.%]: hareket_kisitli route used stairs', v_i;
    END IF;
    IF (v_res->'summary'->>'max_slope_pct') IS NOT NULL
       AND (v_res->'summary'->>'max_slope_pct')::numeric >= 8.1 THEN
      RAISE EXCEPTION 'FAIL [12.%]: max_slope_pct exceeded TS 9111 limit (%)', v_i, v_res->'summary'->>'max_slope_pct';
    END IF;
    IF jsonb_array_length(v_res->'polyline') < 2 THEN
      RAISE EXCEPTION 'FAIL [12.%]: polyline must contain >= 2 points', v_i;
    END IF;
    v_last := v_res->'written_steps'->(jsonb_array_length(v_res->'written_steps') - 1);
    IF v_last->>'instruction_key' <> 'route.step.arrive' THEN
      RAISE EXCEPTION 'FAIL [12.%]: last step must be route.step.arrive', v_i;
    END IF;
  END LOOP;
END $$;

ROLLBACK;
