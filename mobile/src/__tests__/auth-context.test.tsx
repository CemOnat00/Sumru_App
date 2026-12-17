import { act, render, screen, waitFor } from '@testing-library/react-native';
import { useEffect } from 'react';
import { AppState, Text } from 'react-native';

import { AuthProvider, useAuth, type AuthContextValue } from '@/auth/AuthContext';

type AuthListener = (event: string, session: unknown) => void;
type UrlListener = (e: { url: string }) => void;

const mockLinking = {
  initialUrl: null as string | null,
  urlListeners: [] as UrlListener[],
};

jest.mock('expo-linking', () => ({
  createURL: (path: string) => `sumru://${path}`,
  getInitialURL: jest.fn(async () => mockLinking.initialUrl),
  addEventListener: jest.fn((_type: string, cb: UrlListener) => {
    mockLinking.urlListeners.push(cb);
    return { remove: jest.fn() };
  }),
}));

const SESSION = { access_token: 'at', user: { id: 'u1', email: 'ali@ornek.com' } };

function makeClient() {
  const listeners: AuthListener[] = [];
  const auth = {
    getSession: jest.fn(async () => ({ data: { session: null } })),
    onAuthStateChange: jest.fn((cb: AuthListener) => {
      listeners.push(cb);
      return { data: { subscription: { unsubscribe: jest.fn() } } };
    }),
    signInWithPassword: jest.fn(),
    signUp: jest.fn(),
    signOut: jest.fn(async (_opts?: unknown) => ({ error: null })),
    resetPasswordForEmail: jest.fn(async (..._args: unknown[]) => ({ error: null })),
    updateUser: jest.fn(async (_attrs: unknown) => ({ error: null })),
    setSession: jest.fn(async (_tokens: unknown) => ({ error: null })),
    exchangeCodeForSession: jest.fn(async (_code: string) => ({ error: null })),
    startAutoRefresh: jest.fn(async () => {}),
    stopAutoRefresh: jest.fn(async () => {}),
  };
  return {
    auth,
    emit: (event: string, session: unknown) => listeners.forEach((l) => l(event, session)),
  };
}

let mockClient: ReturnType<typeof makeClient> | null;
jest.mock('@/lib/supabase', () => ({
  getSupabase: () => mockClient,
}));

const latest: { current: AuthContextValue | null } = { current: null };
const ctx = () => latest.current!;
function Probe() {
  const value = useAuth();
  useEffect(() => {
    latest.current = value;
  });
  return <Text testID="recovery">{value.passwordRecovery}</Text>;
}

async function renderProvider() {
  await render(
    <AuthProvider>
      <Probe />
    </AuthProvider>,
  );
  await waitFor(() => expect(ctx().isLoading).toBe(false));
}

beforeEach(() => {
  mockClient = makeClient();
  mockLinking.initialUrl = null;
  mockLinking.urlListeners = [];
});

