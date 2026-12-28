import { isPasswordResetUrl, parseAuthCallbackUrl } from '@/auth/recovery-link';

const mockCreateURL = jest.fn((path: string) => `sumru://${path}`);
jest.mock('expo-linking', () => ({ createURL: (path: string) => mockCreateURL(path) }));

const setDev = (value: boolean) => {
  (globalThis as unknown as { __DEV__: boolean }).__DEV__ = value;
};

afterEach(() => {
  setDev(true);
  mockCreateURL.mockImplementation((path: string) => `sumru://${path}`);
});

describe('isPasswordResetUrl', () => {
  it.each([
    'sumru://auth/reset-password?code=abc',
    'sumru://auth/reset-password/',
    'sumru://auth/reset-password#error_code=otp_expired',
  ])('uygulamanın sıfırlama adresini tanır: %s', (url) => {
    expect(isPasswordResetUrl(url)).toBe(true);
  });

  it.each([
    null,
    '',
    'sumru://point/123',
    'evil://auth/reset-password?code=abc',
    'https://saldirgan.example/auth/reset-password?code=abc',
    'sumru://evil/auth/reset-password?code=abc',
    'sumru://auth/reset-password-x',
    'sumru://auth/sign-in?code=abc',
  ])('başka scheme/host/yolu kabul etmez: %s', (url) => {
    expect(isPasswordResetUrl(url)).toBe(false);
  });

  it('Expo Go adresini yalnızca geliştirme derlemesinde ve yalnızca kendi adresiyle kabul eder', () => {
    mockCreateURL.mockImplementation((path: string) => `exp://192.168.1.5:8081/--/${path}`);
    expect(isPasswordResetUrl('exp://192.168.1.5:8081/--/auth/reset-password?code=x')).toBe(true);
    expect(isPasswordResetUrl('exp://10.0.0.9:8081/--/auth/reset-password?code=x')).toBe(false);

    setDev(false);
    expect(isPasswordResetUrl('exp://192.168.1.5:8081/--/auth/reset-password?code=x')).toBe(false);
  });

  it('üretim derlemesinde exp:// bağlantısı reddedilir, sumru:// kabul edilir', () => {
    setDev(false);
    expect(isPasswordResetUrl('exp://x/--/auth/reset-password?code=x')).toBe(false);
    expect(isPasswordResetUrl('sumru://auth/reset-password?code=x')).toBe(true);
  });
});

describe('parseAuthCallbackUrl', () => {
  it('PKCE: sorgudaki kodu, akış kimliğini ve türü okur', () => {
    expect(
      parseAuthCallbackUrl('sumru://auth/reset-password?code=abc123&sb_flow_id=f1&type=recovery'),
    ).toEqual({ kind: 'code', code: 'abc123', flowId: 'f1', type: 'recovery' });
    expect(parseAuthCallbackUrl('sumru://auth/reset-password?code=abc123')).toEqual({
      kind: 'code',
      code: 'abc123',
      flowId: null,
      type: null,
    });
  });

  it('GÜVENLİK: belirteç içeren (implicit) bağlantı yalnızca işaretlenir, belirteçler verilmez', () => {
    expect(
      parseAuthCallbackUrl(
        'sumru://auth/reset-password#access_token=AT&refresh_token=RT&type=recovery&code=abc',
      ),
    ).toEqual({ kind: 'tokens' });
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
    expect(parseAuthCallbackUrl('sumru://auth/reset-password?code=%E0%A4%A')).toEqual({
      kind: 'empty',
    });
  });
});
