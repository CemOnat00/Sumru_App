import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, within, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { useEffect as mockUseEffect } from 'react';
import { BackHandler, Dimensions, Text } from 'react-native';

import HomeScreen from '@/app/index';
import OnboardingProfileScreen from '@/app/onboarding/profile';
import ProfileScreen from '@/app/profile';
import tr from '@/i18n/locales/tr.json';
import { fetchPointsInBbox } from '@/points/api';
import { ProfileProvider, useProfile } from '@/profile/ProfileProvider';
import { PROFILE_ASKED_KEY, PROFILE_KEY } from '@/profile/storage';
import { createWrapper } from '@/test/query-wrapper';

// Not: router, harita, konum ve BackHandler taklittir. Gerçek yönlendirme, geri tuşu ve ekran
// okuyucu odağı cihazda doğrulanmadı.
const mockPush = jest.fn();
const mockReplace = jest.fn();
jest.mock('expo-router', () => {
  const { createElement } = jest.requireActual<typeof import('react')>('react');
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    useLocalSearchParams: () => ({}),
    useRouter: () => ({
      push: mockPush,
      replace: mockReplace,
      back: jest.fn(),
      canGoBack: () => true,
    }),
    useFocusEffect: (cb: () => void) => mockUseEffect(cb, [cb]),
    Redirect: ({ href }: { href: string }) =>
      createElement(View, { testID: 'redirect', accessibilityLabel: href }),
  };
});
jest.mock('@/points/api', () => ({ fetchPointsInBbox: jest.fn() }));

function Probe() {
  const { profile } = useProfile();
  return <Text testID="probe">{profile}</Text>;
}
const probe = () => screen.getByTestId('probe').props.children as string;

beforeEach(async () => {
  mockPush.mockClear();
  mockReplace.mockClear();
  jest.mocked(fetchPointsInBbox).mockResolvedValue([]);
  // İlk açılış: soru daha önce gösterilmedi.
  await AsyncStorage.removeItem(PROFILE_ASKED_KEY);
});

const renderOnboarding = () =>
  render(
    <ProfileProvider>
      <OnboardingProfileScreen />
      <Probe />
    </ProfileProvider>,
  );

