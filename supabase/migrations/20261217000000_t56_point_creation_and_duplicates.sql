-- T-56: Nokta ekleme backend ("beklemede" kaydı + yinelenen/yakın nokta uyarısı + fotoğraf bağlama)
-- 1) check_nearby_points: aynı türden belirli yarıçaptaki pending/approved noktaları döner
-- 2) create_accessibility_point: girişli kullanıcı için pending nokta kaydı, yakın kayıt uyarısı ve günlük ekleme sınırı
-- 3) attach_point_photo: Storage yol/uzantı doğrulamalı ve nokta başına en fazla 5 fotoğraf sınırlı fotoğraf kaydı

-- ============================================================
-- 1. YAKIN / YİNELENEN NOKTA KONTROLÜ (check_nearby_points)
-- ============================================================
CREATE OR REPLACE FUNCTION public.check_nearby_points(
  p_type TEXT,
  p_lat DOUBLE PRECISION,
  p_lng DOUBLE PRECISION,
  p_radius_m DOUBLE PRECISION DEFAULT 15.0
)
RETURNS TABLE (
  id UUID,
  type TEXT,
  lat DOUBLE PRECISION,
  lng DOUBLE PRECISION,
  description TEXT,
  status TEXT,
  distance_m DOUBLE PRECISION
)
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public, extensions
AS $$
DECLARE
  v_point extensions.geometry(Point, 4326);
  v_radius DOUBLE PRECISION;
BEGIN
  IF p_type NOT IN ('ramp', 'elevator', 'accessible_wc', 'accessible_parking') THEN
    RAISE EXCEPTION 'Geçersiz erişilebilirlik nokta türü: %', p_type
      USING ERRCODE = '22023', DETAIL = 'point.error.invalid_type';
  END IF;

  IF p_lat IS NULL OR p_lng IS NULL
     OR p_lat < -90 OR p_lat > 90
     OR p_lng < -180 OR p_lng > 180 THEN
    RAISE EXCEPTION 'Geçersiz koordinat'
      USING ERRCODE = '22023', DETAIL = 'point.error.invalid_coordinates';
  END IF;

  v_radius := GREATEST(0, LEAST(COALESCE(p_radius_m, 15.0), 200.0));
  v_point := extensions.ST_SetSRID(extensions.ST_MakePoint(p_lng, p_lat), 4326);

  RETURN QUERY
  SELECT
    p.id,
    p.type,
    p.lat,
    p.lng,
    p.description,
    p.status,
    ROUND(
      extensions.ST_Distance(
        p.location::extensions.geography,
        v_point::extensions.geography
      )::numeric,
      1
    )::DOUBLE PRECISION AS distance_m
  FROM public.accessibility_points p
  WHERE p.type = p_type
    AND p.status IN ('pending', 'approved')
    AND extensions.ST_DWithin(
      p.location::extensions.geography,
      v_point::extensions.geography,
      v_radius
    )
  ORDER BY distance_m ASC
  LIMIT 5;
END;
$$;

