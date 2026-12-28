import { getDataSource, isFixtureSource } from '@/config/data-source';
import { parseFocusParams } from '@/navigation/focus-params';
import { formatCreatedDate } from '@/points/format';

describe('formatCreatedDate', () => {
  it('Türkçe uzun biçim', () => {
    expect(formatCreatedDate('2026-11-12T12:00:00Z', 'tr')).toBe('12 Kasım 2026');
  });
  it('geçersiz tarih null', () => {
    expect(formatCreatedDate('bozuk', 'tr')).toBeNull();
  });
});

describe('parseFocusParams', () => {
  it('geçerli parametreler', () => {
    const r = parseFocusParams({
      focusLat: '40.5',
      focusLng: '39.5',
      focusId: 'a',
      focusTick: '1',
    });
    expect(r).toMatchObject({ latitude: 40.5, longitude: 39.5 });
    expect(r?.key).toContain('a');
  });
  it('dizi değeri ilk elemanı alır', () => {
    expect(parseFocusParams({ focusLat: ['1', '2'], focusLng: ['3'] })).toMatchObject({
      latitude: 1,
      longitude: 3,
    });
  });
  it.each([
    [{}],
    [{ focusLat: '0x10', focusLng: '39' }],
    [{ focusLat: '1e1', focusLng: '39' }],
    [{ focusLat: '+5', focusLng: '39' }],
    [{ focusLat: ' 5', focusLng: '39' }],
    [{ focusLat: '5.', focusLng: '39' }],
    [{ focusLat: '40' }],
    [{ focusLat: 'abc', focusLng: '39' }],
    [{ focusLat: '', focusLng: '39' }],
    [{ focusLat: '91', focusLng: '39' }],
    [{ focusLat: '40', focusLng: '181' }],
    [{ focusLat: 'Infinity', focusLng: '39' }],
  ])('geçersiz %j yok sayılır', (p) => {
    expect(parseFocusParams(p)).toBeNull();
  });
});

describe('data-source', () => {
  it('yalnızca "live" canlıdır; boş/bilinmeyen fixture', () => {
    process.env.EXPO_PUBLIC_DATA_SOURCE = 'live';
    expect(getDataSource()).toBe('live');
    expect(isFixtureSource()).toBe(false);
    for (const v of [undefined, '', 'x', 'LIVE']) {
      if (v === undefined) delete process.env.EXPO_PUBLIC_DATA_SOURCE;
      else process.env.EXPO_PUBLIC_DATA_SOURCE = v;
      expect(getDataSource()).toBe('fixture');
      expect(isFixtureSource()).toBe(true);
    }
  });
});
