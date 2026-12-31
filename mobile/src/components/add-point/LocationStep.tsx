import * as Location from 'expo-location';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  type LayoutChangeEvent,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ActionButton } from '@/components/ActionButton';
import { StepProgress } from '@/components/add-point/StepProgress';
import { FocusPressable } from '@/components/FocusPressable';
import { MaterialIcon } from '@/components/icons/MaterialIcon';
import { LiveText } from '@/components/LiveText';
import {
  SumruMap,
  type MapCoordinate,
  type MapRegion,
  type SumruMapHandle,
} from '@/components/map';
import { SampleDataNotice } from '@/components/SampleDataNotice';
import { ScreenHeader } from '@/components/ScreenHeader';
import { StatusBanner } from '@/components/StatusBanner';
import { LARGE_FONT_SCALE, LOCATION_NUDGE_STEP_M } from '@/config/add-point';
import { CAMPUS_BBOX, isWithinCampusBbox } from '@/config/campus';
import { DEFAULT_REGION } from '@/config/default-region';
import {
  checkForegroundLocationStatus,
  openAppSettings,
} from '@/location/useForegroundLocationStatus';
import { useGuardedPush } from '@/navigation/useGuardedPush';
import { usePointsInFixedBbox } from '@/points/hooks';
import { offsetCoordinate, type NudgeDirection } from '@/points/nudge';
import { toMapMarkers } from '@/points/to-map-markers';
import { colors, minTarget, radius, size, space, stroke, typography } from '@/theme/tokens';

interface LocationStepProps {
  coordinate: MapCoordinate;
  onCoordinateChange: (next: MapCoordinate) => void;
  onSelect: () => void;
  onClose: () => void;
  announce: (message: string) => void;
}

// İğne merkezin 62 pt üstüne uzanır: harita bundan kısa olmamalı. Bu yüksekliğin altında ya da
// büyük yazıda yakınlaştırma düğmeleri yan yana dizilir (alt alan haritadan taşmasın).
const MAP_MIN_HEIGHT = 160;
const COMPACT_MAP_HEIGHT = 240;

const NUDGES: readonly NudgeDirection[] = ['north', 'south', 'east', 'west'];

interface Notice {
  message: string;
  showSettings: boolean;
}

