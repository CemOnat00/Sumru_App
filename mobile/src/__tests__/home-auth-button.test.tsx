import { fireEvent, render, screen } from '@testing-library/react-native';

import HomeScreen from '@/app/index';
import type { AuthContextValue } from '@/auth/AuthContext';
import tr from '@/i18n/locales/tr.json';
import { fetchPointsInBbox } from '@/points/api';
import { SAMPLE_POINT_ROWS } from '@/points/sample-points';
import { createWrapper } from '@/test/query-wrapper';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush }),
  useFocusEffect: jest.fn(),
  useLocalSearchParams: () => ({}),
}));
jest.mock('@/points/api', () => ({ fetchPointsInBbox: jest.fn() }));

const mockAuth = {
  user: null as AuthContextValue['user'],
  isLoading: false,
};
jest.mock('@/auth/AuthContext', () => ({
  useAuth: () => mockAuth,
}));

beforeEach(() => {
  mockPush.mockClear();
  mockAuth.user = null;
  mockAuth.isLoading = false;
  jest.mocked(fetchPointsInBbox).mockResolvedValue([...SAMPLE_POINT_ROWS]);
});

describe('Ana ekran Giriş yap / Hesabım düğmesi', () => {
  it('oturum yoksa "Giriş yap" yazar ve giriş ekranını açar', async () => {
    await render(<HomeScreen />, { wrapper: createWrapper() });

    const button = screen.getByTestId('open-auth');
    expect(button.props.accessibilityLabel).toBe(tr.auth.homeButton.signIn);
    expect(button.props.accessibilityHint).toBe(tr.auth.homeButton.signInHint);

    await fireEvent.press(button);
    expect(mockPush).toHaveBeenCalledWith('/auth/sign-in');
  });

  it('oturum açıksa "Hesabım" yazar', async () => {
    mockAuth.user = { id: 'u1', email: 'ali@ornek.com' } as AuthContextValue['user'];
    await render(<HomeScreen />, { wrapper: createWrapper() });

    const button = screen.getByTestId('open-auth');
    expect(button.props.accessibilityLabel).toBe(tr.auth.homeButton.account);
    expect(button.props.accessibilityHint).toBe(tr.auth.homeButton.accountHint);
  });

  it('oturum durumu okunurken düğme meşgul ve basılamaz', async () => {
    mockAuth.isLoading = true;
    await render(<HomeScreen />, { wrapper: createWrapper() });

    const button = screen.getByTestId('open-auth');
    expect(button.props.accessibilityState).toMatchObject({ busy: true, disabled: true });
    expect(button.props.accessibilityHint).toBe(tr.auth.homeButton.loading);
    await fireEvent.press(button);
    expect(mockPush).not.toHaveBeenCalled();
  });
});
