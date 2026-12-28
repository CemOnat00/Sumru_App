import { useCallback, useState } from 'react';

import { useDelayedAnnounce } from './announce';

// Ekran okuyucu duyurusu: iOS'ta gecikmeli announce; Android'de görünür canlı bölge metni
// (bkz. `LiveText`) ya da `StatusBanner` kullanılır. `cancel` bekleyen duyuruyu iptal eder.
export function useAnnouncer() {
  const [message, setMessage] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  useDelayedAnnounce(message, tick);
  const announce = useCallback((next: string) => {
    setMessage(next);
    setTick((n) => n + 1);
  }, []);
  const cancel = useCallback(() => setMessage(null), []);
  return { announce, cancel };
}
