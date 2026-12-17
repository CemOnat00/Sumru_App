import * as Linking from 'expo-linking';

// Şifre sıfırlama e-postasındaki bağlantının uygulamada açılacağı rota (app.config.ts scheme: sumru).
// Kurulu uygulamada `sumru://auth/reset-password`, Expo Go'da `exp://<adres>/--/auth/reset-password`
// olur. Bu adres(ler) Supabase panelinde Authentication -> URL Configuration -> Redirect URLs
// listesine eklenmelidir; eklenmezse Supabase bağlantıyı Site URL'ye yönlendirir.
export const PASSWORD_RESET_PATH = 'auth/reset-password';

export function passwordResetRedirectUrl(): string {
  return Linking.createURL(PASSWORD_RESET_PATH);
}

export type AuthCallback =
  | { kind: 'session'; accessToken: string; refreshToken: string; type: string | null }
  | { kind: 'code'; code: string }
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

// Bağlantı şifre sıfırlama rotasını mı hedefliyor? (Diğer derin bağlantılar burada işlenmez.)
export function isPasswordResetUrl(url: string | null | undefined): url is string {
  if (!url) return false;
  const beforeParams = url.split(/[?#]/, 1)[0] ?? '';
  return beforeParams.replace(/\/+$/, '').endsWith(PASSWORD_RESET_PATH);
}

// Supabase'in yönlendirdiği bağlantıdan oturum belirteçlerini, PKCE kodunu ya da hatayı çıkarır.
// Implicit akışta belirteçler `#access_token=...&refresh_token=...&type=recovery` parçasında,
// hata `#error=...&error_code=otp_expired` biçimindedir. URL ve belirteçler asla loglanmaz.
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
  const accessToken = params.get('access_token');
  const refreshToken = params.get('refresh_token');
  if (accessToken && refreshToken) {
    return { kind: 'session', accessToken, refreshToken, type: params.get('type') ?? null };
  }
  const code = params.get('code');
  if (code) return { kind: 'code', code };
  return { kind: 'empty' };
}