// E1: konum seçme (Adım 1 / 4). Harita ortasındaki iğne seçilen noktadır. Sürükleme alternatifi
// (WCAG 2.5.7): kuzey/güney/doğu/batı düğmeleri konumu ayar dosyasındaki adımla kaydırır.
export function LocationStep({
  coordinate,
  onCoordinateChange,
  onSelect,
  onClose,
  announce,
}: LocationStepProps) {
  const { t } = useTranslation();
  const { fontScale } = useWindowDimensions();
  const push = useGuardedPush();
  const mapRef = useRef<SumruMapHandle>(null);

  // Aynı nokta ikinci kez eklenmesin diye mevcut noktalar gösterilir. Liste ekranıyla aynı sabit
  // kampüs sorgusu: harita kayınca yeni istek gitmez.
  const points = usePointsInFixedBbox(CAMPUS_BBOX);
  const markers = useMemo(() => toMapMarkers(points.data ?? []), [points.data]);
  const pointsLoadFailed = points.isError && points.data === undefined;

  // Büyük yazıda alt sayfa genişlemiş açılır; "Bu konumu seç" altbilgide sabit olduğu için
  // kaydırmadan görünür.
  const largeText = fontScale > LARGE_FONT_SCALE;
  const [sheetExpanded, setSheetExpanded] = useState(largeText);
  const [mapHeight, setMapHeight] = useState(0);
  const compactMap = largeText || (mapHeight > 0 && mapHeight < COMPACT_MAP_HEIGHT);
  const handleMapLayout = (e: LayoutChangeEvent) => setMapHeight(e.nativeEvent.layout.height);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [locating, setLocating] = useState(false);
  const [nudgeStatus, setNudgeStatus] = useState<{ text: string; tick: number } | null>(null);

  // Uyarı, basılan düğmeden uzakta ve görünmeyen yerde kalmasın: kaydırılan içerik ona götürülür.
  const scrollRef = useRef<ScrollViewInstance>(null);
  const noticeY = useRef(0);
  const scrollPending = useRef(false);
  // Sarmalayıcı uyarıyla birlikte yerleşti mi (noticeY geçerli mi).
  const noticeLaidOut = useRef(false);
  const scrollToNotice = () => {
    scrollPending.current = false;
    scrollRef.current?.scrollTo({ y: noticeY.current, animated: false });
  };
  // Uyarı zaten yerleşikken yenisi gelirse (ör. aynı uyarı ikinci kez) onLayout gelmez.
  useEffect(() => {
    if (!notice) noticeLaidOut.current = false;
    else if (noticeLaidOut.current) scrollToNotice();
  }, [notice]);
  // İlk görünüşte konum ancak yerleşimden sonra bilinir: kaydırma burada yapılır.
  const handleNoticeLayout = (e: LayoutChangeEvent) => {
    noticeY.current = e.nativeEvent.layout.y;
    noticeLaidOut.current = notice !== null;
    if (notice && scrollPending.current) scrollToNotice();
  };

  // Kalkan uyarı için bekleyen kaydırma da düşer: sonraki içerik değişimi listeyi zıplatmasın.
  const clearNotice = () => {
    scrollPending.current = false;
    setNotice(null);
  };

  const showNotice = (message: string, showSettings = false) => {
    scrollPending.current = true;
    setNotice({ message, showSettings });
    announce(message);
  };

  const handleRegionChange = (region: MapRegion) => {
    // Koordinat metni her harita hareketinde duyurulmaz (canlı bölge değildir).
    onCoordinateChange({ latitude: region.latitude, longitude: region.longitude });
    clearNotice();
  };

  const handleUseCurrentLocation = async () => {
    if (locating) return;
    setLocating(true);
    clearNotice();
    try {
      // route/start ile aynı ayrım: sorulmamış izin F3 ön ekranına, red ve kapalı servis Ayarlar'a.
      const status = await checkForegroundLocationStatus();
      if (status === 'undetermined') {
        push('/location-permission');
        return;
      }
      if (status === 'denied') {
        showNotice(t('points.add.location.permissionDenied'), true);
        return;
      }
      if (status === 'servicesDisabled') {
        showNotice(t('points.add.location.servicesDisabled'), true);
        return;
      }
      if (status === 'error') {
        showNotice(t('points.add.location.fetchFailed'));
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const next = { latitude: pos.coords.latitude, longitude: pos.coords.longitude };
      onCoordinateChange(next);
      mapRef.current?.animateTo(next);
    } catch {
      showNotice(t('points.add.location.fetchFailed'));
    } finally {
      setLocating(false);
    }
  };

  const handleNudge = (direction: NudgeDirection) => {
    const next = offsetCoordinate(coordinate, direction, LOCATION_NUDGE_STEP_M);
    onCoordinateChange(next);
    mapRef.current?.animateTo(next);
    clearNotice();
    setNudgeStatus((prev) => ({
      text: t('points.add.location.nudged', {
        direction: t(`points.add.location.direction${capitalize(direction)}`),
        meters: LOCATION_NUDGE_STEP_M,
      }),
      tick: (prev?.tick ?? 0) + 1,
    }));
  };

  const handleSelect = () => {
    if (!isWithinCampusBbox(coordinate.latitude, coordinate.longitude)) {
      showNotice(t('points.add.location.outsideCampus'));
      return;
    }
    clearNotice();
    onSelect();
  };

  const toggleLabel = sheetExpanded
    ? t('points.add.location.collapse')
    : t('points.add.location.expand');

  // Büyük yazıda altbilgide yalnızca "Bu konumu seç" sabit kalır; bu düğme içerikle kayar.
  const useCurrentButton = (
    <ActionButton
      variant="secondary"
      fullWidth
      icon="my_location"
      busy={locating}
      label={t('points.add.location.useCurrent')}
      hint={t('points.add.location.useCurrentHint')}
      onPress={() => void handleUseCurrentLocation()}
      testID="add-point-use-current"
    />
  );

  // Hep bağlı: Android canlı bölgesi sonradan gelen metni okusun. iOS duyurusu showNotice'ta.
  const noticeBanner = (
    <View
      // Uyarı yokken akış dışında: içerik aralığına boşluk eklemez.
      style={notice ? null : styles.noticeEmpty}
      onLayout={handleNoticeLayout}
      testID="add-point-notice-area"
    >
      <StatusBanner
        variant="warning"
        message={notice?.message ?? null}
        actionLabel={notice?.showSettings ? t('map.location.openSettings') : undefined}
        actionHint={notice?.showSettings ? t('map.location.openSettingsHint') : undefined}
        onAction={notice?.showSettings ? () => void openAppSettings() : undefined}
        actionTestID="add-point-open-settings"
        testID="add-point-location-notice"
      />
    </View>
  );

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <ScreenHeader
        title={t('points.add.title')}
        mode="close"
        onBack={onClose}
        bordered
        autoFocus={false}
      />
      <View style={styles.mapContainer} onLayout={handleMapLayout} testID="add-point-map-area">
        <SumruMap
          ref={mapRef}
          accessibilityLabel={t('points.add.location.mapLabel')}
          initialRegion={{
            ...DEFAULT_REGION,
            latitude: coordinate.latitude,
            longitude: coordinate.longitude,
          }}
          onRegionChange={handleRegionChange}
          // onMarkerPress bilerek yok: işaretçi yalnızca bilgi verir, formdan çıkarmaz.
          markers={markers}
          testID="add-point-map"
          atScreenBottom={false}
        >
          <View
            style={[styles.zoomControls, compactMap ? styles.zoomControlsRow : null]}
            pointerEvents="box-none"
            testID="add-point-zoom-controls"
          >
            <FocusPressable
              accessibilityRole="button"
              accessibilityLabel={t('map.controls.zoomIn')}
              accessibilityHint={t('map.controls.zoomInHint')}
              onPress={() => mapRef.current?.zoomIn()}
              style={styles.zoomBtn}
              testID="add-point-zoom-in"
            >
              <MaterialIcon name="add" size={24} color={colors.icon.primary} />
            </FocusPressable>
            <FocusPressable
              accessibilityRole="button"
              accessibilityLabel={t('map.controls.zoomOut')}
              accessibilityHint={t('map.controls.zoomOutHint')}
              onPress={() => mapRef.current?.zoomOut()}
              style={styles.zoomBtn}
              testID="add-point-zoom-out"
            >
              <MaterialIcon name="remove" size={24} color={colors.icon.primary} />
            </FocusPressable>
          </View>
        </SumruMap>
        {/* Harita ortasında sabit iğne (Figma E1, 20:957); harita altında kayar. */}
        <View style={styles.pinOverlay} pointerEvents="none" accessible={false}>
          <View style={styles.pinHead}>
            <MaterialIcon name="add_location_alt" size={24} color={colors.icon.onAction} />
          </View>
          <View style={styles.pinStem} />
        </View>
      </View>

      <View
        style={[styles.bottomSheet, sheetExpanded ? styles.bottomSheetExpanded : null]}
        testID="add-point-location-sheet"
      >
        <View style={styles.sheetHandleWrap} accessible={false}>
          <View style={styles.sheetHandle} />
        </View>
        <View style={styles.sheetHeaderRow}>
          <Text maxFontSizeMultiplier={2} style={styles.sheetTitle}>
            {t('points.add.location.title')}
          </Text>
          <FocusPressable
            accessibilityRole="button"
            accessibilityLabel={toggleLabel}
            accessibilityState={{ expanded: sheetExpanded }}
            onPress={() => setSheetExpanded((prev) => !prev)}
            style={styles.expandBtn}
            testID="add-point-sheet-toggle"
          >
            <Text maxFontSizeMultiplier={2} style={styles.expandLabel}>
              {toggleLabel}
            </Text>
            <MaterialIcon
              name={sheetExpanded ? 'keyboard_arrow_down' : 'keyboard_arrow_up'}
              size={24}
              color={colors.text.link}
            />
          </FocusPressable>
        </View>
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={styles.sheetContent}
          style={styles.sheetScroll}
          testID="add-point-sheet-scroll"
        >
          <StepProgress
            current={1}
            total={4}
            label={t('points.add.steps.location')}
            testID="add-point-step-1"
          />
          <SampleDataNotice text={t('points.add.sampleData.notice')} />
          {/* Boş harita "burada nokta yok" sanılmasın. */}
          <StatusBanner
            variant="warning"
            message={pointsLoadFailed ? t('points.add.location.pointsLoadFailed') : null}
            announceTick={0}
            testID="add-point-points-notice"
          />
          <Text maxFontSizeMultiplier={2} style={styles.bodyText}>
            {t('points.add.location.instruction')}
          </Text>
          {largeText ? null : noticeBanner}
          <View accessibilityRole="toolbar" style={styles.nudgeGroup}>
            <Text maxFontSizeMultiplier={2} style={styles.nudgeTitle}>
              {t('points.add.location.nudgeTitle')}
            </Text>
            <View style={styles.nudgeRow}>
              {NUDGES.map((direction) => (
                <View
                  key={direction}
                  style={largeText ? styles.nudgeFull : styles.nudgeHalf}
                  testID={`add-point-nudge-cell-${direction}`}
                >
                  <ActionButton
                    variant="secondary"
                    fullWidth
                    compact
                    label={t(`points.add.location.nudge${capitalize(direction)}`, {
                      meters: LOCATION_NUDGE_STEP_M,
                    })}
                    hint={t('points.add.location.nudgeHint', { meters: LOCATION_NUDGE_STEP_M })}
                    onPress={() => handleNudge(direction)}
                    testID={`add-point-nudge-${direction}`}
                  />
                </View>
              ))}
            </View>
            <LiveText
              message={nudgeStatus?.text ?? null}
              tick={nudgeStatus?.tick}
              testID="add-point-nudge-status"
            />
          </View>
          <Text maxFontSizeMultiplier={2} style={styles.coordNote} testID="add-point-coords">
            {t('points.add.location.coordinates', {
              lat: coordinate.latitude.toFixed(5),
              lng: coordinate.longitude.toFixed(5),
            })}
          </Text>
          {/* Büyük yazıda uyarı, onu doğuran düğmenin hemen üstünde. */}
          {largeText ? noticeBanner : null}
          {largeText ? useCurrentButton : null}
        </ScrollView>
        <View style={styles.sheetFooter}>
          {largeText ? null : useCurrentButton}
          <ActionButton
            variant="primary"
            fullWidth
            label={t('points.add.location.select')}
            hint={t('points.add.location.selectHint')}
            onPress={handleSelect}
            testID="add-point-select-location"
          />
        </View>
      </View>
    </SafeAreaView>
  );
}

