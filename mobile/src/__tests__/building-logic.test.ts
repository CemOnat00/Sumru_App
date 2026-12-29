import { parseDescription } from '@/building/description';
import { matchPointsToEntrances } from '@/building/match-points';

describe('parseDescription', () => {
  it('satırlı metin: etiket/değer satırları; boş satırlar atlanır', () => {
    expect(parseDescription('Kat: Zemin kat\r\n\n  Kapı: 88 cm, ağır  ')).toEqual({
      kind: 'lines',
      lines: [
        { type: 'row', label: 'Kat', value: 'Zemin kat' },
        { type: 'row', label: 'Kapı', value: '88 cm, ağır' },
      ],
    });
  });

  it('tek satır bölünmeden paragraf kalır', () => {
    const text = 'Zemin kat. Basamak: 1 (15,5 cm, kapı önünde); kapı: 88 cm.';
    expect(parseDescription(`${text}\n`)).toEqual({ kind: 'paragraph', text });
  });

  it('karışık: biçime uymayan satır aynen düz metin', () => {
    expect(parseDescription('Kat: 1. kat\nKart ister.\nSaat 08:00 sonrası açık\nNot:')).toEqual({
      kind: 'lines',
      lines: [
        { type: 'row', label: 'Kat', value: '1. kat' },
        { type: 'text', text: 'Kart ister.' },
        { type: 'text', text: 'Saat 08:00 sonrası açık' },
        { type: 'text', text: 'Not:' },
      ],
    });
  });

  it('"Uyarı" satırı "Uyarı:" sözüyle korunur (büyük harfle de)', () => {
    const parsed = parseDescription('Uyarı: Kart ister.\nUYARI:Mazgal var.');
    expect(parsed).toEqual({
      kind: 'lines',
      lines: [
        { type: 'warning', text: 'Uyarı: Kart ister.' },
        { type: 'warning', text: 'UYARI:Mazgal var.' },
      ],
    });
  });

  it('tek satırlık "Uyarı:" bölünmeden uyarı olur', () => {
    for (const text of ['Uyarı: Kart ister. Kapı: ağır.', 'UYARI: Kart ister.', 'uyari : x']) {
      expect(parseDescription(text)).toEqual({
        kind: 'lines',
        lines: [{ type: 'warning', text }],
      });
    }
  });

  it('boş, boşluk ve null', () => {
    for (const v of [null, undefined, '', '  \n ']) {
      expect(parseDescription(v)).toEqual({ kind: 'empty' });
    }
  });

  it('değerinde iki nokta geçen satır yalnızca ilkinden bölünür', () => {
    expect(parseDescription('Saat: Hafta içi: 08:00\nKat: 1')).toMatchObject({
      lines: [{ type: 'row', label: 'Saat', value: 'Hafta içi: 08:00' }, {}],
    });
  });
});

describe('matchPointsToEntrances', () => {
  // 1 derece enlem ~111 195 m.
  const north = (m: number) => 41 + m / 111_195;
  const entrances = [
    { id: 'a', building_id: 'b1', lat: 41, lng: 39 },
    { id: 'b', building_id: 'b2', lat: north(40), lng: 39 },
  ];
  const point = (id: string, m: number, extra = {}) => ({
    id,
    type: 'elevator' as const,
    status: 'approved' as const,
    lat: north(m),
    lng: 39,
    ...extra,
  });
  const ids = (points: ReturnType<typeof point>[], list = entrances) =>
    matchPointsToEntrances(points, list, 30).map((x) => [x.point.id, x.entrance.id]);

  it('sınırın içindeki eşleşir, dışındaki eşleşmez', () => {
    expect(ids([point('in', -29.9), point('out', -30.1)])).toEqual([['in', 'a']]);
  });

  it('başka binanın girişine daha yakınsa o binaya aittir', () => {
    expect(ids([point('p', 25)])).toEqual([['p', 'b']]);
  });

  it('onaylanmamış ve başka türdeki noktalar hariç', () => {
    expect(
      ids([
        point('pending', 0, { status: 'pending' }),
        point('rejected', 0, { status: 'rejected' }),
        point('ramp', 0, { type: 'ramp' }),
        point('wc', 1, { type: 'accessible_wc' }),
      ]),
    ).toEqual([['wc', 'a']]);
  });

  it('giriş yoksa boş', () => {
    expect(ids([point('p', 0)], [])).toEqual([]);
  });
});
