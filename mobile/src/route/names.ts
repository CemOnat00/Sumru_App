import type { RouteResponse } from './types';

const filled = (v: string | null | undefined): string => (typeof v === 'string' ? v.trim() : '');

// Koordinat RPC'si ad almaz (start/end'de name yok; start_label ve destination null gelir).
// İstemcinin bildiği adları yanıta işler. Ad yoksa yanıt aynen kalır; boş adlar için step-text.ts
// i18n yedeklerini kullanır.
export function withClientNames(
  route: RouteResponse,
  startName?: string | null,
  endName?: string | null,
): RouteResponse {
  const s = filled(startName);
  const e = filled(endName);
  if (!s && !e) return route;
  return {
    ...route,
    start: s ? { ...route.start, name: s } : route.start,
    end: e ? { ...route.end, name: e } : route.end,
    written_steps: route.written_steps.map((step) => {
      const key = step.instruction_key;
      if (s && key === 'route.step.start') {
        return { ...step, instruction_params: { ...step.instruction_params, start_label: s } };
      }
      if (e && (key === 'route.step.arrive' || key === 'route.step.already_at_destination')) {
        return { ...step, instruction_params: { ...step.instruction_params, destination: e } };
      }
      return step;
    }),
  };
}
