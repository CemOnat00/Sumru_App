import * as Location from 'expo-location';
import { useEffect, useState } from 'react';

import type { MapCoordinate } from '@/components/map/types';

// Tek seferlik konum okuma; yalnızca enabled (izin verilmiş) iken. Konum yalnızca bellekte
// tutulur, saklanmaz ve loglanmaz. Alınamazsa null (liste uzaklıksız kalır).
export function useCurrentPosition(enabled: boolean): MapCoordinate | null {
  const [position, setPosition] = useState<MapCoordinate | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced })
      .then((p) => {
        if (active) setPosition({ latitude: p.coords.latitude, longitude: p.coords.longitude });
      })
      .catch(() => {
        if (active) setPosition(null);
      });
    return () => {
      active = false;
    };
  }, [enabled]);
  return enabled ? position : null;
}
