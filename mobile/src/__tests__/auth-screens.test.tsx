import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';

import ForgotPasswordScreen from '@/app/auth/forgot-password';
import ResetPasswordScreen from '@/app/auth/reset-password';
import SignInScreen from '@/app/auth/sign-in';
import SignUpScreen from '@/app/auth/sign-up';
import type { AuthActionResult, AuthContextValue } from '@/auth/AuthContext';
import { setHandoffEmail, takeHandoffEmail } from '@/auth/email-handoff';
import { MIN_PASSWORD_LENGTH } from '@/auth/validation';
import tr from '@/i18n/locales/tr.json';

const mockPush = jest.fn();
const mockBack = jest.fn();
const mockReplace = jest.fn();
const mockDismiss = jest.fn();
const mockCanGoBack = jest.fn(() => true);
const mockCanDismiss = jest.fn(() => true);
let mockParams: Record<string, string | undefined> = {};

jest.mock('expo-router', () => ({
  useRouter: () => ({
    push: mockPush,
    back: mockBack,
    replace: mockReplace,
    dismiss: mockDismiss,
    canGoBack: mockCanGoBack,
    canDismiss: mockCanDismiss,
  }),
  useLocalSearchParams: () => mockParams,
  useFocusEffect: jest.fn(),
}));

const mockAuth: AuthContextValue = {
  session: null,
  user: null,
  isLoading: false,
  isConfigured: true,
  passwordRecovery: 'none',
  signIn: jest.fn(),
  signUp: jest.fn(),
  signOut: jest.fn(),
  resetPassword: jest.fn(),
  updatePassword: jest.fn(),
};

jest.mock('@/auth/AuthContext', () => ({
  useAuth: () => mockAuth,
}));

const TOO_SHORT = tr.auth.validation.passwordTooShort.replace(
  '{{min}}',
  String(MIN_PASSWORD_LENGTH),
);

let announce: jest.SpyInstance;

beforeEach(() => {
  mockPush.mockClear();
  mockBack.mockClear();
  mockReplace.mockClear();
  mockDismiss.mockClear();
  mockCanGoBack.mockReset();
  mockCanGoBack.mockReturnValue(true);
  mockCanDismiss.mockReset();
  mockCanDismiss.mockReturnValue(true);
  mockParams = {};
  mockAuth.session = null;
  mockAuth.user = null;
  mockAuth.isLoading = false;
  mockAuth.isConfigured = true;
  mockAuth.passwordRecovery = 'none';
  (mockAuth.signIn as jest.Mock).mockReset();
  (mockAuth.signUp as jest.Mock).mockReset();
  (mockAuth.signOut as jest.Mock).mockReset();
  (mockAuth.resetPassword as jest.Mock).mockReset();
  (mockAuth.updatePassword as jest.Mock).mockReset();
  takeHandoffEmail();
  announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
});