describe('İlk açılış profil sorusu (F2)', () => {
  it("ilk açılışta ana ekran F2'ye yönlendirir; haritayı çizmez", async () => {
    await render(<HomeScreen />, { wrapper: createWrapper() });
    await waitFor(() => expect(screen.getByTestId('redirect')).toBeTruthy());
    expect(screen.getByTestId('redirect').props.accessibilityLabel).toBe('/onboarding/profile');
    expect(screen.queryByTestId('mock-map-view')).toBeNull();
  });

  it('saklama okunana kadar hiçbir şey çizilmez (yanıp sönme yok)', async () => {
    const releases: ((v: string | null) => void)[] = [];
    // Sağlayıcı iki anahtar okur; ikisi de bekletilir. (Mock jest.fn olduğundan mockRestore yok.)
    const pending = () => new Promise<string | null>((resolve) => releases.push(resolve));
    jest
      .mocked(AsyncStorage.getItem)
      .mockImplementationOnce(pending)
      .mockImplementationOnce(pending);
    await render(<HomeScreen />, { wrapper: createWrapper() });
    expect(screen.queryByTestId('redirect')).toBeNull();
    expect(screen.queryByTestId('mock-map-view')).toBeNull();
    releases.forEach((release) => release('true'));
    await waitFor(() => expect(screen.getByTestId('mock-map-view')).toBeTruthy());
    expect(screen.queryByTestId('redirect')).toBeNull();
  });

  it('daha önce soruldu ise ana ekran açılır', async () => {
    await AsyncStorage.setItem(PROFILE_ASKED_KEY, 'true');
    await render(<HomeScreen />, { wrapper: createWrapper() });
    await waitFor(() => expect(screen.getByTestId('mock-map-view')).toBeTruthy());
    expect(screen.queryByTestId('redirect')).toBeNull();
  });

  it('ekran: başlık, tek soru, Devam ve Daha sonra; varsayılan seçili', async () => {
    await renderOnboarding();
    expect(screen.getByTestId('onboarding-title').props.accessibilityRole).toBe('header');
    expect(screen.getByText(tr.profile.onboarding.intro)).toBeTruthy();
    expect(screen.getAllByRole('radio')).toHaveLength(5);
    expect(screen.getByTestId('profile-option-hareket_kisitli').props.accessibilityState).toEqual({
      checked: true,
    });
    expect(screen.getByRole('button', { name: tr.profile.onboarding.continue })).toBeTruthy();
    expect(screen.getByRole('button', { name: tr.profile.onboarding.skip })).toBeTruthy();
  });

  it('"Daha sonra": profil hareket_kisitli kalır, soruldu saklanır, bir daha çıkmaz', async () => {
    const first = await renderOnboarding();
    // Seçim yapılsa bile "Daha sonra" kaydetmez.
    await fireEvent.press(screen.getByTestId('profile-option-standart'));
    await fireEvent.press(screen.getByTestId('onboarding-skip'));
    expect(mockReplace).toHaveBeenCalledWith('/');
    await waitFor(async () => expect(await AsyncStorage.getItem(PROFILE_ASKED_KEY)).toBe('true'));
    expect(await AsyncStorage.getItem(PROFILE_KEY)).toBeNull();
    await first.unmount();

    await render(<HomeScreen />, { wrapper: createWrapper() });
    await waitFor(() => expect(screen.getByTestId('mock-map-view')).toBeTruthy());
    expect(screen.queryByTestId('redirect')).toBeNull();
  });

  it('"Devam": seçilen profil saklanır, soruldu saklanır, bir daha çıkmaz', async () => {
    const first = await renderOnboarding();
    await fireEvent.press(screen.getByTestId('profile-option-gorme_engelli'));
    await fireEvent.press(screen.getByTestId('onboarding-continue'));
    expect(mockReplace).toHaveBeenCalledWith('/');
    await waitFor(async () => expect(await AsyncStorage.getItem(PROFILE_ASKED_KEY)).toBe('true'));
    expect(await AsyncStorage.getItem(PROFILE_KEY)).toBe('gorme_engelli');
    await first.unmount();

    await render(<HomeScreen />, { wrapper: createWrapper() });
    await waitFor(() => expect(screen.getByTestId('mock-map-view')).toBeTruthy());
  });

  it('Android geri tuşu "Daha sonra" gibi davranır', async () => {
    let handler: () => boolean = () => false;
    const remove = jest.fn();
    const add = jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_event, cb) => {
      handler = cb as () => boolean;
      return { remove };
    });
    try {
      await renderOnboarding();
      let handled = false;
      await act(async () => {
        handled = handler();
      });
      expect(handled).toBe(true);
      expect(mockReplace).toHaveBeenCalledWith('/');
      await waitFor(async () => expect(await AsyncStorage.getItem(PROFILE_ASKED_KEY)).toBe('true'));
      expect(await AsyncStorage.getItem(PROFILE_KEY)).toBeNull();
    } finally {
      add.mockRestore();
    }
  });

  it("sonra F1'den değiştirilebilir", async () => {
    await AsyncStorage.setItem(PROFILE_ASKED_KEY, 'true');
    await render(
      <ProfileProvider>
        <ProfileScreen />
        <Probe />
      </ProfileProvider>,
    );
    await fireEvent.press(screen.getByTestId('profile-option-basit_mod'));
    expect(probe()).toBe('basit_mod');
    expect(await AsyncStorage.getItem(PROFILE_KEY)).toBe('basit_mod');
  });
});

describe('F2 taslak senkronu', () => {
  it('ready sonrası taslak saklı profille eşitlenir', async () => {
    await AsyncStorage.setItem(PROFILE_KEY, 'standart');
    await renderOnboarding();
    await waitFor(() =>
      expect(screen.getByTestId('profile-option-standart').props.accessibilityState).toEqual({
        checked: true,
      }),
    );
  });

  it('yükleme sırasında ana ekran yükleniyor görünümü gösterir', async () => {
    jest.mocked(AsyncStorage.getItem).mockImplementation(() => new Promise(() => {}));
    await render(<HomeScreen />, { wrapper: createWrapper() });
    expect(screen.getByTestId('app-loading').props.accessibilityLabel).toBe(tr.common.loading);
  });
});

describe('F2 büyük yazı', () => {
  const original = Dimensions.get('window');
  const setFontScale = (fontScale: number) =>
    Dimensions.set({ window: { ...original, fontScale }, screen: Dimensions.get('screen') });
  afterEach(() => setFontScale(original.fontScale));

  it('fontScale 1,5 üstünde düğmeler kaydırılan içeriğin içinde', async () => {
    setFontScale(2);
    await renderOnboarding();
    const scroll = screen.getByTestId('onboarding-scroll');
    expect(within(scroll).queryByTestId('onboarding-continue')).not.toBeNull();
    expect(within(scroll).queryByTestId('onboarding-skip')).not.toBeNull();
  });

  it('fontScale 1 iken düğmeler sabit altta', async () => {
    setFontScale(1);
    await renderOnboarding();
    const scroll = screen.getByTestId('onboarding-scroll');
    expect(within(scroll).queryByTestId('onboarding-continue')).toBeNull();
    expect(screen.getByTestId('onboarding-continue')).toBeTruthy();
  });
});
