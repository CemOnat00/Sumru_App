// Animasyonlu açılış ekranı (T-112). Sistem açılış ekranının (expo-splash-screen) devamıdır:
// aynı kuş aynı yerde çizilir, sistem ekranı kapanır, sahne oynar. Uygulama altta yüklenmeye
// devam eder. Yalnızca soğuk açılışta görünür; dokununca hemen kalkar.
import * as SplashScreen from 'expo-splash-screen';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { useProfile } from '@/profile/ProfileProvider';
import { colors } from '@/theme/tokens';

import { BIRD_PATH, BIRD_TRANSFORM, birdScene, EYE, ROAD_WIDTH, STAGE, VIEW_BOX } from './bird';

export const SCENE_MS = 1200;
const BLINK_MS = [0, 125, 250];
const ROAD_MS = [200, 600];
const FLIGHT_MS = [550, 1000];
const BACKGROUND_FADE_MS = [850, SCENE_MS];
// "Hareketi azalt" açıkken tek hareket bu solmadır.
export const REDUCED_FADE_MS = 150;
// Uygulama yüklendiği andan itibaren açılış ekranının kalabileceği en uzun süre.
export const MAX_SPLASH_MS = 3000;
// Sahnenin ilk karesi gecikebilir: sınırın son karede kesmemesi için pay.
export const SCENE_MARGIN_MS = 100;
// Harita kurulumu UI iş parçacığını takıyor (Android): sahne, art arda bu kadar kare aralığı
// sınırı aşmayınca başlar; yoksa ilk kareler hiç görünmez.
export const CALM_FRAMES = 6;
export const CALM_FRAME_MS = 34;
// Kareler durulmazsa açılış uzamasın: bu süreden sonra sahne yerine kısa solma.
export const CALM_WAIT_MS = 500;

let loadedAt = Date.now();
let systemSplashHidden = false;
// Sıcak dönüşte (Android'de kök yeniden bağlanabilir) yeniden oynamasın.
let played = false;
let fallbackTimer: ReturnType<typeof setTimeout> | undefined;

function hideSystemSplash() {
  clearTimeout(fallbackTimer);
  if (systemSplashHidden) return;
  systemSplashHidden = true;
  SplashScreen.hide();
}

// Bileşen hiç bağlanmasa da sistem ekranı takılı kalmasın.
function armFallback() {
  loadedAt = Date.now();
  fallbackTimer = setTimeout(hideSystemSplash, MAX_SPLASH_MS);
}

void SplashScreen.preventAutoHideAsync()?.catch(() => {});
// Sistem ekranı solmadan kapanır: altında aynı kuş hazırdır.
SplashScreen.setOptions({ fade: false, duration: 0 });
armFallback();

export function resetSplashForTest() {
  clearTimeout(fallbackTimer);
  systemSplashHidden = false;
  played = false;
  armFallback();
}

const remainingMs = () => MAX_SPLASH_MS - (Date.now() - loadedAt);

// Zaman çizelgesi: time 0..SCENE_MS (ms).
export function sceneMotion(time: Animated.Value, scene: ReturnType<typeof birdScene>) {
  const at = (inputRange: number[], outputRange: number[], easing?: (v: number) => number) =>
    time.interpolate({ inputRange, outputRange, easing, extrapolate: 'clamp' });
  const flightTimes = scene.flight.map(({ p }) => FLIGHT_MS[0] + p * (FLIGHT_MS[1] - FLIGHT_MS[0]));
  const ease = Easing.inOut(Easing.quad);
  return {
    lid: at(BLINK_MS, [-2 * EYE.r, 0, -2 * EYE.r]),
    // Yol soldan sağa açılır: kırpan kutu sağa kayar, içerik ters yöne (yerel sürücü uyumlu).
    roadClip: at(ROAD_MS, [-scene.road.width, 0], ease),
    roadContent: at(ROAD_MS, [scene.road.width, 0], ease),
    birdX: at(
      flightTimes,
      scene.flight.map((f) => f.x),
    ),
    birdY: at(
      flightTimes,
      scene.flight.map((f) => f.y),
    ),
    background: at(BACKGROUND_FADE_MS, [1, 0]),
  };
}

export function AnimatedSplash() {
  const [visible, setVisible] = useState(() => !played);
  useEffect(() => {
    played = true;
    if (!visible) hideSystemSplash();
  }, [visible]);
  const finish = useCallback(() => {
    hideSystemSplash();
    setVisible(false);
  }, []);
  return visible ? <Scene onFinish={finish} /> : null;
}

