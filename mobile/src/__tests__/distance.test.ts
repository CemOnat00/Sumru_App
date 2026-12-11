import i18n from '@/i18n';
import { formatDistance, haversineMeters } from '@/points/distance';
import { buildListItems } from '@/points/list-items';
import { SAMPLE_POINT_ROWS } from '@/points/sample-points';
import type { BboxPointRow } from '@/points/types';

const t = i18n.t.bind(i18n);

describe('haversineMeters', () => {
  it('aynı nokta 0', () => {
    expect(haversineMeters({ latitude: 40, longitude: 39 }, { latitude: 40, longitude: 39 })).toBe(
      0,
    );
  });

  it('1 derece enlem ~111,2 km', () => {
    const d = haversineMeters({ latitude: 0, longitude: 0 }, { latitude: 1, longitude: 0 });
    expect(d).toBeGreaterThan(111_000);
    expect(d).toBeLessThan(111_400);
  });

  it('simetrik ve boylam farkı enlemle küçülür', () => {
    const a = { latitude: 41, longitude: 39 };
    const b = { latitude: 41, longitude: 39.01 };
    expect(haversineMeters(a, b)).toBeCloseTo(haversineMeters(b, a), 6);
    expect(haversineMeters(a, b)).toBeLessThan(
      haversineMeters({ latitude: 0, longitude: 39 }, { latitude: 0, longitude: 39.01 }),
    );
  });
});

describe('formatDistance', () => {
  it('1000 m altı tam metre', () => {
    expect(formatDistance(0, t)).toBe('0 m');
    expect(formatDistance(120.4, t)).toBe('120 m');
  });

  it('sınırlar: önce metreye yuvarlanır, 1000 m ve üstü km', () => {
    expect(formatDistance(999.4, t)).toBe('999 m');
    expect(formatDistance(999.6, t)).toBe('1 km');
    expect(formatDistance(1000, t)).toBe('1 km');
    expect(formatDistance(1000.1, t)).toBe('1 km');
    expect(formatDistance(1550, t)).toBe('1,6 km');
    expect(formatDistance(999.4, t, true)).toBe('999 metre');
    expect(formatDistance(999.6, t, true)).toBe('1 kilometre');
    expect(formatDistance(1000, t, true)).toBe('1 kilometre');
    expect(formatDistance(1000.1, t, true)).toBe('1 kilometre');
  });

  it('1000 m üstü 1 ondalıklı km', () => {
    expect(formatDistance(1500, t)).toBe('1,5 km');
    expect(formatDistance(12_340, t)).toBe('12,3 km');
  });

  it('ekran okuyucu biçimi kısaltmasızdır', () => {
    expect(formatDistance(120, t, true)).toBe('120 metre');
    expect(formatDistance(2000, t, true)).toBe('2 kilometre');
  });
});

const row = (over: Partial<BboxPointRow>): BboxPointRow => ({
  ...SAMPLE_POINT_ROWS[0],
  ...over,
});

describe('buildListItems', () => {
  const rows = [
    row({ id: 'far', type: 'ramp', description: 'B', lat: 41.0, lng: 39.8 }),
    row({ id: 'near', type: 'elevator', description: 'A', lat: 40.0001, lng: 39.0 }),
    row({ id: 'mid', type: 'ramp', description: 'A', lat: 40.01, lng: 39.0 }),
    row({ id: 'rej', status: 'rejected' }),
  ];
  const origin = { latitude: 40, longitude: 39 };

  it('konum izni varsa uzaklık ekler ve yakından uzağa sıralar; rejected yok', () => {
    const items = buildListItems(rows, origin, t);

    expect(items.map((i) => i.id)).toEqual(['near', 'mid', 'far']);
    expect(items[0].distanceMeters).toBeLessThan(items[1].distanceMeters as number);
    expect(items[0].meta).toBe('Onaylı · 11 m');
    expect(items[0].accessibilityLabel).toBe('Asansör, A, Onaylı, 11 metre');
  });

  it('izin yoksa uzaklık yok; sıra tür sonra açıklama', () => {
    const items = buildListItems(rows, null, t);

    expect(items.map((i) => i.id)).toEqual(['near', 'mid', 'far']);
    expect(items.every((i) => i.distanceMeters === null)).toBe(true);
    expect(items[0].meta).toBe('Onaylı');
    expect(items[0].accessibilityLabel).toBe('Asansör, A, Onaylı');
  });

  it('sıralama dili i18n.language üzerinden okunur (formatDistance ile aynı yer)', () => {
    const spy = jest.spyOn(Intl, 'Collator');
    buildListItems(rows, null, t);
    expect(spy).toHaveBeenCalledWith(i18n.language);
    spy.mockRestore();
  });

  it('onay bekleyen durum yazıyla gelir', () => {
    const [item] = buildListItems([row({ status: 'pending' })], null, t);

    expect(item.statusLabel).toBe('Onay bekliyor');
    expect(item.accessibilityLabel).toContain('Onay bekliyor');
  });
});
