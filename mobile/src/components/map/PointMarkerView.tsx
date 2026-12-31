import type { ReactElement } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Polygon, Rect } from 'react-native-svg';

import { MaterialIcon } from '@/components/icons/MaterialIcon';
import type { IconName } from '@/components/icons/paths';
import { MARKERS_PER_ROW } from '@/config/map-markers';
import { colors, stroke, typography } from '@/theme/tokens';

import type { MapMarkerKind, MapMarkerStatus } from './types';

// Harita üstü çizim; erişilebilir ad Marker'a verilir (bkz. MapPointMarker). Ayrıca metin
// etiketi her zaman görünür: bilgi yalnızca renk veya şekille verilmez.
// Çizilen şekil 32 pt; dokunma hedefi saydam 44x44 kutudur. Seçili işaretçinin dış çerçevesi
// (renkten bağımsız) bu kutuyu doldurur.
const SHAPE_SIZE = 32;
const TOUCH_SIZE = 44;
// Şekiller 44'lük koordinatta tanımlıdır; kenar kalınlıkları küçülmeden sonra da korunur.
const VIEW_BOX = 44;
const EDGE_WIDTH = (stroke.strong * VIEW_BOX) / SHAPE_SIZE;
// Halo, asansör ucunun viewBox kenarına 2 birimlik payına sığar.
const HALO_WIDTH = 4;
const SELECTED_STROKE = 4;
const MAX_FONT_SCALE = 1.75;
// Yan yana dizilen (gruplanan) işaretçilerin ortak genişliği (yazı ölçeği 1 iken). Kaydırma
// Marker genişliğine oranlı olduğu için eşit olmalı; uzun etiket bu genişlikte satır kırar.
const GROUPED_WIDTH = 80;

export function groupedMarkerWidth(fontScale: number, windowWidth: number): number {
  const scaled = Math.round(GROUPED_WIDTH * Math.min(MAX_FONT_SCALE, Math.max(1, fontScale)));
  // Dolu bir satır dar ekrana da sığar.
  return Math.min(scaled, Math.floor(windowWidth / MARKERS_PER_ROW));
}
const DASH = '5 3';

interface ShapeProps {
  fill: string;
  stroke: string;
  strokeWidth: number;
  strokeDasharray?: string;
}

interface KindStyle {
  color: string;
  icon: IconName;
  iconSize: number;
  iconX: number;
  iconY: number;
  shape: (p: ShapeProps) => ReactElement;
}

const KIND_STYLES: Record<MapMarkerKind, KindStyle> = {
  // Rampa: üçgen
  ramp: {
    color: colors.poi.ramp,
    icon: 'accessible_forward',
    iconSize: 13,
    iconX: 9.5,
    iconY: 14.5,
    shape: (p) => <Polygon points="22,4 40,38 4,38" strokeLinejoin="round" {...p} />,
  },
  // Asansör: eşkenar dörtgen
  elevator: {
    color: colors.poi.elevator,
    icon: 'elevator',
    iconSize: 13,
    iconX: 9.5,
    iconY: 9.5,
    shape: (p) => <Polygon points="22,2 42,22 22,42 2,22" strokeLinejoin="round" {...p} />,
  },
  // Engelli WC: daire
  accessible_wc: {
    color: colors.poi.wc,
    icon: 'wc',
    iconSize: 19,
    iconX: 6.5,
    iconY: 6.5,
    shape: (p) => <Circle cx={22} cy={22} r={19} {...p} />,
  },
  // Engelli otopark: yuvarlatılmış kare
  accessible_parking: {
    color: colors.poi.parking,
    icon: 'local_parking',
    iconSize: 19,
    iconX: 6.5,
    iconY: 6.5,
    shape: (p) => <Rect x={4} y={4} width={36} height={36} rx={8} {...p} />,
  },
  // Bina girişi: ev biçimli beşgen
  entrance: {
    color: colors.poi.entrance,
    icon: 'door_front',
    iconSize: 17,
    iconX: 7.5,
    iconY: 9.5,
    shape: (p) => <Polygon points="22,3 40,17 40,40 4,40 4,17" strokeLinejoin="round" {...p} />,
  },
};

