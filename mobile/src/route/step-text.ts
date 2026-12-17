import type { TFunction } from 'i18next';

import { formatDistance } from '@/points/distance';

import type { RouteStep } from './types';

// SQL, adı olmayan hedef için Türkçe yedek metin gönderir (already_at_destination). Bu değer ad
// sayılmaz; i18n yedeği kullanılır (Burak'a bildirilen tutarsızlık; bkz. architecture.md §6).
export const SERVER_DESTINATION_FALLBACK = 'Hedef noktası';

const KNOWN_HIGHWAYS = [
  'footway',
  'pedestrian',
  'path',
  'steps',
  'service',
  'residential',
  'living_street',
  'unclassified',
  'tertiary',
  'track',
  'cycleway',
] as const;

const TURN_CODES = [
  'straight',
  'slight_right',
  'right',
  'sharp_right',
  'slight_left',
  'left',
  'sharp_left',
] as const;

const filled = (v: string | null | undefined): string => (typeof v === 'string' ? v.trim() : '');

function highwayLabel(step: RouteStep, t: TFunction): string {
  const raw = (step.highway_key ?? step.instruction_params?.highway_key ?? step.highway ?? '')
    .toString()
    .toLowerCase();
  const key = (KNOWN_HIGHWAYS as readonly string[]).includes(raw) ? raw : 'yol';
  return t(`route.highway.${key}`);
}

function roadDescription(step: RouteStep, t: TFunction, a11y: boolean): string {
  const type = highwayLabel(step, t);
  const name = filled(step.road_name ?? step.instruction_params?.road_name);
  if (!name) return type;
  return t(a11y ? 'route.roadWithNameA11y' : 'route.roadWithName', { name, type });
}

function turnLabel(step: RouteStep, t: TFunction): string {
  const code = [step.turn, step.instruction_params?.turn].find((c) =>
    (TURN_CODES as readonly string[]).includes(c as string),
  );
  return t(`route.turn.${code ?? 'unknown'}`);
}

const capitalize = (s: string) => (s ? s.charAt(0).toLocaleUpperCase('tr-TR') + s.slice(1) : s);

function sentence(step: RouteStep, t: TFunction, a11y: boolean): string {
  const params = step.instruction_params ?? {};
  switch (step.instruction_key) {
    case 'route.step.arrive':
      return t('route.step.arrive', {
        destination: filled(params.destination) || t('route.label.destination'),
      });
    case 'route.step.already_at_destination': {
      const name = filled(params.destination);
      return t('route.step.already_at_destination', {
        destination:
          !name || name === SERVER_DESTINATION_FALLBACK ? t('route.label.destination') : name,
      });
    }
    default:
  }
  const road = roadDescription(step, t, a11y);
  const distance = formatDistance(step.distance_m ?? params.distance_m ?? 0, t, a11y);
  switch (step.instruction_key) {
    case 'route.step.start':
      return t('route.step.start', {
        start: filled(params.start_label) || t('route.label.start'),
        road,
        distance,
      });
    case 'route.step.straight':
      return t('route.step.straight', { road: capitalize(road), distance });
    case 'route.step.turn':
      return t('route.step.turn', { turn: turnLabel(step, t), road, distance });
    default:
      return t('route.step.unknown', { road: capitalize(road), distance });
  }
}

function build(step: RouteStep, t: TFunction, a11y: boolean): string {
  const text = sentence(step, t, a11y);
  const isArrival =
    step.instruction_key === 'route.step.arrive' ||
    step.instruction_key === 'route.step.already_at_destination';
  const stairs = step.is_steps ?? step.instruction_params?.is_steps;
  return stairs && !isArrival ? `${text} ${t('route.stairsWarning')}` : text;
}

// Görünür adım cümlesi (kısa birimler: "120 m"). `instruction` alanı kullanılmaz.
export function buildStepText(step: RouteStep, t: TFunction): string {
  return build(step, t, false);
}

// Ekran okuyucu metni: kısaltma yok ("120 metre", "1,2 kilometre").
export function buildStepA11yText(step: RouteStep, t: TFunction): string {
  return build(step, t, true);
}

// "yaklaşık 4 dakika"; 1 dakikadan kısa, 60 dakika ve üstü için saat biçimi.
export function formatRouteDuration(minutes: number, t: TFunction): string {
  const total = Math.round(minutes);
  if (!(total >= 1)) return t('route.duration.lessThanMinute');
  if (total < 60) return t('route.duration.minutes', { minutes: total });
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  return rest === 0
    ? t('route.duration.hours', { hours })
    : t('route.duration.hoursMinutes', { hours, minutes: rest });
}
