import { memo, useCallback, useImperativeHandle, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import MapView, { Polyline, PROVIDER_GOOGLE } from 'react-native-maps';
import { SafeAreaView } from 'react-native-safe-area-context';

import { DEFAULT_REGION } from '@/config/default-region';
import { isGoogleMapsConfigured } from '@/config/maps';

import { MapPointMarker } from './MapPointMarker';
import type { MapCoordinate, MapRegion, SumruMapProps } from './types';

const ROUTE_COLOR = '#0B4FA0';
const ROUTE_WIDTH = 6;
// WCAG 1.4.4: metin %200'e kadar büyüyebilmeli.
const OVERLAY_MAX_FONT_SCALE = 2;
const ZOOM_ANIMATION_MS = 250;
// Yakınlaştırma sınırları (derece cinsinden görünür alan).
const MIN_DELTA = 0.0005;
const MAX_DELTA = 90;

// Uygulamada react-native-maps'e dokunan TEK dosya (ESLint ile zorunlu).
function SumruMapComponent({
  accessibilityLabel,
  accessibilityHint,
  initialRegion = DEFAULT_REGION,
  polyline,
  markers,
  children,
  ref,
  showsUserLocation = false,
  mapPadding,
  onRegionChange,
  testID,
}: SumruMapProps) {
  const { t } = useTranslation();
  const googleConfigured = isGoogleMapsConfigured();
  const mapRef = useRef<MapView>(null);
  // Son bilinen/hedeflenen bölge; art arda basışlar animasyon bitmeden de doğru birikir.
  const regionRef = useRef<MapRegion>(initialRegion);

  useImperativeHandle(ref, () => {
    const go = (region: MapRegion) => {
      regionRef.current = region;
      mapRef.current?.animateToRegion(region, ZOOM_ANIMATION_MS);
    };
    const zoomBy = (factor: number) => {
      const r = regionRef.current;
      go({
        ...r,
        latitudeDelta: Math.min(MAX_DELTA, Math.max(MIN_DELTA, r.latitudeDelta * factor)),
        longitudeDelta: Math.min(MAX_DELTA, Math.max(MIN_DELTA, r.longitudeDelta * factor)),
      });
    };
    return {
      zoomIn: () => zoomBy(0.5),
      zoomOut: () => zoomBy(2),
      animateTo: (c: MapCoordinate) =>
        go({ ...regionRef.current, latitude: c.latitude, longitude: c.longitude }),
    };
  }, []);

  const handleRegionChangeComplete = useCallback(
    (region: {
      latitude: number;
      longitude: number;
      latitudeDelta: number;
      longitudeDelta: number;
    }) => {
      const next = {
        latitude: region.latitude,
        longitude: region.longitude,
        latitudeDelta: region.latitudeDelta,
        longitudeDelta: region.longitudeDelta,
      };
      regionRef.current = next;
      onRegionChange?.(next);
    },
    [onRegionChange],
  );

  const polylineCoordinates = useMemo(
    () =>
      polyline && polyline.length >= 2
        ? polyline.map((c) => ({ latitude: c.latitude, longitude: c.longitude }))
        : null,
    [polyline],
  );

  const nativeMapPadding = useMemo(
    () => ({
      top: mapPadding?.top ?? 0,
      right: mapPadding?.right ?? 0,
      bottom: mapPadding?.bottom ?? 0,
      left: mapPadding?.left ?? 0,
    }),
    [mapPadding?.top, mapPadding?.right, mapPadding?.bottom, mapPadding?.left],
  );

  const markerElements = useMemo(
    () =>
      markers?.map((m) => {
        const kindLabel = m.kind ? t(`points.type.${m.kind}`) : undefined;
        const pending = m.status === 'pending';
        const name = m.title?.trim();
        let accessibilityLabel = m.accessibilityLabel ?? m.title;
        if (!m.accessibilityLabel && kindLabel) {
          const type = kindLabel;
          accessibilityLabel = pending
            ? t('points.a11yLabelPending', { type, name: name || type })
            : t('points.a11yLabel', { type, name: name || type });
        }
        return (
          <MapPointMarker
            // Görünümü etkileyen alanlar key'de: değişince Marker yeniden çizilir (bkz. MapPointMarker).
            key={`${m.id}|${m.kind ?? ''}|${m.status ?? ''}|${accessibilityLabel ?? ''}`}
            marker={m}
            accessibilityLabel={accessibilityLabel}
            kindLabel={kindLabel}
            pendingLabel={pending ? t('points.status.pending') : undefined}
          />
        );
      }),
    [markers, t],
  );

  return (
    <View style={styles.container} testID={testID}>
      {/*
        Okuma sırası: harita açıklaması, atıf, sonra harita. Etiket MapView'a/sarmalayıcıya
        verilmez (işaretçilere erişim kapanırdı); ayrı, görünür kısa bir öğede durur.
        Görsel olarak haritanın üstünde kalması için zIndex/elevation kullanılır.
      */}
      <SafeAreaView edges={['bottom']} style={styles.bottomArea} pointerEvents="box-none">
        {children ? (
          <View style={styles.controls} pointerEvents="box-none">
            {children}
          </View>
        ) : null}
        <View
          accessible
          accessibilityRole="text"
          accessibilityLabel={accessibilityLabel}
          accessibilityHint={accessibilityHint}
          pointerEvents="none"
          style={styles.caption}
          testID="map-label"
        >
          <Text maxFontSizeMultiplier={OVERLAY_MAX_FONT_SCALE} style={styles.overlayText}>
            {accessibilityLabel}
          </Text>
        </View>
        {__DEV__ && !googleConfigured ? (
          <View style={styles.noKey} accessible accessibilityRole="alert">
            <Text maxFontSizeMultiplier={OVERLAY_MAX_FONT_SCALE} style={styles.overlayText}>
              {t('map.noKey')}
            </Text>
          </View>
        ) : null}
        <Text
          maxFontSizeMultiplier={OVERLAY_MAX_FONT_SCALE}
          style={[styles.overlayText, styles.attribution]}
        >
          {t('map.attribution')}
        </Text>
      </SafeAreaView>
      <MapView
        ref={mapRef}
        style={styles.map}
        // Anahtar yokken Google sağlayıcısı istenirse iOS'ta native çökme olur; bu yüzden koşullu.
        provider={googleConfigured ? PROVIDER_GOOGLE : undefined}
        initialRegion={initialRegion}
        showsUserLocation={showsUserLocation}
        // Google'ın kendi konum düğmesi kapalı; yerine MapControls (48 pt) kullanılır.
        showsMyLocationButton={false}
        mapPadding={nativeMapPadding}
        toolbarEnabled={false}
        onRegionChangeComplete={handleRegionChangeComplete}
      >
        {polylineCoordinates ? (
          <Polyline
            coordinates={polylineCoordinates}
            strokeColor={ROUTE_COLOR}
            strokeWidth={ROUTE_WIDTH}
          />
        ) : null}
        {markerElements}
      </MapView>
    </View>
  );
}

export const SumruMap = memo(SumruMapComponent);

const styles = StyleSheet.create({
  container: { flex: 1 },
  map: { ...StyleSheet.absoluteFill },
  bottomArea: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 1,
    elevation: 1,
    flexDirection: 'column',
    paddingHorizontal: 8,
    paddingBottom: 8,
  },
  controls: {
    alignSelf: 'flex-end',
  },
  caption: {
    alignSelf: 'flex-start',
    padding: 6,
    borderRadius: 6,
    backgroundColor: '#FFFFFF',
  },
  noKey: {
    alignSelf: 'stretch',
    marginTop: 8,
    padding: 8,
    borderRadius: 6,
    backgroundColor: '#FFFFFF',
  },
  attribution: {
    alignSelf: 'flex-end',
    marginTop: 8,
    paddingHorizontal: 6,
    paddingVertical: 2,
    backgroundColor: '#FFFFFF',
  },
  overlayText: {
    fontSize: 14,
    color: '#111111',
  },
});
