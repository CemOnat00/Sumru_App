import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as SplashScreen from 'expo-splash-screen';
import { AccessibilityInfo, Animated, Text } from 'react-native';

import {
  AnimatedSplash,
  MAX_SPLASH_MS,
  REDUCED_FADE_MS,
  resetSplashForTest,
  SCENE_MS,
} from '@/components/splash/AnimatedSplash';
import { birdScene, STAGE } from '@/components/splash/bird';

jest.mock('expo-splash-screen', () => ({
  preventAutoHideAsync: jest.fn(async () => true),
  setOptions: jest.fn(),
  hide: jest.fn(),
}));
let mockReady = true;
jest.mock('@/profile/ProfileProvider', () => ({
  useProfile: () => ({ ready: mockReady }),
}));

const hide = jest.mocked(SplashScreen.hide);
// Katman ekran okuyucudan gizli olduğu için sorgular gizli öğeleri de kapsar.
const overlay = () => screen.queryByTestId('splash-overlay', { includeHiddenElements: true });
const advance = (ms: number) => act(() => jest.advanceTimersByTimeAsync(ms));

async function renderSplash() {
  const view = await render(
    <>
      <Text>uygulama</Text>
      <AnimatedSplash />
    </>,
  );
  return view;
}
// Yerleşim olayı + iki kare: sistem ekranı kapanır.
async function layOut() {
  await fireEvent(overlay()!, 'layout', { nativeEvent: { layout: {} } });
  await advance(50);
}

let timing: jest.SpyInstance;
beforeEach(() => {
  jest.useFakeTimers();
  mockReady = true;
  hide.mockClear();
  jest.mocked(AccessibilityInfo.isReduceMotionEnabled).mockResolvedValue(false);
  resetSplashForTest();
  timing = jest.spyOn(Animated, 'timing');
});
afterEach(() => {
  timing.mockRestore();
  jest.useRealTimers();
});

describe('AnimatedSplash', () => {
  it('sistem ekranını katman çizildikten sonra kapatır, sahne bitince kalkar', async () => {
    await renderSplash();
    expect(hide).not.toHaveBeenCalled();
    expect(timing).not.toHaveBeenCalled();

    await layOut();
    expect(hide).toHaveBeenCalledTimes(1);
    expect(timing).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ toValue: SCENE_MS, duration: SCENE_MS, useNativeDriver: true }),
    );
    expect(overlay()).not.toBeNull();

    await advance(SCENE_MS + 100);
    expect(overlay()).toBeNull();
    expect(screen.getByText('uygulama')).toBeTruthy();
  });

  it('dokununca hemen kalkar', async () => {
    await renderSplash();
    await layOut();
    expect(overlay()!.props.onStartShouldSetResponder()).toBe(true);

    await act(() => overlay()!.props.onResponderRelease());

    expect(overlay()).toBeNull();
    expect(hide).toHaveBeenCalledTimes(1);
  });

  it('"hareketi azalt" açıkken yalnızca kısa solma oynar', async () => {
    jest.mocked(AccessibilityInfo.isReduceMotionEnabled).mockResolvedValue(true);
    await renderSplash();
    await layOut();

    expect(REDUCED_FADE_MS).toBeLessThanOrEqual(150);
    expect(timing).toHaveBeenCalledTimes(1);
    expect(timing).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ toValue: 0, duration: REDUCED_FADE_MS }),
    );
    await advance(REDUCED_FADE_MS + 50);
    expect(overlay()).toBeNull();
  });

  it('hareket ayarı okunmadan sahne başlamaz', async () => {
    jest
      .mocked(AccessibilityInfo.isReduceMotionEnabled)
      .mockReturnValue(new Promise<boolean>(() => {}));
    await renderSplash();
    await layOut();

    expect(timing).not.toHaveBeenCalled();
  });

  it('hazır değilken duran kuş görünür, 3 saniyede kapanır; uygulama altta bağlıdır', async () => {
    mockReady = false;
    await renderSplash();
    await layOut();

    expect(screen.getByTestId('splash-bird', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByText('uygulama')).toBeTruthy();
    expect(timing).not.toHaveBeenCalled();

    await advance(MAX_SPLASH_MS - 100);
    expect(overlay()).not.toBeNull();
    await advance(100);
    expect(overlay()).toBeNull();
  });

  it('yerleşim olayı gelmese de 3 saniyede sistem ekranı kapanır', async () => {
    await renderSplash();
    await advance(MAX_SPLASH_MS);

    expect(hide).toHaveBeenCalledTimes(1);
    expect(overlay()).toBeNull();
  });

  it('bileşen hiç bağlanmasa da sistem ekranı 3 saniyede kapanır', async () => {
    await advance(MAX_SPLASH_MS - 1);
    expect(hide).not.toHaveBeenCalled();
    await advance(1);
    expect(hide).toHaveBeenCalledTimes(1);
  });

  it('ekran okuyucuya görünmez ve odak almaz', async () => {
    await renderSplash();

    expect(screen.queryByTestId('splash-overlay')).toBeNull();
    expect(overlay()!.props).toMatchObject({
      accessible: false,
      accessibilityElementsHidden: true,
      importantForAccessibility: 'no-hide-descendants',
    });
  });

  it('kök yeniden bağlanınca (sıcak dönüş) oynamaz', async () => {
    const first = await renderSplash();
    await first.unmount();

    await renderSplash();

    expect(overlay()).toBeNull();
    expect(hide).toHaveBeenCalledTimes(1);
  });
});

describe('birdScene', () => {
  it.each([320, 390, 430])('%i genişlikte kuş ekrandan tamamen sağ yukarı çıkar', (width) => {
    const { flight, road } = birdScene(width);
    const last = flight[flight.length - 1];

    expect(flight[0]).toEqual({ p: 0, x: 0, y: 0 });
    // Kuşun en sol noktası (kutuda ~26) ekranın sağ kenarını geçer.
    expect(26 + last.x).toBeGreaterThan(STAGE / 2 + width / 2);
    expect(last.y).toBeLessThan(0);
    expect(road.left + road.width).toBeGreaterThan(STAGE / 2 + width / 2);
  });
});
