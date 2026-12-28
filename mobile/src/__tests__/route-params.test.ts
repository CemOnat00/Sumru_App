import { destinationParams, parseSelection, placeToParams, startToParams } from '@/route/params';
import type { Place } from '@/route/places';
import { matchesQuery, normalizeSearch, splitMatch } from '@/route/search';

const PLACE: Place = {
  id: 'x',
  kind: 'building',
  name: 'Bina A',
  lat: 40.99,
  lng: 39.77,
  buildingCode: 'A',
};

describe('rota parametreleri', () => {
  it('yer -> parametre -> yer gidiş dönüşü', () => {
    const sel = parseSelection({ ...placeToParams(PLACE, 'd'), ...placeToParams(PLACE, 's') });
    expect(sel.destination).toMatchObject({
      name: 'Bina A',
      lat: 40.99,
      lng: 39.77,
      buildingCode: 'A',
      kind: 'building',
    });
    expect(sel.start).toMatchObject({ type: 'place', place: { name: 'Bina A' } });
  });

  it('sHere=1 "bulunduğum yer" demektir, koordinat taşımaz', () => {
    expect(startToParams({ type: 'here' })).toEqual({ sHere: '1' });
    expect(parseSelection({ sHere: '1' }).start).toEqual({ type: 'here' });
  });

  it('dizi değerler (tekrarlanan parametre) ilk elemanı kullanır', () => {
    const sel = parseSelection({ dLat: ['40.9', '1'], dLng: '39.7', dName: ['Ad'] });
    expect(sel.destination?.lat).toBe(40.9);
  });

  it.each([
    [{ dLat: 'x', dLng: '39', dName: 'A' }],
    [{ dLat: '91', dLng: '39', dName: 'A' }],
    [{ dLat: '40', dLng: '181', dName: 'A' }],
    [{ dLat: '40', dLng: '39', dName: '  ' }],
    [{ dLat: '', dLng: '39', dName: 'A' }],
    [{}],
  ])('geçersiz hedef parametresi yok sayılır: %j', (p) => {
    expect(parseSelection(p).destination).toBeNull();
  });

  it('bilinmeyen tür poi sayılır; bina kodu yoksa null', () => {
    const sel = parseSelection({ dLat: '40', dLng: '39', dName: 'A', dKind: 'x' });
    expect(sel.destination).toMatchObject({ kind: 'poi', buildingCode: null });
  });

  it('destinationParams hedefi taşır, hedef yoksa boş', () => {
    expect(destinationParams({ destination: PLACE, start: null })).toMatchObject({
      dName: 'Bina A',
      dCode: 'A',
    });
    expect(destinationParams({ destination: null, start: null })).toEqual({});
  });
});

describe('arama', () => {
  it('Türkçe harf ve aksan farkı gözetmez', () => {
    expect(normalizeSearch('Mühendisliği')).toBe('muhendisligi');
    expect(matchesQuery('Elektrik-Elektronik ve Bilgisayar Mühendisliği', 'muhendis')).toBe(true);
    expect(matchesQuery('Işık Binası', 'ışık')).toBe(true);
    expect(matchesQuery('İdari Bina', 'idari')).toBe(true);
    expect(matchesQuery('Kütüphane', 'rektör')).toBe(false);
  });

  it('boş sorgu her şeyi eşler', () => {
    expect(matchesQuery('A', '  ')).toBe(true);
  });

  it('eşleşen kısım üçe bölünür', () => {
    expect(splitMatch('Bilgisayar Mühendisliği', 'muhendis')).toEqual({
      before: 'Bilgisayar ',
      match: 'Mühendis',
      after: 'liği',
    });
    expect(splitMatch('Kütüphane', 'xyz')).toBeNull();
    expect(splitMatch('Kütüphane', '')).toBeNull();
  });
});

describe('sayı ve ad ayrıştırma', () => {
  it.each(['1e1', '0x10', '4 0', '.5', '5.', 'Infinity', '--1'])(
    'düz ondalık olmayan sayı reddedilir: %s',
    (v) => {
      expect(parseSelection({ dLat: v, dLng: '39', dName: 'A' }).destination).toBeNull();
    },
  );

  it.each(['40', '-12.5', ' 40.99 '])('düz ondalık kabul edilir: %s', (v) => {
    expect(parseSelection({ dLat: v, dLng: '39', dName: 'A' }).destination).not.toBeNull();
  });

  it('ad 120 karaktere kırpılır', () => {
    const sel = parseSelection({ dLat: '40', dLng: '39', dName: 'a'.repeat(300) });
    expect(sel.destination?.name).toHaveLength(120);
  });
});