function Scene({ onFinish }: { onFinish: () => void }) {
  const { ready } = useProfile();
  const { width } = useWindowDimensions();
  const [time] = useState(() => new Animated.Value(0));
  const [opacity] = useState(() => new Animated.Value(1));
  // null: ayar henüz okunmadı (hareketli sahne başlamaz).
  const [reduceMotion, setReduceMotion] = useState<boolean | null>(null);
  const [handedOver, setHandedOver] = useState(false);

  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled()
      // Okunamazsa güvenli taraf: hareket yok.
      .catch(() => true)
      .then((v) => {
        if (active) setReduceMotion(v);
      });
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => {
      active = false;
      sub?.remove?.();
    };
  }, []);

  useEffect(() => {
    const timer = setTimeout(onFinish, Math.max(0, remainingMs()));
    return () => clearTimeout(timer);
  }, [onFinish]);

  // Katman yerleşip çizildikten sonra (iki kare) sistem ekranı kapatılır.
  const frame = useRef<number | undefined>(undefined);
  const handleLayout = useCallback(() => {
    cancelAnimationFrame(frame.current as number);
    frame.current = requestAnimationFrame(() => {
      frame.current = requestAnimationFrame(() => {
        hideSystemSplash();
        setHandedOver(true);
      });
    });
  }, []);
  useEffect(() => () => cancelAnimationFrame(frame.current as number), []);

  useEffect(() => {
    if (!ready || !handedOver || reduceMotion === null) return;
    let animation: Animated.CompositeAnimation | undefined;
    let tickId: number | undefined;
    let waitTimer: ReturnType<typeof setTimeout> | undefined;
    const stopWaiting = () => {
      if (tickId !== undefined) cancelAnimationFrame(tickId);
      clearTimeout(waitTimer);
    };
    // Sahne sınıra sığmıyorsa yarıda kesilmesin diye oynatılmaz.
    const sceneFits = () => remainingMs() >= SCENE_MS + SCENE_MARGIN_MS;
    const play = (moving: boolean) => {
      stopWaiting();
      const fade = !moving || !sceneFits();
      // Solma da sığmıyorsa hemen kalkar.
      if (fade && remainingMs() < REDUCED_FADE_MS) {
        onFinish();
        return;
      }
      animation = Animated.timing(fade ? opacity : time, {
        toValue: fade ? 0 : SCENE_MS,
        duration: fade ? REDUCED_FADE_MS : SCENE_MS,
        easing: Easing.linear,
        useNativeDriver: true,
      });
      animation.start(({ finished }) => {
        if (finished) onFinish();
      });
    };
    if (reduceMotion || !sceneFits()) {
      play(false);
    } else {
      // Kareler takılırsa rAF de gecikir; süre sonu ayrıca zamanlayıcıyla güvencede.
      waitTimer = setTimeout(() => play(false), CALM_WAIT_MS);
      const waitStart = Date.now();
      let previous: number | undefined;
      let calm = 0;
      const tick = (now: number) => {
        if (previous !== undefined) calm = now - previous <= CALM_FRAME_MS ? calm + 1 : 0;
        previous = now;
        if (Date.now() - waitStart >= CALM_WAIT_MS) play(false);
        else if (calm >= CALM_FRAMES) play(true);
        else tickId = requestAnimationFrame(tick);
      };
      tickId = requestAnimationFrame(tick);
    }
    return () => {
      stopWaiting();
      animation?.stop();
    };
  }, [ready, handedOver, reduceMotion, opacity, time, onFinish]);

  const scene = useMemo(() => birdScene(width), [width]);
  const motion = useMemo(() => sceneMotion(time, scene), [time, scene]);

  const { road } = scene;
  return (
    <Animated.View
      testID="splash-overlay"
      style={[StyleSheet.absoluteFill, { opacity }]}
      collapsable={false}
      onLayout={handleLayout}
      // Dokunuş animasyonu bitirir ve alttaki ekrana geçmez.
      onStartShouldSetResponder={() => true}
      onResponderTerminationRequest={() => false}
      onResponderRelease={onFinish}
      onResponderTerminate={onFinish}
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Animated.View style={[styles.layer, styles.background, { opacity: motion.background }]}>
        <View style={styles.stage}>
          <Animated.View
            testID="splash-road"
            style={[
              styles.clip,
              {
                left: road.left,
                top: road.top,
                width: road.width,
                height: road.height,
                transform: [{ translateX: motion.roadClip }],
              },
            ]}
          >
            <Animated.View style={{ transform: [{ translateX: motion.roadContent }] }}>
              <Svg
                width={road.width}
                height={road.height}
                viewBox={`${road.left} ${road.top} ${road.width} ${road.height}`}
              >
                <Path
                  d={road.d}
                  fill="none"
                  stroke={colors.text.primary}
                  strokeWidth={ROAD_WIDTH}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </Svg>
            </Animated.View>
          </Animated.View>
        </View>
      </Animated.View>
      <View style={styles.layer}>
        <Animated.View
          testID="splash-bird"
          style={[
            styles.stage,
            { transform: [{ translateX: motion.birdX }, { translateY: motion.birdY }] },
          ]}
        >
          <Svg width={STAGE} height={STAGE} viewBox={`0 0 ${VIEW_BOX} ${VIEW_BOX}`}>
            <Path
              d={BIRD_PATH}
              transform={BIRD_TRANSFORM}
              fill={colors.text.primary}
              fillRule="evenodd"
            />
          </Svg>
          <View style={styles.eye}>
            <Animated.View style={[styles.lid, { transform: [{ translateY: motion.lid }] }]} />
          </View>
        </Animated.View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  // Ortalama pencere boyutuna değil, tam ekranı dolduran kutuya dayanır (sistem ekranıyla aynı yer).
  layer: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  background: { backgroundColor: colors.bg.surface },
  stage: { width: STAGE, height: STAGE },
  clip: { position: 'absolute', overflow: 'hidden' },
  eye: {
    position: 'absolute',
    left: EYE.x - EYE.r,
    top: EYE.y - EYE.r,
    width: 2 * EYE.r,
    height: 2 * EYE.r,
    borderRadius: EYE.r,
    overflow: 'hidden',
  },
  lid: { flex: 1, backgroundColor: colors.text.primary },
});
