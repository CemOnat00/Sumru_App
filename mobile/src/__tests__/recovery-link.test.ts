import { isPasswordResetUrl, parseAuthCallbackUrl } from '@/auth/recovery-link';

describe('isPasswordResetUrl', () => {
  it.each([
    'sumru://auth/reset-password#access_token=a&refresh_token=b&type=recovery',
    'sumru://auth/reset-password/',
    'exp://192.168.1.5:8081/--/auth/reset-password?code=xyz',
  ])('sıfırlama rotasını tanır: %s', (url) => {
    expect(isPasswordResetUrl(url)).toBe(true);
  });

  it.each([null, '', 'sumru://point/123', 'sumru://auth/sign-in#access_token=a'])(
    'diğer bağlantıları işlemez: %s',
    (url) => {
      expect(isPasswordResetUrl(url)).toBe(false);
    },
  );
});

describe('parseAuthCallbackUrl', () => {
  it('implicit akış: parçadaki belirteçleri okur', () => {
    expect(
      parseAuthCallbackUrl(
        'sumru://auth/reset-password#access_token=AT%2B1&expires_in=3600&refresh_token=RT&token_type=bearer&type=recovery',
      ),
    ).toEqual({ kind: 'session', accessToken: 'AT+1', refreshToken: 'RT', type: 'recovery' });
  });

  it('PKCE akışı: sorgudaki kodu okur', () => {
    expect(parseAuthCallbackUrl('sumru://auth/reset-password?code=abc123')).toEqual({
      kind: 'code',
      code: 'abc123',
    });
  });

  it('süresi dolmuş bağlantı hatasını okur', () => {
    expect(
      parseAuthCallbackUrl(
        'sumru://auth/reset-password#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid',
      ),
    ).toEqual({ kind: 'error', errorCode: 'otp_expired' });
  });

  it('parametre yoksa boş döner; bozuk kodlama çökertmez', () => {
    expect(parseAuthCallbackUrl('sumru://auth/reset-password')).toEqual({ kind: 'empty' });
    expect(parseAuthCallbackUrl('sumru://auth/reset-password#access_token=%E0%A4%A')).toEqual({
      kind: 'empty',
    });
  });
});
