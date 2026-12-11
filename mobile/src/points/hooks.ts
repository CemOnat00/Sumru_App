import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import type { MapRegion } from '@/components/map/types';

import { fetchPointDetail, fetchPointsInBbox } from './api';
import { bboxFromKey, bboxKey, regionToBbox, roundBbox } from './bbox';

export const REGION_DEBOUNCE_MS = 300;

function useDebounced<T>(value: T, ms: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    if (Object.is(value, debounced)) return;
    const id = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(id);
  }, [value, debounced, ms]);
  return debounced;
}

// Bölge değişince (debounce sonrası) yeniden yükler; yeni veri gelene kadar önceki noktalar kalır.
export function usePointsInBbox(region: MapRegion, debounceMs = REGION_DEBOUNCE_MS) {
  const key = bboxKey(roundBbox(regionToBbox(region)));
  const debouncedKey = useDebounced(key, debounceMs);
  return useQuery({
    queryKey: ['points', 'bbox', debouncedKey],
    queryFn: () => fetchPointsInBbox(bboxFromKey(debouncedKey)),
    placeholderData: keepPreviousData,
  });
}

export function usePointDetail(id: string | undefined) {
  return useQuery({
    queryKey: ['points', 'detail', id],
    queryFn: () => fetchPointDetail(id as string),
    enabled: Boolean(id),
  });
}
