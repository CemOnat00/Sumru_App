import * as Location from 'expo-location';
import { useEffect, useState } from 'react';

import type { MapCoordinate } from '@/components/map/types';

export interface CurrentPositionResult {
  position: MapCoordinate | null;
  /** İlk yanıt geldi (konum ya da hata). enabled değilse false. */
  settled: boolean;
}

// Tek seferlik konum okuma; yalnızca enabled (izin verilmiş) iken. Konum yalnızca bellekte
// tutulur, saklanmaz ve loglanmaz. Alınamazsa position null, settled true (liste uzaklıksız kalır).
export function useCurrentPositionResult(enabled: boolean): CurrentPositionResult {
  const [result, setResult] = useState<CurrentPositionResult>({ position: null, settled: false });
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced })
      .then((p) => {
        if (active)
          setResult({
            position: { latitude: p.coords.latitude, longitude: p.coords.longitude },
            settled: true,
          });
      })
      .catch(() => {
        if (active) setResult({ position: null, settled: true });
      });
    return () => {
      active = false;
    };
  }, [enabled]);
  return enabled ? result : { position: null, settled: false };
}