afterEach(() => {
  announce.mockRestore();
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

async function fillSignIn(email: string, password: string) {
  await fireEvent.changeText(screen.getByTestId('sign-in-email'), email);
  await fireEvent.changeText(screen.getByTestId('sign-in-password'), password);
}

async function fillSignUp(email: string, password: string, confirm: string) {
  await fireEvent.changeText(screen.getByTestId('sign-up-email'), email);
  await fireEvent.changeText(screen.getByTestId('sign-up-password'), password);
  await fireEvent.changeText(screen.getByTestId('sign-up-confirm-password'), confirm);
}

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

  it('oturum durumu okunurken form yerine yükleniyor mesajı gösterir', async () => {
    mockAuth.isLoading = true;
    await render(<SignInScreen />);

    expect(screen.getByTestId('auth-loading')).toBeTruthy();
    expect(screen.queryByTestId('sign-in-email')).toBeNull();
    expect(screen.queryByTestId('account-email')).toBeNull();
  });

  it('D1: geçerli bilgilerle giriş yapınca ekranı kapatır', async () => {
    (mockAuth.signIn as jest.Mock).mockResolvedValue({ ok: true });
    await render(<SignInScreen />);

    await fillSignIn('ayse@ornek.com', 'gizli123');
    await fireEvent.press(screen.getByTestId('sign-in-submit'));

    await waitFor(() => expect(mockAuth.signIn).toHaveBeenCalledWith('ayse@ornek.com', 'gizli123'));
    expect(mockBack).toHaveBeenCalledTimes(1);
  });

  it('boş alanlarla gönderimde alan hatalarını gösterir, hatayı alan adına ekler ve API çağırmaz', async () => {
    await render(<SignInScreen />);

    await fireEvent.press(screen.getByTestId('sign-in-submit'));

    expect(await screen.findByText(tr.auth.validation.emailInvalid)).toBeTruthy();
    expect(screen.getByText(tr.auth.validation.passwordRequired)).toBeTruthy();
    expect(screen.getByTestId('sign-in-email').props.accessibilityLabel).toBe(
      `${tr.auth.fields.emailLabel}, ${tr.auth.validation.emailInvalid}`,
    );
    expect(mockAuth.signIn).not.toHaveBeenCalled();
    // iOS: ilk hatalı alanın hatası duyurulur.
    await waitFor(() => expect(announce).toHaveBeenCalledWith(tr.auth.validation.emailInvalid));
  });

  it.each([
    ['auth.errors.invalidCredentials', tr.auth.errors.invalidCredentials],
    ['auth.errors.emailNotConfirmed', tr.auth.errors.emailNotConfirmed],
    ['auth.errors.network', tr.auth.errors.network],
  ])('D2: %s hatasında üst şeridi gösterir ve alanları korur', async (errorKey, text) => {
    (mockAuth.signIn as jest.Mock).mockResolvedValue({ ok: false, errorKey });
    await render(<SignInScreen />);

    await fillSignIn('ayse@ornek.com', 'yanlis');
    await fireEvent.press(screen.getByTestId('sign-in-submit'));

    expect(await screen.findByText(text)).toBeTruthy();
    expect(screen.getByTestId('auth-error-banner')).toBeTruthy();
    // Ekran okuyucu türü önekle söyler.
    expect(screen.getByLabelText(`${tr.common.status.error} ${text}`).props.accessibilityRole).toBe(
      'alert',
    );
    expect(screen.queryByText(tr.auth.signIn.intro)).toBeNull();
    // Figma D2: şerit varken e-posta yardım satırı gizli.
    expect(screen.queryByText(tr.auth.fields.emailHelper)).toBeNull();
    expect(screen.getByTestId('sign-in-email').props.value).toBe('ayse@ornek.com');
    expect(screen.getByTestId('sign-in-password').props.value).toBe('yanlis');
    expect(mockBack).not.toHaveBeenCalled();
  });

  it('sunucu hatasından sonra geçersiz alanla gönderilince eski hata şeridi kalkar', async () => {
    (mockAuth.signIn as jest.Mock).mockResolvedValue({
      ok: false,
      errorKey: 'auth.errors.invalidCredentials',
    });
    await render(<SignInScreen />);

    await fillSignIn('ayse@ornek.com', 'yanlis');
    await fireEvent.press(screen.getByTestId('sign-in-submit'));
    expect(await screen.findByTestId('auth-error-banner')).toBeTruthy();

    await fireEvent.changeText(screen.getByTestId('sign-in-password'), '');
    await fireEvent.press(screen.getByTestId('sign-in-submit'));

    expect(await screen.findByText(tr.auth.validation.passwordRequired)).toBeTruthy();
    expect(screen.queryByTestId('auth-error-banner')).toBeNull();
    expect(mockAuth.signIn).toHaveBeenCalledTimes(1);
  });

  it('istek sürerken ikinci gönderim yok sayılır (çift basma / klavye "bitti")', async () => {
    const pending = deferred<AuthActionResult>();
    (mockAuth.signIn as jest.Mock).mockReturnValue(pending.promise);
    await render(<SignInScreen />);

    await fillSignIn('ayse@ornek.com', 'gizli123');
    await fireEvent.press(screen.getByTestId('sign-in-submit'));
    await fireEvent(screen.getByTestId('sign-in-password'), 'submitEditing');

    expect(mockAuth.signIn).toHaveBeenCalledTimes(1);
    await act(async () => pending.resolve({ ok: true }));
  });

  it('istek sürerken ekran kapanırsa yanıt gelince yönlendirme yapılmaz', async () => {
    const pending = deferred<AuthActionResult>();
    (mockAuth.signIn as jest.Mock).mockReturnValue(pending.promise);
    const view = await render(<SignInScreen />);

    await fillSignIn('ayse@ornek.com', 'gizli123');
    await fireEvent.press(screen.getByTestId('sign-in-submit'));
    await view.unmount();
    await act(async () => pending.resolve({ ok: true }));

    expect(mockBack).not.toHaveBeenCalled();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('Şifremi unuttum yazılan e-postayı URL yerine bellekten iletir', async () => {
    await render(<SignInScreen />);

    await fireEvent.changeText(screen.getByTestId('sign-in-email'), '  ayse@ornek.com ');
    await fireEvent.press(screen.getByTestId('sign-in-forgot-link'));

    expect(mockPush).toHaveBeenCalledWith('/auth/forgot-password');
    expect(takeHandoffEmail()).toBe('ayse@ornek.com');
  });

  it('Hesap oluştur kayıt ekranını giriş ekranından açıldığını belirterek açar', async () => {
    await render(<SignInScreen />);
    await fireEvent.press(screen.getByTestId('sign-in-create-account'));
    expect(mockPush).toHaveBeenCalledWith('/auth/sign-up?from=sign-in');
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

  it('Çıkış yap başarısız olursa hata şeridini gösterir', async () => {
    mockAuth.user = { id: 'u1', email: 'ali@ornek.com' } as AuthContextValue['user'];
    (mockAuth.signOut as jest.Mock).mockResolvedValue({
      ok: false,
      errorKey: 'auth.errors.unknown',
    });
    await render(<SignInScreen />);

    await fireEvent.press(screen.getByTestId('auth-sign-out'));
    expect(await screen.findByText(tr.auth.errors.unknown)).toBeTruthy();
  });
});

describe('SignUpScreen (D3)', () => {
  it('D3: kısa şifre ve uyumsuz tekrarda alan altı hata gösterir (en az uzunluk yazılır), API çağırmaz', async () => {
    await render(<SignUpScreen />);

    await fillSignUp('ayse@ornek.com', '123', '456');
    await fireEvent.press(screen.getByTestId('sign-up-submit'));

    expect(await screen.findByText(TOO_SHORT)).toBeTruthy();
    expect(TOO_SHORT).toContain(String(MIN_PASSWORD_LENGTH));
    expect(screen.getByText(tr.auth.validation.passwordMismatch)).toBeTruthy();
    expect(mockAuth.signUp).not.toHaveBeenCalled();
    await waitFor(() => expect(announce).toHaveBeenCalledWith(TOO_SHORT));
  });

  it('D3: e-posta doğrulaması gereken kayıtta nötr onay şeridini gösterir', async () => {
    (mockAuth.signUp as jest.Mock).mockResolvedValue({
      ok: true,
      needsEmailConfirmation: true,
    });
    await render(<SignUpScreen />);

    await fillSignUp('yeni@ornek.com', 'guclu123', 'guclu123');
    await fireEvent.press(screen.getByTestId('sign-up-submit'));

    expect(await screen.findByTestId('sign-up-confirmation-banner')).toBeTruthy();
    expect(
      screen.getByText(tr.auth.signUp.confirmationSent.replace('{{email}}', 'yeni@ornek.com')),
    ).toBeTruthy();
    expect(mockAuth.signUp).toHaveBeenCalledWith('yeni@ornek.com', 'guclu123');
  });

  it('D3: giriş ekranından açılıp doğrudan oturum açan kayıtta iki ekranı birden kapatır', async () => {
    mockParams = { from: 'sign-in' };
    (mockAuth.signUp as jest.Mock).mockResolvedValue({ ok: true, needsEmailConfirmation: false });
    await render(<SignUpScreen />);

    await fillSignUp('yeni@ornek.com', 'guclu123', 'guclu123');
    await fireEvent.press(screen.getByTestId('sign-up-submit'));

    await waitFor(() => expect(mockDismiss).toHaveBeenCalledWith(2));
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('D3: doğrudan açılan kayıt başarılı olunca yalnızca kendisini kapatır; yığın yoksa haritaya gider', async () => {
    (mockAuth.signUp as jest.Mock).mockResolvedValue({ ok: true, needsEmailConfirmation: false });
    const first = await render(<SignUpScreen />);
    await fillSignUp('yeni@ornek.com', 'guclu123', 'guclu123');
    await fireEvent.press(screen.getByTestId('sign-up-submit'));
    await waitFor(() => expect(mockDismiss).toHaveBeenCalledWith(1));
    await first.unmount();

    mockCanDismiss.mockReturnValue(false);
    mockCanGoBack.mockReturnValue(false);
    await render(<SignUpScreen />);
    await fillSignUp('yeni@ornek.com', 'guclu123', 'guclu123');
    await fireEvent.press(screen.getByTestId('sign-up-submit'));
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/'));
  });

  it('D3: kayıtlı e-posta hatasını üst şeritte gösterir', async () => {
    (mockAuth.signUp as jest.Mock).mockResolvedValue({
      ok: false,
      errorKey: 'auth.errors.userAlreadyRegistered',
    });
    await render(<SignUpScreen />);

    await fillSignUp('var@ornek.com', 'guclu123', 'guclu123');
    await fireEvent.press(screen.getByTestId('sign-up-submit'));

    expect(await screen.findByTestId('sign-up-error-banner')).toBeTruthy();
    expect(screen.getByText(tr.auth.errors.userAlreadyRegistered)).toBeTruthy();
  });

  it('D3: zayıf şifre hatası şifre alanının altında gösterilir', async () => {
    (mockAuth.signUp as jest.Mock).mockResolvedValue({
      ok: false,
      errorKey: 'auth.errors.weakPassword',
    });
    await render(<SignUpScreen />);

    await fillSignUp('yeni@ornek.com', 'aaaaaa', 'aaaaaa');
    await fireEvent.press(screen.getByTestId('sign-up-submit'));

    expect(await screen.findByTestId('sign-up-password-error')).toBeTruthy();
    expect(screen.getByText(tr.auth.errors.weakPassword)).toBeTruthy();
    expect(screen.queryByTestId('sign-up-error-banner')).toBeNull();
  });
});

describe('ForgotPasswordScreen (D4)', () => {
  it('D4: giriş ekranından aktarılan e-postayla bağlantı gönderir, başarı şeridi ve tekrar gönder düğmesini gösterir', async () => {
    setHandoffEmail('ayse@ornek.com');
    (mockAuth.resetPassword as jest.Mock).mockResolvedValue({ ok: true });
    await render(<ForgotPasswordScreen />);

    expect(screen.getByTestId('forgot-email').props.value).toBe('ayse@ornek.com');
    await fireEvent.press(screen.getByTestId('forgot-submit'));

    expect(await screen.findByTestId('forgot-success-banner')).toBeTruthy();
    expect(
      screen.getByText(tr.auth.forgot.sentBanner.replace('{{email}}', 'ayse@ornek.com')),
    ).toBeTruthy();
    expect(screen.getByText(tr.auth.forgot.spamNote)).toBeTruthy();

    await fireEvent.press(screen.getByTestId('forgot-resend'));
    await waitFor(() => expect(mockAuth.resetPassword).toHaveBeenCalledTimes(2));

    await fireEvent.press(screen.getByTestId('forgot-back-to-sign-in'));
    expect(mockBack).toHaveBeenCalledTimes(1);
  });

  it('D4: gönderimden sonra e-posta değiştirilirse eski başarı şeridi kalkar', async () => {
    (mockAuth.resetPassword as jest.Mock).mockResolvedValue({ ok: true });
    await render(<ForgotPasswordScreen />);

    await fireEvent.changeText(screen.getByTestId('forgot-email'), 'ayse@ornek.com');
    await fireEvent.press(screen.getByTestId('forgot-submit'));
    expect(await screen.findByTestId('forgot-success-banner')).toBeTruthy();

    await fireEvent.changeText(screen.getByTestId('forgot-email'), 'baska@ornek.com');
    expect(screen.queryByTestId('forgot-success-banner')).toBeNull();
    expect(screen.getByTestId('forgot-submit')).toBeTruthy();
  });

  it('D4: geçersiz e-postada alan hatası, sunucu hatasında üst şerit gösterir', async () => {
    (mockAuth.resetPassword as jest.Mock).mockResolvedValue({
      ok: false,
      errorKey: 'auth.errors.rateLimit',
    });
    await render(<ForgotPasswordScreen />);

    await fireEvent.press(screen.getByTestId('forgot-submit'));
    expect(await screen.findByText(tr.auth.validation.emailInvalid)).toBeTruthy();
    expect(mockAuth.resetPassword).not.toHaveBeenCalled();

    await fireEvent.changeText(screen.getByTestId('forgot-email'), 'ayse@ornek.com');
    await fireEvent.press(screen.getByTestId('forgot-submit'));
    expect(await screen.findByTestId('forgot-error-banner')).toBeTruthy();
    expect(screen.getByText(tr.auth.errors.rateLimit)).toBeTruthy();
  });
});

describe('ResetPasswordScreen (e-posta bağlantısıyla yeni şifre)', () => {
  it('bağlantı doğrulanırken bekleme mesajı gösterir', async () => {
    mockAuth.passwordRecovery = 'verifying';
    await render(<ResetPasswordScreen />);
    expect(screen.getByTestId('reset-verifying')).toBeTruthy();
  });

  it('geçersiz bağlantıda hata ve "Yeni bağlantı iste" gösterir', async () => {
    mockAuth.passwordRecovery = 'invalid';
    await render(<ResetPasswordScreen />);

    expect(screen.getByText(tr.auth.reset.invalidLink)).toBeTruthy();
    // Bu şerit yalnızca bir kez, kendisi duyurulur (announceTick={0}).
    await waitFor(() => expect(announce).toHaveBeenCalledWith(tr.auth.reset.invalidLink));
    await fireEvent.press(screen.getByTestId('reset-request-new-link'));
    expect(mockPush).toHaveBeenCalledWith('/auth/forgot-password');
  });

  it('cihazda oturum açıkken gelen bağlantıda formu göstermez, önce çıkış yapılmasını söyler', async () => {
    mockAuth.passwordRecovery = 'signedIn';
    await render(<ResetPasswordScreen />);

    expect(screen.getByTestId('reset-signed-in-banner')).toBeTruthy();
    expect(screen.getByText(tr.auth.reset.signedIn)).toBeTruthy();
    expect(screen.queryByTestId('reset-password')).toBeNull();
    await fireEvent.press(screen.getByTestId('reset-back-to-map'));
    expect(mockBack).toHaveBeenCalledTimes(1);
  });

  it('kurtarma oturumu hazırsa yeni şifreyi kaydeder ve başarı şeridini gösterir', async () => {
    mockAuth.passwordRecovery = 'ready';
    (mockAuth.updatePassword as jest.Mock).mockImplementation(async () => {
      mockAuth.passwordRecovery = 'completed';
      return { ok: true };
    });
    await render(<ResetPasswordScreen />);

    await fireEvent.changeText(screen.getByTestId('reset-password'), 'yeniSifre1');
    await fireEvent.changeText(screen.getByTestId('reset-confirm-password'), 'yeniSifre1');
    await fireEvent.press(screen.getByTestId('reset-submit'));

    expect(await screen.findByTestId('reset-success-banner')).toBeTruthy();
    expect(mockAuth.updatePassword).toHaveBeenCalledWith('yeniSifre1');
  });

  it('kısa ya da uyumsuz şifrede API çağırmaz; eski şifreyle aynıysa alan hatası gösterir', async () => {
    mockAuth.passwordRecovery = 'ready';
    (mockAuth.updatePassword as jest.Mock).mockResolvedValue({
      ok: false,
      errorKey: 'auth.errors.samePassword',
    });
    await render(<ResetPasswordScreen />);

    await fireEvent.changeText(screen.getByTestId('reset-password'), '12');
    await fireEvent.press(screen.getByTestId('reset-submit'));
    expect(await screen.findByText(TOO_SHORT)).toBeTruthy();
    expect(mockAuth.updatePassword).not.toHaveBeenCalled();

    await fireEvent.changeText(screen.getByTestId('reset-password'), 'eskiSifre1');
    await fireEvent.changeText(screen.getByTestId('reset-confirm-password'), 'eskiSifre1');
    await fireEvent.press(screen.getByTestId('reset-submit'));
    expect(await screen.findByText(tr.auth.errors.samePassword)).toBeTruthy();
  });
});
