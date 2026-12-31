import { useQueryClient } from '@tanstack/react-query';
import * as Location from 'expo-location';
import { Redirect, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AppState,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  type LayoutChangeEvent,
  Platform,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaInsetsContext, SafeAreaView } from 'react-native-safe-area-context';

import { useDelayedAnnounce } from '@/a11y/announce';
import { useAuth } from '@/auth/AuthContext';
import { ActionButton } from '@/components/ActionButton';
import { FormButton } from '@/components/FormButton';
import { MapControls, SumruMap, type SumruMapHandle } from '@/components/map';
import { SampleDataNotice } from '@/components/SampleDataNotice';
import { StateMessage } from '@/components/StateMessage';
import { StatusBanner, type StatusBannerVariant } from '@/components/StatusBanner';
import { CAMPUS_BBOX, FOCUS_MAX_DELTA } from '@/config/campus';
import { hasSeenLocationPrompt, onLocationPromptSeen } from '@/location/prompt-storage';
import {
  locationMessageKey,
  openAppSettings,
  useForegroundLocationStatus,
} from '@/location/useForegroundLocationStatus';
import { STALE_TIME_MS } from '@/lib/query-client';
import { parseFocusParams } from '@/navigation/focus-params';
import { useGuardedPush } from '@/navigation/useGuardedPush';
import { errorMessageKey } from '@/points/errors';
import { usePointsInFixedBbox } from '@/points/hooks';
import { toMapMarkers } from '@/points/to-map-markers';
import { useProfile } from '@/profile/ProfileProvider';
import { colors, space } from '@/theme/tokens';

// Normal yazıda üst alan, altta harita denetimleri ve atıf için bu kadar yer (pt) bırakacak kadar
// uzar; çok kısa ekranda en az ekranın 0,4'ü kalır.
const MAP_RESERVED_HEIGHT = 240;
const OVERLAY_MIN_HEIGHT_RATIO = 0.4;
// Büyük yazıda (fontScale > 1,5) üst alan 0,57'ye kadar büyür; atıf büyüdüğü için haritaya ayrılan
// pay da artar (yoksa kısa ekranda üst alan yakınlaştır düğmesini örter).
const LARGE_FONT_SCALE = 1.5;
const OVERLAY_MAX_HEIGHT_RATIO_LARGE = 0.57;
const MAP_RESERVED_HEIGHT_LARGE = 260;
// Eşit iki sütun bu ölçeğe kadar: üstünde 375 pt ekranda "Listede gör" ikiye bölünür. Üstünde
// düğmeler doğal genişliktedir; sığan çift yan yana kalır, sığmayan alt alta geçer.
const TWO_COLUMN_MAX_FONT_SCALE = 1.2;
// WCAG 1.4.4: gövde metni %200'e kadar büyüyebilmeli; taşmayı ScrollView + maxHeight karşılar.
const BODY_MAX_FONT_SCALE = 2;
const TITLE_MAX_FONT_SCALE = 1.3;
// "Konumuma git" bilgi kartı: vurgu süresi.
const HIGHLIGHT_MS = 1500;

// İlk açılışta profil sorusu gösterilmediyse F2'ye yönlendirir. Saklama okunana kadar tema
// renginde boş yükleniyor görünümü (expo-splash-screen kurulu değil; yeni bağımlılık eklenmedi).
export default function HomeScreen() {
  const { t } = useTranslation();
  const { ready, profileAsked } = useProfile();
  if (!ready) {
    return (
      <View
        accessible
        accessibilityLabel={t('common.loading')}
        accessibilityRole="progressbar"
        style={styles.loading}
        testID="app-loading"
      />
    );
  }
  if (!profileAsked) return <Redirect href="/onboarding/profile" />;
  return <HomeContent />;
}

