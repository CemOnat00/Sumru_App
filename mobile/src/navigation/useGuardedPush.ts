import { useRouter } from 'expo-router';
import { useCallback, useRef } from 'react';

// Çift basma koruması: art arda gelen dokunuşlar aynı ekranı iki kez açmasın.
export const NAVIGATION_LOCK_MS = 800;

export function useGuardedPush(): (href: string) => void {
  const router = useRouter();
  const lastPush = useRef(0);
  return useCallback(
    (href: string) => {
      const now = Date.now();
      if (now - lastPush.current < NAVIGATION_LOCK_MS) return;
      lastPush.current = now;
      router.push(href as never);
    },
    [router],
  );
}
