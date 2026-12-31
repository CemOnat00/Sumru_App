import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { fetchPointDetail, fetchPointsInBbox } from './api';
import { type Bbox, bboxFromKey, bboxKey, roundBbox } from './bbox';

export function useDebounced<T>(value: T, ms: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    if (Object.is(value, debounced)) return;
    const id = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(id);
  }, [value, debounced, ms]);
  return debounced;
}

// Sabit sınır kutusu (ör. kampüsün tamamı): harita hareketi yeni sorgu atmaz, noktalar kaybolmaz.
export function usePointsInFixedBbox(bbox: Bbox) {
  const key = bboxKey(roundBbox(bbox));
  return useQuery({
    queryKey: ['points', 'bbox', key],
    queryFn: () => fetchPointsInBbox(bboxFromKey(key)),
  });
}

export function usePointDetail(id: string | undefined) {
  return useQuery({
    queryKey: ['points', 'detail', id],
    queryFn: () => fetchPointDetail(id as string),
    enabled: Boolean(id),
  });
}
