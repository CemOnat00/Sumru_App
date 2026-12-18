import { useEffect, useRef, type RefObject } from 'react';

// Bileşen bağlıyken true. Uzun süren bir istek dönünce ekran kapanmışsa durum güncellemesi ve
// yönlendirme yapılmasın diye kullanılır (ör. giriş sürerken kullanıcı ekranı kapattı).
export function useMountedRef(): RefObject<boolean> {
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  return mounted;
}
