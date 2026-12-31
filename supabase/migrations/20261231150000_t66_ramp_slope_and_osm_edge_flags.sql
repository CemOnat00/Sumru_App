-- T-66 / PR #40 İnceleme Düzeltmeleri:
--   1. Eğimi boş (`slope_pct IS NULL`) onaylı rampalar dış yol ağına baypas geçişi eklemez.
--   2. `routing.outdoor_edges` tablosuna `osm_wheelchair` (`TEXT`) ve `has_ramp` (`BOOLEAN`)
--      sütunları eklenir; böylece `recompute_edge_costs`:
--        - `osm_wheelchair = 'no'` kenarlarını genişlik/eğim dolu olsa bile kapalı (-1) tutar,
--        - `osm_wheelchair = 'limited'` kenarlarını zorlu (difficult) olarak korur,
--        - `is_stairs = TRUE AND has_ramp = TRUE` kenarlarını sıkı eşik sonrası baz eşikte
--          tekrar doğru biçimde açar.

-- =============================================================================
-- 1. Yeni kalıcı sütunlar (idempotent) + mevcut satırlar için güvenli geri dolum
-- =============================================================================
ALTER TABLE routing.outdoor_edges
  ADD COLUMN IF NOT EXISTS osm_wheelchair TEXT,
  ADD COLUMN IF NOT EXISTS has_ramp BOOLEAN NOT NULL DEFAULT FALSE;

UPDATE routing.outdoor_edges
SET has_ramp = TRUE
WHERE is_stairs = TRUE
  AND accessibility_point_id IS NULL
  AND has_ramp = FALSE
  AND (wheelchair_cost > 0 OR wheelchair_reverse_cost > 0);

UPDATE routing.outdoor_edges
SET osm_wheelchair = 'no'
WHERE accessibility_point_id IS NULL
  AND osm_wheelchair IS NULL
  AND is_stairs = FALSE
  AND slope_pct IS NULL
  AND width_cm IS NULL
  AND curb_height_cm IS NULL
  AND wheelchair_cost < 0
  AND wheelchair_reverse_cost < 0;

-- =============================================================================
-- 2. Profil Parametreli Kenar Maliyet Fonksiyonu (`osm_wheelchair` + `has_ramp` destekli)
-- =============================================================================
DROP FUNCTION IF EXISTS routing._compute_profile_edge_costs(
  DOUBLE PRECISION, BOOLEAN, DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION,
  TEXT, BOOLEAN, TEXT, JSONB
);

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
  p_osm_wheelchair TEXT DEFAULT NULL,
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

  v_wc_tag    TEXT := LOWER(NULLIF(btrim(COALESCE(p_osm_wheelchair, '')), ''));
  v_abs_slope DOUBLE PRECISION;
  v_curb_imp  BOOLEAN;
  v_curb_diff BOOLEAN;
  v_width_diff BOOLEAN;
  v_wc_limited BOOLEAN := (COALESCE(LOWER(btrim(p_osm_wheelchair)), '') = 'limited');
  v_has_ramp  BOOLEAN := COALESCE(p_has_ramp, FALSE) OR LOWER(COALESCE(p_highway, '')) IN ('ramp', 'elevator');
  v_base_mult DOUBLE PRECISION;
  v_fwd_mult  DOUBLE PRECISION;
  v_rev_mult  DOUBLE PRECISION;
  v_is_diff_slope BOOLEAN;
  v_up_mult   DOUBLE PRECISION;
  v_dn_mult   DOUBLE PRECISION;
