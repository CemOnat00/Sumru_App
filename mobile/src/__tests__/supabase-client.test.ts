const mockCreateClient = jest.fn((..._args: unknown[]) => ({ rpc: jest.fn() }));
jest.mock('@supabase/supabase-js', () => ({
  createClient: (...args: unknown[]) => mockCreateClient(...args),
}));
jest.mock('react-native-url-polyfill/auto', () => ({}));

const ENV = { ...process.env };

function load() {
  let mod: typeof import('@/lib/supabase');
  jest.isolateModules(() => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- izole modül yüklemesi
    mod = require('@/lib/supabase');
  });
  return mod!;
}

afterEach(() => {
  process.env = { ...ENV };
  mockCreateClient.mockClear();
});

describe('getSupabase', () => {
  it('ortam değişkenleri yoksa null döner ve istemci kurmaz (çökmez)', () => {
    delete process.env.EXPO_PUBLIC_SUPABASE_URL;
    delete process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

    expect(load().getSupabase()).toBeNull();
    expect(mockCreateClient).not.toHaveBeenCalled();
  });

  it('yalnızca biri varsa null döner', () => {
    process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://example.test';
    delete process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

    expect(load().getSupabase()).toBeNull();
  });

  it('expo-secure-store bağdaştırıcısıyla oturumlu istemci kurar ve aynı örneği döndürür', () => {
    process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://example.test';
    process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = 'anon-test-key';
    const { getSupabase } = load();

    const first = getSupabase();
    expect(first).not.toBeNull();
    expect(getSupabase()).toBe(first);
    expect(mockCreateClient).toHaveBeenCalledTimes(1);
    expect(mockCreateClient).toHaveBeenCalledWith('https://example.test', 'anon-test-key', {
      auth: {
        storage: expect.objectContaining({
          getItem: expect.any(Function),
          setItem: expect.any(Function),
          removeItem: expect.any(Function),
        }),
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
        // Güvenlik: e-posta bağlantısındaki kod yalnızca bu cihazdaki code_verifier ile oturuma döner.
        flowType: 'pkce',
      },
    });
  });
});