function HomeContent() {
  const { t } = useTranslation();
  const { height, fontScale } = useWindowDimensions();
  // Sağlayıcı yoksa (birim testi) güvenli alan payı sıfır sayılır.
  const insets = useContext(SafeAreaInsetsContext);
  const safeHeight = height - (insets?.top ?? 0) - (insets?.bottom ?? 0);
  const overlayMaxHeight =
    fontScale > LARGE_FONT_SCALE
      ? // Uzun ekranda sınırı güvenli alan, çok kısa ekranda oran belirler.
        Math.max(height * OVERLAY_MAX_HEIGHT_RATIO_LARGE, safeHeight - MAP_RESERVED_HEIGHT_LARGE)
      : Math.max(height * OVERLAY_MIN_HEIGHT_RATIO, safeHeight - MAP_RESERVED_HEIGHT);
  const twoColumns = fontScale <= TWO_COLUMN_MAX_FONT_SCALE;
  const cellStyle = twoColumns ? styles.pairCell : styles.pairCellNatural;
  const locationStatus = useForegroundLocationStatus();
  const push = useGuardedPush();
  const { user, isLoading: authLoading } = useAuth();

  // İzin hiç sorulmadıysa ve F3 ön ekranı henüz gösterilmediyse sistem penceresinden önce F3 açılır.
  // promptSeen null iken (okunuyor) ve F3 yönlendirmesi sürerken "izin verilmedi" şeridi ve duyurusu
  // gösterilmez; F3 kapanınca (görüldü bayrağı yazılınca) şerit çıkar.
  const [promptSeen, setPromptSeen] = useState<boolean | null>(null);
  const prePromptTriggered = useRef(false);
  useEffect(() => onLocationPromptSeen(() => setPromptSeen(true)), []);
  useEffect(() => {
    if (locationStatus !== 'undetermined') return;
    let active = true;
    void hasSeenLocationPrompt().then((seen) => {
      if (!active) return;
      setPromptSeen((prev) => prev || seen);
      if (seen || prePromptTriggered.current) return;
      prePromptTriggered.current = true;
      push('/location-permission');
    });
    return () => {
      active = false;
    };
  }, [locationStatus, push]);

  // Kampüsün tamamı bir kez çekilir; yakınlaştırma ve kaydırma işaretçileri değiştirmez.
  const points = usePointsInFixedBbox(CAMPUS_BBOX);
  // Ekrana dönülünce yalnızca eskimiş veri yenilenir; o sırada eldeki noktalar ekranda kalır.
  const queryClient = useQueryClient();
  // Uygulama ana ekrandayken arka plandan dönünce de aynısı. Eskime, sorgunun zaman damgasından
  // hesaplanır: arka planda duran zamanlayıcılara güvenilmez.
  useFocusEffect(
    useCallback(() => {
      const refresh = () =>
        void queryClient.refetchQueries(
          {
            queryKey: ['points', 'bbox'],
            type: 'active',
            predicate: (query) => query.isStaleByTime(STALE_TIME_MS),
          },
          { cancelRefetch: false },
        );
      refresh();
      const subscription = AppState.addEventListener('change', (state) => {
        if (state === 'active') refresh();
      });
      return () => subscription.remove();
    }, [queryClient]),
  );
  const markers = useMemo(() => toMapMarkers(points.data ?? []), [points.data]);
  const handleMarkerPress = useCallback((id: string) => push(`/point/${id}`), [push]);
  const handleOpenList = useCallback(() => push('/points'), [push]);
  const handleOpenAuth = useCallback(() => push('/auth/sign-in'), [push]);
  const handleOpenRoute = useCallback(() => push('/route/destination'), [push]);
  const handleOpenProfile = useCallback(() => push('/profile'), [push]);
  const handleOpenAddPoint = useCallback(() => push('/add-point'), [push]);

  // "Tekrar dene" sonrası durum kutusu yeniden bağlanır; odak kaybolmasın diye ona verilir.
  const [retried, setRetried] = useState(false);
  const handleRetry = useCallback(() => {
    setRetried(true);
    void points.refetch();
  }, [points]);

  const mapRef = useRef<SumruMapHandle>(null);

  // Nokta detayından "Haritada göster": haritayı noktaya ortalar. Geçersiz parametre yok sayılır.
  const params = useLocalSearchParams<{
    focusLat?: string | string[];
    focusLng?: string | string[];
    focusId?: string | string[];
    focusTick?: string | string[];
  }>();
  const focus = parseFocusParams(params);
  const focusKey = focus?.key;
  // "Ortalandı" kartı kalıcı değildir: ekrandan ayrılınca, harita kaydırılınca ve "Konumuma git"e
  // basınca kalkar. Yeni basışın anahtarı farklı olduğu için kart yeniden gelir.
  const [dismissedFocusKey, setDismissedFocusKey] = useState<string | undefined>(undefined);
  const focusKeyRef = useRef(focusKey);
  useEffect(() => {
    focusKeyRef.current = focusKey;
  }, [focusKey]);
  // Kart kalkınca üst alan kısalır; mapPadding küçülürse kamera zıplar. Bu yüzden kartın yol
  // açtığı ilk küçülme dolguya yansıtılmaz.
  const focusCardShown = useRef(false);
  const holdPadding = useRef(false);
  const dismissFocusNotice = useCallback(() => {
    if (focusCardShown.current) holdPadding.current = true;
    focusCardShown.current = false;
    setDismissedFocusKey(focusKeyRef.current);
  }, []);
  useFocusEffect(useCallback(() => dismissFocusNotice, [dismissFocusNotice]));
  const focusNotice = focus && focusKey !== dismissedFocusKey ? t('map.focused') : null;
  useEffect(() => {
    focusCardShown.current = focusNotice !== null;
  }, [focusNotice]);
  // Aynı noktaya yeniden basışta da yeniden duyurulsun: anahtardan sayı türetilir.
  const focusTick = [...(focus?.key ?? '')].reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) | 0, 0);
  useDelayedAnnounce(focusNotice, focusTick);
  // Üst kartların kapladığı yükseklik kadar harita dolgusu: Google'ın konum düğmesi durum
  // çubuğunun ve kartların altına, görünür ve erişilebilir alana iner.
  const [overlayHeight, setOverlayHeight] = useState(0);
  const measuredOverlayHeight = useRef(0);
  const handleOverlayLayout = useCallback((e: LayoutChangeEvent) => {
    const next = e.nativeEvent.layout.height;
    measuredOverlayHeight.current = next;
    const hold = holdPadding.current;
    holdPadding.current = false;
    setOverlayHeight((prev) => (prev === next || (hold && next < prev) ? prev : next));
  }, []);
  const mapPadding = useMemo(() => ({ top: overlayHeight }), [overlayHeight]);

  // Programlı kamera hareketi tutulan dolguyla ortalanmasın: dolgu gerçek yüksekliğe eşitlenir,
  // hareket bu dolgu haritaya uygulandıktan sonra (effect'te) yapılır.
  const [cameraMove, setCameraMove] = useState<{ run: () => void } | null>(null);
  const moveCamera = useCallback((run: () => void) => {
    holdPadding.current = false;
    setOverlayHeight(measuredOverlayHeight.current);
    setCameraMove({ run });
  }, []);
  useEffect(() => cameraMove?.run(), [cameraMove]);

  useEffect(() => {
    if (!focus) return;
    moveCamera(() =>
      mapRef.current?.animateTo(
        { latitude: focus.latitude, longitude: focus.longitude },
        { maxDelta: FOCUS_MAX_DELTA },
      ),
    );
    // Yalnızca anahtar değişince (yeni hedef ya da yeniden basış) çalışır.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusKey]);
  // İlk nokta yanıtında harita bir kez kayıtlı noktalara sığar (odak parametresi yoksa ve
  // kullanıcı haritayı elle ya da düğmeyle oynatmadıysa). Sonraki sorgular haritayı oynatmaz.
  const autoFitDone = useRef(false);
  const userMovedMap = useRef(false);
  const hasFocus = focus !== null;
  useEffect(() => {
    if (autoFitDone.current || !points.data) return;
    autoFitDone.current = true;
    if (hasFocus || userMovedMap.current) return;
    mapRef.current?.fitTo(
      markers.map((m) => m.coordinate),
      { minDelta: FOCUS_MAX_DELTA },
    );
  }, [points.data, markers, hasFocus]);
  // Sürükleme sürerken gelen ilk nokta yanıtı da haritayı kullanıcının elinden almasın.
  const handleUserGestureStart = useCallback(() => {
    userMovedMap.current = true;
  }, []);
  const handleUserGesture = useCallback(() => {
    userMovedMap.current = true;
    dismissFocusNotice();
  }, [dismissFocusNotice]);
  // "Konumuma git" konumu alamazsa görünen/duyurulan hata metni için.
  const [locateFailed, setLocateFailed] = useState(false);
  // "Konumuma git"e her basışta artar: mesaj yeniden duyurulur (iOS: effect, Android: kart
  // yeniden bağlanınca canlı bölge).
  const [noticeTick, setNoticeTick] = useState(0);
  // Basış sonrası mesaj kartı kısa süre kalın kenarlıkla vurgulanır (renkten bağımsız ipucu).
  const [highlight, setHighlight] = useState(false);
  // İzin sorgusu sürerken basılırsa "bekleniyor" mesajı; durum değişene kadar kalır.
  const [pendingNotice, setPendingNotice] = useState(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(
    () => () => {
      timers.current.forEach(clearTimeout);
    },
    [],
  );

  const awaitingPrePrompt = locationStatus === 'undetermined' && promptSeen !== true;
  const messageKey = awaitingPrePrompt
    ? null
    : (locationMessageKey(locationStatus) ??
      (locateFailed
        ? 'map.location.error'
        : locationStatus === 'pending' && pendingNotice
          ? 'map.location.pending'
          : null));
  const message = messageKey ? t(messageKey) : null;
  const scrollRef = useRef<ScrollViewInstance>(null);

  const handleOpenSettings = useCallback(() => {
    void openAppSettings();
  }, []);
  const handleOpenLocationPrePrompt = useCallback(() => {
    push('/location-permission');
  }, [push]);

  const bannerAction = useMemo(() => {
    if (locationStatus === 'denied' || locationStatus === 'servicesDisabled') {
      return {
        label: t('map.location.openSettings'),
        hint: t('map.location.openSettingsHint'),
        onPress: handleOpenSettings,
        testID: 'location-open-settings',
      };
    }
    if (locationStatus === 'undetermined') {
      return {
        label: t('map.location.grantPermission'),
        hint: t('map.location.grantPermissionHint'),
        onPress: handleOpenLocationPrePrompt,
        testID: 'location-grant-permission',
      };
    }
    return null;
  }, [handleOpenLocationPrePrompt, handleOpenSettings, locationStatus, t]);

  const bannerVariant: StatusBannerVariant =
    locationStatus === 'error' || locateFailed
      ? 'error'
      : locationStatus === 'pending'
        ? 'info'
        : 'warning';

  // Şerit üst alandaki kaydırmalı kartların dışında, haritanın üstünde sabittir (2.0 yazı ölçeğinde
  // de görünür kalsın diye). Duyuru metni türü de söyler.
  const announceText = message ? `${t(`common.status.${bannerVariant}`)} ${message}` : null;

  // Tek duyuru kanalı: iOS'ta (gecikmeli) announceForAccessibility; Android'de aşağıdaki canlı
  // bölge. Metin ayrıca ekranda görünür (hiçbir bilgi yalnızca sesle verilmez).
  useDelayedAnnounce(announceText, noticeTick);

  // Konum yalnızca basınca, tek seferlik okunur; saklanmaz ve loglanmaz.
  // Görünür geri bildirim: kart başa kaydırılır ve vurgulanır; duyuru tek kanaldan bir kez.
  const showNotice = useCallback(() => {
    setNoticeTick((n) => n + 1);
    setHighlight(true);
    timers.current.push(setTimeout(() => setHighlight(false), HIGHLIGHT_MS));
  }, []);

  const handleLocate = useCallback(async () => {
    userMovedMap.current = true;
    dismissFocusNotice();
    if (locationStatus === 'pending') {
      setPendingNotice(true);
      showNotice();
      return;
    }
    if (locationStatus !== 'granted') {
      showNotice();
      return;
    }
    try {
      const position = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      setLocateFailed(false);
      moveCamera(() =>
        mapRef.current?.animateTo({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        }),
      );
    } catch {
      setLocateFailed(true);
      showNotice();
    }
  }, [locationStatus, showNotice, dismissFocusNotice, moveCamera]);
  const handleZoomIn = useCallback(() => {
    userMovedMap.current = true;
    mapRef.current?.zoomIn();
  }, []);
  const handleZoomOut = useCallback(() => {
    userMovedMap.current = true;
    mapRef.current?.zoomOut();
  }, []);

  // İçerik kaydırılabilir olduğunda kaydırma çubuğu kısa süre görünür (ipucu).
  const flashScrollbar = useCallback(() => scrollRef.current?.flashScrollIndicators?.(), []);

  return (
    <View style={styles.container}>
      {/* Harita yazıları saat/pil satırının altında okunmaz kalmasın. Yalnızca görsel: dokunmayı
          engellemez, ekran okuyucudan gizli, harita dolgusunu etkilemez. */}
      <View
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={[styles.statusBarScrim, { height: insets?.top ?? 0 }]}
        testID="home-status-scrim"
      />
      {/* zIndex yalnızca kartları görsel olarak haritanın üstünde tutar; Android okuma sırasını
          değiştirmez (geometrik sıralanır, bkz. tech-debt.md TD-11). */}
      <SafeAreaView
        edges={['top']}
        style={styles.overlay}
        pointerEvents="box-none"
        testID="home-overlay"
        onLayout={handleOverlayLayout}
      >
        <ScrollView
          ref={scrollRef}
          testID="home-scroll"
          pointerEvents="box-none"
          style={{ maxHeight: overlayMaxHeight }}
          // contentContainer için pointerEvents prop'u yoktur (RN API); kartlar arası boşluk
          // gap yerine kartların marginTop'u ile verilir.
          indicatorStyle="black"
          persistentScrollbar
          onContentSizeChange={flashScrollbar}
        >
          <View style={styles.card}>
            <Text
              accessibilityRole="header"
              maxFontSizeMultiplier={TITLE_MAX_FONT_SCALE}
              style={styles.title}
            >
              {t('home.title')}
            </Text>
            <Text maxFontSizeMultiplier={BODY_MAX_FONT_SCALE} style={styles.subtitle}>
              {t('home.subtitle')}
            </Text>
          </View>
          <View style={styles.notice}>
            <SampleDataNotice />
          </View>
          {/* Odak duyurusu: iOS'ta announce, Android'de canlı bölge; metin ekranda da görünür. */}
          <View accessibilityLiveRegion={Platform.OS === 'android' ? 'polite' : undefined}>
            {focusNotice ? (
              <View key={focusTick} style={styles.card} accessible testID="focus-notice">
                <Text maxFontSizeMultiplier={BODY_MAX_FONT_SCALE} style={styles.info}>
                  {focusNotice}
                </Text>
              </View>
            ) : null}
          </View>
          {points.isPending ? (
            <StateMessage
              text={t('points.loading')}
              busy
              focusOnMount={retried}
              flush
              style={styles.notice}
              testID="map-points-loading"
            />
          ) : points.isError && points.data === undefined ? (
            <StateMessage
              text={t(errorMessageKey(points.error))}
              focusOnMount={retried}
              flush
              style={styles.notice}
              testID="map-points-error"
            >
              <ActionButton
                label={t('common.retry')}
                hint={t('common.retryHint')}
                onPress={handleRetry}
                testID="map-points-retry"
              />
            </StateMessage>
          ) : markers.length === 0 ? (
            <StateMessage
              text={t('points.empty')}
              focusOnMount={retried}
              flush
              style={styles.notice}
              testID="map-points-empty"
            />
          ) : null}
          {message ? (
            <View style={styles.banner}>
              <StatusBanner
                key={noticeTick}
                variant={bannerVariant}
                message={message}
                actionLabel={bannerAction?.label}
                actionHint={bannerAction?.hint}
                onAction={bannerAction?.onPress}
                actionTestID={bannerAction?.testID}
                highlight={highlight}
                testID="location-notice"
              />
            </View>
          ) : null}
          {/* Okuma sırası: başlık, hata ve bildirim kartları, sonra düğmeler ("Nereye?"; "Listede
              gör", "Nokta ekle"; profil, giriş/hesap). Kart önce: büyük yazıda düğmeler kartları aşağı
              itip gizlemesin. Düğmeler haritanın alt çocuklarında değil, üstteki kartlarda durur. */}
          <View style={styles.actions} pointerEvents="box-none">
            <FormButton
              variant="primary"
              label={t('route.entry.where')}
              accessibilityLabel={t('route.entry.whereA11y')}
              hint={t('route.entry.whereHint')}
              onPress={handleOpenRoute}
              testID="open-route"
            />
            <View style={styles.pairRow} pointerEvents="box-none" testID="home-actions-points">
              <View style={cellStyle} pointerEvents="box-none">
                <ActionButton
                  icon="list"
                  compact
                  label={t('points.list.open')}
                  hint={t('points.list.openHint')}
                  onPress={handleOpenList}
                  testID="open-points-list"
                />
              </View>
              <View style={cellStyle} pointerEvents="box-none">
                <ActionButton
                  icon="add_location_alt"
                  compact
                  label={t('points.add.open')}
                  hint={t('points.add.openHint')}
                  onPress={handleOpenAddPoint}
                  testID="open-add-point"
                />
              </View>
            </View>
            <View style={styles.pairRow} pointerEvents="box-none" testID="home-actions-account">
              <View style={cellStyle} pointerEvents="box-none">
                <ActionButton
                  icon="accessible"
                  compact
                  label={t('home.profileOpen')}
                  hint={t('home.profileOpenHint')}
                  onPress={handleOpenProfile}
                  testID="open-profile"
                />
              </View>
              <View style={cellStyle} pointerEvents="box-none">
                <ActionButton
                  icon="person"
                  compact
                  label={user ? t('auth.homeButton.account') : t('auth.homeButton.signIn')}
                  hint={
                    authLoading
                      ? t('auth.homeButton.loading')
                      : user
                        ? t('auth.homeButton.accountHint')
                        : t('auth.homeButton.signInHint')
                  }
                  onPress={handleOpenAuth}
                  // Oturum okunurken "Giriş yap" bir an görünüp "Hesabım"a dönmesin diye beklenir.
                  busy={authLoading}
                  testID="open-auth"
                />
              </View>
            </View>
          </View>
        </ScrollView>
      </SafeAreaView>
      <SumruMap
        ref={mapRef}
        accessibilityLabel={t('home.mapLabel')}
        markers={markers}
        onMarkerPress={handleMarkerPress}
        onUserGesture={handleUserGesture}
        onUserGestureStart={handleUserGestureStart}
        focusedMarkerId={focus?.focusId}
        showsUserLocation={locationStatus === 'granted'}
        mapPadding={mapPadding}
      >
        <MapControls
          onZoomIn={handleZoomIn}
          onZoomOut={handleZoomOut}
          onLocate={handleLocate}
          locateAvailable={locationStatus === 'granted'}
        />
      </SumruMap>
    </View>
  );
}

const styles = StyleSheet.create({
  loading: { flex: 1, backgroundColor: colors.bg.surface },
  container: {
    flex: 1,
    backgroundColor: colors.bg.surface,
  },
  statusBarScrim: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 1,
    backgroundColor: colors.bg.statusScrim,
  },
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 2,
    elevation: 2,
    paddingHorizontal: 12,
  },
  card: {
    marginTop: 8,
    padding: 12,
    borderRadius: 8,
    backgroundColor: colors.bg.surface,
  },
  notice: {
    marginTop: 8,
  },
  actions: {
    marginTop: 8,
    gap: space[2],
  },
  pairRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  pairCell: { flex: 1 },
  pairCellNatural: { flexGrow: 1, flexShrink: 1, flexBasis: 'auto' },
  banner: {
    marginTop: 8,
  },
  title: {
    fontSize: 24,
    fontWeight: '700',
    color: colors.text.primary,
  },
  subtitle: {
    marginTop: 4,
    fontSize: 16,
    color: colors.text.secondary,
  },
  info: {
    fontSize: 16,
    color: colors.text.primary,
  },
});
