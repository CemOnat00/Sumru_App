// Rota profili değerleri (tek yer). `standart` RPC'de geçerli bir değerdir; Dönem 1'de seçenek
// olarak "Yakında" gösterilir (Figma F1, kart T-103).
export const PROFILE_CODES = [
  'hareket_kisitli',
  'gorme_engelli',
  'isitme_engelli',
  'basit_mod',
  'standart',
] as const;

export type ProfileCode = (typeof PROFILE_CODES)[number];

export const DEFAULT_PROFILE: ProfileCode = 'hareket_kisitli';

// Dönem 1'de işlevsel (seçilince rotaya giden) profiller.
const ACTIVE_PROFILES: readonly ProfileCode[] = ['hareket_kisitli'];

// `standart`: Dönem 2'ye hazırlık (Dönem 1'de rotaya yalnızca hareket_kisitli gider).
export type RouteProfile = 'hareket_kisitli' | 'standart';

export function isProfileCode(value: unknown): value is ProfileCode {
  return typeof value === 'string' && (PROFILE_CODES as readonly string[]).includes(value);
}

export function isActiveProfile(code: ProfileCode): boolean {
  return ACTIVE_PROFILES.includes(code);
}

// Rota hesabına giden profil: etkin olmayan seçimde en güvenli rota (hareket kısıtlı).
export function routeProfileFor(code: ProfileCode): RouteProfile {
  return isActiveProfile(code) ? (code as RouteProfile) : 'hareket_kisitli';
}
