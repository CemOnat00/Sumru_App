import { memo, useEffect, useState } from 'react';
import { Marker } from 'react-native-maps';

import { MARKERS_PER_ROW } from '@/config/map-markers';

import { PointMarkerView } from './PointMarkerView';
import type { MapMarkerData } from './types';

// Özel görünüm ilk çizimden sonra bitmap olarak dondurulur (tracksViewChanges=false);
// 100+ işaretçide sürekli yeniden çizimi önler. Görünüm değişirse Marker yeni key ile
// yeniden bağlanır (bkz. SumruMap), bu yüzden süre yalnızca ilk çizim içindir.
const FREEZE_DELAY_MS = 500;
const CENTER_ANCHOR = { x: 0.5, y: 0.5 };
const FOCUSED_Z_INDEX = 1;

interface MapPointMarkerProps {
  marker: MapMarkerData;
  accessibilityLabel?: string;
  kindLabel?: string;
  pendingLabel?: string;
  onPress?: (id: string) => void;
  /** Aynı yerdeki noktalar yan yana dizilirken bu işaretçinin sırası ve grup boyu. */
  groupIndex?: number;
  groupSize?: number;
  /** Gruplanan işaretçinin sabit görünüm genişliği. */
  width?: number;
  /** "Haritada göster" ile gelinen nokta: diğerlerinin üstünde, dış çerçeveyle çizilir. */
  focused?: boolean;
}

function MapPointMarkerComponent({
  marker,
  accessibilityLabel,
  kindLabel,
  pendingLabel,
  onPress,
  groupIndex = 0,
  groupSize = 1,
  width,
  focused = false,
}: MapPointMarkerProps) {
  const hasCustomView = marker.kind !== undefined && kindLabel !== undefined;
  const [tracksViewChanges, setTracksViewChanges] = useState(hasCustomView);

  useEffect(() => {
    if (!hasCustomView) return;
    const id = setTimeout(() => setTracksViewChanges(false), FREEZE_DELAY_MS);
    return () => clearTimeout(id);
  }, [hasCustomView]);

  // Koordinat değişmez; anchor piksel kaydırır (0-1 dışı değer Google'da geçerli): her satır
  // koordinatın iki yanına eşit dağılır, sonraki satırlar aşağı iner.
  const row = Math.floor(groupIndex / MARKERS_PER_ROW);
  const rowSize = Math.min(MARKERS_PER_ROW, groupSize - row * MARKERS_PER_ROW);
  const anchor =
    groupSize > 1
      ? {
          x: CENTER_ANCHOR.x - ((groupIndex % MARKERS_PER_ROW) - (rowSize - 1) / 2),
          y: CENTER_ANCHOR.y - row,
        }
      : CENTER_ANCHOR;

  return (
    <Marker
      coordinate={marker.coordinate}
      // Google SDK işaretçiyi title'dan okuyabilir: tam etiket ("Tür, ad[, onay bekliyor]").
      // description gönderilmez (çift okuma).
      title={accessibilityLabel}
      accessibilityLabel={accessibilityLabel}
      anchor={hasCustomView ? anchor : undefined}
      zIndex={focused ? FOCUSED_Z_INDEX : 0}
      tracksViewChanges={tracksViewChanges}
      onPress={onPress ? () => onPress(marker.id) : undefined}
    >
      {hasCustomView && marker.kind ? (
        <PointMarkerView
          kind={marker.kind}
          status={marker.status ?? 'approved'}
          kindLabel={kindLabel}
          pendingLabel={pendingLabel ?? ''}
          width={width}
          selected={focused}
        />
      ) : null}
    </Marker>
  );
}

export const MapPointMarker = memo(MapPointMarkerComponent);
