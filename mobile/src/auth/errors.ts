// Supabase Auth hatalarını kullanıcıya uygun Türkçe i18n anahtarlarına eşler.
// Sunucu ayrıntısı veya kullanıcı bilgisi ham olarak gösterilmez ve loglanmaz.

interface AuthLikeError {
  code?: string;
  message?: string;
  status?: number;
  name?: string;
}

export type AuthErrorKey =
  | 'auth.errors.invalidCredentials'
  | 'auth.errors.emailNotConfirmed'
  | 'auth.errors.userAlreadyRegistered'
  | 'auth.errors.weakPassword'
  | 'auth.errors.samePassword'
  | 'auth.errors.rateLimit'
  | 'auth.errors.network'
  | 'auth.errors.notConfigured'
  | 'auth.errors.unknown';

export function authErrorMessageKey(error: unknown): AuthErrorKey {
  if (!error || typeof error !== 'object') return 'auth.errors.unknown';
  const err = error as AuthLikeError;
  const code = (err.code ?? '').toLowerCase();
  const message = (err.message ?? '').toLowerCase();
  const name = (err.name ?? '').toLowerCase();

  if (code === 'not_configured') return 'auth.errors.notConfigured';

  if (
    code === 'invalid_credentials' ||
    message.includes('invalid login credentials') ||
    message.includes('invalid email or password')
  ) {
    return 'auth.errors.invalidCredentials';
  }

  if (code === 'email_not_confirmed' || message.includes('email not confirmed')) {
    return 'auth.errors.emailNotConfirmed';
  }

  if (
    code === 'user_already_exists' ||
    code === 'email_exists' ||
    message.includes('already registered') ||
    message.includes('already been registered')
  ) {
    return 'auth.errors.userAlreadyRegistered';
  }

  if (code === 'same_password' || message.includes('should be different from the old password')) {
    return 'auth.errors.samePassword';
  }

  if (
    code === 'weak_password' ||
    message.includes('password should be at least') ||
    message.includes('weak password')
  ) {
    return 'auth.errors.weakPassword';
  }

  if (
    err.status === 429 ||
    code === 'over_request_rate_limit' ||
    code === 'over_email_send_rate_limit' ||
    message.includes('rate limit') ||
    message.includes('too many requests')
  ) {
    return 'auth.errors.rateLimit';
  }

  // supabase-js AuthRetryableFetchError'ı hem ağ hatasında (status 0 / yok) hem de 502/503/504
  // gibi sunucu hatalarında üretir. Yalnızca gerçek bağlantı sorunu "İnternetinizi kontrol edin" der.
  if (name === 'authretryablefetcherror') {
    return err.status === undefined || err.status === 0
      ? 'auth.errors.network'
      : 'auth.errors.unknown';
  }

  if (
    message.includes('network request failed') ||
    message.includes('failed to fetch') ||
    message.includes('fetch failed')
  ) {
    return 'auth.errors.network';
  }

  return 'auth.errors.unknown';
}
