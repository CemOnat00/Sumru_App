import type { TFunction } from 'i18next';

import { formatDistance } from '@/points/distance';

import { formatRouteDuration } from './step-text';
import type { RouteResponse } from './types';

// "420 m · yaklaşık 7 dakika · 6 adım" ve ekran okuyucu karşılığı ("420 metre ...").
export function summaryTexts(route: RouteResponse, t: TFunction) {
  const steps = t('route.result.stepCount', { count: route.written_steps.length });
  const duration = formatRouteDuration(route.summary.estimated_duration_min, t);
  return {
    visible: t('route.result.summary', {
      distance: formatDistance(route.summary.total_distance_m, t),
      duration,
      steps,
    }),
    spoken: t('route.result.summaryA11y', {
      distance: formatDistance(route.summary.total_distance_m, t, true),
      duration,
      steps,
    }),
  };
}
