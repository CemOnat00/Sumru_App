-- T-53 & T-55: RLS, Auth tetikleyicisi, Storage/Fotoğraf, Kampüs sınırı, BBOX ve Nokta Detayı testleri
-- Tüm işlemler ROLLBACK ile geri alınır; veritabanında kalıcı test verisi bırakmaz.

BEGIN;

DO $$
DECLARE
  v_campus_id UUID;
  v_user_a UUID := '11111111-1111-1111-1111-111111111111';
  v_user_b UUID := '22222222-2222-2222-2222-222222222222';
  v_mod    UUID := '33333333-3333-3333-3333-333333333333';
  v_point_pending  UUID;
  v_point_rejected UUID;
  v_point_user_b   UUID;
  v_count INTEGER;
  v_rows  INTEGER;
  v_role  TEXT;
  v_lat   DOUBLE PRECISION;
  v_lng   DOUBLE PRECISION;
  v_blocked BOOLEAN;
  v_detail RECORD;
  v_err_detail TEXT;
  v_bucket RECORD;
  v_created RECORD;
  v_photo_rec RECORD;
  v_storage_path_a TEXT;
  v_storage_path_b TEXT;
  v_point_created UUID;
BEGIN
  -- 0. Kampüs hazırlığı
  SELECT id INTO v_campus_id FROM public.campuses WHERE slug = 'ktu-kanuni' LIMIT 1;
  IF v_campus_id IS NULL THEN
    INSERT INTO public.campuses (slug, name, boundary, center)
    VALUES (
      'test-campus',
      'Test Kampüsü',
      extensions.ST_GeomFromText('POLYGON((39.76 40.99, 39.78 40.99, 39.78 41.00, 39.76 41.00, 39.76 40.99))', 4326),
      extensions.ST_SetSRID(extensions.ST_MakePoint(39.77, 40.995), 4326)
    )
    RETURNING id INTO v_campus_id;
  END IF;

  -- 1. Test kullanıcıları + Auth -> profiles tetikleyici testi
  INSERT INTO auth.users (id, email)
  VALUES
    (v_user_a, 'user_a@test.local'),
    (v_user_b, 'user_b@test.local'),
    (v_mod,    'mod@test.local');

  SELECT role INTO v_role FROM public.profiles WHERE id = v_user_a;
  IF v_role IS DISTINCT FROM 'user' THEN
    RAISE EXCEPTION 'FAIL [1]: on_auth_user_created tetikleyicisi user rolü oluşturmadı';
  END IF;

  UPDATE public.profiles SET role = 'moderator' WHERE id = v_mod;

  -- Ön veri: user_a'nın 1 pending, 1 rejected noktası + her birine 1 fotoğraf
  INSERT INTO public.accessibility_points (campus_id, type, location, description, status, created_by)
  VALUES (
    v_campus_id, 'ramp',
    extensions.ST_SetSRID(extensions.ST_MakePoint(39.771, 40.995), 4326),
    'Seed pending rampa', 'pending', v_user_a
  )
  RETURNING id, lat, lng INTO v_point_pending, v_lat, v_lng;

  IF abs(v_lat - 40.995) > 0.0001 OR abs(v_lng - 39.771) > 0.0001 THEN
    RAISE EXCEPTION 'FAIL [1b]: lat/lng generated sütunları yanlış hesaplandı (%, %)', v_lat, v_lng;
  END IF;

  INSERT INTO public.accessibility_points (campus_id, type, location, description, status, created_by)
  VALUES (
    v_campus_id, 'elevator',
    extensions.ST_SetSRID(extensions.ST_MakePoint(39.772, 40.996), 4326),
    'Reddedilen asansör', 'rejected', v_user_a
  )
  RETURNING id INTO v_point_rejected;

  INSERT INTO public.point_photos (point_id, storage_path, uploaded_by)
  VALUES
    (v_point_pending,  v_user_a::text || '/' || v_point_pending::text  || '/1.jpg', v_user_a),
    (v_point_rejected, v_user_a::text || '/' || v_point_rejected::text || '/2.jpg', v_user_a);

  -- 1c. point-photos Storage bucket ayarları ve handle_new_user() RPC yetki kontrolü
  PERFORM set_config('storage.allow_delete_query', 'true', true);

  SELECT id, public, file_size_limit, allowed_mime_types
  INTO v_bucket
  FROM storage.buckets
  WHERE id = 'point-photos';

  IF v_bucket.id IS NULL
     OR v_bucket.public IS DISTINCT FROM TRUE
     OR v_bucket.file_size_limit IS DISTINCT FROM 5242880
     OR NOT (v_bucket.allowed_mime_types @> ARRAY['image/jpeg', 'image/png', 'image/webp']) THEN
    RAISE EXCEPTION 'FAIL [1c]: point-photos Storage bucket yapılandırması beklenenle uyuşmuyor';
  END IF;

  IF has_function_privilege('anon', 'public.handle_new_user()', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.handle_new_user()', 'EXECUTE') THEN
    RAISE EXCEPTION 'FAIL [1d]: handle_new_user() fonksiyonu anon/authenticated tarafından çağrılabiliyor';
  END IF;

  v_storage_path_a := v_user_a::text || '/' || v_point_pending::text || '/storage_test.jpg';
  v_storage_path_b := v_user_b::text || '/' || v_point_pending::text || '/yetkisiz_klasor.jpg';

  -- ==========================================================
  -- 2. GİRİŞ YAPMAMIŞ (anon) TESTLERİ
  -- ==========================================================
  SET LOCAL ROLE anon;

  -- 2a. Pending noktayı ve fotoğrafını okuyabilmeli
  SELECT count(*) INTO v_count FROM public.accessibility_points WHERE id = v_point_pending;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'FAIL [2a]: anon pending noktayı okuyamadı';
  END IF;

  SELECT count(*) INTO v_count FROM public.point_photos WHERE point_id = v_point_pending;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'FAIL [2a-photo]: anon pending nokta fotoğrafını okuyamadı';
  END IF;

  -- 2b. Reddedilen noktayı ve fotoğrafını görmemeli
  SELECT count(*) INTO v_count FROM public.accessibility_points WHERE id = v_point_rejected;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'FAIL [2b]: anon rejected noktayı görebiliyor';
  END IF;

  SELECT count(*) INTO v_count FROM public.point_photos WHERE point_id = v_point_rejected;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'FAIL [2b-photo]: anon rejected nokta fotoğrafını görebiliyor';
  END IF;

  -- 2c. points_in_bbox RPC'si anon ile çalışmalı ve rejected döndürmemeli
  SELECT count(*) INTO v_count
  FROM public.points_in_bbox(39.760, 40.985, 39.785, 41.005, ARRAY['ramp', 'elevator'])
  WHERE id = v_point_pending;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'FAIL [2c-bbox]: points_in_bbox pending noktayı döndürmedi';
  END IF;

  SELECT count(*) INTO v_count
  FROM public.points_in_bbox(39.760, 40.985, 39.785, 41.005)
  WHERE id = v_point_rejected;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'FAIL [2c-bbox-rej]: points_in_bbox rejected noktayı sızdırdı';
  END IF;

  -- 2c-filtre & kutu dışı: tür filtresi eşleşmeyince ve bbox dışında 0 dönmeli
  SELECT count(*) INTO v_count
  FROM public.points_in_bbox(39.760, 40.985, 39.785, 41.005, ARRAY['elevator'])
  WHERE id = v_point_pending;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'FAIL [2c-bbox-type]: points_in_bbox tür filtresi rampayı dışlamadı';
  END IF;

  SELECT count(*) INTO v_count
  FROM public.points_in_bbox(39.700, 40.900, 39.710, 40.910)
  WHERE id = v_point_pending;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'FAIL [2c-bbox-out]: points_in_bbox kutu dışındaki noktayı döndürdü';
  END IF;

  -- 2f. get_point_detail RPC'si anon ile pending noktayı fotoğraf ve oy sayılarıyla döndürmeli, rejected döndürmemeli
  SELECT * INTO v_detail FROM public.get_point_detail(v_point_pending);
  IF v_detail.id IS DISTINCT FROM v_point_pending
     OR v_detail.type IS DISTINCT FROM 'ramp'
     OR v_detail.status IS DISTINCT FROM 'pending'
     OR jsonb_array_length(v_detail.photos) <> 1
     OR v_detail.approve_count <> 0
     OR v_detail.reject_count <> 0 THEN
    RAISE EXCEPTION 'FAIL [2f-detail]: anon get_point_detail beklenen alanları döndürmedi';
  END IF;

  SELECT count(*) INTO v_count FROM public.get_point_detail(v_point_rejected);
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'FAIL [2f-detail-rej]: anon get_point_detail rejected noktayı sızdırdı';
  END IF;

  -- 2d. Nokta ekleyememeli
  v_blocked := FALSE;
  BEGIN
    INSERT INTO public.accessibility_points (campus_id, type, location, description, status)
    VALUES (
      v_campus_id, 'ramp',
      extensions.ST_SetSRID(extensions.ST_MakePoint(39.771, 40.995), 4326),
      'Anon yetkisiz ekleme', 'pending'
    );
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := TRUE;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL [2d]: anon nokta ekleyebildi';
  END IF;

  -- 2e. anon is_moderator() ve current_user_role() çağıramamalı
  v_blocked := FALSE;
  BEGIN
    PERFORM public.is_moderator();
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := TRUE;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL [2e]: anon is_moderator() fonksiyonunu çağırabildi';
  END IF;

  -- 2g. T-56: anon check_nearby_points çağırabilmeli (rejected dönmez), ama create/attach çağıramamalı
  SELECT count(*) INTO v_count
  FROM public.check_nearby_points('ramp', 40.99502, 39.77102, 20.0)
  WHERE id = v_point_pending;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'FAIL [2g-nearby]: anon check_nearby_points yakın rampayı bulamadı';
  END IF;

  SELECT count(*) INTO v_count
  FROM public.check_nearby_points('elevator', 40.99600, 39.77200, 20.0)
  WHERE id = v_point_rejected;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'FAIL [2g-nearby-rej]: anon check_nearby_points rejected noktayı sızdırdı';
  END IF;

  v_blocked := FALSE;
  BEGIN
    PERFORM * FROM public.create_accessibility_point('ramp', 40.9955, 39.7715, 'Anon RPC denemesi');
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := TRUE;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL [2g-create]: anon create_accessibility_point çağırabildi';
  END IF;

  v_blocked := FALSE;
  BEGIN
    PERFORM * FROM public.attach_point_photo(v_point_pending, v_storage_path_a);
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := TRUE;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL [2g-attach]: anon attach_point_photo çağırabildi';
  END IF;

  RESET ROLE;

  -- ==========================================================
  -- 3. NORMAL KULLANICI (user_a) TESTLERİ
  -- ==========================================================
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_user_a, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_user_a::text, true);

  -- 3a. Kendi adına pending nokta ve fotoğraf ekleyebilmeli
  INSERT INTO public.accessibility_points (campus_id, type, location, description, status, created_by)
  VALUES (
    v_campus_id, 'accessible_wc',
    extensions.ST_SetSRID(extensions.ST_MakePoint(39.773, 40.995), 4326),
    'Kütüphane giriş kat engelli WC', 'pending', v_user_a
  );

  INSERT INTO public.point_photos (point_id, storage_path, uploaded_by)
  VALUES (v_point_pending, v_user_a::text || '/' || v_point_pending::text || '/ek.jpg', v_user_a);

  -- 3b. Kendi rejected noktasını ve fotoğrafını görebilmeli
  SELECT count(*) INTO v_count FROM public.accessibility_points WHERE id = v_point_rejected;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'FAIL [3b]: kullanıcı kendi rejected noktasını göremedi';
  END IF;

  SELECT count(*) INTO v_count FROM public.point_photos WHERE point_id = v_point_rejected;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'FAIL [3b-photo]: kullanıcı kendi rejected noktasının fotoğrafını göremedi';
  END IF;

  -- 3c. Başkasının profilini görememeli
  SELECT count(*) INTO v_count FROM public.profiles WHERE id = v_user_b;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'FAIL [3c]: kullanıcı başkasının profilini görebildi';
  END IF;

  -- 3d. Başkası adına nokta ekleyememeli (created_by = user_b)
  v_blocked := FALSE;
  BEGIN
    INSERT INTO public.accessibility_points (campus_id, type, location, description, status, created_by)
    VALUES (
      v_campus_id, 'ramp',
      extensions.ST_SetSRID(extensions.ST_MakePoint(39.773, 40.995), 4326),
      'Başkası adına yetkisiz ekleme', 'pending', v_user_b
    );
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := TRUE;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL [3d]: kullanıcı başkası adına nokta ekleyebildi';
  END IF;

  -- 3e. Başkası adına fotoğraf kaydı ekleyememeli (uploaded_by = user_b)
  v_blocked := FALSE;
  BEGIN
    INSERT INTO public.point_photos (point_id, storage_path, uploaded_by)
    VALUES (v_point_pending, v_user_b::text || '/sahte.jpg', v_user_b);
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := TRUE;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL [3e]: kullanıcı başkası adına point_photos kaydı ekleyebildi';
  END IF;

  -- 3f. Kampüs sınırı dışına nokta ekleyememeli (ör. İstanbul koordinatı); istemci hatayı
  -- DETAIL anahtarıyla ayırt eder (api_contract.md §5)
  v_blocked := FALSE;
  BEGIN
    INSERT INTO public.accessibility_points (campus_id, type, location, description, status, created_by)
    VALUES (
      v_campus_id, 'ramp',
      extensions.ST_SetSRID(extensions.ST_MakePoint(29.000, 41.000), 4326),
      'Kampüs dışı nokta denemesi', 'pending', v_user_a
    );
  EXCEPTION WHEN check_violation THEN
    GET STACKED DIAGNOSTICS v_err_detail = PG_EXCEPTION_DETAIL;
    IF v_err_detail IS DISTINCT FROM 'point.error.outside_campus' THEN
      RAISE EXCEPTION 'FAIL [3f]: kampüs dışı hatasının DETAIL anahtarı yanlış: %', v_err_detail;
    END IF;
    v_blocked := TRUE;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL [3f]: kampüs sınırı dışına nokta eklenebildi';
  END IF;

  -- 3g. Doğrudan approved nokta ekleyememeli
  v_blocked := FALSE;
  BEGIN
    INSERT INTO public.accessibility_points (campus_id, type, location, description, status, created_by)
    VALUES (
      v_campus_id, 'accessible_parking',
      extensions.ST_SetSRID(extensions.ST_MakePoint(39.773, 40.995), 4326),
      'Yetkisiz onaylı nokta', 'approved', v_user_a
    );
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := TRUE;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL [3g]: normal kullanıcı doğrudan approved nokta ekleyebildi';
  END IF;

  -- 3h. Kendi rolünü moderator yapamamalı
  v_blocked := FALSE;
  BEGIN
    UPDATE public.profiles SET role = 'moderator' WHERE id = v_user_a;
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := TRUE;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL [3h]: normal kullanıcı rolünü moderator yapabildi';
  END IF;

  -- 3i. Kendi noktasına doğrulama oyu verememeli
  v_blocked := FALSE;
  BEGIN
    INSERT INTO public.verifications (point_id, user_id, vote)
    VALUES (v_point_pending, v_user_a, 'approve');
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := TRUE;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL [3i]: kullanıcı kendi noktasına oy verebildi';
  END IF;

  -- 3j. Kendi pending noktasının durumunu approved yapamamalı
  v_blocked := FALSE;
  BEGIN
    UPDATE public.accessibility_points SET status = 'approved' WHERE id = v_point_pending;
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := TRUE;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL [3j]: normal kullanıcı kendi noktasını onaylayabildi';
  END IF;

  -- 3k. Kendi rejected noktasını get_point_detail ile görebilmeli
  SELECT * INTO v_detail FROM public.get_point_detail(v_point_rejected);
  IF v_detail.id IS DISTINCT FROM v_point_rejected
     OR jsonb_array_length(v_detail.photos) <> 1 THEN
    RAISE EXCEPTION 'FAIL [3k]: kullanıcı kendi rejected noktasını get_point_detail ile göremedi';
  END IF;

  -- 3l. Storage (point-photos): kendi {user_id}/ klasörüne yazabilmeli, başkasının klasörüne yazamamalı
  INSERT INTO storage.objects (bucket_id, name, owner, owner_id)
  VALUES ('point-photos', v_storage_path_a, v_user_a, v_user_a::text);

  UPDATE storage.objects
  SET metadata = '{"cacheControl":"3600"}'::jsonb
  WHERE bucket_id = 'point-photos' AND name = v_storage_path_a;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 1 THEN
    RAISE EXCEPTION 'FAIL [3l-update]: kullanıcı kendi point-photos nesnesini güncelleyemedi';
  END IF;

  v_blocked := FALSE;
  BEGIN
    INSERT INTO storage.objects (bucket_id, name, owner, owner_id)
    VALUES ('point-photos', v_storage_path_b, v_user_a, v_user_a::text);
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := TRUE;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL [3l-other-folder]: user_a başka kullanıcının Storage klasörüne dosya ekleyebildi';
  END IF;

  -- 3m. T-56: create_accessibility_point + yakın nokta uyarısı + confirm_duplicate + attach_point_photo
  SELECT * INTO v_created
  FROM public.create_accessibility_point(
    'accessible_parking',
    40.9942,
    39.7725,
    'Mühendislik otoparkı 2 engelli park yeri',
    NULL,
    350
  );
  IF v_created.id IS NULL
     OR v_created.status IS DISTINCT FROM 'pending'
     OR v_created.created_by IS DISTINCT FROM v_user_a THEN
    RAISE EXCEPTION 'FAIL [3m-create]: create_accessibility_point pending nokta oluşturamadı';
  END IF;
  v_point_created := v_created.id;

  -- 'entrance' türü yalnızca ekip verisidir: RPC de doğrudan INSERT de reddetmeli
  v_blocked := FALSE;
  BEGIN
    PERFORM * FROM public.create_accessibility_point('entrance', 40.9950, 39.7730, 'Kullanıcı girişi');
  EXCEPTION WHEN invalid_parameter_value THEN
    v_blocked := TRUE;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL [3m-entrance-rpc]: kullanıcı entrance türünde nokta ekleyebildi';
  END IF;

  v_blocked := FALSE;
  BEGIN
    INSERT INTO public.accessibility_points (campus_id, type, location, description, status, created_by)
    VALUES (
      v_campus_id, 'entrance',
      extensions.ST_SetSRID(extensions.ST_MakePoint(39.7730, 40.9950), 4326),
      'Kullanıcı girişi', 'pending', v_user_a
    );
  EXCEPTION WHEN check_violation THEN
    v_blocked := TRUE;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL [3m-entrance-insert]: kullanıcı doğrudan INSERT ile entrance noktası ekleyebildi';
  END IF;

  -- Aynı konumda (~5 m) aynı türden ikinci kayıt p_confirm_duplicate=false ile 23505 dönmeli
  v_blocked := FALSE;
  BEGIN
    PERFORM * FROM public.create_accessibility_point(
      'accessible_parking',
      40.99423,
      39.77252,
      'Aynı otopark yinelenen deneme'
    );
  EXCEPTION WHEN unique_violation THEN
    v_blocked := TRUE;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL [3m-dup]: yakın yinelenen nokta uyarısı (23505) fırlatılmadı';
  END IF;

  -- Kullanıcı onaylarsa (p_confirm_duplicate=true) eklenebilmeli
  SELECT * INTO v_created
  FROM public.create_accessibility_point(
    'accessible_parking',
    40.99423,
    39.77252,
    'Aynı otopark ikinci giriş noktası',
    NULL,
    350,
    'ktu-kanuni',
    TRUE
  );
  IF v_created.id IS NULL OR v_created.status IS DISTINCT FROM 'pending' THEN
    RAISE EXCEPTION 'FAIL [3m-dup-ok]: p_confirm_duplicate=true ile nokta eklenemedi';
  END IF;

  -- Boş açıklama reddedilmeli
  v_blocked := FALSE;
  BEGIN
    PERFORM * FROM public.create_accessibility_point('ramp', 40.9948, 39.7730, '   ');
  EXCEPTION WHEN check_violation THEN
    v_blocked := TRUE;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL [3m-empty-desc]: boş açıklama ile create_accessibility_point geçebildi';
  END IF;

  -- attach_point_photo: geçerli yol kabul, kötü uzantı/klasör ve 6. fotoğraf reddedilmeli
  SELECT * INTO v_photo_rec
  FROM public.attach_point_photo(v_point_created, v_user_a::text || '/' || v_point_created::text || '/p1.jpg');
  IF v_photo_rec.id IS NULL THEN
    RAISE EXCEPTION 'FAIL [3m-photo-ok]: attach_point_photo geçerli fotoğrafı eklemedi';
  END IF;

  v_blocked := FALSE;
  BEGIN
    PERFORM * FROM public.attach_point_photo(v_point_created, v_user_a::text || '/' || v_point_created::text || '/evil.svg');
  EXCEPTION WHEN check_violation THEN
    v_blocked := TRUE;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL [3m-photo-ext]: geçersiz uzantı (.svg) kabul edildi';
  END IF;

  v_blocked := FALSE;
  BEGIN
    PERFORM * FROM public.attach_point_photo(v_point_created, v_user_b::text || '/' || v_point_created::text || '/wrong.jpg');
  EXCEPTION WHEN check_violation THEN
    v_blocked := TRUE;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL [3m-photo-folder]: yanlış kullanıcı klasör yolu kabul edildi';
  END IF;

  -- 4 fotoğraf daha ekleyip (toplam 5) 6. fotoğrafın reddedildiğini doğrula
  PERFORM * FROM public.attach_point_photo(v_point_created, v_user_a::text || '/' || v_point_created::text || '/p2.jpg');
  PERFORM * FROM public.attach_point_photo(v_point_created, v_user_a::text || '/' || v_point_created::text || '/p3.png');
  PERFORM * FROM public.attach_point_photo(v_point_created, v_user_a::text || '/' || v_point_created::text || '/p4.webp');
  PERFORM * FROM public.attach_point_photo(v_point_created, v_user_a::text || '/' || v_point_created::text || '/p5.jpeg');

  v_blocked := FALSE;
  BEGIN
    PERFORM * FROM public.attach_point_photo(v_point_created, v_user_a::text || '/' || v_point_created::text || '/p6.jpg');
  EXCEPTION WHEN check_violation THEN
    v_blocked := TRUE;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL [3m-photo-max]: 6. fotoğraf sınırı (5) aşılabildi';
  END IF;

  -- ==========================================================
  -- 4. BAŞKA NORMAL KULLANICI (user_b) TESTLERİ
  -- ==========================================================
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_user_b, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_user_b::text, true);

  -- 4a. Başkasının pending noktasına oy verebilmeli
  INSERT INTO public.verifications (point_id, user_id, vote)
  VALUES (v_point_pending, v_user_b, 'approve');

  -- 4b. Kendi noktasını ekleyip, verdiği oydaki point_id'yi kendi noktasına çevirememeli
  INSERT INTO public.accessibility_points (campus_id, type, location, description, status, created_by)
  VALUES (
    v_campus_id, 'ramp',
    extensions.ST_SetSRID(extensions.ST_MakePoint(39.774, 40.996), 4326),
    'User B rampası', 'pending', v_user_b
  )
  RETURNING id INTO v_point_user_b;

  v_blocked := FALSE;
  BEGIN
    UPDATE public.verifications
    SET point_id = v_point_user_b
    WHERE point_id = v_point_pending AND user_id = v_user_b;
  EXCEPTION WHEN check_violation OR insufficient_privilege THEN
    v_blocked := TRUE;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL [4b]: user_b oyunun point_id alanını kendi noktasına değiştirebildi';
  END IF;

  -- 4c. Başkasının noktasına fotoğraf ekleyememeli
  v_blocked := FALSE;
  BEGIN
    INSERT INTO public.point_photos (point_id, storage_path, uploaded_by)
    VALUES (v_point_pending, v_user_b::text || '/yetkisiz.jpg', v_user_b);
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := TRUE;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL [4c]: user_b başkasının noktasına fotoğraf ekleyebildi';
  END IF;

  -- 4d. Başkasının rejected noktasını ve fotoğrafını görememeli
  SELECT count(*) INTO v_count FROM public.accessibility_points WHERE id = v_point_rejected;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'FAIL [4d]: user_b başkasının rejected noktasını görebildi';
  END IF;

  SELECT count(*) INTO v_count FROM public.point_photos WHERE point_id = v_point_rejected;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'FAIL [4d-photo]: user_b başkasının rejected fotoğrafını görebildi';
  END IF;

  -- 4e. Başkasının noktasını güncelleyememeli (0 satır etkilenmeli)
  UPDATE public.accessibility_points
  SET description = 'Yetkisiz değişiklik'
  WHERE id = v_point_pending;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 0 THEN
    RAISE EXCEPTION 'FAIL [4e]: user_b başkasının noktasını güncelleyebildi';
  END IF;

  -- 4f. get_point_detail oy ve fotoğraf sayısını doğru göstermeli; başkasının rejected noktası ve Storage silme kapalı olmalı
  SELECT * INTO v_detail FROM public.get_point_detail(v_point_pending);
  IF v_detail.approve_count <> 1
     OR v_detail.reject_count <> 0
     OR jsonb_array_length(v_detail.photos) <> 2 THEN
    RAISE EXCEPTION 'FAIL [4f-detail]: get_point_detail approve_count=%, photos=% beklenenle uyuşmuyor',
      v_detail.approve_count, jsonb_array_length(v_detail.photos);
  END IF;

  SELECT count(*) INTO v_count FROM public.get_point_detail(v_point_rejected);
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'FAIL [4f-detail-rej]: user_b başkasının rejected noktasını get_point_detail ile görebildi';
  END IF;

  DELETE FROM storage.objects
  WHERE bucket_id = 'point-photos' AND name = v_storage_path_a;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 0 THEN
    RAISE EXCEPTION 'FAIL [4f-storage-del]: user_b başkasının Storage dosyasını silebildi';
  END IF;

  -- ==========================================================
  -- 5. MODERATÖR TESTLERİ
  -- ==========================================================
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_mod, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_mod::text, true);

  -- 5a. Reddedilen noktayı görebilmeli
  SELECT count(*) INTO v_count FROM public.accessibility_points WHERE id = v_point_rejected;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'FAIL [5a]: moderatör rejected noktayı göremedi';
  END IF;

  -- 5b. Pending noktayı onaylayabilmeli
  UPDATE public.accessibility_points
  SET status = 'approved'
  WHERE id = v_point_pending;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 1 THEN
    RAISE EXCEPTION 'FAIL [5b]: moderatör noktayı onaylayamadı';
  END IF;

  -- 5c. Moderatör rejected nokta detayını görebilmeli ve Storage dosyasını silebilmeli
  SELECT * INTO v_detail FROM public.get_point_detail(v_point_rejected);
  IF v_detail.id IS DISTINCT FROM v_point_rejected
     OR jsonb_array_length(v_detail.photos) <> 1 THEN
    RAISE EXCEPTION 'FAIL [5c-detail]: moderatör rejected nokta detayını göremedi';
  END IF;

  DELETE FROM storage.objects
  WHERE bucket_id = 'point-photos' AND name = v_storage_path_a;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 1 THEN
    RAISE EXCEPTION 'FAIL [5c-storage-del]: moderatör point-photos dosyasını silemedi';
  END IF;

  RESET ROLE;
  RAISE NOTICE 'PASS: Tüm RLS, Storage/fotoğraf, kampüs sınırı, bbox ve nokta detayı testleri başarıyla geçti.';
END $$;

ROLLBACK;