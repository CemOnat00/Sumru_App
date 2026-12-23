import type { Bbox } from '@/points/bbox';

// Kampüs sınır kutusu (nokta listesi sorgusu için). Kaynak: supabase/seed.sql ve
// routing/config/ktu_kanuni_polygon.geojson içindeki 13 noktalı kampüs poligonunun sınır kutusu:
// boylam 39.7640-39.7779, enlem 40.9912-40.9997. Kenarlardaki noktalar kaçmasın diye her yönde
// 0.001° (~110 m) pay eklidir. Poligon değişirse bu değerler de elle güncellenir (TD-21 notu);
// kampüs değerleri bu ayar dosyası dışında koda yazılmaz.
export const CAMPUS_BBOX: Bbox = {
  minLng: 39.763,
  minLat: 40.9902,
  maxLng: 39.7789,
  maxLat: 41.0007,
};

// "Haritada göster" sonrası en geniş görünür alan (derece); harita bundan genişse bu düzeye
// yakınlaştırılır, daha yakınsa yakınlık korunur.
export const FOCUS_MAX_DELTA = 0.004;

// Rota ve yer RPC'lerine gönderilen kampüs kimliği (public.campuses.slug). Kaynak: supabase/seed.sql
// ve routing/config/focus_buildings_ktu_kanuni.json (campus_slug). Başka kampüs eklenirse buradan seçilir.
export const CAMPUS_SLUG = 'ktu-kanuni';

export function isWithinCampusBbox(lat: number, lng: number): boolean {
  return (
    lat >= CAMPUS_BBOX.minLat &&
    lat <= CAMPUS_BBOX.maxLat &&
    lng >= CAMPUS_BBOX.minLng &&
    lng <= CAMPUS_BBOX.maxLng
  );
}