describe('AuthProvider', () => {
  it('Supabase yapılandırılmamışsa işlemler notConfigured döner', async () => {
    mockClient = null;
    await render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    );
    expect(ctx().isConfigured).toBe(false);
    expect(await ctx().signIn('a@b.co', 'x')).toEqual({
      ok: false,
      errorKey: 'auth.errors.notConfigured',
    });
  });

  it('signIn: başarıda oturumu açar, hatayı Türkçe anahtara eşler', async () => {
    await renderProvider();
    mockClient!.auth.signInWithPassword
      .mockResolvedValueOnce({ data: { session: SESSION }, error: null })
      .mockResolvedValueOnce({ data: { session: null }, error: { code: 'invalid_credentials' } });

    await act(async () => {
      expect(await ctx().signIn(' ali@ornek.com ', 'gizli')).toEqual({ ok: true });
    });
    expect(mockClient!.auth.signInWithPassword).toHaveBeenCalledWith({
      email: 'ali@ornek.com',
      password: 'gizli',
    });
    expect(ctx().user?.email).toBe('ali@ornek.com');

    expect(await ctx().signIn('ali@ornek.com', 'yanlis')).toEqual({
      ok: false,
      errorKey: 'auth.errors.invalidCredentials',
    });
  });

  it('signUp: kayıtlı adres (identities boş) yeni hesapla aynı nötr doğrulama sonucunu döner', async () => {
    await renderProvider();
    mockClient!.auth.signUp.mockResolvedValue({
      data: { user: { id: 'x', identities: [] }, session: null },
      error: null,
    });

    expect(await ctx().signUp('var@ornek.com', 'guclu123')).toEqual({
      ok: true,
      needsEmailConfirmation: true,
    });
  });

  it('signOut: sunucuya ulaşılamazsa yerel oturumu kapatır', async () => {
    mockClient!.auth.getSession.mockResolvedValue({ data: { session: SESSION as never } });
    await renderProvider();
    expect(ctx().user).not.toBeNull();

    mockClient!.auth.signOut
      .mockResolvedValueOnce({ error: { name: 'AuthRetryableFetchError' } as never })
      .mockResolvedValueOnce({ error: null });

    await act(async () => {
      expect(await ctx().signOut()).toEqual({ ok: true });
    });
    expect(mockClient!.auth.signOut).toHaveBeenLastCalledWith({ scope: 'local' });
    expect(ctx().user).toBeNull();
  });

  it('resetPassword: sıfırlama e-postasına uygulama içi yönlendirme adresini ekler', async () => {
    await renderProvider();
    await ctx().resetPassword(' ali@ornek.com ');
    expect(mockClient!.auth.resetPasswordForEmail).toHaveBeenCalledWith('ali@ornek.com', {
      redirectTo: 'sumru://auth/reset-password',
    });
  });

  it('açılış bağlantısı yoksa kurtarma durumu none olur', async () => {
    await renderProvider();
    await waitFor(() => expect(screen.getByTestId('recovery').props.children).toBe('none'));
  });

  it('açılış bağlantısındaki belirteçlerle kurtarma oturumu kurar, yeni şifre kaydedilince kapanır', async () => {
    mockLinking.initialUrl =
      'sumru://auth/reset-password#access_token=AT&refresh_token=RT&type=recovery';
    await renderProvider();

    await waitFor(() => expect(screen.getByTestId('recovery').props.children).toBe('ready'));
    expect(mockClient!.auth.setSession).toHaveBeenCalledWith({
      access_token: 'AT',
      refresh_token: 'RT',
    });

    await act(async () => {
      expect(await ctx().updatePassword('yeniSifre1')).toEqual({ ok: true });
    });
    expect(mockClient!.auth.updateUser).toHaveBeenCalledWith({ password: 'yeniSifre1' });
    expect(screen.getByTestId('recovery').props.children).toBe('none');
  });

  it('uygulama açıkken gelen süresi dolmuş bağlantıyı geçersiz sayar', async () => {
    await renderProvider();
    await act(async () => {
      mockLinking.urlListeners.forEach((l) =>
        l({ url: 'sumru://auth/reset-password#error=access_denied&error_code=otp_expired' }),
      );
    });
    await waitFor(() => expect(screen.getByTestId('recovery').props.children).toBe('invalid'));
    expect(mockClient!.auth.setSession).not.toHaveBeenCalled();
  });

  it('oturum kurulamazsa bağlantı geçersiz sayılır; PKCE kodu exchangeCodeForSession ile işlenir', async () => {
    mockClient!.auth.exchangeCodeForSession.mockResolvedValueOnce({
      error: { message: 'invalid' } as never,
    });
    mockLinking.initialUrl = 'sumru://auth/reset-password?code=abc';
    await renderProvider();

    await waitFor(() => expect(screen.getByTestId('recovery').props.children).toBe('invalid'));
    expect(mockClient!.auth.exchangeCodeForSession).toHaveBeenCalledWith('abc');
  });

  it('PASSWORD_RECOVERY olayında yeni şifre ekranı hazır olur', async () => {
    await renderProvider();
    await act(async () => mockClient!.emit('PASSWORD_RECOVERY', SESSION));
    expect(screen.getByTestId('recovery').props.children).toBe('ready');
  });

  it('belirteç yenilemeyi uygulama ön plandayken başlatır, arka planda durdurur', async () => {
    let appStateListener: ((s: string) => void) | undefined;
    const spy = jest.spyOn(AppState, 'addEventListener').mockImplementation((_t, cb) => {
      appStateListener = cb as (s: string) => void;
      return { remove: jest.fn() } as never;
    });
    await renderProvider();

    act(() => appStateListener?.('background'));
    expect(mockClient!.auth.stopAutoRefresh).toHaveBeenCalled();
    act(() => appStateListener?.('active'));
    expect(mockClient!.auth.startAutoRefresh).toHaveBeenCalled();
    spy.mockRestore();
  });
});