function capitalize(direction: NudgeDirection): string {
  return direction.charAt(0).toUpperCase() + direction.slice(1);
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg.surface,
  },
  mapContainer: {
    flex: 1,
    minHeight: MAP_MIN_HEIGHT,
    position: 'relative',
    // Denetimler haritadan taşıp başlığın üstüne binmesin.
    overflow: 'hidden',
  },
  zoomControls: {
    gap: space[2],
    alignItems: 'flex-end',
    marginBottom: space[2],
  },
  zoomControlsRow: {
    flexDirection: 'row',
  },
  zoomBtn: {
    width: size.mapControl,
    height: size.mapControl,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md,
    borderWidth: stroke.strong,
    borderColor: colors.border.strong,
    backgroundColor: colors.bg.surface,
  },
  pinOverlay: {
    position: 'absolute',
    top: '50%',
    left: '50%',
    marginLeft: -22,
    marginTop: -62,
    alignItems: 'center',
  },
  pinHead: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.bg.inverse,
    borderWidth: stroke.focus,
    borderColor: colors.border.onMap,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pinStem: {
    width: 4,
    height: 18,
    backgroundColor: colors.bg.inverse,
  },
  bottomSheet: {
    backgroundColor: colors.bg.surface,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    borderTopWidth: stroke.default,
    borderTopColor: colors.border.subtle,
    // 402x874'te iki ince ayar satırı da sabit alt alanın üstünde en az 8 pt boşlukla görünür.
    maxHeight: '58%',
    // Harita en küçük yüksekliğini korurken alt sayfa küçülür (içeriği kaydırılır).
    flexShrink: 1,
  },
  bottomSheetExpanded: {
    maxHeight: '78%',
  },
  sheetHandleWrap: {
    alignItems: 'center',
    paddingTop: space[2],
  },
  sheetHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.border.default,
  },
  sheetHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: space[4],
    paddingRight: space[2],
    paddingVertical: space[1],
    gap: space[2],
  },
  sheetTitle: {
    ...typography.title,
    color: colors.text.primary,
    flex: 1,
  },
  expandBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: minTarget,
    paddingHorizontal: space[2],
    gap: space[1],
  },
  expandLabel: {
    ...typography.button,
    color: colors.text.link,
    textDecorationLine: 'underline',
  },
  sheetScroll: {
    flexShrink: 1,
  },
  sheetContent: {
    paddingHorizontal: space[4],
    paddingBottom: space[3],
    // Küçük aralık: daraltılmış sayfada ilk ince ayar satırı tam görünsün.
    gap: space[2],
  },
  sheetFooter: {
    flexShrink: 0,
    gap: space[2],
    paddingHorizontal: space[4],
    paddingTop: space[2],
    paddingBottom: space[3],
    borderTopWidth: stroke.default,
    borderTopColor: colors.border.subtle,
    backgroundColor: colors.bg.surface,
  },
  bodyText: {
    ...typography.bodyL,
    color: colors.text.primary,
  },
  coordNote: {
    ...typography.note,
    color: colors.text.secondary,
  },
  nudgeGroup: {
    gap: space[2],
  },
  nudgeTitle: {
    ...typography.label,
    color: colors.text.primary,
  },
  nudgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space[2],
  },
  // İki eşit sütun: taban %45 olunca satıra iki hücre sığar ve kalan yeri paylaşır.
  nudgeHalf: { flexBasis: '45%', flexGrow: 1 },
  nudgeFull: { width: '100%' },
  noticeEmpty: { position: 'absolute' },
});
