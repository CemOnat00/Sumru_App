import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as SplashScreen from 'expo-splash-screen';
import { AccessibilityInfo, Animated, Text } from 'react-native';

import {
  AnimatedSplash,
  CALM_FRAME_MS,
  CALM_FRAMES,
  CALM_WAIT_MS,
  MAX_SPLASH_MS,
  REDUCED_FADE_MS,
  resetSplashForTest,
  SCENE_MARGIN_MS,
  SCENE_MS,
  sceneMotion,
} from '@/components/splash/AnimatedSplash';
import { birdScene, EYE, STAGE } from '@/components/splash/bird';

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

const tree = () => (
  <>
    <Text>uygulama</Text>
    <AnimatedSplash />
  </>
);
const renderSplash = () => render(tree());
// Yerleşim olayı + iki kare: sistem ekranı kapanır.
async function layOut() {
  await fireEvent(overlay()!, 'layout', { nativeEvent: { layout: {} } });
  await advance(50);
}

// Animasyon başlayana kadar 1 ms'lik adımlarla ilerler (süre sınamaları başlangıca göre olsun).
async function untilPlay() {
  for (let i = 0; i < CALM_WAIT_MS && timing.mock.calls.length === 0; i += 1) await advance(1);
}
// Sonraki kareler verilen aralıklarla gelir; liste bitince 16 ms.
function frameGaps(gaps: number[]) {
  return jest
    .spyOn(globalThis, 'requestAnimationFrame')
    .mockImplementation(
      (done: (now: number) => void) =>
        setTimeout(() => done(Date.now()), gaps.shift() ?? 16) as unknown as number,
    );
}
const expectFade = () => {
  expect(timing).toHaveBeenCalledTimes(1);
  expect(timing).toHaveBeenCalledWith(
    expect.anything(),
    expect.objectContaining({ toValue: 0, duration: REDUCED_FADE_MS }),
  );
};
const expectScene = () =>
  expect(timing).toHaveBeenCalledWith(
    expect.anything(),
    expect.objectContaining({ toValue: SCENE_MS }),
  );

