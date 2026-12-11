import type { TFunction } from 'i18next';

import i18n from '@/i18n';
import type { MapCoordinate } from '@/components/map/types';

import { formatDistance, haversineMeters } from './distance';
import type { AccessibilityPointType, BboxPointRow } from './types';

export interface PointListItem {
  id: string;
  type: AccessibilityPointType;
  typeLabel: string;
  description: string;
  statusLabel: string;
  distanceMeters: number | null;
  /** Görünür metin: "Onaylı" veya "Onaylı · 120 m". */
  meta: string;
  /** Ekran okuyucu etiketi: "Tür, açıklama, durum[, X metre]". */
  accessibilityLabel: string;
}

// Reddedilenler listeye girmez. origin verilmişse (konum izni var) uzaklık hesaplanır ve yakından
// uzağa sıralanır; yoksa uzaklık gösterilmez, sıra tür adı sonra açıklamadır.
export function buildListItems(
  rows: readonly BboxPointRow[],
  origin: MapCoordinate | null,
  t: TFunction,
): PointListItem[] {
  // Dil, formatDistance ile aynı yerden (i18n.language) okunur.
  const collator = new Intl.Collator(i18n.language);
  const items = rows
    .filter((r) => r.status !== 'rejected')
    .map((r): PointListItem => {
      const typeLabel = t(`points.type.${r.type}`);
      const statusLabel = t(`points.status.${r.status}`);
      const distanceMeters = origin
        ? haversineMeters(origin, { latitude: r.lat, longitude: r.lng })
        : null;
      const base = t('points.list.rowLabel', {
        type: typeLabel,
        description: r.description,
        status: statusLabel,
      });
      return {
        id: r.id,
        type: r.type,
        typeLabel,
        description: r.description,
        statusLabel,
        distanceMeters,
        meta:
          distanceMeters === null
            ? statusLabel
            : t('points.list.rowMeta', {
                status: statusLabel,
                distance: formatDistance(distanceMeters, t),
              }),
        accessibilityLabel:
          distanceMeters === null
            ? base
            : t('points.list.rowLabelDistance', {
                label: base,
                distance: formatDistance(distanceMeters, t, true),
              }),
      };
    });
  return items.sort((a, b) => {
    if (a.distanceMeters !== null && b.distanceMeters !== null) {
      return a.distanceMeters - b.distanceMeters;
    }
    return (
      collator.compare(a.typeLabel, b.typeLabel) || collator.compare(a.description, b.description)
    );
  });
}
