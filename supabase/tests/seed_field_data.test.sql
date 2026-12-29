-- T-61: örnek saha seed'i iki kez uygulandıktan sonra beklenen durum (CI).
-- Girişler bina kodu + etiketle upsert edilir (çoğalmaz), POI'ler adlandırılan girişe bağlanır.
DO $$
DECLARE
  v_count INT;
  v_label TEXT;
BEGIN
  SELECT COUNT(*) INTO v_count
  FROM public.building_entrances e JOIN public.buildings b ON b.id = e.building_id
  WHERE b.code = 'KTU-EEMBM';
  IF v_count <> 2 THEN
    RAISE EXCEPTION 'EEM/BM giriş sayısı 2 olmalı, % bulundu (upsert çoğalttı mı?)', v_count;
  END IF;

  SELECT e.description INTO v_label
  FROM public.building_entrances e JOIN public.buildings b ON b.id = e.building_id
  WHERE b.code = 'KTU-EEMBM' AND e.label = 'EEM/BM İkincil Giriş (1. Kat)';
  IF v_label NOT LIKE E'Kat: 1. kat\nBasamak:%' THEN
    RAISE EXCEPTION 'Giriş açıklaması güncellenmedi: %', v_label;
  END IF;

  SELECT e.label INTO v_label
  FROM public.pois p JOIN public.building_entrances e ON e.id = p.default_entrance_id
  WHERE p.name = 'Elektrik-Elektronik ve Bilgisayar Mühendisliği';
  IF v_label IS DISTINCT FROM 'EEM/BM Ana Giriş (Zemin Kat)' THEN
    RAISE EXCEPTION 'POI adlandırılan girişe bağlanmadı: %', v_label;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.building_entrances e JOIN public.buildings b ON b.id = e.building_id
    WHERE b.code = 'KTU-EEMBM' AND e.is_accessible
  ) THEN
    RAISE EXCEPTION 'EEM/BM girişlerinden biri erişilebilir görünüyor (ölçümde basamaksız giriş yok)';
  END IF;

  SELECT COUNT(*) INTO v_count FROM public.pois;
  IF v_count <> 5 THEN
    RAISE EXCEPTION 'POI sayısı 5 olmalı (--reset tekrarında), % bulundu', v_count;
  END IF;

  SELECT COUNT(*) INTO v_count FROM public.accessibility_points WHERE created_by IS NULL;
  IF v_count <> 4 THEN
    RAISE EXCEPTION 'Ekip noktası sayısı 4 olmalı, % bulundu', v_count;
  END IF;

  RAISE NOTICE 'seed_field_data.test.sql: PASS';
END $$;
