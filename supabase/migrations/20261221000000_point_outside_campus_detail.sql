-- T-56 takibi (PR #32 incelemesi): kampüs dışı hatasına makinece okunabilir anahtar.
-- Önceden tetikleyici yalnızca 23514 + Türkçe mesaj veriyordu; PostgREST tetikleyici adını
-- döndürmediği için istemci bu hatayı diğer 23514 hatalarından ayıramıyordu.
-- Artık diğer RPC hatalarıyla aynı biçimde DETAIL = 'point.error.outside_campus' döner.
-- Davranış değişmez: kampüs dışındaki kayıt yine reddedilir.

CREATE OR REPLACE FUNCTION public.enforce_point_within_campus()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, extensions
AS $$
DECLARE
  v_inside BOOLEAN;
BEGIN
  SELECT extensions.ST_Covers(c.boundary, NEW.location)
  INTO v_inside
  FROM public.campuses c
  WHERE c.id = NEW.campus_id;

  IF NOT COALESCE(v_inside, FALSE) THEN
    RAISE EXCEPTION 'Nokta konumu seçilen kampüs sınırının dışında'
      USING ERRCODE = '23514', DETAIL = 'point.error.outside_campus';
  END IF;

  RETURN NEW;
END;
$$;
