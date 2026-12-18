import * as Linking from 'expo-linking';

// Şifre sıfırlama e-postasındaki bağlantının uygulamada açılacağı rota (app.config.ts scheme: sumru).
// Kurulu uygulamada `sumru://auth/reset-password`, Expo Go'da `exp://<adres>/--/auth/reset-password`
// olur. Bu adres(ler) Supabase panelinde Authentication -> URL Configuration -> Redirect URLs
// listesine eklenmelidir; eklenmezse Supabase bağlantıyı Site URL'ye yönlendirir.
export const PASSWORD_RESET_PATH = 'auth/reset-password';

// supabase-js PKCE akışında aynı anda birden çok istek varsa bağlantıya eklenen akış kimliği.
const PKCE_FLOW_ID_PARAM = 'sb_flow_id';

export function passwordResetRedirectUrl(): string {
  return Linking.createURL(PASSWORD_RESET_PATH);
}

// Güvenlik (PR #27 incelemesi): istemci PKCE akışındadır (src/lib/supabase.ts). Bağlantıdan yalnızca
// tek kullanımlık `code` kabul edilir; bu kod yalnızca isteği yapan cihazda saklanan code_verifier
// ile oturuma çevrilebilir. URL'de doğrudan gelen access/refresh belirteçleri (implicit akış) ASLA
// oturum olarak kurulmaz: başka bir uygulama ya da web sayfası böyle bir bağlantı açarak kullanıcının
// oturumunu kendi hesabıyla değiştirebilirdi.
export type AuthCallback =
  | { kind: 'code'; code: string; flowId: string | null; type: string | null }
  | { kind: 'tokens' }
  | { kind: 'error'; errorCode: string | null }
  | { kind: 'empty' };

function parseParams(part: string): Map<string, string> {
  const params = new Map<string, string>();
  for (const pair of part.split('&')) {
    if (!pair) continue;
    const eq = pair.indexOf('=');
    const rawKey = eq === -1 ? pair : pair.slice(0, eq);
    const rawValue = eq === -1 ? '' : pair.slice(eq + 1);
    try {
      params.set(
        decodeURIComponent(rawKey.replace(/\+/g, ' ')),
        decodeURIComponent(rawValue.replace(/\+/g, ' ')),
      );
    } catch {
      // Bozuk kodlanmış parametre yok sayılır.
    }
  }
  return params;
}

function withoutParams(url: string): string {
  return (url.split(/[?#]/, 1)[0] ?? '').replace(/\/+$/, '');
}

// Bağlantı tam olarak bu uygulamanın sıfırlama adresi mi? Scheme, host ve yol
// passwordResetRedirectUrl() ile birebir karşılaştırılır (yalnızca "…/auth/reset-password ile biter"
// yetmez). Expo Go adresi (exp://) yalnızca geliştirme derlemesinde kabul edilir.
export function isPasswordResetUrl(url: string | null | undefined): url is string {
  if (!url) return false;
  if (!__DEV__ && /^exp:/i.test(url)) return false;
  const expected = withoutParams(passwordResetRedirectUrl());
  if (!__DEV__ && /^exp:/i.test(expected)) return false;
  return withoutParams(url) === expected;
}

// Supabase'in yönlendirdiği bağlantıdan PKCE kodunu ya da hatayı çıkarır. Belirteç içeren
// (implicit) bağlantı yalnızca `tokens` olarak işaretlenir, belirteçler dışarı verilmez.
// URL, kod ve belirteçler asla loglanmaz.
export function parseAuthCallbackUrl(url: string): AuthCallback {
  const hashIndex = url.indexOf('#');
  const queryIndex = url.indexOf('?');
  const query =
    queryIndex === -1
      ? ''
      : url.slice(queryIndex + 1, hashIndex > queryIndex ? hashIndex : undefined);
  const fragment = hashIndex === -1 ? '' : url.slice(hashIndex + 1);
  const params = new Map([...parseParams(query), ...parseParams(fragment)]);

  if (params.has('error') || params.has('error_code')) {
    return { kind: 'error', errorCode: params.get('error_code') ?? params.get('error') ?? null };
  }
  if (params.has('access_token') || params.has('refresh_token')) return { kind: 'tokens' };
  const code = params.get('code');
  if (code) {
    return {
      kind: 'code',
      code,
      flowId: params.get(PKCE_FLOW_ID_PARAM) || null,
      type: params.get('type') ?? null,
    };
  }
  return { kind: 'empty' };
}