REVOKE ALL ON FUNCTION public.check_nearby_points(TEXT, DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.check_nearby_points(TEXT, DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION) TO anon, authenticated;

-- ============================================================
-- 2. NOKTA EKLEME RPC'Sİ (create_accessibility_point)
-- ============================================================
CREATE OR REPLACE FUNCTION public.create_accessibility_point(
  p_type TEXT,
  p_lat DOUBLE PRECISION,
  p_lng DOUBLE PRECISION,
  p_description TEXT,
  p_slope_pct NUMERIC DEFAULT NULL,
  p_width_cm NUMERIC DEFAULT NULL,
  p_campus_slug TEXT DEFAULT 'ktu-kanuni',
  p_confirm_duplicate BOOLEAN DEFAULT FALSE,
  p_duplicate_radius_m DOUBLE PRECISION DEFAULT 15.0
)
RETURNS TABLE (
  id UUID,
  campus_id UUID,
  type TEXT,
  lat DOUBLE PRECISION,
  lng DOUBLE PRECISION,
  description TEXT,
  status TEXT,
  slope_pct NUMERIC(5, 2),
  width_cm NUMERIC(6, 2),
  created_by UUID,
  created_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ
)
LANGUAGE plpgsql
VOLATILE
SECURITY INVOKER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid UUID;
  v_campus_id UUID;
  v_point extensions.geometry(Point, 4326);
  v_desc TEXT;
  v_daily_count INTEGER;
  v_near_count INTEGER;
  v_near_dist DOUBLE PRECISION;
  v_radius DOUBLE PRECISION;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Nokta eklemek için giriş yapmanız gerekir'
      USING ERRCODE = '42501', DETAIL = 'point.error.auth_required';
  END IF;

  IF p_type IS NULL OR p_type NOT IN ('ramp', 'elevator', 'accessible_wc', 'accessible_parking') THEN
    RAISE EXCEPTION 'Geçersiz erişilebilirlik nokta türü: %', p_type
      USING ERRCODE = '22023', DETAIL = 'point.error.invalid_type';
  END IF;

  IF p_lat IS NULL OR p_lng IS NULL
     OR p_lat < -90 OR p_lat > 90
     OR p_lng < -180 OR p_lng > 180 THEN
    RAISE EXCEPTION 'Geçersiz koordinat'
      USING ERRCODE = '22023', DETAIL = 'point.error.invalid_coordinates';
  END IF;

  v_desc := btrim(COALESCE(p_description, ''));
  IF length(v_desc) = 0 THEN
    RAISE EXCEPTION 'Açıklama alanı zorunludur'
      USING ERRCODE = '23514', DETAIL = 'point.error.description_required';
  END IF;

  IF length(v_desc) > 500 THEN
    RAISE EXCEPTION 'Açıklama en fazla 500 karakter olabilir'
      USING ERRCODE = '23514', DETAIL = 'point.error.description_too_long';
  END IF;

  SELECT c.id INTO v_campus_id
  FROM public.campuses c
  WHERE c.slug = COALESCE(NULLIF(btrim(p_campus_slug), ''), 'ktu-kanuni')
  LIMIT 1;

  IF v_campus_id IS NULL THEN
    RAISE EXCEPTION 'Kampüs bulunamadı: %', p_campus_slug
      USING ERRCODE = '22023', DETAIL = 'point.error.campus_not_found';
  END IF;

  -- Kötüye kullanım koruması: moderatör olmayan kullanıcı günde en fazla 20 nokta ekleyebilir
  IF NOT public.is_moderator() THEN
    SELECT count(*) INTO v_daily_count
    FROM public.accessibility_points p
    WHERE p.created_by = v_uid
      AND p.created_at >= NOW() - INTERVAL '24 hours';

    IF v_daily_count >= 20 THEN
      RAISE EXCEPTION 'Günlük nokta ekleme sınırına (20) ulaştınız'
        USING ERRCODE = 'P0001', DETAIL = 'point.error.daily_limit_exceeded';
    END IF;
  END IF;

  v_point := extensions.ST_SetSRID(extensions.ST_MakePoint(p_lng, p_lat), 4326);
  v_radius := GREATEST(0, LEAST(COALESCE(p_duplicate_radius_m, 15.0), 200.0));

  -- Yinelenen kayıt uyarısı: p_confirm_duplicate=false ise aynı türden yakın kayıt varsa uyar
  IF NOT COALESCE(p_confirm_duplicate, FALSE) AND v_radius > 0 THEN
    SELECT count(*), MIN(n.distance_m)
    INTO v_near_count, v_near_dist
    FROM public.check_nearby_points(p_type, p_lat, p_lng, v_radius) n;

    IF v_near_count > 0 THEN
      RAISE EXCEPTION 'Bu konumun % metre yakınında aynı türden % kayıt zaten var', v_near_dist, v_near_count
        USING ERRCODE = '23505',
              DETAIL = 'point.error.nearby_duplicate',
              HINT = 'Yakın kayıtları check_nearby_points ile inceleyip onaylarsanız p_confirm_duplicate=true gönderin.';
    END IF;
  END IF;

  RETURN QUERY
  INSERT INTO public.accessibility_points (
    campus_id,
    type,
    location,
    description,
    status,
    slope_pct,
    width_cm,
    created_by
  )
  VALUES (
    v_campus_id,
    p_type,
    v_point,
    v_desc,
    'pending',
    p_slope_pct,
    p_width_cm,
    v_uid
  )
  RETURNING
    accessibility_points.id,
    accessibility_points.campus_id,
    accessibility_points.type,
    accessibility_points.lat,
    accessibility_points.lng,
    accessibility_points.description,
    accessibility_points.status,
    accessibility_points.slope_pct,
    accessibility_points.width_cm,
    accessibility_points.created_by,
    accessibility_points.created_at,
    accessibility_points.updated_at;
END;
$$;

REVOKE ALL ON FUNCTION public.create_accessibility_point(
  TEXT, DOUBLE PRECISION, DOUBLE PRECISION, TEXT, NUMERIC, NUMERIC, TEXT, BOOLEAN, DOUBLE PRECISION
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_accessibility_point(
  TEXT, DOUBLE PRECISION, DOUBLE PRECISION, TEXT, NUMERIC, NUMERIC, TEXT, BOOLEAN, DOUBLE PRECISION
) TO authenticated;

-- ============================================================
-- 3. FOTOĞRAF KAYDI BAĞLAMA RPC'Sİ (attach_point_photo)
-- ============================================================
CREATE OR REPLACE FUNCTION public.attach_point_photo(
  p_point_id UUID,
  p_storage_path TEXT
)
RETURNS TABLE (
  id UUID,
  point_id UUID,
  storage_path TEXT,
  uploaded_by UUID,
  created_at TIMESTAMPTZ
)
LANGUAGE plpgsql
VOLATILE
SECURITY INVOKER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid UUID;
  v_path TEXT;
  v_photo_count INTEGER;
  v_expected_prefix TEXT;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Fotoğraf eklemek için giriş yapmanız gerekir'
      USING ERRCODE = '42501', DETAIL = 'photo.error.auth_required';
  END IF;

  IF p_point_id IS NULL THEN
    RAISE EXCEPTION 'Nokta kimliği zorunludur'
      USING ERRCODE = '22023', DETAIL = 'photo.error.point_required';
  END IF;

  v_path := btrim(COALESCE(p_storage_path, ''));
  IF length(v_path) = 0 OR position('..' in v_path) > 0 OR left(v_path, 1) = '/' THEN
    RAISE EXCEPTION 'Geçersiz fotoğraf yolu'
      USING ERRCODE = '23514', DETAIL = 'photo.error.invalid_path';
  END IF;

  IF lower(v_path) !~ '\.(jpg|jpeg|png|webp)$' THEN
    RAISE EXCEPTION 'Yalnızca JPEG, PNG veya WebP fotoğraf yüklenebilir'
      USING ERRCODE = '23514', DETAIL = 'photo.error.invalid_extension';
  END IF;

  v_expected_prefix := v_uid::text || '/' || p_point_id::text || '/';
  IF NOT public.is_moderator() AND left(v_path, length(v_expected_prefix)) <> v_expected_prefix THEN
    RAISE EXCEPTION 'Fotoğraf yolu {user_id}/{point_id}/ kuralına uymalıdır'
      USING ERRCODE = '23514', DETAIL = 'photo.error.invalid_folder';
  END IF;

  SELECT count(*) INTO v_photo_count
  FROM public.point_photos ph
  WHERE ph.point_id = p_point_id;

  IF v_photo_count >= 5 THEN
    RAISE EXCEPTION 'Bir noktaya en fazla 5 fotoğraf eklenebilir'
      USING ERRCODE = '23514', DETAIL = 'photo.error.max_photos_reached';
  END IF;

  RETURN QUERY
  INSERT INTO public.point_photos (point_id, storage_path, uploaded_by)
  VALUES (p_point_id, v_path, v_uid)
  RETURNING
    point_photos.id,
    point_photos.point_id,
    point_photos.storage_path,
    point_photos.uploaded_by,
    point_photos.created_at;
END;
$$;

REVOKE ALL ON FUNCTION public.attach_point_photo(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.attach_point_photo(UUID, TEXT) TO authenticated;
