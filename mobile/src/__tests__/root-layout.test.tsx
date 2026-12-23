import { render } from '@testing-library/react-native';

import RootLayout from '@/app/_layout';

const mockScreen = jest.fn();
jest.mock('expo-router', () => {
  const Stack = ({ children }: { children: unknown }) => children;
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

describe('RootLayout', () => {
  it('nokta ekleme ekranı iOS geri kaydırma hareketiyle kapanmaz', async () => {
    await render(<RootLayout />);
    expect(mockScreen).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'add-point', options: { gestureEnabled: false } }),
    );
  });
});
