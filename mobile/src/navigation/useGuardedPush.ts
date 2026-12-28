import { useRouter } from 'expo-router';
import { useCallback, useRef } from 'react';

// Çift basma koruması: art arda gelen dokunuşlar aynı ekranı iki kez açmasın.
export const NAVIGATION_LOCK_MS = 800;

// href: yol dizgesi ya da parametreli yol nesnesi.
export type GuardedHref = string | { pathname: string; params?: Record<string, string> };

export function useGuardedPush(): (href: GuardedHref) => void {
  const router = useRouter();
  const lastPush = useRef(0);
  return useCallback(
    (href: GuardedHref) => {
      const now = Date.now();
      if (now - lastPush.current < NAVIGATION_LOCK_MS) return;
      lastPush.current = now;
      router.push(href as never);
    },
    [router],
  );
}
