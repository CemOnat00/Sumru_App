import { QueryClient } from '@tanstack/react-query';

export function createQueryClient(options?: {
  retry?: number | false;
  gcTime?: number;
}): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: options?.retry ?? 1,
        staleTime: 30_000,
        ...(options?.gcTime !== undefined && { gcTime: options.gcTime }),
      },
    },
  });
}
