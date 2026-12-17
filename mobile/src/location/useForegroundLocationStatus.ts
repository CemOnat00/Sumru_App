import * as Location from 'expo-location';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Linking } from 'react-native';

export type LocationStatus =
  | 'pending'
  | 'undetermined'
  | 'granted'
  | 'denied'
  | 'servicesDisabled'
  | 'error';

// Konum yokken gösterilecek i18n anahtarı (izin/servis durumu); sorun yoksa null.
export function locationMessageKey(status: LocationStatus): string | null {
  if (status === 'denied') return 'map.location.denied';
  if (status === 'undetermined') return 'map.location.undetermined';
  if (status === 'servicesDisabled') return 'map.location.servicesDisabled';
  if (status === 'error') return 'map.location.error';
  return null;
}

const statusListeners = new Set<(next: LocationStatus) => void>();

function notifyStatusListeners(next: LocationStatus) {
  statusListeners.forEach((fn) => fn(next));
}

async function resolveFromPermission(
  permission: Location.LocationPermissionResponse,
): Promise<LocationStatus> {
  if (!permission.granted) {
    if (permission.status === Location.PermissionStatus.UNDETERMINED && permission.canAskAgain) {
      return 'undetermined';
    }
    return 'denied';
  }
  const servicesEnabled = await Location.hasServicesEnabledAsync();
  return servicesEnabled ? 'granted' : 'servicesDisabled';
}

// Yalnızca mevcut ön plan izin durumunu okur; sistem izin penceresini kendiliğinden açmaz
// (sistem penceresi yalnızca F3 ön ekranından kullanıcı onayıyla açılır).
export async function checkForegroundLocationStatus(): Promise<LocationStatus> {
  try {
    const permission = await Location.getForegroundPermissionsAsync();
    return await resolveFromPermission(permission);
  } catch {
    return 'error';
  }
}

// Yalnızca ön plan izni ister (arka plan YOK). F3 ön ekranından "Konum iznini ver" ile çağrılır.
export async function requestForegroundLocationPermission(): Promise<LocationStatus> {
  try {
    const permission = await Location.requestForegroundPermissionsAsync();
    const next = await resolveFromPermission(permission);
    notifyStatusListeners(next);
    return next;
  } catch {
    notifyStatusListeners('error');
    return 'error';
  }
}

// Cihaz uygulama ayarlarını açar ("Ayarları aç" düğmesi, Figma A2).
export async function openAppSettings(): Promise<boolean> {
  try {
    await Linking.openSettings();
    return true;
  } catch {
    return false;
  }
}

export function useForegroundLocationStatus(): LocationStatus {
  const [status, setStatus] = useState<LocationStatus>('pending');
  // Sürmekte olan kontrolü paylaşır: StrictMode çift effect'inde veya hızlı AppState
  // geçişlerinde tek kontrol çalışır.
  const inFlight = useRef<Promise<LocationStatus> | null>(null);

  const runCheck = useCallback((activeRef: { current: boolean }) => {
    inFlight.current ??= checkForegroundLocationStatus().finally(() => {
      inFlight.current = null;
    });
    void inFlight.current.then((next) => {
      if (activeRef.current) setStatus(next);
    });
  }, []);

  useEffect(() => {
    const activeRef = { current: true };
    runCheck(activeRef);

    const onStatusChange = (next: LocationStatus) => {
      if (activeRef.current) setStatus(next);
    };
    statusListeners.add(onStatusChange);

    // Kullanıcı ayarlardan dönünce izin/servis durumu yenilenir.
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') runCheck(activeRef);
    });

    return () => {
      activeRef.current = false;
      statusListeners.delete(onStatusChange);
      subscription.remove();
    };
  }, [runCheck]);

  return status;
}
