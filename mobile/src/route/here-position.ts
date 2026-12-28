// "Bulunduğum yer" konumu rota akışı boyunca (sonuç ve adım ekranları) bellekte paylaşılır; iki
// ekran ayrı okuma yapıp farklı konum bulmasın. Konum URL'ye girmez, saklanmaz, loglanmaz.
// Başlangıç seçimi yeniden gönderilince ve rota akışından çıkılınca (app/route/_layout.tsx) silinir.

export interface HerePosition {
  lat: number;
  lng: number;
}

// 5 ondalık yaklaşık 1 m: GPS titreşimi sorgu anahtarını değiştirmesin.
const DECIMALS = 1e5;
export const roundCoord = (n: number): number => Math.round(n * DECIMALS) / DECIMALS;

let current: HerePosition | null = null;

export function getHerePosition(): HerePosition | null {
  return current;
}

export function setHerePosition(p: HerePosition): HerePosition {
  current = { lat: roundCoord(p.lat), lng: roundCoord(p.lng) };
  return current;
}

export function clearHerePosition(): void {
  current = null;
}
