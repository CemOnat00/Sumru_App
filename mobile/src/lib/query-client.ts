import { QueryClient } from '@tanstack/react-query';

import { ERROR_KEY_NETWORK, errorMessageKey } from '@/points/errors';

const MAX_RETRIES = 1;
export const STALE_TIME_MS = 30_000;

// Yalnızca ağ hatasında ve en fazla 1 kez yeniden dener. Yetki (42501), kısıt (23514), tekrar oy
// (23505), ayarsız istemci (notConfigured) ve bilinmeyen hatalarda yeniden deneme boşunadır.
export function shouldRetry(failureCount: number, error: unknown): boolean {
  return failureCount < MAX_RETRIES && errorMessageKey(error) === ERROR_KEY_NETWORK;
}

export function createQueryClient(options?: {
  retry?: number | false;
  gcTime?: number;
}): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: options?.retry ?? shouldRetry,
        staleTime: STALE_TIME_MS,
        ...(options?.gcTime !== undefined && { gcTime: options.gcTime }),
      },
    },
  });
}
