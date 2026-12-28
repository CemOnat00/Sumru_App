import { useRouter } from 'expo-router';

import { destinationParams, parseSelection, type RawParams } from './params';

// Rota ekranlarından çıkış yolları. Geçmiş yığını büyümesin diye (TD-26): geri gidilebiliyorsa
// yığındaki ekrana dönülür (dismissTo, yoksa ekler), gidilemiyorsa (derin bağlantı) replace.
export function useRouteExits(params: RawParams) {
  const router = useRouter();
  const go = (target: string | { pathname: string; params?: Record<string, string> }) => {
    if (router.canGoBack()) router.dismissTo(target as never);
    else router.replace(target as never);
  };
  return {
    changeStart: () =>
      go({ pathname: '/route/start', params: destinationParams(parseSelection(params)) }),
    changeDestination: () => go('/route/destination'),
    // Adım ekranından haritaya: önceki ekran sonuç ekranıysa geri; geçmiş yoksa sonuç ekranına replace.
    showOnMap: () => {
      if (router.canGoBack()) router.back();
      else router.replace({ pathname: '/route/result', params: stringParams(params) } as never);
    },
  };
}

export function stringParams(p: RawParams): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(p)) {
    const s = Array.isArray(v) ? v[0] : v;
    if (typeof s === 'string') out[k] = s;
  }
  return out;
}
