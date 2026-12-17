import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import ForgotPasswordScreen from '@/app/auth/forgot-password';
import SignInScreen from '@/app/auth/sign-in';
import SignUpScreen from '@/app/auth/sign-up';
import type { AuthContextValue } from '@/auth/AuthContext';
import tr from '@/i18n/locales/tr.json';

const mockPush = jest.fn();
const mockBack = jest.fn();
const mockReplace = jest.fn();
const mockCanGoBack = jest.fn(() => true);
let mockParams: Record<string, string | undefined> = {};

jest.mock('expo-router', () => ({
  useRouter: () => ({
    push: mockPush,
    back: mockBack,
    replace: mockReplace,
    canGoBack: mockCanGoBack,
  }),
  useLocalSearchParams: () => mockParams,
  useFocusEffect: jest.fn(),
}));

const mockAuth: AuthContextValue = {
  session: null,
  user: null,
  isLoading: false,
  isConfigured: true,
  signIn: jest.fn(),
  signUp: jest.fn(),
  signOut: jest.fn(),
  resetPassword: jest.fn(),
};

jest.mock('@/auth/AuthContext', () => ({
  useAuth: () => mockAuth,
}));

beforeEach(() => {
  mockPush.mockClear();
  mockBack.mockClear();
  mockReplace.mockClear();
  mockCanGoBack.mockReset();
  mockCanGoBack.mockReturnValue(true);
  mockParams = {};
  mockAuth.session = null;
  mockAuth.user = null;
  mockAuth.isLoading = false;
  mockAuth.isConfigured = true;
  (mockAuth.signIn as jest.Mock).mockReset();
  (mockAuth.signUp as jest.Mock).mockReset();
  (mockAuth.signOut as jest.Mock).mockReset();
  (mockAuth.resetPassword as jest.Mock).mockReset();
});

describe('SignInScreen (D1 / D2 / Hesabım)', () => {
  it('D1: giriş başlığı, bilgilendirme metni, e-posta yardımı ve düğmeleri gösterir', async () => {
    await render(<SignInScreen />);

    expect(screen.getByRole('header')).toBeTruthy();
    expect(screen.getByTestId('auth-title').props.children).toBe(tr.auth.signIn.title);
    expect(screen.getByText(tr.auth.signIn.intro)).toBeTruthy();
    expect(screen.getByText(tr.auth.fields.emailHelper)).toBeTruthy();
    expect(screen.getByTestId('sign-in-forgot-link')).toBeTruthy();
    expect(screen.getByTestId('sign-in-submit')).toBeTruthy();
    expect(screen.getByTestId('sign-in-create-account')).toBeTruthy();
  });

  it('D1: geçerli bilgilerle giriş yapınca ekranı kapatır', async () => {
    (mockAuth.signIn as jest.Mock).mockResolvedValue({ ok: true });
    await render(<SignInScreen />);

    await fireEvent.changeText(screen.getByTestId('sign-in-email'), 'ayse@ornek.com');
    await fireEvent.changeText(screen.getByTestId('sign-in-password'), 'gizli123');
    await fireEvent.press(screen.getByTestId('sign-in-submit'));

    await waitFor(() => expect(mockAuth.signIn).toHaveBeenCalledWith('ayse@ornek.com', 'gizli123'));
    expect(mockBack).toHaveBeenCalledTimes(1);
  });

  it('D2: hatalı girişte üst hata şeridini gösterir ve girilen alanları korur', async () => {
    (mockAuth.signIn as jest.Mock).mockResolvedValue({
      ok: false,
      errorKey: 'auth.errors.invalidCredentials',
    });
    await render(<SignInScreen />);

    await fireEvent.changeText(screen.getByTestId('sign-in-email'), 'ayse@ornek.com');
    await fireEvent.changeText(screen.getByTestId('sign-in-password'), 'yanlis');
    await fireEvent.press(screen.getByTestId('sign-in-submit'));

    expect(await screen.findByText(tr.auth.errors.invalidCredentials)).toBeTruthy();
    expect(screen.queryByText(tr.auth.signIn.intro)).toBeNull();
    expect(screen.getByTestId('sign-in-email').props.value).toBe('ayse@ornek.com');
    expect(screen.getByTestId('sign-in-password').props.value).toBe('yanlis');
  });

  it('Şifremi unuttum yazılan e-postayı sorgu parametresi olarak iletir', async () => {
    await render(<SignInScreen />);

    await fireEvent.changeText(screen.getByTestId('sign-in-email'), '  ayse@ornek.com ');
    await fireEvent.press(screen.getByTestId('sign-in-forgot-link'));

    expect(mockPush).toHaveBeenCalledWith('/auth/forgot-password?email=ayse%40ornek.com');
  });

  it('oturum açıksa Hesabım görünümünü gösterir ve Çıkış yap çağırır', async () => {
    mockAuth.user = { id: 'u1', email: 'ali@ornek.com' } as AuthContextValue['user'];
    (mockAuth.signOut as jest.Mock).mockResolvedValue({ ok: true });
    await render(<SignInScreen />);

    expect(screen.getByTestId('auth-title').props.children).toBe(tr.auth.account.title);
    expect(screen.getByTestId('account-email').props.children).toBe('ali@ornek.com');

    await fireEvent.press(screen.getByTestId('auth-sign-out'));
    await waitFor(() => expect(mockAuth.signOut).toHaveBeenCalledTimes(1));
  });
});

