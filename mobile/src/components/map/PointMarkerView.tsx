import type { ReactElement } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Polygon, Rect } from 'react-native-svg';

import { MaterialIcon } from '@/components/icons/MaterialIcon';
import type { IconName } from '@/components/icons/paths';
import { MARKERS_PER_ROW } from '@/config/map-markers';
import { colors, space, stroke, typography } from '@/theme/tokens';

import type { MapMarkerKind, MapMarkerStatus } from './types';

// Harita üstü çizim; erişilebilir ad Marker'a verilir (bkz. MapPointMarker). Ayrıca metin
// etiketi her zaman görünür: bilgi yalnızca renk veya şekille verilmez.
// Kutu 44x44: dokunma hedefi en az 44 pt.
const BOX = 44;
// Seçili işaretçinin dış çerçevesi (renkten bağımsız: kalınlık ve boyut farkı).
const SELECTED_BOX = 56;
const SELECTED_STROKE = 4;
const MAX_FONT_SCALE = 1.5;
// Yan yana dizilen (gruplanan) işaretçilerin ortak genişliği (yazı ölçeği 1 iken). Kaydırma
// Marker genişliğine oranlı olduğu için eşit olmalı; uzun etiket bu genişlikte satır kırar.
const GROUPED_WIDTH = 96;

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
    iconSize: 16,
    iconX: 14,
    iconY: 21,
    shape: (p) => <Polygon points="22,4 40,38 4,38" strokeLinejoin="round" {...p} />,
  },
  // Asansör: eşkenar dörtgen
  elevator: {
    color: colors.poi.elevator,
    icon: 'elevator',
    iconSize: 18,
    iconX: 13,
    iconY: 13,
    shape: (p) => <Polygon points="22,2 42,22 22,42 2,22" strokeLinejoin="round" {...p} />,
  },
  // Engelli WC: daire
  accessible_wc: {
    color: colors.poi.wc,
    icon: 'wc',
    iconSize: 26,
    iconX: 9,
    iconY: 9,
    shape: (p) => <Circle cx={22} cy={22} r={19} {...p} />,
  },
  // Engelli otopark: yuvarlatılmış kare
  accessible_parking: {
    color: colors.poi.parking,
    icon: 'local_parking',
    iconSize: 26,
    iconX: 9,
    iconY: 9,
    shape: (p) => <Rect x={4} y={4} width={36} height={36} rx={8} {...p} />,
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

  const label = (
    <View style={styles.label}>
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
        style={selected ? styles.selectedFrame : null}
        testID={selected ? 'point-marker-selected' : undefined}
      >
        <View style={styles.shapeBox}>
          <Svg width={BOX} height={BOX} viewBox={`0 0 ${BOX} ${BOX}`}>
            {pending ? (
              <>
                {k.shape({
                  fill: colors.bg.surface,
                  stroke: colors.border.onMap,
                  strokeWidth: 6,
                })}
                {k.shape({
                  fill: colors.bg.surface,
                  stroke: k.color,
                  strokeWidth: stroke.strong,
                  strokeDasharray: DASH,
                })}
              </>
            ) : (
              k.shape({
                fill: k.color,
                stroke: colors.border.onMap,
                strokeWidth: stroke.strong,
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
  shapeBox: { width: BOX, height: BOX },
  selectedFrame: {
    width: SELECTED_BOX,
    height: SELECTED_BOX,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: SELECTED_BOX / 2,
    borderWidth: SELECTED_STROKE,
    borderColor: colors.border.strong,
    backgroundColor: colors.bg.surface,
  },
  icon: { position: 'absolute' },
  label: {
    alignItems: 'center',
    marginTop: space[1] / 2,
    paddingHorizontal: space[1],
    paddingVertical: 2,
    borderRadius: 4,
    backgroundColor: colors.bg.surface,
  },
  labelText: { ...typography.label, color: colors.text.primary, textAlign: 'center' },
  pendingText: { ...typography.note, color: colors.text.secondary, textAlign: 'center' },
});