let timing: jest.SpyInstance;
beforeEach(() => {
  jest.useFakeTimers();
  mockReady = true;
  hide.mockClear();
  jest.mocked(AccessibilityInfo.isReduceMotionEnabled).mockResolvedValue(false);
  resetSplashForTest();
  // Jest'te RN animasyonu tek karede biter; süreyi sınamak için bitiş `duration` sonra çağrılır.
  timing = jest.spyOn(Animated, 'timing').mockImplementation((_value, config) => {
    let id: ReturnType<typeof setTimeout>;
    return {
      start: (done) => {
        id = setTimeout(() => done?.({ finished: true }), config.duration);
      },
      stop: () => clearTimeout(id),
      reset: () => {},
    };
  });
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
    expect(timing).not.toHaveBeenCalled();

    await untilPlay();
    expect(timing).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ toValue: SCENE_MS, duration: SCENE_MS, useNativeDriver: true }),
    );
    expect(overlay()).not.toBeNull();

    await advance(SCENE_MS - 100);
    expect(overlay()).not.toBeNull();
    await advance(100);
    expect(overlay()).toBeNull();
    expect(screen.getByText('uygulama')).toBeTruthy();
  });

  it('sistem ekranını açık tutar ve solmasız kapanacak şekilde ayarlar', () => {
    expect(SplashScreen.preventAutoHideAsync).toHaveBeenCalled();
    expect(SplashScreen.setOptions).toHaveBeenCalledWith({ fade: false, duration: 0 });
  });

  // Uygulama `at` ms'de hazır olur.
  async function readyAt(at: number) {
    mockReady = false;
    const view = await renderSplash();
    await layOut();
    await advance(at - 50);
    mockReady = true;
    await view.rerender(tree());
    await untilPlay();
  }

  it('sahne sınıra sığıyorsa oynar ve yarıda kesilmez', async () => {
    await readyAt(MAX_SPLASH_MS - SCENE_MS - SCENE_MARGIN_MS - 200);

    expectScene();
    await advance(SCENE_MS - 100);
    expect(overlay()).not.toBeNull();
    await advance(100);
    expect(overlay()).toBeNull();
  });

  it('geç hazır olunca sahne yerine kısa solma oynar', async () => {
    await readyAt(2500);

    expect(timing).toHaveBeenCalledTimes(1);
    expect(timing).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ toValue: 0, duration: REDUCED_FADE_MS }),
    );
    await advance(REDUCED_FADE_MS);
    expect(overlay()).toBeNull();
  });

  it('solmaya da süre kalmadıysa hemen kalkar', async () => {
    await readyAt(MAX_SPLASH_MS - REDUCED_FADE_MS + 10);

    expect(timing).not.toHaveBeenCalled();
    expect(overlay()).toBeNull();
  });

  it('hareket ayarı okunamazsa hareket oynamaz', async () => {
    jest.mocked(AccessibilityInfo.isReduceMotionEnabled).mockRejectedValue(new Error('yok'));
    await renderSplash();
    await layOut();

    expect(timing).toHaveBeenCalledTimes(1);
    expect(timing).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ toValue: 0, duration: REDUCED_FADE_MS }),
    );
  });

  it('dokununca hemen kalkar', async () => {
    await renderSplash();
    await layOut();
    expect(overlay()!.props.onStartShouldSetResponder()).toBe(true);

    await act(() => overlay()!.props.onResponderRelease());

    expect(overlay()).toBeNull();
    expect(hide).toHaveBeenCalledTimes(1);
  });

  it('kareler takılırsa bekleme sonunda sahne yerine solma oynar', async () => {
    await renderSplash();
    await layOut();
    const raf = frameGaps(Array(20).fill(CALM_FRAME_MS + 60));

    await advance(CALM_WAIT_MS - 100);
    expect(timing).not.toHaveBeenCalled();
    await advance(100);
    expectFade();
    raf.mockRestore();
  });

  it('kare hiç gelmese de bekleme zamanlayıcıyla biter', async () => {
    await renderSplash();
    await layOut();
    const raf = frameGaps([10_000, 10_000]);

    await advance(CALM_WAIT_MS);
    expectFade();
    raf.mockRestore();
  });

  it('takılan kare sayacı sıfırlar', async () => {
    await renderSplash();
    // İki devir karesi, ölçümün ilk karesi, sınırdan bir eksik durgun aralık, bir takılma.
    const calm = Array(CALM_FRAMES - 1).fill(CALM_FRAME_MS);
    const raf = frameGaps([16, 16, 16, ...calm, CALM_FRAME_MS + 1]);
    await fireEvent(overlay()!, 'layout', { nativeEvent: { layout: {} } });

    await untilPlay();
    expectScene();
    // Takılmadan sonra sayım baştan: CALM_FRAMES kare daha istenir.
    expect(raf).toHaveBeenCalledTimes(3 + calm.length + 1 + CALM_FRAMES);
    raf.mockRestore();
  });

  it('beklerken dokununca hemen kalkar, sahne sonradan başlamaz', async () => {
    await renderSplash();
    await layOut();

    await act(() => overlay()!.props.onResponderRelease());
    expect(overlay()).toBeNull();
    await advance(CALM_WAIT_MS);
    expect(timing).not.toHaveBeenCalled();
  });

  it('"hareketi azalt" açıkken yalnızca kısa solma oynar', async () => {
    jest.mocked(AccessibilityInfo.isReduceMotionEnabled).mockResolvedValue(true);
    await renderSplash();
    await layOut();

    // Kare durulması beklenmez: devirden hemen sonra solma başlamıştır.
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

describe('zaman çizelgesi', () => {
  const scene = birdScene(390);
  const end = scene.flight[scene.flight.length - 1];
  function valuesAt(ms: number) {
    const motion = sceneMotion(new Animated.Value(ms), scene);
    return Object.fromEntries(
      Object.entries(motion).map(([key, node]) => [
        key,
        (node as unknown as { __getValue: () => number }).__getValue(),
      ]),
    );
  }
  const open = -2 * EYE.r;
  const hidden = -scene.road.width;

  it.each([
    [0, { lid: open, roadClip: hidden, birdX: 0, birdY: 0, background: 1 }],
    [125, { lid: 0, roadClip: hidden, birdX: 0, birdY: 0, background: 1 }],
    [250, { lid: open, birdX: 0, birdY: 0, background: 1 }],
    [600, { lid: open, roadClip: 0, roadContent: 0, background: 1 }],
    [1000, { roadClip: 0, birdX: end.x, birdY: end.y, background: 1 - 150 / 350 }],
    [1200, { roadClip: 0, birdX: end.x, birdY: end.y, background: 0 }],
  ])('%i ms', (ms, expected) => {
    const values = valuesAt(ms);
    for (const [key, value] of Object.entries(expected)) expect(values[key]).toBeCloseTo(value, 3);
    // Yol kutusu ve içeriği ters yönde eşit kayar (yol yerinde durur).
    expect(values.roadClip + values.roadContent).toBeCloseTo(0, 3);
  });

  it('yol 200-600 ms arasında açılır, kuş 550 ms sonrasında yola çıkar', () => {
    expect(valuesAt(400).roadClip).toBeGreaterThan(hidden);
    expect(valuesAt(400).roadClip).toBeLessThan(0);
    expect(valuesAt(550).birdX).toBe(0);
    expect(valuesAt(700).birdX).toBeGreaterThan(0);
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
