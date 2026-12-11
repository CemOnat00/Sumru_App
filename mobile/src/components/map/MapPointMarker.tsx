import { memo, useEffect, useState } from 'react';
import { Marker } from 'react-native-maps';

import { PointMarkerView } from './PointMarkerView';
import type { MapMarkerData } from './types';

// Özel görünüm ilk çizimden sonra bitmap olarak dondurulur (tracksViewChanges=false);
// 100+ işaretçide sürekli yeniden çizimi önler. Görünüm değişirse Marker yeni key ile
// yeniden bağlanır (bkz. SumruMap), bu yüzden süre yalnızca ilk çizim içindir.
const FREEZE_DELAY_MS = 500;
const CENTER_ANCHOR = { x: 0.5, y: 0.5 };

interface MapPointMarkerProps {
  marker: MapMarkerData;
  accessibilityLabel?: string;
  kindLabel?: string;
  pendingLabel?: string;
  onPress?: (id: string) => void;
}

function MapPointMarkerComponent({
  marker,
  accessibilityLabel,
  kindLabel,
  pendingLabel,
  onPress,
}: MapPointMarkerProps) {
  const hasCustomView = marker.kind !== undefined && kindLabel !== undefined;
  const [tracksViewChanges, setTracksViewChanges] = useState(hasCustomView);

  useEffect(() => {
    if (!hasCustomView) return;
    const id = setTimeout(() => setTracksViewChanges(false), FREEZE_DELAY_MS);
    return () => clearTimeout(id);
  }, [hasCustomView]);

  return (
    <Marker
      coordinate={marker.coordinate}
      // Google SDK işaretçiyi title'dan okuyabilir: tam etiket ("Tür, ad[, onay bekliyor]").
      // description gönderilmez (çift okuma).
      title={accessibilityLabel}
      accessibilityLabel={accessibilityLabel}
      anchor={hasCustomView ? CENTER_ANCHOR : undefined}
      tracksViewChanges={tracksViewChanges}
      onPress={onPress ? () => onPress(marker.id) : undefined}
    >
      {hasCustomView && marker.kind ? (
        <PointMarkerView
          kind={marker.kind}
          status={marker.status ?? 'approved'}
          kindLabel={kindLabel}
          pendingLabel={pendingLabel ?? ''}
        />
      ) : null}
    </Marker>
  );
}

export const MapPointMarker = memo(MapPointMarkerComponent);
