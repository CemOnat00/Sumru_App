import type { TFunction } from 'i18next';

import { formatDistance, formatNumber } from '@/points/distance';

import type { RouteStep } from './types';

const KNOWN_HIGHWAYS = [
  'ramp',
  'elevator',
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

function hasKnownTurn(step: RouteStep): boolean {
  return [step.turn, step.instruction_params?.turn].some((c) =>
    (TURN_CODES as readonly string[]).includes(c as string),
  );
}

function turnLabel(step: RouteStep, t: TFunction): string {
  const code = [step.turn, step.instruction_params?.turn].find((c) =>
    (TURN_CODES as readonly string[]).includes(c as string),
  );
  return t(`route.turn.${code ?? 'unknown'}`);
}

const capitalize = (s: string) => (s ? s.charAt(0).toLocaleUpperCase('tr-TR') + s.slice(1) : s);

// Varış: hedef adı; giriş adı, erişilebilirliği ve (rampa/asansör) özelliği varsa eklenir.
// Alanlar yoksa metin eskisi gibi kalır.
function arriveSentence(step: RouteStep, t: TFunction): string {
  const params = step.instruction_params ?? {};
  const destination = filled(params.destination) || t('route.label.destination');
  const entrance = filled(params.entrance_label);
  const accessible = params.entrance_is_accessible;
  const feature = step.accessibility_feature ?? params.accessibility_feature;
  let text: string;
  if (!entrance) {
    text = t('route.step.arrive', { destination });
  } else if (typeof accessible === 'boolean') {
    text = t('route.step.arriveEntranceAccess', {
      destination,
      entrance,
      access: t(accessible ? 'route.entranceAccessible' : 'route.entranceNotAccessible'),
    });
  } else {
    text = t('route.step.arriveEntrance', { destination, entrance });
  }
  return feature === 'ramp' || feature === 'elevator'
    ? `${text} ${t(`route.arriveFeature.${feature}`)}`
    : text;
}

function sentence(step: RouteStep, t: TFunction, a11y: boolean): string {
  const params = step.instruction_params ?? {};
  switch (step.instruction_key) {
    case 'route.step.arrive':
      return arriveSentence(step, t);
    case 'route.step.already_at_destination': {
      const name = filled(params.destination);
      return t('route.step.already_at_destination', {
        // Sunucu adı olmayan hedef için Türkçe yedek "Hedef noktası" gönderir; bu ad sayılmaz.
        // Burak'ın SQL tutarsızlığı düzelince kaldırılacak.
        destination:
          !name || name === t('route.label.destination') ? t('route.label.destination') : name,
      });
    }
    default:
  }
  const road = roadDescription(step, t, a11y);
  const distance = formatDistance(step.distance_m ?? params.distance_m ?? 0, t, a11y);
  const place = filled(step.road_name ?? params.road_name);
  const slope = step.slope_pct ?? params.slope_pct;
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
    case 'route.step.ramp': {
      const text = place
        ? t('route.step.rampNamed', { distance, name: place })
        : t('route.step.ramp', { distance });
      return typeof slope === 'number'
        ? `${text} ${t('route.slope', { value: formatNumber(slope) })}`
        : text;
    }
    case 'route.step.elevator':
      return place ? t('route.step.elevatorNamed', { name: place }) : t('route.step.elevator');
    default:
      // Bilinmeyen anahtar (sunucu yeni adım türü eklemiş olabilir): dönüş + mesafeden genel cümle.
      return hasKnownTurn(step)
        ? t('route.step.turn', { turn: turnLabel(step, t), road, distance })
        : t('route.step.unknown', { road: capitalize(road), distance });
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
