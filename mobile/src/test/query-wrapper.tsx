import { QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { createQueryClient } from '@/lib/query-client';
import { ProfileProvider } from '@/profile/ProfileProvider';

// Her test kendi istemcisini alır; testlerde yeniden deneme kapalı, çöp toplama zamanlayıcısı yok.
export function createWrapper() {
  const client = createQueryClient({ retry: false, gcTime: Infinity });
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={client}>
        <ProfileProvider>{children}</ProfileProvider>
      </QueryClientProvider>
    );
  };
}