describe('SignUpScreen (D3)', () => {
  it('D3: kısa şifre ve uyumsuz tekrarda alan altı hata gösterir, API çağırmaz', async () => {
    await render(<SignUpScreen />);

    await fireEvent.changeText(screen.getByTestId('sign-up-email'), 'ayse@ornek.com');
    await fireEvent.changeText(screen.getByTestId('sign-up-password'), '123');
    await fireEvent.changeText(screen.getByTestId('sign-up-confirm-password'), '456');
    await fireEvent.press(screen.getByTestId('sign-up-submit'));

    expect(await screen.findByText(tr.auth.validation.passwordTooShort)).toBeTruthy();
    expect(screen.getByText(tr.auth.validation.passwordMismatch)).toBeTruthy();
    expect(mockAuth.signUp).not.toHaveBeenCalled();
  });

  it('D3: e-posta doğrulaması gereken kayıtta onay şeridini gösterir', async () => {
    (mockAuth.signUp as jest.Mock).mockResolvedValue({
      ok: true,
      needsEmailConfirmation: true,
    });
    await render(<SignUpScreen />);

    await fireEvent.changeText(screen.getByTestId('sign-up-email'), 'yeni@ornek.com');
    await fireEvent.changeText(screen.getByTestId('sign-up-password'), 'guclu123');
    await fireEvent.changeText(screen.getByTestId('sign-up-confirm-password'), 'guclu123');
    await fireEvent.press(screen.getByTestId('sign-up-submit'));

    expect(await screen.findByTestId('sign-up-confirmation-banner')).toBeTruthy();
    expect(mockAuth.signUp).toHaveBeenCalledWith('yeni@ornek.com', 'guclu123');
  });

  it('D3: doğrudan oturum açan kayıtta haritaya yönlendirir', async () => {
    (mockAuth.signUp as jest.Mock).mockResolvedValue({
      ok: true,
      needsEmailConfirmation: false,
    });
    await render(<SignUpScreen />);

    await fireEvent.changeText(screen.getByTestId('sign-up-email'), 'yeni@ornek.com');
    await fireEvent.changeText(screen.getByTestId('sign-up-password'), 'guclu123');
    await fireEvent.changeText(screen.getByTestId('sign-up-confirm-password'), 'guclu123');
    await fireEvent.press(screen.getByTestId('sign-up-submit'));

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/'));
  });
});

describe('ForgotPasswordScreen (D4)', () => {
  it('D4: ön dolu e-posta ile sıfırlama bağlantısı gönderir, başarı şeridi ve tekrar gönder düğmesini gösterir', async () => {
    mockParams = { email: 'ayse@ornek.com' };
    (mockAuth.resetPassword as jest.Mock).mockResolvedValue({ ok: true });
    await render(<ForgotPasswordScreen />);

    expect(screen.getByTestId('forgot-email').props.value).toBe('ayse@ornek.com');
    await fireEvent.press(screen.getByTestId('forgot-submit'));

    const banner = await screen.findByTestId('forgot-success-banner');
    expect(banner).toBeTruthy();
    expect(
      screen.getByText(tr.auth.forgot.sentBanner.replace('{{email}}', 'ayse@ornek.com')),
    ).toBeTruthy();
    expect(screen.getByText(tr.auth.forgot.spamNote)).toBeTruthy();

    await fireEvent.press(screen.getByTestId('forgot-resend'));
    await waitFor(() => expect(mockAuth.resetPassword).toHaveBeenCalledTimes(2));

    await fireEvent.press(screen.getByTestId('forgot-back-to-sign-in'));
    expect(mockBack).toHaveBeenCalledTimes(1);
  });
});
