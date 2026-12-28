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
    exchangeCodeForSession: jest.fn(
      async (_code: string, _opts?: unknown): Promise<{ data: unknown; error: unknown }> => ({
        data: { session: SESSION, user: SESSION.user, redirectType: 'recovery' },
        error: null,
      }),
    ),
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

  const RESET = 'sumru://auth/reset-password';
  const openUrl = async (url: string) => {
    await act(async () => {
      mockLinking.urlListeners.forEach((l) => l({ url }));
    });
  };
  const recovery = () => screen.getByTestId('recovery').props.children;

  it('açılış bağlantısındaki PKCE koduyla kurtarma oturumu kurar; yeni şifre kaydedilince completed olur', async () => {
    mockLinking.initialUrl = `${RESET}?code=abc&sb_flow_id=f1`;
    await renderProvider();

    await waitFor(() => expect(recovery()).toBe('ready'));
    expect(mockClient!.auth.exchangeCodeForSession).toHaveBeenCalledWith('abc', { flowId: 'f1' });

    await act(async () => {
      expect(await ctx().updatePassword('yeniSifre1')).toEqual({ ok: true });
    });
    expect(mockClient!.auth.updateUser).toHaveBeenCalledWith({ password: 'yeniSifre1' });
    expect(recovery()).toBe('completed');
  });

  it('GÜVENLİK: URL içindeki access/refresh belirteçleriyle asla oturum kurmaz', async () => {
    mockLinking.initialUrl = `${RESET}#access_token=SALDIRGAN&refresh_token=RT&type=recovery`;
    await renderProvider();

    await waitFor(() => expect(recovery()).toBe('invalid'));
    expect(mockClient!.auth.setSession).not.toHaveBeenCalled();
    expect(mockClient!.auth.exchangeCodeForSession).not.toHaveBeenCalled();
    expect(ctx().user).toBeNull();
  });

  it.each([
    'evil://auth/reset-password?code=abc',
    'https://saldirgan.example/auth/reset-password?code=abc',
    'sumru://evil/auth/reset-password?code=abc',
    'sumru://auth/reset-password-x?code=abc',
  ])('GÜVENLİK: yanlış scheme/host/yol bağlantısını işlemez: %s', async (url) => {
    await renderProvider();
    await openUrl(url);
    expect(recovery()).toBe('none');
    expect(mockClient!.auth.exchangeCodeForSession).not.toHaveBeenCalled();
  });

  it('GÜVENLİK: type=signup bağlantısını kurtarma olarak işlemez', async () => {
    await renderProvider();
    await openUrl(`${RESET}?code=abc&type=signup`);
    expect(recovery()).toBe('invalid');
    expect(mockClient!.auth.exchangeCodeForSession).not.toHaveBeenCalled();
  });

  it('GÜVENLİK: kod kurtarma akışına ait değilse oturum yerelde kapatılır ve bağlantı geçersiz sayılır', async () => {
    mockClient!.auth.exchangeCodeForSession.mockResolvedValueOnce({
      data: { session: SESSION, user: SESSION.user, redirectType: null },
      error: null,
    });
    await renderProvider();
    await openUrl(`${RESET}?code=abc`);

    await waitFor(() => expect(recovery()).toBe('invalid'));
    expect(mockClient!.auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
  });

  it('GÜVENLİK: kullanıcı girişliyken gelen bağlantı oturumu değiştirmez', async () => {
    mockClient!.auth.getSession.mockResolvedValue({ data: { session: SESSION as never } });
    await renderProvider();
    await openUrl(`${RESET}?code=abc`);

    await waitFor(() => expect(recovery()).toBe('signedIn'));
    expect(mockClient!.auth.exchangeCodeForSession).not.toHaveBeenCalled();
    expect(ctx().user?.email).toBe('ali@ornek.com');
  });

  it('uygulama açıkken gelen süresi dolmuş bağlantıyı geçersiz sayar', async () => {
    await renderProvider();
    await openUrl(`${RESET}#error=access_denied&error_code=otp_expired`);
    expect(recovery()).toBe('invalid');
  });

  it('kod oturuma çevrilemezse (başka cihazda istenmiş, süresi dolmuş) bağlantı geçersiz sayılır', async () => {
    mockClient!.auth.exchangeCodeForSession.mockResolvedValueOnce({
      data: { session: null, user: null, redirectType: null },
      error: { name: 'AuthPKCECodeVerifierMissingError' },
    });
    mockLinking.initialUrl = `${RESET}?code=abc`;
    await renderProvider();

    await waitFor(() => expect(recovery()).toBe('invalid'));
    expect(mockClient!.auth.exchangeCodeForSession).toHaveBeenCalledWith('abc', undefined);
  });

  it('çıkışta ve SIGNED_OUT olayında kurtarma durumu none olur', async () => {
    await renderProvider();
    await openUrl(`${RESET}?code=abc`);
    await waitFor(() => expect(recovery()).toBe('ready'));

    await act(async () => {
      await ctx().signOut();
    });
    expect(recovery()).toBe('none');

    await openUrl(`${RESET}#error_code=otp_expired`);
    expect(recovery()).toBe('invalid');
    await act(async () => mockClient!.emit('SIGNED_OUT', null));
    expect(recovery()).toBe('none');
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
