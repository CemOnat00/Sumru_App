import { render } from '@testing-library/react-native';

import RootLayout from '@/app/_layout';
import RouteLayout from '@/app/route/_layout';

const mockScreen = jest.fn();
const mockStack = jest.fn();
jest.mock('expo-router', () => {
  const Stack = (props: { children?: unknown }) => {
    mockStack(props);
    return props.children ?? null;
  };
  function Screen(props: unknown) {
    mockScreen(props);
    return null;
  }
  Stack.Screen = Screen;
  return { Stack };
});
jest.mock('@/auth/AuthContext', () => ({
  AuthProvider: ({ children }: { children: unknown }) => children,
}));
jest.mock('@/profile/ProfileProvider', () => ({
  ProfileProvider: ({ children }: { children: unknown }) => children,
}));
jest.mock('@/points/useClearDraftOnSignOut', () => ({ useClearDraftOnSignOut: jest.fn() }));

const mockSplash = jest.fn(() => null);
jest.mock('@/components/splash/AnimatedSplash', () => ({
  AnimatedSplash: () => mockSplash(),
}));

describe('RootLayout', () => {
  it('açılış katmanını çağırır', async () => {
    await render(<RootLayout />);
    expect(mockSplash).toHaveBeenCalled();
  });

  it.each([
    ['kök', RootLayout],
    ['rota', RouteLayout],
  ])('%s yığınında durum çubuğu simgeleri koyudur', async (_name, Layout) => {
    mockStack.mockClear();
    await render(<Layout />);
    expect(mockStack).toHaveBeenCalledWith(
      expect.objectContaining({
        screenOptions: expect.objectContaining({ statusBarStyle: 'dark' }),
      }),
    );
  });

  it('nokta ekleme ekranı iOS geri kaydırma hareketiyle kapanmaz', async () => {
    await render(<RootLayout />);
    expect(mockScreen).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'add-point', options: { gestureEnabled: false } }),
    );
  });
});