BEGIN
  IF p_profile = 'standart' THEN
    fwd_cost := v_eff_len;
    rev_cost := v_eff_len;
    cost_status := 'passable';
    RETURN;
  END IF;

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
  ELSIF v_wc_tag = 'no' THEN
    cost_status := 'impassable';
  ELSIF p_width_cm IS NOT NULL AND p_width_cm <= v_w_imp THEN
    cost_status := 'impassable';
  ELSIF v_abs_slope IS NOT NULL AND v_abs_slope >= v_s_imp THEN
    cost_status := 'impassable';
  ELSIF v_curb_imp THEN
    cost_status := 'impassable';
  ELSIF v_wc_limited OR v_width_diff OR (v_abs_slope IS NOT NULL AND v_abs_slope > v_s_pass) OR v_curb_diff THEN
    cost_status := 'difficult';
  ELSIF v_wc_tag = 'yes' OR p_width_cm IS NOT NULL OR p_slope_pct IS NOT NULL OR p_curb_height_cm IS NOT NULL OR v_has_ramp THEN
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
      v_fwd_mult := CASE WHEN NOT v_is_diff_slope THEN GREATEST(v_base_mult, v_up_mult) ELSE v_up_mult END;
      v_rev_mult := CASE
        WHEN cost_status = 'difficult' AND NOT v_curb_diff AND NOT v_width_diff AND NOT v_wc_limited THEN v_dn_mult
        ELSE GREATEST(v_base_mult, v_dn_mult)
      END;
    ELSE
      v_fwd_mult := CASE
        WHEN cost_status = 'difficult' AND NOT v_curb_diff AND NOT v_width_diff AND NOT v_wc_limited THEN v_dn_mult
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
-- 3. Onaylı Dış Rampa Senkronizasyonu (`slope_pct IS NOT NULL` zorunlu)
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

  DELETE FROM routing.outdoor_edges
  WHERE campus_id = p_campus_id
    AND accessibility_point_id IS NOT NULL;

  -- Yalnızca onaylı, dış mekân (`type = 'ramp'`), `affects_routing = TRUE` VE eğimi ölçülmüş
  -- (`slope_pct IS NOT NULL`) rampalar geçiş olarak eklenir; hem `affects_routing = FALSE`
  -- rampalar (T-59) hem de eğimi bilinmeyen rampalar merdiven açmaz.
  FOR v_ap IN
    SELECT id, type, location, description, slope_pct::double precision AS slope_pct, width_cm::double precision AS width_cm
    FROM public.accessibility_points
    WHERE campus_id = p_campus_id
      AND status = 'approved'
      AND type = 'ramp'
      AND affects_routing
      AND slope_pct IS NOT NULL
    ORDER BY created_at, id
  LOOP
    v_hw := 'ramp';
    v_slope := v_ap.slope_pct;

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
        v_len_m, FALSE, v_slope, v_ap.width_cm, 0.0, v_hw, TRUE, 'hareket_kisitli', v_cfg, NULL
      ) c;

      INSERT INTO routing.outdoor_edges (
        campus_id, source, target, geom, length_m,
        is_stairs, has_ramp, osm_wheelchair, slope_pct, width_cm, curb_height_cm,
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
        TRUE,
        NULL,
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
        v_len_m, FALSE, v_slope, v_ap.width_cm, 0.0, v_hw, TRUE, 'hareket_kisitli', v_cfg, NULL
      ) c;

      INSERT INTO routing.outdoor_edges (
        campus_id, source, target, geom, length_m,
        is_stairs, has_ramp, osm_wheelchair, slope_pct, width_cm, curb_height_cm,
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
        TRUE,
        NULL,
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
-- 4. Kenar Maliyetlerini Yeniden Hesaplama (`has_ramp` ve `osm_wheelchair` doğrudan okunur)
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
      e2.has_ramp,
      'hareket_kisitli',
      v_hk_cfg,
      e2.osm_wheelchair
    ) c
    WHERE e2.campus_id = p_campus_id
      AND e2.accessibility_point_id IS NULL
  )
  UPDATE routing.outdoor_edges e
  SET
    wheelchair_cost = computed.fwd_cost,
    wheelchair_reverse_cost = computed.rev_cost
  FROM computed
  WHERE e.id = computed.id;
  GET DIAGNOSTICS v_edges_updated = ROW_COUNT;

  v_passages := routing.sync_approved_accessibility_points(p_campus_id, v_hk_cfg);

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
-- 5. Yetki Sertleştirmesi
-- =============================================================================
REVOKE ALL ON FUNCTION routing._compute_profile_edge_costs(
  DOUBLE PRECISION, BOOLEAN, DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION,
  TEXT, BOOLEAN, TEXT, JSONB, TEXT
) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION routing.sync_approved_accessibility_points(UUID, JSONB) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION routing.recompute_edge_costs(UUID, JSONB, BOOLEAN) FROM PUBLIC, anon, authenticated;
