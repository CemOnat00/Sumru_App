import { useEffect, useRef } from 'react';

import { useAuth } from '@/auth/AuthContext';
import { clearAddPointDraft } from '@/points/draft-storage';

// Oturum kapanınca (kullanıcı kaybolunca) o kullanıcının nokta taslağı silinir. Başka hesaba
// geçişte de önceki kullanıcının taslağı silinmez: taslak kullanıcı kimliğine bağlı anahtardadır.
// Yükleme sırasında (isLoading) kullanıcı geçici null olabilir; o durumda silinmez.
export function useClearDraftOnSignOut(): void {
  const { user, isLoading } = useAuth();
  const userId = user?.id ?? null;
  const lastUserId = useRef<string | null>(userId);
  useEffect(() => {
    if (isLoading) return;
    const previous = lastUserId.current;
    lastUserId.current = userId;
    if (previous && !userId) void clearAddPointDraft(previous);
  }, [isLoading, userId]);
}
