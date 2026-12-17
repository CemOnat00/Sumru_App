import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { useEffect as mockUseEffect } from 'react';
import { AccessibilityInfo, Alert, Platform, Text } from 'react-native';

import ProfileScreen from '@/app/profile';
import tr from '@/i18n/locales/tr.json';
import { ProfileProvider, useProfile } from '@/profile/ProfileProvider';
import { PROFILE_ASKED_KEY, PROFILE_KEY } from '@/profile/storage';
import { isActiveProfile, PROFILE_CODES, routeProfileFor } from '@/profile/types';

// Not: router, Alert ve AccessibilityInfo taklittir. Ekran okuyucunun gerçekte ne okuduğu ve
// 2.0 yazı ölçeğindeki görünüm cihazda doğrulanmadı.
const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, back: jest.fn(), canGoBack: () => true, replace: jest.fn() }),
  useFocusEffect: (cb: () => void) => mockUseEffect(cb, [cb]),
}));

function Probe() {
  const { profile, routeProfile, ready } = useProfile();
  return <Text testID="probe">{`${ready}|${profile}|${routeProfile}`}</Text>;
}

const renderScreen = () =>
  render(
    <ProfileProvider>
      <ProfileScreen />
      <Probe />
    </ProfileProvider>,
  );
const probe = () => screen.getByTestId('probe').props.children as string;
const option = (code: string) => screen.getByTestId(`profile-option-${code}`);

describe('profil türleri', () => {
  it('yalnızca hareket_kisitli etkin; routeProfileFor etkin olmayanı hareket_kisitli yapar', () => {
    expect(PROFILE_CODES.filter(isActiveProfile)).toEqual(['hareket_kisitli']);
    for (const code of PROFILE_CODES) expect(routeProfileFor(code)).toBe('hareket_kisitli');
  });
});

describe('Profil ekranı (F1)', () => {
  it('beş seçenek radyo rolünde; varsayılan hareket kısıtlı işaretli', async () => {
    await renderScreen();
    expect(screen.getByTestId('profile-radiogroup').props.accessibilityRole).toBe('radiogroup');
    expect(screen.getAllByRole('radio')).toHaveLength(5);
    expect(option('hareket_kisitli').props.accessibilityState).toEqual({ checked: true });
    expect(option('gorme_engelli').props.accessibilityState).toEqual({ checked: false });
    expect(option('hareket_kisitli').props.accessibilityLabel).toBe(
      `${tr.profile.options.hareket_kisitli.name}, ${tr.profile.options.hareket_kisitli.description}`,
    );
    expect(option('gorme_engelli').props.accessibilityLabel).toBe(
      `${tr.profile.options.gorme_engelli.name}, ${tr.profile.soonA11y}`,
    );
    expect(screen.getByText(tr.profile.storedNote)).toBeTruthy();
    expect(screen.queryByTestId('profile-inactive-notice')).toBeNull();
    // Seçim yalnızca renkle değil: dolu daire yalnızca seçilide var.
    expect(screen.getByTestId('profile-radio-hareket_kisitli').children).toHaveLength(1);
    expect(screen.getByTestId('profile-radio-basit_mod').children).toHaveLength(0);
  });

  it('etkin olmayan profil seçilince bilgi metni görünür, duyurulur ve seçim saklanır', async () => {
    const original = Platform.OS;
    Platform.OS = 'ios';
    jest.useFakeTimers();
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation();
    try {
      await renderScreen();
      await fireEvent.press(option('gorme_engelli'));
      expect(option('gorme_engelli').props.accessibilityState).toEqual({ checked: true });
      expect(option('hareket_kisitli').props.accessibilityState).toEqual({ checked: false });
      expect(screen.getByTestId('profile-inactive-notice')).toBeTruthy();
      expect(screen.getByText(tr.profile.inactiveNotice)).toBeTruthy();
      await act(async () => {
        jest.advanceTimersByTime(1000);
      });
      expect(announce).toHaveBeenCalledWith(tr.profile.inactiveNotice);
      expect(probe()).toBe('true|gorme_engelli|hareket_kisitli');
      expect(await AsyncStorage.getItem(PROFILE_KEY)).toBe('gorme_engelli');
    } finally {
      Platform.OS = original;
      announce.mockRestore();
      jest.useRealTimers();
    }
  });

  it('hareket kısıtlıya dönülünce bilgi metni kaybolur', async () => {
    await renderScreen();
    await fireEvent.press(option('standart'));
    expect(screen.getByTestId('profile-inactive-notice')).toBeTruthy();
    await fireEvent.press(option('hareket_kisitli'));
    expect(screen.queryByTestId('profile-inactive-notice')).toBeNull();
  });

  it('seçim yeniden açılışta (provider yeniden mount) okunur', async () => {
    const first = await renderScreen();
    await fireEvent.press(option('isitme_engelli'));
    await first.unmount();
    await renderScreen();
    await waitFor(() => expect(probe()).toBe('true|isitme_engelli|hareket_kisitli'));
    expect(option('isitme_engelli').props.accessibilityState).toEqual({ checked: true });
  });

  it('geçersiz saklı değerde varsayılana düşer', async () => {
    await AsyncStorage.setItem(PROFILE_KEY, 'uydurma');
    await renderScreen();
    await waitFor(() => expect(probe()).toBe('true|hareket_kisitli|hareket_kisitli'));
  });

  it('okuma hatasında varsayılana düşer ve hazır olur', async () => {
    jest
      .mocked(AsyncStorage.getItem)
      .mockRejectedValueOnce(new Error('disk'))
      .mockRejectedValueOnce(new Error('disk'));
    await renderScreen();
    await waitFor(() => expect(probe()).toBe('true|hareket_kisitli|hareket_kisitli'));
  });

  it('"Giriş yap" bildirimi (Alert) gösterir', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation();
    await renderScreen();
    const login = screen.getByTestId('profile-login');
    expect(login.props.accessibilityRole).toBe('button');
    await fireEvent.press(login);
    expect(alert).toHaveBeenCalledWith(tr.auth.loginSoon.title, tr.auth.loginSoon.message, [
      { text: tr.auth.loginSoon.ok },
    ]);
    alert.mockRestore();
  });

  it('sürümlü anahtarlar', () => {
    expect(PROFILE_KEY).toBe('sumru.profile.v1');
    expect(PROFILE_ASKED_KEY).toBe('sumru.onboarding.profileAsked.v1');
  });
});

describe('yarış ve hata dayanıklılığı', () => {
  it('yükleme sürerken yapılan seçim, yükleme bitince ezilmez', async () => {
    const releases: ((v: string | null) => void)[] = [];
    const pending = () => new Promise<string | null>((r) => releases.push(r));
    jest
      .mocked(AsyncStorage.getItem)
      .mockImplementationOnce(pending)
      .mockImplementationOnce(pending);
    await renderScreen();
    await fireEvent.press(option('standart'));
    releases.forEach((r) => r('isitme_engelli'));
    await waitFor(() => expect(probe().startsWith('true')).toBe(true));
    expect(probe()).toBe('true|standart|hareket_kisitli');
  });

  it('setItem reddedilirse çökmez, seçim bellekte kalır', async () => {
    jest.mocked(AsyncStorage.setItem).mockRejectedValueOnce(new Error('disk'));
    await renderScreen();
    await fireEvent.press(option('basit_mod'));
    expect(probe()).toBe('true|basit_mod|hareket_kisitli');
  });
});