interface PointMarkerViewProps {
  kind: MapMarkerKind;
  status: MapMarkerStatus;
  kindLabel: string;
  pendingLabel: string;
  /** Sabit görünüm genişliği (yalnızca gruplanan işaretçide). */
  width?: number;
  /** Koyu dış çerçeve çizilir. */
  selected?: boolean;
}

export function PointMarkerView({
  kind,
  status,
  kindLabel,
  pendingLabel,
  width,
  selected = false,
}: PointMarkerViewProps) {
  const k = KIND_STYLES[kind];
  const pending = status === 'pending';
  // Onaylı: tür renginde dolgu, beyaz ikon. Beklemede: beyaz dolgu, tür renginde kesikli kenar
  // ve ikon. Beyaz hale her iki durumda şeklin harita üstünde ayrışmasını sağlar.
  const iconColor = pending ? k.color : colors.icon.onAction;

  // Saydam dokunma kutusunun boş kenarı etiketle şekil arasını açmasın. Üstteki kopya da aynı
  // boşluğu alır: merkez kaymaz.
  const label = (
    <View style={[styles.label, selected ? null : styles.labelTucked]}>
      <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.labelText}>
        {kindLabel}
      </Text>
      {pending ? (
        <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.pendingText}>
          {pendingLabel}
        </Text>
      ) : null}
    </View>
  );

  return (
    // Anlam Marker'ın accessibilityLabel/title'ında; çizim ekran okuyucudan gizlenir.
    <View
      style={[styles.root, width === undefined ? null : { width }]}
      testID={`point-marker-${kind}`}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {/* Üstteki görünmez etiket kopyası işaretin merkezini Marker koordinatında tutar
          (anchor 0.5/0.5). Kaldırılmadı: etiket yüksekliği yazı ölçeğine ve satır sayısına bağlı;
          anchor'ı onLayout ile ölçüp güncellemek, Marker bitmap'i dondurulduktan sonra cihazda
          güvenilir değil (doğrulanmadı). */}
      <View style={styles.spacer}>{label}</View>
      {/* Çerçeve kutuyu büyütür; merkez (Marker koordinatı) yerinde kalır. */}
      <View
        style={[styles.touchBox, selected ? styles.selectedFrame : null]}
        testID={selected ? 'point-marker-selected' : 'marker-touch-box'}
      >
        <View style={styles.shapeBox}>
          <Svg width={SHAPE_SIZE} height={SHAPE_SIZE} viewBox={`0 0 ${VIEW_BOX} ${VIEW_BOX}`}>
            {pending ? (
              <>
                {k.shape({
                  fill: colors.bg.surface,
                  stroke: colors.border.onMap,
                  strokeWidth: HALO_WIDTH,
                })}
                {k.shape({
                  fill: colors.bg.surface,
                  stroke: k.color,
                  strokeWidth: EDGE_WIDTH,
                  strokeDasharray: DASH,
                })}
              </>
            ) : (
              k.shape({
                fill: k.color,
                stroke: colors.border.onMap,
                strokeWidth: EDGE_WIDTH,
              })
            )}
          </Svg>
          <View style={[styles.icon, { top: k.iconY, left: k.iconX }]}>
            <MaterialIcon name={k.icon} size={k.iconSize} color={iconColor} />
          </View>
        </View>
      </View>
      {label}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { alignItems: 'center' },
  spacer: { opacity: 0 },
  touchBox: {
    width: TOUCH_SIZE,
    height: TOUCH_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shapeBox: { width: SHAPE_SIZE, height: SHAPE_SIZE },
  selectedFrame: {
    borderRadius: TOUCH_SIZE / 2,
    borderWidth: SELECTED_STROKE,
    borderColor: colors.border.strong,
    backgroundColor: colors.bg.surface,
  },
  icon: { position: 'absolute' },
  label: {
    alignItems: 'center',
    marginTop: 1,
    paddingHorizontal: 3,
    paddingVertical: 1,
    borderRadius: 4,
    backgroundColor: colors.bg.surface,
  },
  labelTucked: { marginTop: 1 - (TOUCH_SIZE - SHAPE_SIZE) / 2 },
  labelText: { ...typography.mapLabel, color: colors.text.primary, textAlign: 'center' },
  pendingText: {
    ...typography.mapLabel,
    fontWeight: '400',
    color: colors.text.primary,
    textAlign: 'center',
  },
});
