import { memo, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Marker } from 'react-native-maps';

import { colors } from '@/theme/tokens';

import type { MapCoordinate } from './types';

const FREEZE_DELAY_MS = 500;
const CENTER_ANCHOR = { x: 0.5, y: 0.5 };
const DARK = colors.bg.inverse;
const LIGHT = colors.border.onMap;
export const ROUTE_END_MARKER_SIZE = 28;
const SIZE = ROUTE_END_MARKER_SIZE;

interface RouteEndMarkerProps {
  coordinate: MapCoordinate;
  kind: 'start' | 'end';
  accessibilityLabel: string;
}

// Başlangıç: içi boş daire. Bitiş: dolu kare (içinde beyaz kare). Şekil farkı sayesinde renge
// bakmadan ayırt edilir; ayrıca ekran okuyucu etiketi vardır.
function RouteEndMarkerComponent({ coordinate, kind, accessibilityLabel }: RouteEndMarkerProps) {
  const [tracks, setTracks] = useState(true);
  useEffect(() => {
    const id = setTimeout(() => setTracks(false), FREEZE_DELAY_MS);
    return () => clearTimeout(id);
  }, []);
  return (
    <Marker
      coordinate={coordinate}
      title={accessibilityLabel}
      accessibilityLabel={accessibilityLabel}
      anchor={CENTER_ANCHOR}
      tracksViewChanges={tracks}
      zIndex={kind === 'end' ? 2 : 1}
    >
      {kind === 'start' ? (
        <View style={[styles.base, styles.circle]}>
          <View style={styles.circleDot} />
        </View>
      ) : (
        <View style={[styles.base, styles.square]}>
          <View style={styles.squareInner} />
        </View>
      )}
    </Marker>
  );
}

export const RouteEndMarker = memo(RouteEndMarkerComponent);

const styles = StyleSheet.create({
  base: {
    width: SIZE,
    height: SIZE,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 3,
    borderColor: LIGHT,
  },
  circle: { borderRadius: SIZE / 2, backgroundColor: DARK },
  circleDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: LIGHT },
  square: { borderRadius: 4, backgroundColor: DARK },
  squareInner: { width: 10, height: 10, backgroundColor: LIGHT },
});
