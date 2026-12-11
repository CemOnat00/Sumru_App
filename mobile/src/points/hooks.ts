import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import type { MapRegion } from '@/components/map/types';

import { fetchPointDetail, fetchPointsInBbox } from './api';
import { type Bbox, bboxFromKey, bboxKey, regionToBbox, roundBbox } from './bbox';

export const REGION_DEBOUNCE_MS = 300;

export function useDebounced<T>(value: T, ms: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    if (Object.is(value, debounced)) return;
    const id = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(id);
  }, [value, debounced, ms]);
  return debounced;
}

// Bölge değişince (debounce sonrası) yeniden yükler; yeni veri gelene kadar önceki noktalar kalır.
function usePointsByKey(key: string) {
  return useQuery({
    queryKey: ['points', 'bbox', key],
    queryFn: () => fetchPointsInBbox(bboxFromKey(key)),
    placeholderData: keepPreviousData,
  });
}

export function usePointsInBbox(region: MapRegion, debounceMs = REGION_DEBOUNCE_MS) {
  const key = bboxKey(roundBbox(regionToBbox(region)));
  return usePointsByKey(useDebounced(key, debounceMs));
}

// Sabit sınır kutusu (ör. kampüsün tamamı); debounce gerekmez.
export function usePointsInFixedBbox(bbox: Bbox) {
  return usePointsByKey(bboxKey(roundBbox(bbox)));
}

export function usePointDetail(id: string | undefined) {
  return useQuery({
    queryKey: ['points', 'detail', id],
    queryFn: () => fetchPointDetail(id as string),
    enabled: Boolean(id),
  });
}
