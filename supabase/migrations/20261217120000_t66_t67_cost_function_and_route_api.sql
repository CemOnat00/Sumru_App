-- T-66, T-67 & T-107: Profil Parametreli Maliyet Fonksiyonu, Onaylı Rampa Entegrasyonu,
--                     POI Hedefli Rota RPC'si ve Zenginleştirilmiş Yazılı Adım Listesi
--
-- Kapsam:
--   [T-66]
--   1. `routing._compute_profile_edge_costs`: Ayar dosyasından (`thresholds_config`) okunan
--      profil eşikleriyle merdiven, asimetrik eğim yönü, genişlik ve yüksek bordür maliyetlerini
--      veritabanı içinde tek kaynaktan hesaplar (duyarlılık analizi dahil).
--   2. `routing.sync_approved_accessibility_points`: `public.accessibility_points` içindeki
--      yalnızca `status = 'approved'` ve `type = 'ramp'` noktalarını dış yol ağına doğrulanmış
--      geçiş kenarı olarak ekler; reddedilen, bekleyen ve bina içi asansör (`type = 'elevator'`)
--      kayıtlarını dış merdiven baypası olarak kullanmaz (`T-107`).
--   3. `routing.recompute_edge_costs`: Tüm kenar maliyetlerini, onaylı rampa geçişlerini
--      ve `wheelchair_component_id` bileşenlerini tek çağrıda günceller (isteğe bağlı geçici
--      eşik override'ı ile %20 duyarlılık analizini kod değiştirmeden destekler).
--   4. `trg_accessibility_points_sync_routing`: Moderatör bir rampayı onayladığında veya
--      kaldırdığında rota grafını otomatik senkronize eder.
--   [T-67 & T-107]
--   5. `public.calculate_route` ve `public.calculate_route_to_poi`: `route.error.out_of_campus`
--      hata mesajına kullanıcı koordinatlarını yazmaz (gizlilik, `T-107`); `calculate_route_to_poi`
--      başlangıç koordinatından `public.pois` hedefine profile göre erişilebilir giriş seçer.
--   6. Zenginleştirilmiş adım listesi: rampa (`route.step.ramp`), asansör (`route.step.elevator`)
--      ve bina girişi bilgilerini sesle okunabilir (kısaltmasız) Türkçe yedek metin + i18n
--      anahtarlarıyla ve `important_points` özetiyle döner.

-- =============================================================================
-- 1. Yol türü Türkçe etiketleri (rampa ve asansör dahil)
-- =============================================================================
CREATE OR REPLACE FUNCTION routing._highway_label_tr(p_hw TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT CASE COALESCE(LOWER(p_hw), 'footway')
    WHEN 'ramp'          THEN 'erişilebilir rampa'
    WHEN 'elevator'      THEN 'asansör'
    WHEN 'footway'       THEN 'yaya yolu'
    WHEN 'pedestrian'    THEN 'yaya alanı'
    WHEN 'path'          THEN 'patika'
    WHEN 'steps'         THEN 'merdiven'
    WHEN 'service'       THEN 'kampüs içi yol'
    WHEN 'residential'   THEN 'kampüs içi araç yolu'
    WHEN 'living_street' THEN 'yaya öncelikli yol'
    WHEN 'unclassified'  THEN 'bağlantı yolu'
    WHEN 'tertiary'      THEN 'ana bağlantı yolu'
    WHEN 'track'         THEN 'toprak veya servis yolu'
    WHEN 'cycleway'      THEN 'bisiklet ve yaya yolu'
    ELSE 'yol'
  END;
$$;

-- =============================================================================
-- 2. [T-66] Profil Parametreli Kenar Maliyet Fonksiyonu (TS 9111 + Asimetrik Eğim)
-- =============================================================================
CREATE OR REPLACE FUNCTION routing._compute_profile_edge_costs(
  p_length_m DOUBLE PRECISION,
  p_is_stairs BOOLEAN,
  p_slope_pct DOUBLE PRECISION,
  p_width_cm DOUBLE PRECISION,
  p_curb_height_cm DOUBLE PRECISION,
  p_highway TEXT,
  p_has_ramp BOOLEAN,
  p_profile TEXT,
  p_profile_cfg JSONB,
  OUT fwd_cost DOUBLE PRECISION,
  OUT rev_cost DOUBLE PRECISION,
  OUT cost_status TEXT
)
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  v_cfg JSONB := COALESCE(p_profile_cfg, '{}'::jsonb);
  v_min_cost DOUBLE PRECISION := COALESCE((v_cfg->'cost_multipliers'->>'min_edge_cost_m')::double precision, 0.1);
  v_eff_len DOUBLE PRECISION := GREATEST(COALESCE(p_length_m, 0.0), v_min_cost);

  v_w_pass DOUBLE PRECISION;
  v_w_imp  DOUBLE PRECISION;
  v_s_pass DOUBLE PRECISION;
  v_s_imp  DOUBLE PRECISION;
  v_c_noramp DOUBLE PRECISION;
  v_c_ramp   DOUBLE PRECISION;
  v_c_imp    DOUBLE PRECISION;

  v_m_pass DOUBLE PRECISION;
  v_m_unk  DOUBLE PRECISION;
  v_m_diff DOUBLE PRECISION;
  v_m_imp  DOUBLE PRECISION;

  v_up_pass   DOUBLE PRECISION;
  v_dn_pass   DOUBLE PRECISION;
  v_up_diff   DOUBLE PRECISION;
  v_dn_diff   DOUBLE PRECISION;

  v_abs_slope DOUBLE PRECISION;
  v_curb_imp  BOOLEAN;
  v_curb_diff BOOLEAN;
  v_width_diff BOOLEAN;
  v_has_ramp  BOOLEAN := COALESCE(p_has_ramp, FALSE) OR LOWER(COALESCE(p_highway, '')) IN ('ramp', 'elevator');
  v_base_mult DOUBLE PRECISION;
  v_fwd_mult  DOUBLE PRECISION;
  v_rev_mult  DOUBLE PRECISION;
  v_is_diff_slope BOOLEAN;
  v_up_mult   DOUBLE PRECISION;
  v_dn_mult   DOUBLE PRECISION;
BEGIN
  -- Standart profil: mesafe bazlı maliyet (merdiven ve eğim cezası yok)
  IF p_profile = 'standart' THEN
    fwd_cost := v_eff_len;
    rev_cost := v_eff_len;
    cost_status := 'passable';
    RETURN;
  END IF;

  -- hareket_kisitli profili eşiklerini profil JSONB'sinden oku (varsayılan TS 9111)
  v_w_pass   := COALESCE((v_cfg->'width_cm'->>'passable_min')::double precision, 100.0);
  v_w_imp    := COALESCE((v_cfg->'width_cm'->>'impassable_max')::double precision, 75.9);
  v_s_pass   := COALESCE((v_cfg->'incline_percent'->>'passable_max')::double precision, 5.0);
  v_s_imp    := COALESCE((v_cfg->'incline_percent'->>'impassable_min')::double precision, 8.1);
  v_c_noramp := COALESCE((v_cfg->'step_height_cm'->>'no_ramp_passable_max')::double precision, 1.3);
  v_c_ramp   := COALESCE((v_cfg->'step_height_cm'->>'with_ramp_passable_max')::double precision, 3.0);
  v_c_imp    := COALESCE((v_cfg->'step_height_cm'->>'impassable_min')::double precision, 3.1);

  v_m_pass := COALESCE((v_cfg->'cost_multipliers'->>'passable')::double precision, 1.0);
  v_m_unk  := COALESCE((v_cfg->'cost_multipliers'->>'unknown')::double precision, 1.2);
  v_m_diff := COALESCE((v_cfg->'cost_multipliers'->>'difficult')::double precision, 2.5);
  v_m_imp  := COALESCE((v_cfg->'cost_multipliers'->>'impassable')::double precision, -1.0);

  v_up_pass := COALESCE((v_cfg->'slope_direction_multipliers'->>'uphill_passable')::double precision, 1.15);
  v_dn_pass := COALESCE((v_cfg->'slope_direction_multipliers'->>'downhill_passable')::double precision, 1.0);
  v_up_diff := COALESCE((v_cfg->'slope_direction_multipliers'->>'uphill_difficult')::double precision, 3.0);
  v_dn_diff := COALESCE((v_cfg->'slope_direction_multipliers'->>'downhill_difficult')::double precision, 2.0);

  v_abs_slope := CASE WHEN p_slope_pct IS NOT NULL THEN ABS(p_slope_pct) ELSE NULL END;

  v_curb_imp := (
    p_curb_height_cm IS NOT NULL
    AND p_curb_height_cm >= v_c_imp
    AND NOT v_has_ramp
  );
  v_curb_diff := (
    p_curb_height_cm IS NOT NULL
    AND NOT v_curb_imp
    AND p_curb_height_cm > v_c_noramp
    AND (NOT v_has_ramp OR p_curb_height_cm > v_c_ramp)
  );
  v_width_diff := (p_width_cm IS NOT NULL AND p_width_cm < v_w_pass);

  IF COALESCE(p_is_stairs, FALSE) AND NOT v_has_ramp THEN
    cost_status := 'impassable';
  ELSIF p_width_cm IS NOT NULL AND p_width_cm <= v_w_imp THEN
    cost_status := 'impassable';
  ELSIF v_abs_slope IS NOT NULL AND v_abs_slope >= v_s_imp THEN
    cost_status := 'impassable';
  ELSIF v_curb_imp THEN
    cost_status := 'impassable';
  ELSIF v_width_diff OR (v_abs_slope IS NOT NULL AND v_abs_slope > v_s_pass) OR v_curb_diff THEN
    cost_status := 'difficult';
  ELSIF p_width_cm IS NOT NULL OR p_slope_pct IS NOT NULL OR p_curb_height_cm IS NOT NULL OR v_has_ramp THEN
    cost_status := 'passable';
  ELSE
    cost_status := 'unknown';
  END IF;

  IF cost_status = 'impassable' THEN
    fwd_cost := v_m_imp;
    rev_cost := v_m_imp;
    RETURN;
  END IF;

  v_base_mult := CASE cost_status
    WHEN 'passable'  THEN v_m_pass
    WHEN 'difficult' THEN v_m_diff
    ELSE v_m_unk
  END;
  v_fwd_mult := v_base_mult;
  v_rev_mult := v_base_mult;

  IF p_slope_pct IS NOT NULL AND p_slope_pct <> 0.0 THEN
    v_is_diff_slope := v_abs_slope > v_s_pass;
    v_up_mult := CASE WHEN v_is_diff_slope THEN v_up_diff ELSE v_up_pass END;
    v_dn_mult := CASE WHEN v_is_diff_slope THEN v_dn_diff ELSE v_dn_pass END;

    IF p_slope_pct > 0.0 THEN
      -- source -> target yokuş yukarı; target -> source yokuş aşağı
      v_fwd_mult := CASE WHEN NOT v_is_diff_slope THEN GREATEST(v_base_mult, v_up_mult) ELSE v_up_mult END;
      v_rev_mult := CASE
        WHEN cost_status = 'difficult' AND NOT v_curb_diff AND NOT v_width_diff THEN v_dn_mult
        ELSE GREATEST(v_base_mult, v_dn_mult)
      END;
    ELSE
      -- source -> target yokuş aşağı; target -> source yokuş yukarı
      v_fwd_mult := CASE
        WHEN cost_status = 'difficult' AND NOT v_curb_diff AND NOT v_width_diff THEN v_dn_mult
        ELSE GREATEST(v_base_mult, v_dn_mult)
      END;
      v_rev_mult := CASE WHEN NOT v_is_diff_slope THEN GREATEST(v_base_mult, v_up_mult) ELSE v_up_mult END;
    END IF;
  END IF;

  fwd_cost := v_eff_len * v_fwd_mult;
  rev_cost := v_eff_len * v_rev_mult;
END;
$$;

-- =============================================================================
-- 3. [T-66] Onaylı Rampa ve Asansör Noktalarını Grafa Geçiş Olarak Ekleme
-- =============================================================================
CREATE OR REPLACE FUNCTION routing.sync_approved_accessibility_points(
  p_campus_id UUID,
  p_profile_cfg JSONB DEFAULT NULL
)
RETURNS INTEGER
LANGUAGE plpgsql
SET search_path = routing, public, extensions, pg_temp
AS $$
DECLARE
  v_cfg JSONB;
  v_attach_radius_m DOUBLE PRECISION;
  v_ap RECORD;
  v_blocked RECORD;
  v_bridge RECORD;
  v_geom extensions.geometry;
  v_len_m DOUBLE PRECISION;
  v_hw TEXT;
  v_slope DOUBLE PRECISION;
  v_wc_fwd DOUBLE PRECISION;
  v_wc_rev DOUBLE PRECISION;
  v_status TEXT;
  v_inserted INTEGER := 0;
BEGIN
  IF p_profile_cfg IS NOT NULL THEN
    v_cfg := p_profile_cfg;
  ELSE
    SELECT COALESCE(
      m.thresholds_config->'profiles'->'hareket_kisitli',
      jsonb_build_object(
        'width_cm', m.thresholds_config->'routing_thresholds'->'width_cm',
        'incline_percent', m.thresholds_config->'routing_thresholds'->'incline_percent',
        'step_height_cm', m.thresholds_config->'routing_thresholds'->'step_height_cm',
        'cost_multipliers', m.thresholds_config->'cost_multipliers',
        'slope_direction_multipliers', m.thresholds_config->'slope_direction_multipliers'
      )
    )
    INTO v_cfg
    FROM routing.campus_graph_meta m
    WHERE m.campus_id = p_campus_id;
  END IF;

  v_attach_radius_m := COALESCE((v_cfg->>'approved_point_attach_radius_m')::double precision, 20.0);

  -- Önceki sentetik rampa geçiş kenarlarını temizle (ham OSM kenarlarına dokunmaz)
  DELETE FROM routing.outdoor_edges
  WHERE campus_id = p_campus_id
    AND accessibility_point_id IS NOT NULL;

  -- T-107: Yalnızca onaylı dış mekân rampaları (`type = 'ramp'`) dış yol ağına geçiş olarak eklenir.
  -- Bina içi asansörler (`type = 'elevator'`) dışarıdaki merdivenleri geçilebilir yapmamalıdır.
  FOR v_ap IN
    SELECT id, type, location, description, slope_pct::double precision AS slope_pct, width_cm::double precision AS width_cm
    FROM public.accessibility_points
    WHERE campus_id = p_campus_id
      AND status = 'approved'
      AND type = 'ramp'
    ORDER BY created_at, id
  LOOP
    v_hw := 'ramp';
    v_slope := v_ap.slope_pct;

    -- 1. Öncelik: Yarıçap içindeki en yakın engelliye kapalı (merdiven / yüksek bordür / dar) kenarı baypas et
    SELECT
      e.id, e.source, e.target, e.geom, e.length_m::double precision AS length_m, e.road_name
    INTO v_blocked
    FROM routing.outdoor_edges e
    WHERE e.campus_id = p_campus_id
      AND e.accessibility_point_id IS NULL
      AND (e.is_stairs = TRUE OR e.wheelchair_cost <= 0 OR e.wheelchair_reverse_cost <= 0)
      AND extensions.ST_DWithin(e.geom::extensions.geography, v_ap.location::extensions.geography, v_attach_radius_m)
    ORDER BY extensions.ST_Distance(e.geom::extensions.geography, v_ap.location::extensions.geography) ASC
    LIMIT 1;

    IF v_blocked.id IS NOT NULL THEN
      v_geom := extensions.ST_SetSRID(
        extensions.ST_MakeLine(ARRAY[
          extensions.ST_StartPoint(v_blocked.geom),
          v_ap.location,
          extensions.ST_EndPoint(v_blocked.geom)
        ]),
        4326
      );
      v_len_m := ROUND(GREATEST(
        extensions.ST_Length(v_geom::extensions.geography),
        v_blocked.length_m,
        1.0
      )::numeric, 2)::double precision;

      SELECT c.fwd_cost, c.rev_cost, c.cost_status
      INTO v_wc_fwd, v_wc_rev, v_status
      FROM routing._compute_profile_edge_costs(
        v_len_m, FALSE, v_slope, v_ap.width_cm, 0.0, v_hw, TRUE, 'hareket_kisitli', v_cfg
      ) c;

      INSERT INTO routing.outdoor_edges (
        campus_id, source, target, geom, length_m,
        is_stairs, slope_pct, width_cm, curb_height_cm,
        source_type, confidence_level, accessibility_point_id,
        road_name, highway,
        cost, reverse_cost, wheelchair_cost, wheelchair_reverse_cost
      ) VALUES (
        p_campus_id,
        v_blocked.source,
        v_blocked.target,
        v_geom,
        v_len_m,
        FALSE,
        v_slope,
        v_ap.width_cm,
        0.0,
        'verified',
        'high',
        v_ap.id,
        COALESCE(NULLIF(btrim(v_ap.description), ''), v_blocked.road_name),
        v_hw,
        v_len_m + 0.01,
        v_len_m + 0.01,
        v_wc_fwd,
        v_wc_rev
      );
      v_inserted := v_inserted + 1;
      CONTINUE;
    END IF;

    -- 2. Yedek: Engelliye kapalı doğrudan kenar yoksa, yarıçap içinde iki kopuk düğümü köprüle
    SELECT
      n1.id AS src_id, n1.geom AS src_geom,
      n2.id AS tgt_id, n2.geom AS tgt_geom
    INTO v_bridge
    FROM routing.outdoor_nodes n1
    JOIN routing.outdoor_nodes n2
      ON n2.campus_id = p_campus_id
     AND n2.id > n1.id
     AND (
       n1.wheelchair_component_id IS DISTINCT FROM n2.wheelchair_component_id
       OR n1.wheelchair_component_id IS NULL
       OR n2.wheelchair_component_id IS NULL
     )
    WHERE n1.campus_id = p_campus_id
      AND extensions.ST_DWithin(n1.geom::extensions.geography, v_ap.location::extensions.geography, v_attach_radius_m)
      AND extensions.ST_DWithin(n2.geom::extensions.geography, v_ap.location::extensions.geography, v_attach_radius_m)
    ORDER BY
      extensions.ST_Distance(n1.geom::extensions.geography, v_ap.location::extensions.geography)
      + extensions.ST_Distance(n2.geom::extensions.geography, v_ap.location::extensions.geography) ASC
    LIMIT 1;

    IF v_bridge.src_id IS NOT NULL THEN
      v_geom := extensions.ST_SetSRID(
        extensions.ST_MakeLine(ARRAY[v_bridge.src_geom, v_ap.location, v_bridge.tgt_geom]),
        4326
      );
      v_len_m := ROUND(GREATEST(extensions.ST_Length(v_geom::extensions.geography), 1.0)::numeric, 2)::double precision;

      SELECT c.fwd_cost, c.rev_cost, c.cost_status
      INTO v_wc_fwd, v_wc_rev, v_status
      FROM routing._compute_profile_edge_costs(
        v_len_m, FALSE, v_slope, v_ap.width_cm, 0.0, v_hw, TRUE, 'hareket_kisitli', v_cfg
      ) c;

      INSERT INTO routing.outdoor_edges (
        campus_id, source, target, geom, length_m,
        is_stairs, slope_pct, width_cm, curb_height_cm,
        source_type, confidence_level, accessibility_point_id,
        road_name, highway,
        cost, reverse_cost, wheelchair_cost, wheelchair_reverse_cost
      ) VALUES (
        p_campus_id,
        v_bridge.src_id,
        v_bridge.tgt_id,
        v_geom,
        v_len_m,
        FALSE,
        v_slope,
        v_ap.width_cm,
        0.0,
        'verified',
        'high',
        v_ap.id,
        NULLIF(btrim(v_ap.description), ''),
        v_hw,
        v_len_m + 0.01,
        v_len_m + 0.01,
        v_wc_fwd,
        v_wc_rev
      );
      v_inserted := v_inserted + 1;
    END IF;
  END LOOP;

  RETURN v_inserted;
END;
$$;

-- =============================================================================
-- 4. [T-66] Tüm Kampüs Kenar Maliyetlerini + Onaylı Rampaları + Bileşenleri Yeniden Hesapla
-- =============================================================================
CREATE OR REPLACE FUNCTION routing.recompute_edge_costs(
  p_campus_id UUID,
  p_thresholds_override JSONB DEFAULT NULL,
  p_persist_config BOOLEAN DEFAULT FALSE
)
RETURNS JSONB
LANGUAGE plpgsql
SET search_path = routing, public, extensions, pg_temp
AS $$
DECLARE
  v_cfg JSONB;
  v_hk_cfg JSONB;
  v_edges_updated INTEGER := 0;
  v_passages INTEGER := 0;
  v_wc_passable INTEGER := 0;
  v_main_wc BIGINT;
  v_main_wc_nodes BIGINT := 0;
  v_edge_sql TEXT;
BEGIN
  SELECT COALESCE(p_thresholds_override, m.thresholds_config, '{}'::jsonb)
  INTO v_cfg
  FROM routing.campus_graph_meta m
  WHERE m.campus_id = p_campus_id;

  IF v_cfg IS NULL THEN
    RAISE EXCEPTION 'Kampüs graf metaverisi bulunamadı: %', p_campus_id
      USING ERRCODE = '22023',
            DETAIL = 'route.error.campus_not_found';
  END IF;

  -- Profil bazlı veya geriye dönük üst düzey eşik yapısını çözümle
  IF v_cfg ? 'profiles' AND (v_cfg->'profiles') ? 'hareket_kisitli' THEN
    v_hk_cfg := v_cfg->'profiles'->'hareket_kisitli';
  ELSE
    v_hk_cfg := jsonb_build_object(
      'width_cm', COALESCE(v_cfg->'routing_thresholds'->'width_cm', '{}'::jsonb),
      'incline_percent', COALESCE(v_cfg->'routing_thresholds'->'incline_percent', '{}'::jsonb),
      'step_height_cm', COALESCE(v_cfg->'routing_thresholds'->'step_height_cm', '{}'::jsonb),
      'cost_multipliers', COALESCE(v_cfg->'cost_multipliers', '{}'::jsonb),
      'slope_direction_multipliers', COALESCE(v_cfg->'slope_direction_multipliers', '{}'::jsonb),
      'approved_point_attach_radius_m', COALESCE(v_cfg->'approved_point_attach_radius_m', '20.0'::jsonb)
    );
  END IF;

  -- Ham/OSM kenar maliyetlerini güncel profil eşiklerine göre yeniden hesapla.
  -- Açıkça OSM wheelchair=no ile kapatılmış (hiçbir sayısal özelliği olmayan ve -1 olan) kenarları koru.
  WITH computed AS (
    SELECT
      e2.id,
      c.fwd_cost,
      c.rev_cost
    FROM routing.outdoor_edges e2
    CROSS JOIN LATERAL routing._compute_profile_edge_costs(
      e2.length_m::double precision,
      e2.is_stairs,
      e2.slope_pct::double precision,
      e2.width_cm::double precision,
      e2.curb_height_cm::double precision,
      e2.highway,
      (e2.is_stairs = TRUE AND (e2.wheelchair_cost > 0 OR e2.wheelchair_reverse_cost > 0)),
      'hareket_kisitli',
      v_hk_cfg
    ) c
    WHERE e2.campus_id = p_campus_id
      AND e2.accessibility_point_id IS NULL
      AND NOT (
        e2.is_stairs = FALSE
        AND e2.slope_pct IS NULL
        AND e2.width_cm IS NULL
        AND e2.curb_height_cm IS NULL
        AND e2.wheelchair_cost < 0
        AND e2.wheelchair_reverse_cost < 0
      )
  )
  UPDATE routing.outdoor_edges e
  SET
    wheelchair_cost = computed.fwd_cost,
    wheelchair_reverse_cost = computed.rev_cost
  FROM computed
  WHERE e.id = computed.id;
  GET DIAGNOSTICS v_edges_updated = ROW_COUNT;

  -- Onaylı rampa ve asansörleri geçiş kenarı olarak senkronize et
  v_passages := routing.sync_approved_accessibility_points(p_campus_id, v_hk_cfg);

  -- Tekerlekli sandalye bağlı bileşenlerini güncelle (çift yönlü veya tek yönlü erişilebilir kenarlar)
  UPDATE routing.outdoor_nodes
  SET wheelchair_component_id = NULL
  WHERE campus_id = p_campus_id;

  SELECT COUNT(*) INTO v_wc_passable
  FROM routing.outdoor_edges
  WHERE campus_id = p_campus_id
    AND (wheelchair_cost > 0 OR wheelchair_reverse_cost > 0);

  IF v_wc_passable > 0 THEN
    v_edge_sql := format(
      'SELECT id, source, target, '
      'CASE WHEN wheelchair_cost > 0 THEN wheelchair_cost ELSE wheelchair_reverse_cost END AS cost, '
      'CASE WHEN wheelchair_reverse_cost > 0 THEN wheelchair_reverse_cost ELSE wheelchair_cost END AS reverse_cost '
      'FROM routing.outdoor_edges '
      'WHERE campus_id = %L AND (wheelchair_cost > 0 OR wheelchair_reverse_cost > 0)',
      p_campus_id
    );

    WITH wcc AS (
      SELECT node, component
      FROM extensions.pgr_connectedComponents(v_edge_sql)
    )
    UPDATE routing.outdoor_nodes n
    SET wheelchair_component_id = wcc.component
    FROM wcc
    WHERE n.id = wcc.node
      AND n.campus_id = p_campus_id;

    SELECT wheelchair_component_id, COUNT(*)
    INTO v_main_wc, v_main_wc_nodes
    FROM routing.outdoor_nodes
    WHERE campus_id = p_campus_id
      AND wheelchair_component_id IS NOT NULL
    GROUP BY 1
    ORDER BY 2 DESC
    LIMIT 1;
  END IF;

  UPDATE routing.campus_graph_meta
  SET
    main_wheelchair_component_id = v_main_wc,
    thresholds_config = CASE WHEN p_persist_config AND p_thresholds_override IS NOT NULL THEN p_thresholds_override ELSE thresholds_config END,
    updated_at = NOW()
  WHERE campus_id = p_campus_id;

  RETURN jsonb_build_object(
    'campus_id', p_campus_id,
    'edges_updated', v_edges_updated,
    'approved_passages_created', v_passages,
    'wheelchair_passable_edges', v_wc_passable,
    'main_wheelchair_component_id', v_main_wc,
    'main_wheelchair_nodes', v_main_wc_nodes
  );
END;
$$;

-- =============================================================================
-- 5. [T-66] public.accessibility_points -> Rota Grafı Otomatik Senkronizasyon Tetikleyicisi
-- =============================================================================
CREATE OR REPLACE FUNCTION routing._trg_sync_accessibility_point_to_graph()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = routing, public, extensions, pg_temp
AS $$
DECLARE
  v_campus_id UUID;
  v_relevant BOOLEAN := FALSE;
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_relevant := (NEW.status = 'approved' AND NEW.type = 'ramp');
    v_campus_id := NEW.campus_id;
  ELSIF TG_OP = 'DELETE' THEN
    v_relevant := (OLD.status = 'approved' AND OLD.type = 'ramp');
    v_campus_id := OLD.campus_id;
  ELSIF TG_OP = 'UPDATE' THEN
    v_relevant := (
      (NEW.status = 'approved' AND NEW.type = 'ramp')
      OR (OLD.status = 'approved' AND OLD.type = 'ramp')
    );
    v_campus_id := COALESCE(NEW.campus_id, OLD.campus_id);
  END IF;

  IF NOT v_relevant OR v_campus_id IS NULL THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  -- Yalnızca kampüs rota grafı yüklüyse senkronize et (RLS testlerini ve boş kampüsleri etkilemez)
  IF EXISTS (SELECT 1 FROM routing.campus_graph_meta WHERE campus_id = v_campus_id)
     AND EXISTS (SELECT 1 FROM routing.outdoor_edges WHERE campus_id = v_campus_id) THEN
    PERFORM routing.recompute_edge_costs(v_campus_id);
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_accessibility_points_sync_routing ON public.accessibility_points;
CREATE TRIGGER trg_accessibility_points_sync_routing
  AFTER INSERT OR UPDATE OR DELETE ON public.accessibility_points
  FOR EACH ROW
  EXECUTE FUNCTION routing._trg_sync_accessibility_point_to_graph();

-- =============================================================================
-- 6. [T-67] Zenginleştirilmiş Rota Hesaplama ve Yazılı Adım Üretici
--    (Rampa, Asansör, Bina Girişi, Sesle Okunabilir Metin, important_points)
-- =============================================================================
CREATE OR REPLACE FUNCTION routing._compute_route_from_edges(
  p_campus_id UUID,
  p_campus_slug TEXT,
  p_start_edge_id BIGINT,
  p_start_frac DOUBLE PRECISION,
  p_end_edge_id BIGINT,
  p_end_frac DOUBLE PRECISION,
  p_start_meta JSONB,
  p_end_meta JSONB,
  p_profile TEXT,
  p_speed_m_per_min DOUBLE PRECISION,
  p_same_tol_m DOUBLE PRECISION
)
RETURNS JSONB
LANGUAGE plpgsql
SET search_path = routing, public, extensions, pg_temp
AS $$
DECLARE
  v_se RECORD;
  v_ee RECORD;
  v_edge_sql TEXT;
  v_s_fwd DOUBLE PRECISION;
  v_s_rev DOUBLE PRECISION;
  v_e_fwd DOUBLE PRECISION;
  v_e_rev DOUBLE PRECISION;
  v_direct_cost DOUBLE PRECISION;

  v_rec RECORD;
  v_pt RECORD;
  v_raw_geom extensions.geometry;
  v_oriented extensions.geometry;
  v_seg_len DOUBLE PRECISION;
  v_seg_road_name TEXT;
  v_seg_highway TEXT;
  v_seg_is_stairs BOOLEAN;
  v_seg_slope_pct DOUBLE PRECISION;
  v_seg_acc_pt_id UUID;

  v_start_bearing DOUBLE PRECISION;
  v_end_bearing DOUBLE PRECISION;
  v_prev_bearing DOUBLE PRECISION := NULL;
  v_angle DOUBLE PRECISION;
  v_turn_code TEXT;
  v_turn_tr TEXT;

  v_has_grp BOOLEAN := FALSE;
  v_grp_turn_code TEXT;
  v_grp_turn_tr TEXT;
  v_grp_highway TEXT;
  v_grp_road_name TEXT;
  v_grp_is_stairs BOOLEAN;
  v_grp_slope_pct DOUBLE PRECISION;
  v_grp_acc_pt_id UUID;
  v_grp_dist DOUBLE PRECISION := 0.0;
  v_grp_loc JSONB;

  v_steps JSONB := '[]'::jsonb;
  v_step_no INTEGER := 0;
  v_polyline JSONB := '[]'::jsonb;
  v_last_pt JSONB := NULL;
  v_features JSONB := '[]'::jsonb;
  v_important_points JSONB := '[]'::jsonb;

  v_total_dist DOUBLE PRECISION := 0.0;
  v_seg_count INTEGER := 0;
  v_stairs_seg_count INTEGER := 0;
  v_ramps_count INTEGER := 0;
  v_elevators_count INTEGER := 0;
  v_max_slope_pct DOUBLE PRECISION := NULL;

  v_start_label TEXT;
  v_end_label TEXT;
  v_end_entrance_label TEXT;
  v_end_entrance_acc BOOLEAN;
  v_arrive_text TEXT;
  v_road_desc TEXT;
  v_warn TEXT;
  v_instr TEXT;
  v_instr_key TEXT;
  v_instr_params JSONB;
  v_acc_feature TEXT;
  v_slope_clause TEXT;
  v_same_road BOOLEAN;
  v_user_start_pt JSONB;
  v_user_end_pt JSONB;
  v_eps CONSTANT DOUBLE PRECISION := 1e-6;
BEGIN
  IF p_profile NOT IN ('hareket_kisitli', 'standart') THEN
    RAISE EXCEPTION 'Desteklenmeyen profil: "%". Şu an desteklenen profiller: hareket_kisitli, standart.', COALESCE(p_profile, 'NULL')
      USING ERRCODE = '22023',
            DETAIL = 'route.error.invalid_profile';
  END IF;

  IF p_speed_m_per_min IS NULL OR p_speed_m_per_min <= 0 THEN
    RAISE EXCEPTION 'Profil (%) için yürüme hızı ayar dosyasında tanımlı değil veya geçersiz.', p_profile
      USING ERRCODE = '22023',
            DETAIL = 'route.error.invalid_profile';
  END IF;

  SELECT
    id, source, target, geom, length_m::double precision AS length_m,
    road_name, COALESCE(LOWER(highway), 'footway') AS highway, is_stairs,
    slope_pct::double precision AS slope_pct, accessibility_point_id,
    CASE WHEN p_profile = 'hareket_kisitli' THEN wheelchair_cost ELSE cost END AS fwd_cost,
    CASE WHEN p_profile = 'hareket_kisitli' THEN wheelchair_reverse_cost ELSE reverse_cost END AS rev_cost
  INTO v_se
  FROM routing.outdoor_edges
  WHERE id = p_start_edge_id AND campus_id = p_campus_id;

  SELECT
    id, source, target, geom, length_m::double precision AS length_m,
    road_name, COALESCE(LOWER(highway), 'footway') AS highway, is_stairs,
    slope_pct::double precision AS slope_pct, accessibility_point_id,
    CASE WHEN p_profile = 'hareket_kisitli' THEN wheelchair_cost ELSE cost END AS fwd_cost,
    CASE WHEN p_profile = 'hareket_kisitli' THEN wheelchair_reverse_cost ELSE reverse_cost END AS rev_cost
  INTO v_ee
  FROM routing.outdoor_edges
  WHERE id = p_end_edge_id AND campus_id = p_campus_id;

  IF v_se.id IS NULL OR v_ee.id IS NULL THEN
    RAISE EXCEPTION 'Başlangıç veya hedef kenarı bulunamadı.'
      USING ERRCODE = 'P0002',
            DETAIL = 'route.error.no_route';
  END IF;

  v_start_label := COALESCE(p_start_meta->>'name', 'Başlangıç noktası');
  v_end_label := COALESCE(p_end_meta->>'name', 'Hedef noktası');
  v_end_entrance_label := NULLIF(btrim(COALESCE(p_end_meta->>'entrance_label', '')), '');
  v_end_entrance_acc := CASE
    WHEN p_end_meta ? 'entrance_is_accessible' AND p_end_meta->>'entrance_is_accessible' IS NOT NULL
      THEN (p_end_meta->>'entrance_is_accessible')::boolean
    ELSE NULL
  END;

  v_arrive_text := CASE
    WHEN v_end_entrance_label IS NOT NULL THEN v_end_label || ', ' || v_end_entrance_label
    ELSE v_end_label
  END;

  v_user_start_pt := jsonb_build_object(
    'latitude', ROUND((p_start_meta->>'latitude')::numeric, 7),
    'longitude', ROUND((p_start_meta->>'longitude')::numeric, 7)
  );
  v_user_end_pt := jsonb_build_object(
    'latitude', ROUND((p_end_meta->>'latitude')::numeric, 7),
    'longitude', ROUND((p_end_meta->>'longitude')::numeric, 7)
  );

  -- Başlangıç ve hedef aynı kenarda ve aynı konum toleransı içindeyse 0 m varış yanıtı dön
  IF v_se.id = v_ee.id AND ABS(p_end_frac - p_start_frac) * v_se.length_m <= COALESCE(p_same_tol_m, 1.0) THEN
    IF v_user_start_pt = v_user_end_pt THEN
      v_polyline := jsonb_build_array(v_user_start_pt);
    ELSE
      v_polyline := jsonb_build_array(v_user_start_pt, v_user_end_pt);
    END IF;

    IF v_end_entrance_label IS NOT NULL THEN
      v_important_points := v_important_points || jsonb_build_array(jsonb_build_object(
        'type', 'entrance',
        'label', v_end_entrance_label,
        'entrance_id', p_end_meta->>'entrance_id',
        'is_accessible', v_end_entrance_acc,
        'location', v_user_end_pt
      ));
    END IF;

    v_steps := jsonb_build_array(jsonb_build_object(
      'step_no', 1,
      'turn', 'arrive',
      'instruction_key', 'route.step.already_at_destination',
      'instruction_params', jsonb_build_object(
        'destination', p_end_meta->>'name',
        'entrance_label', v_end_entrance_label,
        'entrance_is_accessible', v_end_entrance_acc
      ),
      'instruction', 'Zaten hedef noktasındasınız: ' || v_arrive_text || '.',
      'distance_m', 0.0,
      'highway', NULL,
      'highway_key', NULL,
      'road_name', NULL,
      'is_steps', FALSE,
      'accessibility_feature', NULL,
      'accessibility_point_id', NULL,
      'slope_pct', NULL,
      'location', v_user_end_pt
    ));

    RETURN jsonb_build_object(
      'campus_slug', p_campus_slug,
      'profile', p_profile,
      'voice_guidance', FALSE,
      'already_at_destination', TRUE,
      'start', p_start_meta,
      'end', p_end_meta,
      'summary', jsonb_build_object(
        'total_distance_m', 0.0,
        'estimated_duration_min', 0.0,
        'segment_count', 0,
        'written_step_count', 1,
        'steps_segments_count', 0,
        'ramps_count', 0,
        'elevators_count', 0,
        'max_slope_pct', NULL,
        'polyline_points_count', jsonb_array_length(v_polyline)
      ),
      'important_points', v_important_points,
      'written_steps', v_steps,
      'polyline', v_polyline,
      'geojson', jsonb_build_object('type', 'FeatureCollection', 'features', '[]'::jsonb)
    );
  END IF;

  v_s_fwd := v_se.fwd_cost;
  v_s_rev := v_se.rev_cost;
  v_e_fwd := v_ee.fwd_cost;
  v_e_rev := v_ee.rev_cost;

  IF p_profile = 'hareket_kisitli' THEN
    v_edge_sql := format(
      'SELECT id, source, target, wheelchair_cost AS cost, wheelchair_reverse_cost AS reverse_cost '
      'FROM routing.outdoor_edges WHERE campus_id = %L AND (wheelchair_cost > 0 OR wheelchair_reverse_cost > 0)',
      p_campus_id
    );
  ELSE
    v_edge_sql := format(
      'SELECT id, source, target, cost, reverse_cost '
      'FROM routing.outdoor_edges WHERE campus_id = %L',
      p_campus_id
    );
  END IF;

  v_edge_sql := v_edge_sql || format(
    ' UNION ALL SELECT -101::bigint AS id, %s::bigint AS source, -1::bigint AS target, %s::double precision AS cost, %s::double precision AS reverse_cost'
    ' UNION ALL SELECT -102::bigint AS id, -1::bigint AS source, %s::bigint AS target, %s::double precision AS cost, %s::double precision AS reverse_cost',
    v_se.source,
    CASE WHEN v_s_fwd > 0 THEN GREATEST(p_start_frac * v_s_fwd, 0.001) ELSE -1.0 END,
    CASE WHEN v_s_rev > 0 THEN GREATEST(p_start_frac * v_s_rev, 0.001) ELSE -1.0 END,
    v_se.target,
    CASE WHEN v_s_fwd > 0 THEN GREATEST((1.0 - p_start_frac) * v_s_fwd, 0.001) ELSE -1.0 END,
    CASE WHEN v_s_rev > 0 THEN GREATEST((1.0 - p_start_frac) * v_s_rev, 0.001) ELSE -1.0 END
  );

  v_edge_sql := v_edge_sql || format(
    ' UNION ALL SELECT -201::bigint AS id, %s::bigint AS source, -2::bigint AS target, %s::double precision AS cost, %s::double precision AS reverse_cost'
    ' UNION ALL SELECT -202::bigint AS id, -2::bigint AS source, %s::bigint AS target, %s::double precision AS cost, %s::double precision AS reverse_cost',
    v_ee.source,
    CASE WHEN v_e_fwd > 0 THEN GREATEST(p_end_frac * v_e_fwd, 0.001) ELSE -1.0 END,
    CASE WHEN v_e_rev > 0 THEN GREATEST(p_end_frac * v_e_rev, 0.001) ELSE -1.0 END,
    v_ee.target,
    CASE WHEN v_e_fwd > 0 THEN GREATEST((1.0 - p_end_frac) * v_e_fwd, 0.001) ELSE -1.0 END,
    CASE WHEN v_e_rev > 0 THEN GREATEST((1.0 - p_end_frac) * v_e_rev, 0.001) ELSE -1.0 END
  );

  IF v_se.id = v_ee.id THEN
    IF p_end_frac >= p_start_frac THEN
      v_direct_cost := CASE WHEN v_s_fwd > 0 THEN GREATEST((p_end_frac - p_start_frac) * v_s_fwd, 0.001) ELSE -1.0 END;
    ELSE
      v_direct_cost := CASE WHEN v_s_rev > 0 THEN GREATEST((p_start_frac - p_end_frac) * v_s_rev, 0.001) ELSE -1.0 END;
    END IF;
    v_edge_sql := v_edge_sql || format(
      ' UNION ALL SELECT -301::bigint AS id, -1::bigint AS source, -2::bigint AS target, %s::double precision AS cost, -1.0::double precision AS reverse_cost',
      v_direct_cost
    );
  END IF;

  v_polyline := jsonb_build_array(v_user_start_pt);
  v_last_pt := v_user_start_pt;

  FOR v_rec IN
    SELECT
      r.seq,
      r.node,
      r.edge,
      e.source AS e_source,
      e.target AS e_target,
      e.road_name AS e_road_name,
      COALESCE(LOWER(e.highway), 'footway') AS e_highway,
      e.is_stairs AS e_is_stairs,
      e.slope_pct::double precision AS e_slope_pct,
      e.accessibility_point_id AS e_acc_pt_id,
      e.length_m::double precision AS e_length_m,
      e.geom AS e_geom
    FROM extensions.pgr_dijkstra(v_edge_sql, -1::bigint, -2::bigint, directed := TRUE) r
    LEFT JOIN routing.outdoor_edges e ON e.id = r.edge AND e.campus_id = p_campus_id
    WHERE r.edge <> -1
    ORDER BY r.seq
  LOOP
    v_oriented := NULL;
    v_seg_len := 0.0;
    v_seg_slope_pct := NULL;
    v_seg_acc_pt_id := NULL;

    IF v_rec.edge = -101 THEN
      IF p_start_frac > v_eps THEN
        v_raw_geom := extensions.ST_LineSubstring(v_se.geom, 0.0, p_start_frac);
        v_oriented := CASE WHEN v_rec.node = -1 THEN extensions.ST_Reverse(v_raw_geom) ELSE v_raw_geom END;
        v_seg_len := p_start_frac * v_se.length_m;
      END IF;
      v_seg_road_name := v_se.road_name;
      v_seg_highway := v_se.highway;
      v_seg_is_stairs := v_se.is_stairs;
      v_seg_slope_pct := v_se.slope_pct;
      v_seg_acc_pt_id := v_se.accessibility_point_id;
    ELSIF v_rec.edge = -102 THEN
      IF (1.0 - p_start_frac) > v_eps THEN
        v_raw_geom := extensions.ST_LineSubstring(v_se.geom, p_start_frac, 1.0);
        v_oriented := CASE WHEN v_rec.node = -1 THEN v_raw_geom ELSE extensions.ST_Reverse(v_raw_geom) END;
        v_seg_len := (1.0 - p_start_frac) * v_se.length_m;
      END IF;
      v_seg_road_name := v_se.road_name;
      v_seg_highway := v_se.highway;
      v_seg_is_stairs := v_se.is_stairs;
      v_seg_slope_pct := v_se.slope_pct;
      v_seg_acc_pt_id := v_se.accessibility_point_id;
    ELSIF v_rec.edge = -201 THEN
      IF p_end_frac > v_eps THEN
        v_raw_geom := extensions.ST_LineSubstring(v_ee.geom, 0.0, p_end_frac);
        v_oriented := CASE WHEN v_rec.node = -2 THEN extensions.ST_Reverse(v_raw_geom) ELSE v_raw_geom END;
        v_seg_len := p_end_frac * v_ee.length_m;
      END IF;
      v_seg_road_name := v_ee.road_name;
      v_seg_highway := v_ee.highway;
      v_seg_is_stairs := v_ee.is_stairs;
      v_seg_slope_pct := v_ee.slope_pct;
      v_seg_acc_pt_id := v_ee.accessibility_point_id;
    ELSIF v_rec.edge = -202 THEN
      IF (1.0 - p_end_frac) > v_eps THEN
        v_raw_geom := extensions.ST_LineSubstring(v_ee.geom, p_end_frac, 1.0);
        v_oriented := CASE WHEN v_rec.node = -2 THEN v_raw_geom ELSE extensions.ST_Reverse(v_raw_geom) END;
        v_seg_len := (1.0 - p_end_frac) * v_ee.length_m;
      END IF;
      v_seg_road_name := v_ee.road_name;
      v_seg_highway := v_ee.highway;
      v_seg_is_stairs := v_ee.is_stairs;
      v_seg_slope_pct := v_ee.slope_pct;
      v_seg_acc_pt_id := v_ee.accessibility_point_id;
    ELSIF v_rec.edge = -301 THEN
      IF ABS(p_end_frac - p_start_frac) > v_eps THEN
        v_raw_geom := extensions.ST_LineSubstring(v_se.geom, LEAST(p_start_frac, p_end_frac), GREATEST(p_start_frac, p_end_frac));
        v_oriented := CASE WHEN p_end_frac < p_start_frac THEN extensions.ST_Reverse(v_raw_geom) ELSE v_raw_geom END;
        v_seg_len := ABS(p_end_frac - p_start_frac) * v_se.length_m;
      END IF;
      v_seg_road_name := v_se.road_name;
      v_seg_highway := v_se.highway;
      v_seg_is_stairs := v_se.is_stairs;
      v_seg_slope_pct := v_se.slope_pct;
      v_seg_acc_pt_id := v_se.accessibility_point_id;
    ELSE
      IF v_rec.node = v_rec.e_target AND v_rec.node <> v_rec.e_source THEN
        v_oriented := extensions.ST_Reverse(v_rec.e_geom);
      ELSE
        v_oriented := v_rec.e_geom;
      END IF;
      v_seg_len := v_rec.e_length_m;
      v_seg_road_name := v_rec.e_road_name;
      v_seg_highway := v_rec.e_highway;
      v_seg_is_stairs := v_rec.e_is_stairs;
      v_seg_slope_pct := v_rec.e_slope_pct;
      v_seg_acc_pt_id := v_rec.e_acc_pt_id;
    END IF;

    IF v_oriented IS NULL
       OR extensions.GeometryType(v_oriented) <> 'LINESTRING'
       OR extensions.ST_NPoints(v_oriented) < 2
       OR v_seg_len < 0.05 THEN
      CONTINUE;
    END IF;

    v_seg_count := v_seg_count + 1;
    v_total_dist := v_total_dist + v_seg_len;
    IF v_seg_is_stairs THEN
      v_stairs_seg_count := v_stairs_seg_count + 1;
    END IF;
    IF v_seg_slope_pct IS NOT NULL THEN
      v_max_slope_pct := GREATEST(COALESCE(v_max_slope_pct, 0.0), ABS(v_seg_slope_pct));
    END IF;

    IF v_seg_highway = 'ramp' THEN
      v_ramps_count := v_ramps_count + 1;
      v_important_points := v_important_points || jsonb_build_array(jsonb_build_object(
        'type', 'ramp',
        'label', COALESCE(NULLIF(btrim(COALESCE(v_seg_road_name, '')), ''), 'Erişilebilir rampa'),
        'point_id', v_seg_acc_pt_id,
        'slope_pct', CASE WHEN v_seg_slope_pct IS NOT NULL THEN ROUND(ABS(v_seg_slope_pct)::numeric, 1) ELSE NULL END,
        'location', jsonb_build_object(
          'latitude', ROUND(extensions.ST_Y(extensions.ST_LineInterpolatePoint(v_oriented, 0.5))::numeric, 7),
          'longitude', ROUND(extensions.ST_X(extensions.ST_LineInterpolatePoint(v_oriented, 0.5))::numeric, 7)
        )
      ));
    ELSIF v_seg_highway = 'elevator' THEN
      v_elevators_count := v_elevators_count + 1;
      v_important_points := v_important_points || jsonb_build_array(jsonb_build_object(
        'type', 'elevator',
        'label', COALESCE(NULLIF(btrim(COALESCE(v_seg_road_name, '')), ''), 'Asansör'),
        'point_id', v_seg_acc_pt_id,
        'location', jsonb_build_object(
          'latitude', ROUND(extensions.ST_Y(extensions.ST_LineInterpolatePoint(v_oriented, 0.5))::numeric, 7),
          'longitude', ROUND(extensions.ST_X(extensions.ST_LineInterpolatePoint(v_oriented, 0.5))::numeric, 7)
        )
      ));
    END IF;

    FOR v_pt IN SELECT (extensions.ST_DumpPoints(v_oriented)).geom AS pt
    LOOP
      DECLARE
        v_cur_pt JSONB := jsonb_build_object(
          'latitude', ROUND(extensions.ST_Y(v_pt.pt)::numeric, 7),
          'longitude', ROUND(extensions.ST_X(v_pt.pt)::numeric, 7)
        );
      BEGIN
        IF v_last_pt IS NULL OR v_last_pt <> v_cur_pt THEN
          v_polyline := v_polyline || jsonb_build_array(v_cur_pt);
          v_last_pt := v_cur_pt;
        END IF;
      END;
    END LOOP;

    v_features := v_features || jsonb_build_array(
      jsonb_build_object(
        'type', 'Feature',
        'properties', jsonb_build_object(
          'seq', v_rec.seq,
          'edge_id', v_rec.edge,
          'name', v_seg_road_name,
          'highway', v_seg_highway,
          'is_steps', v_seg_is_stairs,
          'slope_pct', CASE WHEN v_seg_slope_pct IS NOT NULL THEN ROUND(v_seg_slope_pct::numeric, 2) ELSE NULL END,
          'accessibility_point_id', v_seg_acc_pt_id,
          'length_m', ROUND(v_seg_len::numeric, 2),
          'profile', p_profile
        ),
        'geometry', extensions.ST_AsGeoJSON(v_oriented)::jsonb
      )
    );

    v_start_bearing := routing._bearing_deg(
      extensions.ST_PointN(v_oriented, 1),
      extensions.ST_PointN(v_oriented, 2)
    );
    v_end_bearing := routing._bearing_deg(
      extensions.ST_PointN(v_oriented, GREATEST(extensions.ST_NPoints(v_oriented) - 1, 1)),
      extensions.ST_PointN(v_oriented, extensions.ST_NPoints(v_oriented))
    );

    IF NOT v_has_grp THEN
      v_has_grp := TRUE;
      v_grp_turn_code := 'start';
      v_grp_turn_tr := 'Başlangıç';
      v_grp_highway := v_seg_highway;
      v_grp_road_name := v_seg_road_name;
      v_grp_is_stairs := v_seg_is_stairs;
      v_grp_slope_pct := v_seg_slope_pct;
      v_grp_acc_pt_id := v_seg_acc_pt_id;
      v_grp_dist := v_seg_len;
      v_grp_loc := jsonb_build_object(
        'latitude', ROUND(extensions.ST_Y(extensions.ST_StartPoint(v_oriented))::numeric, 7),
        'longitude', ROUND(extensions.ST_X(extensions.ST_StartPoint(v_oriented))::numeric, 7)
      );
      v_prev_bearing := v_end_bearing;
    ELSE
      v_angle := MOD(((v_start_bearing - v_prev_bearing + 540.0)::numeric), 360.0)::double precision - 180.0;
      SELECT ct.turn_code, ct.turn_tr INTO v_turn_code, v_turn_tr FROM routing._classify_turn(v_angle) ct;

      -- Rampa ve asansör adımları sesli okuma ve kullanıcı görünürlüğü için ASLA normal yola birleştirilmez
      v_same_road := (
        v_turn_code = 'straight'
        AND v_seg_is_stairs = v_grp_is_stairs
        AND v_seg_highway NOT IN ('ramp', 'elevator')
        AND v_grp_highway NOT IN ('ramp', 'elevator')
        AND COALESCE(v_seg_road_name, '') = COALESCE(v_grp_road_name, '')
        AND (
          v_seg_highway = v_grp_highway
          OR (NOT v_seg_is_stairs AND v_seg_len < 15.0)
        )
      );

      IF v_same_road THEN
        v_grp_dist := v_grp_dist + v_seg_len;
        IF v_seg_slope_pct IS NOT NULL THEN
          v_grp_slope_pct := GREATEST(COALESCE(v_grp_slope_pct, 0.0), ABS(v_seg_slope_pct));
        END IF;
        v_prev_bearing := v_end_bearing;
      ELSE
        v_step_no := v_step_no + 1;
        v_acc_feature := CASE WHEN v_grp_highway IN ('ramp', 'elevator') THEN v_grp_highway ELSE NULL END;
        v_road_desc := CASE
          WHEN v_grp_road_name IS NOT NULL AND v_grp_road_name <> '' THEN
            v_grp_road_name || ' (' || routing._highway_label_tr(v_grp_highway) || ')'
          ELSE routing._highway_label_tr(v_grp_highway)
        END;
        v_warn := CASE WHEN v_grp_is_stairs THEN ' Uyarı: bu bölüm merdiven içerir.' ELSE '' END;
        v_slope_clause := CASE
          WHEN v_grp_highway = 'ramp' AND v_grp_slope_pct IS NOT NULL AND ABS(v_grp_slope_pct) > 0
            THEN ', eğim yaklaşık yüzde ' || ROUND(ABS(v_grp_slope_pct)::numeric, 1)
          ELSE ''
        END;

        IF v_grp_highway = 'elevator' THEN
          v_instr_key := 'route.step.elevator';
          v_instr := CASE
            WHEN v_grp_turn_code IN ('start', 'straight') THEN
              'Asansörü kullanın' || CASE WHEN v_grp_road_name IS NOT NULL AND v_grp_road_name <> '' THEN ' (' || v_grp_road_name || ')' ELSE '' END || '.'
            ELSE
              v_grp_turn_tr || ' ve asansörü kullanın' || CASE WHEN v_grp_road_name IS NOT NULL AND v_grp_road_name <> '' THEN ' (' || v_grp_road_name || ')' ELSE '' END || '.'
          END;
        ELSIF v_grp_highway = 'ramp' THEN
          v_instr_key := 'route.step.ramp';
          v_instr := CASE
            WHEN v_grp_turn_code = 'start' THEN
              v_start_label || ' yakınından başlayın, ' || v_road_desc || ' üzerinden yaklaşık ' || ROUND(v_grp_dist)::int || ' metre ilerleyin' || v_slope_clause || '.'
            WHEN v_grp_turn_code = 'straight' THEN
              'Erişilebilir rampa üzerinden düz ' || ROUND(v_grp_dist)::int || ' metre ilerleyin' || CASE WHEN v_grp_road_name IS NOT NULL AND v_grp_road_name <> '' THEN ' (' || v_grp_road_name || ')' ELSE '' END || v_slope_clause || '.'
            ELSE
              v_grp_turn_tr || ' ve ' || v_road_desc || ' üzerinden ' || ROUND(v_grp_dist)::int || ' metre ilerleyin' || v_slope_clause || '.'
          END;
        ELSIF v_grp_turn_code = 'start' THEN
          v_instr_key := 'route.step.start';
          v_instr := v_start_label || ' yakınından başlayın, ' || v_road_desc || ' boyunca yaklaşık ' || ROUND(v_grp_dist)::int || ' metre ilerleyin.' || v_warn;
        ELSIF v_grp_turn_code = 'straight' THEN
          v_instr_key := 'route.step.straight';
          v_instr := UPPER(LEFT(v_road_desc, 1)) || SUBSTRING(v_road_desc FROM 2) || ' boyunca düz ' || ROUND(v_grp_dist)::int || ' metre devam edin.' || v_warn;
        ELSE
          v_instr_key := 'route.step.turn';
          v_instr := v_grp_turn_tr || ' ve ' || v_road_desc || ' boyunca ' || ROUND(v_grp_dist)::int || ' metre ilerleyin.' || v_warn;
        END IF;

        v_instr_params := jsonb_build_object(
          'start_label', CASE WHEN v_grp_turn_code = 'start' THEN p_start_meta->>'name' ELSE NULL END,
          'turn', v_grp_turn_code,
          'highway_key', v_grp_highway,
          'road_name', v_grp_road_name,
          'distance_m', ROUND(v_grp_dist::numeric, 1),
          'is_steps', v_grp_is_stairs,
          'accessibility_feature', v_acc_feature,
          'slope_pct', CASE WHEN v_grp_slope_pct IS NOT NULL THEN ROUND(ABS(v_grp_slope_pct)::numeric, 1) ELSE NULL END
        );

        v_steps := v_steps || jsonb_build_array(jsonb_build_object(
          'step_no', v_step_no,
          'turn', v_grp_turn_code,
          'instruction_key', v_instr_key,
          'instruction_params', v_instr_params,
          'instruction', v_instr,
          'distance_m', ROUND(v_grp_dist::numeric, 1),
          'highway', v_grp_highway,
          'highway_key', v_grp_highway,
          'road_name', v_grp_road_name,
          'is_steps', v_grp_is_stairs,
          'accessibility_feature', v_acc_feature,
          'accessibility_point_id', v_grp_acc_pt_id,
          'slope_pct', CASE WHEN v_grp_slope_pct IS NOT NULL THEN ROUND(ABS(v_grp_slope_pct)::numeric, 1) ELSE NULL END,
          'location', v_grp_loc
        ));

        v_grp_turn_code := v_turn_code;
        v_grp_turn_tr := v_turn_tr;
        v_grp_highway := v_seg_highway;
        v_grp_road_name := v_seg_road_name;
        v_grp_is_stairs := v_seg_is_stairs;
        v_grp_slope_pct := v_seg_slope_pct;
        v_grp_acc_pt_id := v_seg_acc_pt_id;
        v_grp_dist := v_seg_len;
        v_grp_loc := jsonb_build_object(
          'latitude', ROUND(extensions.ST_Y(extensions.ST_StartPoint(v_oriented))::numeric, 7),
          'longitude', ROUND(extensions.ST_X(extensions.ST_StartPoint(v_oriented))::numeric, 7)
        );
        v_prev_bearing := v_end_bearing;
      END IF;
    END IF;
  END LOOP;

  IF v_seg_count = 0 THEN
    IF extensions.ST_Distance(
      extensions.ST_LineInterpolatePoint(v_se.geom, p_start_frac)::extensions.geography,
      extensions.ST_LineInterpolatePoint(v_ee.geom, p_end_frac)::extensions.geography
    ) <= COALESCE(p_same_tol_m, 1.0) THEN
      IF v_user_end_pt <> v_last_pt THEN
        v_polyline := v_polyline || jsonb_build_array(v_user_end_pt);
      END IF;
      IF v_end_entrance_label IS NOT NULL THEN
        v_important_points := v_important_points || jsonb_build_array(jsonb_build_object(
          'type', 'entrance',
          'label', v_end_entrance_label,
          'entrance_id', p_end_meta->>'entrance_id',
          'is_accessible', v_end_entrance_acc,
          'location', v_user_end_pt
        ));
      END IF;
      v_steps := jsonb_build_array(jsonb_build_object(
        'step_no', 1,
        'turn', 'arrive',
        'instruction_key', 'route.step.already_at_destination',
        'instruction_params', jsonb_build_object(
          'destination', p_end_meta->>'name',
          'entrance_label', v_end_entrance_label,
          'entrance_is_accessible', v_end_entrance_acc
        ),
        'instruction', 'Zaten hedef noktasındasınız: ' || v_arrive_text || '.',
        'distance_m', 0.0,
        'highway', NULL,
        'highway_key', NULL,
        'road_name', NULL,
        'is_steps', FALSE,
        'accessibility_feature', NULL,
        'accessibility_point_id', NULL,
        'slope_pct', NULL,
        'location', v_user_end_pt
      ));
      RETURN jsonb_build_object(
        'campus_slug', p_campus_slug,
        'profile', p_profile,
        'voice_guidance', FALSE,
        'already_at_destination', TRUE,
        'start', p_start_meta,
        'end', p_end_meta,
        'summary', jsonb_build_object(
          'total_distance_m', 0.0,
          'estimated_duration_min', 0.0,
          'segment_count', 0,
          'written_step_count', 1,
          'steps_segments_count', 0,
          'ramps_count', 0,
          'elevators_count', 0,
          'max_slope_pct', NULL,
          'polyline_points_count', jsonb_array_length(v_polyline)
        ),
        'important_points', v_important_points,
        'written_steps', v_steps,
        'polyline', v_polyline,
        'geojson', jsonb_build_object('type', 'FeatureCollection', 'features', '[]'::jsonb)
      );
    END IF;

    RAISE EXCEPTION 'Seçilen başlangıç ve hedef arasında "%" profili için rota bulunamadı.', p_profile
      USING ERRCODE = 'P0002',
            DETAIL = 'route.error.no_route';
  END IF;

  IF v_last_pt IS NULL OR v_last_pt <> v_user_end_pt THEN
    v_polyline := v_polyline || jsonb_build_array(v_user_end_pt);
    v_last_pt := v_user_end_pt;
  END IF;

  -- Son adım grubunu yaz
  IF v_has_grp THEN
    v_step_no := v_step_no + 1;
    v_acc_feature := CASE WHEN v_grp_highway IN ('ramp', 'elevator') THEN v_grp_highway ELSE NULL END;
    v_road_desc := CASE
      WHEN v_grp_road_name IS NOT NULL AND v_grp_road_name <> '' THEN
        v_grp_road_name || ' (' || routing._highway_label_tr(v_grp_highway) || ')'
      ELSE routing._highway_label_tr(v_grp_highway)
    END;
    v_warn := CASE WHEN v_grp_is_stairs THEN ' Uyarı: bu bölüm merdiven içerir.' ELSE '' END;
    v_slope_clause := CASE
      WHEN v_grp_highway = 'ramp' AND v_grp_slope_pct IS NOT NULL AND ABS(v_grp_slope_pct) > 0
        THEN ', eğim yaklaşık yüzde ' || ROUND(ABS(v_grp_slope_pct)::numeric, 1)
      ELSE ''
    END;

    IF v_grp_highway = 'elevator' THEN
      v_instr_key := 'route.step.elevator';
      v_instr := CASE
        WHEN v_grp_turn_code IN ('start', 'straight') THEN
          'Asansörü kullanın' || CASE WHEN v_grp_road_name IS NOT NULL AND v_grp_road_name <> '' THEN ' (' || v_grp_road_name || ')' ELSE '' END || '.'
        ELSE
          v_grp_turn_tr || ' ve asansörü kullanın' || CASE WHEN v_grp_road_name IS NOT NULL AND v_grp_road_name <> '' THEN ' (' || v_grp_road_name || ')' ELSE '' END || '.'
      END;
    ELSIF v_grp_highway = 'ramp' THEN
      v_instr_key := 'route.step.ramp';
      v_instr := CASE
        WHEN v_grp_turn_code = 'start' THEN
          v_start_label || ' yakınından başlayın, ' || v_road_desc || ' üzerinden yaklaşık ' || ROUND(v_grp_dist)::int || ' metre ilerleyin' || v_slope_clause || '.'
        WHEN v_grp_turn_code = 'straight' THEN
          'Erişilebilir rampa üzerinden düz ' || ROUND(v_grp_dist)::int || ' metre ilerleyin' || CASE WHEN v_grp_road_name IS NOT NULL AND v_grp_road_name <> '' THEN ' (' || v_grp_road_name || ')' ELSE '' END || v_slope_clause || '.'
        ELSE
          v_grp_turn_tr || ' ve ' || v_road_desc || ' üzerinden ' || ROUND(v_grp_dist)::int || ' metre ilerleyin' || v_slope_clause || '.'
      END;
    ELSIF v_grp_turn_code = 'start' THEN
      v_instr_key := 'route.step.start';
      v_instr := v_start_label || ' yakınından başlayın, ' || v_road_desc || ' boyunca yaklaşık ' || ROUND(v_grp_dist)::int || ' metre ilerleyin.' || v_warn;
    ELSIF v_grp_turn_code = 'straight' THEN
      v_instr_key := 'route.step.straight';
      v_instr := UPPER(LEFT(v_road_desc, 1)) || SUBSTRING(v_road_desc FROM 2) || ' boyunca düz ' || ROUND(v_grp_dist)::int || ' metre devam edin.' || v_warn;
    ELSE
      v_instr_key := 'route.step.turn';
      v_instr := v_grp_turn_tr || ' ve ' || v_road_desc || ' boyunca ' || ROUND(v_grp_dist)::int || ' metre ilerleyin.' || v_warn;
    END IF;

    v_instr_params := jsonb_build_object(
      'start_label', CASE WHEN v_grp_turn_code = 'start' THEN p_start_meta->>'name' ELSE NULL END,
      'turn', v_grp_turn_code,
      'highway_key', v_grp_highway,
      'road_name', v_grp_road_name,
      'distance_m', ROUND(v_grp_dist::numeric, 1),
      'is_steps', v_grp_is_stairs,
      'accessibility_feature', v_acc_feature,
      'slope_pct', CASE WHEN v_grp_slope_pct IS NOT NULL THEN ROUND(ABS(v_grp_slope_pct)::numeric, 1) ELSE NULL END
    );

    v_steps := v_steps || jsonb_build_array(jsonb_build_object(
      'step_no', v_step_no,
      'turn', v_grp_turn_code,
      'instruction_key', v_instr_key,
      'instruction_params', v_instr_params,
      'instruction', v_instr,
      'distance_m', ROUND(v_grp_dist::numeric, 1),
      'highway', v_grp_highway,
      'highway_key', v_grp_highway,
      'road_name', v_grp_road_name,
      'is_steps', v_grp_is_stairs,
      'accessibility_feature', v_acc_feature,
      'accessibility_point_id', v_grp_acc_pt_id,
      'slope_pct', CASE WHEN v_grp_slope_pct IS NOT NULL THEN ROUND(ABS(v_grp_slope_pct)::numeric, 1) ELSE NULL END,
      'location', v_grp_loc
    ));
  END IF;

  IF v_end_entrance_label IS NOT NULL THEN
    v_important_points := v_important_points || jsonb_build_array(jsonb_build_object(
      'type', 'entrance',
      'label', v_end_entrance_label,
      'entrance_id', p_end_meta->>'entrance_id',
      'is_accessible', v_end_entrance_acc,
      'location', v_user_end_pt
    ));
  END IF;

  v_step_no := v_step_no + 1;
  v_steps := v_steps || jsonb_build_array(jsonb_build_object(
    'step_no', v_step_no,
    'turn', 'arrive',
    'instruction_key', 'route.step.arrive',
    'instruction_params', jsonb_build_object(
      'destination', p_end_meta->>'name',
      'entrance_label', v_end_entrance_label,
      'entrance_is_accessible', v_end_entrance_acc
    ),
    'instruction', 'Hedefe ulaştınız: ' || v_arrive_text || '.',
    'distance_m', 0.0,
    'highway', NULL,
    'highway_key', NULL,
    'road_name', NULL,
    'is_steps', FALSE,
    'accessibility_feature', NULL,
    'accessibility_point_id', NULL,
    'slope_pct', NULL,
    'location', v_user_end_pt
  ));

  RETURN jsonb_build_object(
    'campus_slug', p_campus_slug,
    'profile', p_profile,
    'voice_guidance', FALSE,
    'already_at_destination', FALSE,
    'start', p_start_meta,
    'end', p_end_meta,
    'summary', jsonb_build_object(
      'total_distance_m', ROUND(v_total_dist::numeric, 1),
      'estimated_duration_min', ROUND((v_total_dist / p_speed_m_per_min)::numeric, 1),
      'segment_count', v_seg_count,
      'written_step_count', v_step_no,
      'steps_segments_count', v_stairs_seg_count,
      'ramps_count', v_ramps_count,
      'elevators_count', v_elevators_count,
      'max_slope_pct', CASE WHEN v_max_slope_pct IS NOT NULL THEN ROUND(v_max_slope_pct::numeric, 1) ELSE NULL END,
      'polyline_points_count', jsonb_array_length(v_polyline)
    ),
    'important_points', v_important_points,
    'written_steps', v_steps,
    'polyline', v_polyline,
    'geojson', jsonb_build_object(
      'type', 'FeatureCollection',
      'features', v_features
    )
  );
END;
$$;

-- =============================================================================
-- 7a. [T-107] PUBLIC RPC 1 (Güncelleme): Koordinattan Koordinata Rota
--     (Hata mesajlarında kullanıcı konumu loglanmaz; yalnızca DETAIL anahtarı kullanılır)
-- =============================================================================
CREATE OR REPLACE FUNCTION public.calculate_route(
  p_campus_slug TEXT,
  p_start_lat DOUBLE PRECISION,
  p_start_lng DOUBLE PRECISION,
  p_end_lat DOUBLE PRECISION,
  p_end_lng DOUBLE PRECISION,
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
            DETAIL = 'route.error.invalid_profile',
            HINT = 'Merdivensiz engelli rotası için p_profile = ''hareket_kisitli'' gönderin.';
  END IF;

  IF p_start_lat IS NULL OR p_start_lng IS NULL OR p_end_lat IS NULL OR p_end_lng IS NULL
     OR p_start_lat = 'NaN'::double precision OR p_start_lng = 'NaN'::double precision
     OR p_end_lat   = 'NaN'::double precision OR p_end_lng   = 'NaN'::double precision
     OR p_start_lat NOT BETWEEN -90.0 AND 90.0 OR p_end_lat NOT BETWEEN -90.0 AND 90.0
     OR p_start_lng NOT BETWEEN -180.0 AND 180.0 OR p_end_lng NOT BETWEEN -180.0 AND 180.0 THEN
    RAISE EXCEPTION 'Başlangıç ve bitiş koordinatları boş veya geçersiz aralıkta.'
      USING ERRCODE = '22023',
            DETAIL = 'route.error.invalid_coordinates';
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

  v_start_geom := extensions.ST_SetSRID(extensions.ST_MakePoint(p_start_lng, p_start_lat), 4326);
  v_end_geom := extensions.ST_SetSRID(extensions.ST_MakePoint(p_end_lng, p_end_lat), 4326);

  IF NOT extensions.ST_Covers(v_campus_boundary, v_start_geom) THEN
    RAISE EXCEPTION 'Başlangıç konumu "%" kampüs sınırları dışında.', p_campus_slug
      USING ERRCODE = '22023',
            DETAIL = 'route.error.out_of_campus';
  END IF;

  IF NOT extensions.ST_Covers(v_campus_boundary, v_end_geom) THEN
    RAISE EXCEPTION 'Hedef konumu "%" kampüs sınırları dışında.', p_campus_slug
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

  IF v_se.id IS NULL OR v_start_snap_m > v_max_snap_m THEN
    RAISE EXCEPTION 'Başlangıç konumu en yakın yaya yoluna çok uzak (% m; sınır: % m).',
      ROUND(COALESCE(v_start_snap_m, -1)::numeric, 1), v_max_snap_m
      USING ERRCODE = '22023',
            DETAIL = 'route.error.too_far_from_path';
  END IF;

  IF v_ee.id IS NULL OR v_end_snap_m > v_max_snap_m THEN
    RAISE EXCEPTION 'Hedef konumu en yakın yaya yoluna çok uzak (% m; sınır: % m).',
      ROUND(COALESCE(v_end_snap_m, -1)::numeric, 1), v_max_snap_m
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
      'latitude', p_end_lat,
      'longitude', p_end_lng,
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

-- =============================================================================
-- 7. [T-67] PUBLIC RPC 2 (Güncelleme): Bina Kodundan Bina Koduna (Giriş Metaverisi ile)
-- =============================================================================
CREATE OR REPLACE FUNCTION public.calculate_route_between_buildings(
  p_campus_slug TEXT,
  p_start_building_code TEXT,
  p_end_building_code TEXT,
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
  v_sb RECORD;
  v_eb RECORD;
  v_s_ent RECORD;
  v_e_ent RECORD;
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

  SELECT b.id, b.code, b.name, b.centroid
  INTO v_sb
  FROM public.buildings b
  WHERE b.campus_id = v_campus_id AND b.code = p_start_building_code;

  SELECT b.id, b.code, b.name, b.centroid
  INTO v_eb
  FROM public.buildings b
  WHERE b.campus_id = v_campus_id AND b.code = p_end_building_code;

  IF v_sb.id IS NULL OR v_eb.id IS NULL THEN
    RAISE EXCEPTION 'Başlangıç (%) veya hedef (%) bina kodu bulunamadı.', p_start_building_code, p_end_building_code
      USING ERRCODE = 'P0002',
            DETAIL = 'route.error.building_not_found';
  END IF;

  SELECT id, label, location, is_accessible
  INTO v_s_ent
  FROM public.building_entrances
  WHERE building_id = v_sb.id
  ORDER BY
    CASE WHEN p_profile = 'hareket_kisitli' THEN is_accessible ELSE is_main END DESC,
    is_main DESC
  LIMIT 1;
  v_start_geom := COALESCE(v_s_ent.location, v_sb.centroid);

  SELECT id, label, location, is_accessible
  INTO v_e_ent
  FROM public.building_entrances
  WHERE building_id = v_eb.id
  ORDER BY
    CASE WHEN p_profile = 'hareket_kisitli' THEN is_accessible ELSE is_main END DESC,
    is_main DESC
  LIMIT 1;
  v_end_geom := COALESCE(v_e_ent.location, v_eb.centroid);

  IF NOT extensions.ST_Covers(v_campus_boundary, v_start_geom)
     OR NOT extensions.ST_Covers(v_campus_boundary, v_end_geom) THEN
    RAISE EXCEPTION 'Seçilen binalardan biri "%" kampüs sınırları dışında.', p_campus_slug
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
    RAISE EXCEPTION 'Bina girişi en yakın yaya yoluna çok uzak (sınır: % m).', v_max_snap_m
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
      'building_id', v_sb.id, 'code', v_sb.code, 'name', v_sb.name,
      'entrance_id', v_s_ent.id,
      'entrance_label', v_s_ent.label,
      'entrance_is_accessible', v_s_ent.is_accessible,
      'latitude', ROUND(extensions.ST_Y(v_start_geom)::numeric, 7),
      'longitude', ROUND(extensions.ST_X(v_start_geom)::numeric, 7),
      'edge_id', v_se.id,
      'edge_fraction', ROUND(v_se.frac::numeric, 5),
      'snap_distance_m', ROUND(v_start_snap_m::numeric, 1),
      'snapped_point', jsonb_build_object(
        'latitude', ROUND(extensions.ST_Y(v_se.proj_pt)::numeric, 7),
        'longitude', ROUND(extensions.ST_X(v_se.proj_pt)::numeric, 7)
      )
    ),
    jsonb_build_object(
      'building_id', v_eb.id, 'code', v_eb.code, 'name', v_eb.name,
      'entrance_id', v_e_ent.id,
      'entrance_label', v_e_ent.label,
      'entrance_is_accessible', v_e_ent.is_accessible,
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

-- =============================================================================
-- 8. [T-67] PUBLIC RPC 3: Başlangıç Koordinatından Hedef POI'ye Rota
--    (Profile göre erişilebilir bina girişini otomatik seçer)
-- =============================================================================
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

-- =============================================================================
-- 9. Yetki Sertleştirmesi (İç fonksiyonlar kapalı; yalnız public RPC'ler açık)
-- =============================================================================
REVOKE ALL ON FUNCTION routing._compute_profile_edge_costs(DOUBLE PRECISION, BOOLEAN, DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION, TEXT, BOOLEAN, TEXT, JSONB) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION routing.sync_approved_accessibility_points(UUID, JSONB) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION routing.recompute_edge_costs(UUID, JSONB, BOOLEAN) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION routing._trg_sync_accessibility_point_to_graph() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION routing._compute_route_from_edges(UUID, TEXT, BIGINT, DOUBLE PRECISION, BIGINT, DOUBLE PRECISION, JSONB, JSONB, TEXT, DOUBLE PRECISION, DOUBLE PRECISION) FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.calculate_route(TEXT, DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.calculate_route(TEXT, DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION, TEXT) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.calculate_route_between_buildings(TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.calculate_route_between_buildings(TEXT, TEXT, TEXT, TEXT) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.calculate_route_to_poi(TEXT, DOUBLE PRECISION, DOUBLE PRECISION, UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.calculate_route_to_poi(TEXT, DOUBLE PRECISION, DOUBLE PRECISION, UUID, TEXT) TO anon, authenticated;
