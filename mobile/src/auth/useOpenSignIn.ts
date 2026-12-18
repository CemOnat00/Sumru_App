import { useGuardedPush } from '@/navigation/useGuardedPush';

export const SIGN_IN_HREF = '/auth/sign-in';

// Tüm "Giriş yap" eylemleri gerçek giriş ekranını (T-54) açar. Başarılı girişten sonra
// ekran router.back() yapar, kullanıcı geldiği ekrana döner.
export function useOpenSignIn(): () => void {
  const push = useGuardedPush();
  return () => push(SIGN_IN_HREF);
}
