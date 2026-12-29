// Bina bilgi sayfası (T-110). Sayfası açılan binaların kodları (public.buildings.code); liste
// boşaltılınca sayfaya giden düğmeler görünmez.
export const BUILDING_INFO_CODES: string[] = ['KTU-EEMBM'];

// Asansör / engelli WC noktası, kampüsteki en yakın girişin binasına bu mesafeye (metre) kadar aittir.
// Bina içi noktalar girişten uzakta olabilir. Bu eşleşme yalnızca noktanın hangi binaya ait olduğunu
// söyler; "en yakın giriş" bilgisi değildir (o, girişin saha açıklamasından gelir).
export const ENTRANCE_MATCH_M = 45;
