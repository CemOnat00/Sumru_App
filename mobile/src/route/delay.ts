// Fixture kaynağında gerçek ağ gecikmesini taklit eder (yükleniyor durumu görünsün diye).
export const FIXTURE_DELAY_MS = 600;

export function fixtureDelay(ms = FIXTURE_DELAY_MS): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
