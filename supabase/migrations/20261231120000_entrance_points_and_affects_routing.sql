-- T-59: Bina girişleri fotoğraflı nokta olarak; rota grafına geçiş açmayan rampalar.
--   1. 'entrance' nokta türü. Yalnızca ekip verisidir: create_accessibility_point bu türü kabul etmez,
--      kısıt da doğrudan INSERT ile kullanıcı kaydı açılmasını engeller.
--   2. `affects_routing`: FALSE olan rampa haritada görünür ama grafa geçiş eklemez. Eşitleme rampayı
--      20 m içindeki en yakın engelle eşler; başka bir merdivenin yakınındaki rampa (Makine kantini)
--      o merdiveni yanlışlıkla geçilebilir yapar.

ALTER TABLE public.accessibility_points
  DROP CONSTRAINT accessibility_points_type_check,
  ADD CONSTRAINT accessibility_points_type_check
    CHECK (type IN ('ramp', 'elevator', 'accessible_wc', 'accessible_parking', 'entrance')),
  ADD CONSTRAINT accessibility_points_entrance_team_only
    CHECK (type <> 'entrance' OR created_by IS NULL),
  ADD COLUMN affects_routing BOOLEAN NOT NULL DEFAULT TRUE;

COMMENT ON COLUMN public.accessibility_points.affects_routing IS
  'FALSE ise onaylı rampa rota grafına geçiş olarak eklenmez (yalnızca haritada gösterilir).';

-- 20261217120000 sürümüyle aynı; tek fark döngüdeki `affects_routing` koşulu.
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
      AND affects_routing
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
