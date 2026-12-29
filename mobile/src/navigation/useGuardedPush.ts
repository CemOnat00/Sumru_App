import { useRouter } from 'expo-router';
import { useCallback, useRef } from 'react';

// Çift basma koruması: art arda gelen dokunuşlar aynı ekranı iki kez açmasın.
export const NAVIGATION_LOCK_MS = 800;

// href: yol dizgesi ya da parametreli yol nesnesi.
export type GuardedHref = string | { pathname: string; params?: Record<string, string> };

// `dismiss`: hedef yığında varsa ona geri dönülür (dismissTo); aynı kilit geçerlidir.
export function useGuardedPush(): (href: GuardedHref, options?: { dismiss?: boolean }) => void {
  const router = useRouter();
  const lastPush = useRef(0);
  return useCallback(
    (href: GuardedHref, options?: { dismiss?: boolean }) => {
      const now = Date.now();
      if (now - lastPush.current < NAVIGATION_LOCK_MS) return;
      lastPush.current = now;
      if (options?.dismiss) router.dismissTo(href as never);
      else router.push(href as never);
    },
    [router],
  );
}
