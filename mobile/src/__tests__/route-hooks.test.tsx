import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { createQueryClient } from '@/lib/query-client';
import { useDestinations, useRoute, useStartPlaces } from '@/route/hooks';
import {
  groupStartPlaces,
  lacksAccessibleEntrance,
  toDestinations,
  toStartPlaces,
  type Place,
} from '@/route/places';
import places from '@/route/fixtures/places.json';

jest.mock('@/route/delay', () => ({ fixtureDelay: async () => {}, FIXTURE_DELAY_MS: 600 }));

const mockCalc = jest.fn();
const mockBetween = jest.fn();
jest.mock('@/route/api', () => ({
  calculateRoute: (...a: unknown[]) => mockCalc(...a),
  calculateRouteBetweenBuildings: (...a: unknown[]) => mockBetween(...a),
}));

const place = (over: Partial<Place> = {}): Place => ({
  id: 'x',
  kind: 'entrance',
  name: 'Yer',
  lat: 1,
  lng: 2,
  buildingCode: null,
  ...over,
});

function wrapperFor(client: QueryClient) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  };
}

beforeEach(() => {
  mockCalc.mockReset();
  mockBetween.mockReset();
  delete process.env.EXPO_PUBLIC_DATA_SOURCE;
});

describe('useRoute', () => {
  it('başlangıç veya hedef yokken sorgu çalışmaz', async () => {
    const client = createQueryClient({ retry: false, gcTime: Infinity });
    await renderHook(() => useRoute({ start: place(), end: null, profile: 'standart' }), {
      wrapper: wrapperFor(client),
    });
    expect(mockCalc).not.toHaveBeenCalled();
    expect(mockBetween).not.toHaveBeenCalled();
  });

  it('koordinat rotası: adlar ve profil iletilir', async () => {
    mockCalc.mockResolvedValue({ ok: 1 });
    const client = createQueryClient({ retry: false, gcTime: Infinity });
    const { result } = await renderHook(
      () =>
        useRoute({
          start: place({ name: 'A', lat: 1, lng: 2 }),
          end: place({ name: 'B', lat: 3, lng: 4 }),
          profile: 'hareket_kisitli',
        }),
      { wrapper: wrapperFor(client) },
    );
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(mockCalc).toHaveBeenCalledWith({
      start: { lat: 1, lng: 2, name: 'A' },
      end: { lat: 3, lng: 4, name: 'B' },
      profile: 'hareket_kisitli',
    });
  });

  it('iki uç da kodlu bina ise bina rotası', async () => {
    mockBetween.mockResolvedValue({ ok: 1 });
    const client = createQueryClient({ retry: false, gcTime: Infinity });
    const { result } = await renderHook(
      () =>
        useRoute({
          start: place({ kind: 'building', buildingCode: 'A' }),
          end: place({ kind: 'building', buildingCode: 'B', lat: 9 }),
          profile: 'standart',
        }),
      { wrapper: wrapperFor(client) },
    );
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(mockBetween).toHaveBeenCalledWith({ startCode: 'A', endCode: 'B', profile: 'standart' });
    expect(mockCalc).not.toHaveBeenCalled();
  });

  it('hedef değişince eski rota gösterilmez (keepPreviousData yok)', async () => {
    mockCalc.mockImplementation(
      ({ end }: { end: { lat: number } }) =>
        new Promise((resolve) =>
          setTimeout(() => resolve({ endLat: end.lat }), end.lat === 3 ? 0 : 50),
        ),
    );
    const client = createQueryClient({ retry: false, gcTime: Infinity });
    const { result, rerender } = await renderHook(
      ({ lat }: { lat: number }) =>
        useRoute({ start: place(), end: place({ lat }), profile: 'standart' }),
      { wrapper: wrapperFor(client), initialProps: { lat: 3 } },
    );
    await waitFor(() => expect(result.current.data).toEqual({ endLat: 3 }));
    await rerender({ lat: 5 });
    expect(result.current.data).toBeUndefined();
    await waitFor(() => expect(result.current.data).toEqual({ endLat: 5 }));
  });

  it('ağ hatasında 1 kez, diğer hatada hiç yeniden denemez', async () => {
    const { RouteApiError } = jest.requireActual<typeof import('@/route/errors')>('@/route/errors');
    mockCalc.mockRejectedValue(new RouteApiError('route.error.no_route'));
    const client = new QueryClient({
      defaultOptions: {
        queries: {
          retry: createQueryClient().getDefaultOptions().queries?.retry,
          retryDelay: 1,
          gcTime: Infinity,
        },
      },
    });
    const { result } = await renderHook(
      () => useRoute({ start: place(), end: place({ lat: 7 }), profile: 'standart' }),
      { wrapper: wrapperFor(client) },
    );
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(mockCalc).toHaveBeenCalledTimes(1);

    mockCalc.mockReset();
    mockCalc.mockRejectedValue(new RouteApiError('errors.network'));
    const { result: r2 } = await renderHook(
      () => useRoute({ start: place(), end: place({ lat: 8 }), profile: 'standart' }),
      { wrapper: wrapperFor(client) },
    );
    await waitFor(() => expect(r2.current.isError).toBe(true));
    expect(mockCalc).toHaveBeenCalledTimes(2);
  });
});

describe('useRoute anahtarı', () => {
  it('ad değişince yeniden istenir', async () => {
    mockCalc.mockResolvedValue({ ok: 1 });
    const client = createQueryClient({ retry: false, gcTime: Infinity });
    const { result, rerender } = await renderHook(
      ({ name }: { name: string }) =>
        useRoute({ start: place({ name }), end: place({ lat: 4 }), profile: 'standart' }),
      { wrapper: wrapperFor(client), initialProps: { name: 'A' } },
    );
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    await rerender({ name: 'B' });
    await waitFor(() => expect(mockCalc).toHaveBeenCalledTimes(2));
  });
});

describe('useRoute anahtarı: koordinat yuvarlama', () => {
  it('5. ondalıktan sonraki fark rotayı yeniden istemez; gerçek fark isteyi yeniler', async () => {
    mockCalc.mockResolvedValue({ ok: 1 });
    const client = createQueryClient({ retry: false, gcTime: Infinity });
    const { result, rerender } = await renderHook(
      ({ lat }: { lat: number }) =>
        useRoute({ start: place({ lat }), end: place({ lat: 4 }), profile: 'standart' }),
      { wrapper: wrapperFor(client), initialProps: { lat: 40.995 } },
    );
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    await rerender({ lat: 40.9950004 });
    expect(mockCalc).toHaveBeenCalledTimes(1);
    await rerender({ lat: 40.9951 });
    await waitFor(() => expect(mockCalc).toHaveBeenCalledTimes(2));
  });
});

describe('yer listeleri', () => {
  const poi = (id: string, name: string, category: string) => ({
    id,
    building_id: null,
    default_entrance_id: null,
    name,
    category,
    lat: 1,
    lng: 1,
  });
  const base = {
    buildings: [{ id: 'b1', code: 'A', name: 'Bina', lat: 1, lng: 1 }],
    entrances: [],
  };

  it("toStartPlaces: yalnızca transit ve parking POI'leri başlangıç adayı; diğer POI yok", () => {
    const list = toStartPlaces({
      ...base,
      pois: [
        poi('p1', 'Durak B', 'transit'),
        poi('p2', 'Kafe', 'dining'),
        poi('p3', 'Otopark A', 'parking'),
        poi('p4', 'Durak A', 'transit'),
      ],
    });
    expect(list.map((p) => p.name)).toEqual(['Bina', 'Durak A', 'Durak B', 'Otopark A']);
    expect(list.find((p) => p.name === 'Kafe')).toBeUndefined();
  });

  it('groupStartPlaces: binalar/girişler, duraklar, otoparklar; her grup ada göre sıralı', () => {
    const groups = groupStartPlaces(
      toStartPlaces({
        ...base,
        pois: [
          poi('p1', 'Durak B', 'transit'),
          poi('p3', 'Otopark A', 'parking'),
          poi('p4', 'Durak A', 'transit'),
        ],
      }),
    );
    expect(groups.places.map((p) => p.name)).toEqual(['Bina']);
    expect(groups.transit.map((p) => p.name)).toEqual(['Durak A', 'Durak B']);
    expect(groups.parking.map((p) => p.name)).toEqual(['Otopark A']);
  });

  it('binaya bağlı olmayan other POI kapıdır; binaya bağlı other başlangıç adayı değil', () => {
    const list = toStartPlaces({
      ...base,
      pois: [
        poi('g1', 'Kapı Z', 'other'),
        { ...poi('w1', 'Engelli WC', 'other'), building_id: 'b1' },
        poi('g2', 'Kapı A', 'other'),
      ],
    });
    expect(list.map((p) => p.name)).toEqual(['Bina', 'Kapı A', 'Kapı Z']);
    const groups = groupStartPlaces(list);
    expect(groups.gates.map((p) => p.name)).toEqual(['Kapı A', 'Kapı Z']);
    expect(groups.places.map((p) => p.name)).toEqual(['Bina']);
    expect(groups.transit).toEqual([]);
    expect(groups.parking).toEqual([]);
  });

  it("fixture'daki kapı kapı grubunda, hedef listesinde yok", () => {
    const groups = groupStartPlaces(toStartPlaces(places as never));
    expect(groups.gates.map((p) => p.name)).toEqual(['KTÜ F Kapısı']);
    expect(toDestinations(places as never).some((p) => p.isGate)).toBe(false);
  });

  it("fixture'da durak ve otopark POI'si yok: grupları boş", () => {
    const groups = groupStartPlaces(toStartPlaces(places as never));
    expect(groups.transit).toEqual([]);
    expect(groups.parking).toEqual([]);
  });

  it('bina noktası bina merkezi değil profile uygun giriştir (erişilebilir / ana)', () => {
    const data = {
      buildings: [{ id: 'b1', code: 'A', name: 'Alfa', lat: 1, lng: 1 }],
      entrances: [
        {
          id: 'e1',
          building_id: 'b1',
          label: 'Ana',
          is_main: true,
          is_accessible: false,
          description: null,
          lat: 2,
          lng: 2,
        },
        {
          id: 'e2',
          building_id: 'b1',
          label: 'Rampa',
          is_main: false,
          is_accessible: true,
          description: null,
          lat: 3,
          lng: 3,
        },
      ],
      pois: [],
    };
    expect(toDestinations(data, 'hareket_kisitli')[0]).toMatchObject({ lat: 3, lng: 3 });
    expect(toDestinations(data, 'standart')[0]).toMatchObject({ lat: 2, lng: 2 });
    expect(toDestinations({ ...data, entrances: [] })[0]).toMatchObject({ lat: 1, lng: 1 });
  });

  it('toDestinations: destinationBuildingIds dışındaki binalar hedef olmaz, başlangıçta kalır', () => {
    const data = {
      buildings: [
        { id: 'b1', code: 'A', name: 'Alfa', lat: 1, lng: 1 },
        { id: 'b2', code: 'B', name: 'Beta', lat: 1, lng: 1 },
      ],
      entrances: [],
      pois: [],
      destinationBuildingIds: ['b1'],
    };
    expect(toDestinations(data).map((p) => p.name)).toEqual(['Alfa']);
    expect(toStartPlaces(data).map((p) => p.name)).toEqual(['Alfa', 'Beta']);
  });

  it('toDestinations: binalar + POI, ada göre sıralı', () => {
    const data = {
      buildings: [
        { id: 'b2', code: 'B', name: 'Zeta', lat: 1, lng: 1 },
        { id: 'b1', code: 'A', name: 'Alfa', lat: 1, lng: 1 },
      ],
      entrances: [],
      pois: [
        {
          id: 'p1',
          building_id: 'b1',
          default_entrance_id: null,
          name: 'Amfi',
          category: 'academic',
          lat: 1,
          lng: 1,
        },
      ],
    };
    const list = toDestinations(data);
    expect(list.map((p) => p.name)).toEqual(['Alfa', 'Amfi', 'Zeta']);
    expect(list[1]).toMatchObject({ kind: 'poi', buildingCode: 'A' });
  });

  it('toDestinations: binaya bağlı "other" kaydı (engelli WC) hedef olmaz, kampüs kapısı kalır', () => {
    const poi = (id: string, building_id: string | null, name: string, category: string) => ({
      id,
      building_id,
      default_entrance_id: null,
      name,
      category,
      lat: 1,
      lng: 1,
    });
    const data = {
      buildings: [{ id: 'b1', code: 'A', name: 'Alfa', lat: 1, lng: 1 }],
      entrances: [],
      pois: [
        poi('p1', 'b1', 'Alfa Engelli WC', 'other'),
        poi('p2', 'b1', 'Alfa Kantini', 'dining'),
        poi('p3', null, 'C Kapısı', 'other'),
      ],
    };
    expect(toDestinations(data).map((p) => p.name)).toEqual(['Alfa', 'Alfa Kantini', 'C Kapısı']);
  });

  it('toStartPlaces: girişler erişilebilirlik bilgisiyle', () => {
    const list = toStartPlaces(places as never);
    const entrances = list.filter((p) => p.kind === 'entrance');
    expect(entrances).toHaveLength(places.entrances.length);
    expect(entrances.some((e) => e.isAccessible === true)).toBe(true);
    expect(entrances.some((e) => e.isAccessible === false)).toBe(true);
    entrances.forEach((e) => expect(e.buildingCode).toBeTruthy());
  });

  it('useDestinations ve useStartPlaces fixture ile yüklenir', async () => {
    const client = createQueryClient({ retry: false, gcTime: Infinity });
    const { result } = await renderHook(() => ({ d: useDestinations(), s: useStartPlaces() }), {
      wrapper: wrapperFor(client),
    });
    await waitFor(() => expect(result.current.d.isSuccess).toBe(true));
    expect(result.current.d.data).toHaveLength(places.destinationBuildingIds.length);
    expect(result.current.s.data?.length).toBe(
      places.buildings.length + places.entrances.length + places.pois.length,
    );
  });
});

describe('toDestinations: binayla aynı adlı POI', () => {
  const building = (id: string, name: string) => ({ id, code: null, name, lat: 1, lng: 1 });
  const poi = (id: string, building_id: string | null, name: string) => ({
    id,
    building_id,
    default_entrance_id: null,
    name,
    category: 'academic',
    lat: 1,
    lng: 1,
  });
  const data = {
    buildings: [building('b1', 'Isı ve İnşaat'), building('b2', 'Kütüphane')],
    entrances: [],
    pois: [
      poi('same', 'b1', '  ISI  ve inşaat '),
      poi('other', 'b1', 'Isı Laboratuvarı'),
      poi('foreign', 'b2', 'Isı ve İnşaat'),
      poi('free', null, 'Kütüphane'),
    ],
  };
  const ids = (list: { id: string }[]) => list.map((p) => p.id).sort();

  it('yalnızca bağlı binasıyla aynı adlı POI elenir', () => {
    expect(ids(toDestinations(data))).toEqual(['b1', 'b2', 'foreign', 'free', 'other']);
  });

  it('bina listede değilse POI elenmez', () => {
    const places = toDestinations({ ...data, destinationBuildingIds: ['b2'] });
    expect(ids(places)).toEqual(['b2', 'foreign']);
  });
});

describe('lacksAccessibleEntrance', () => {
  const entrance = (id: string, accessible: boolean, lat: number) => ({
    id,
    building_id: 'b1',
    label: id,
    is_main: id === 'e1',
    is_accessible: accessible,
    description: null,
    lat,
    lng: 39.77,
  });
  const data = {
    buildings: [{ id: 'b1', code: 'A', name: 'Alfa', lat: 40.99, lng: 39.77 }],
    entrances: [entrance('e1', false, 40.991), entrance('e2', false, 40.992)],
    pois: [
      {
        id: 'p1',
        building_id: 'b1',
        default_entrance_id: null,
        name: 'Amfi',
        category: 'academic',
        lat: 40.993,
        lng: 39.77,
      },
    ],
  };
  const dest = (over: Partial<Place> = {}): Place => ({
    id: 'd',
    kind: 'building',
    name: 'Alfa',
    lat: 40.991,
    lng: 39.77,
    buildingCode: 'A',
    ...over,
  });
  const poi = dest({ kind: 'poi', lat: 40.993 });

  it('bina ve binaya bağlı POI: erişilebilir giriş yoksa true', () => {
    expect(lacksAccessibleEntrance(data, dest(), 'hareket_kisitli')).toBe(true);
    expect(lacksAccessibleEntrance(data, poi, 'hareket_kisitli')).toBe(true);
  });

  it('bina kodu ya da tür parametresi eksik/yanlış olsa da koordinattan bulunur', () => {
    for (const lat of [40.99, 40.991, 40.992, 40.993]) {
      const stripped = dest({ kind: 'point', buildingCode: null, lat });
      expect(lacksAccessibleEntrance(data, stripped, 'hareket_kisitli')).toBe(true);
    }
    const wrongCode = dest({ buildingCode: 'YOK' });
    expect(lacksAccessibleEntrance(data, wrongCode, 'hareket_kisitli')).toBe(true);
  });

  it('standart profil, erişilebilir giriş, giriş kaydı yok, ilgisiz hedef: false', () => {
    expect(lacksAccessibleEntrance(data, dest(), 'standart')).toBe(false);
    const accessible = { ...data, entrances: [...data.entrances, entrance('e3', true, 40.994)] };
    expect(lacksAccessibleEntrance(accessible, dest(), 'hareket_kisitli')).toBe(false);
    const none = { ...data, entrances: [] };
    expect(lacksAccessibleEntrance(none, dest(), 'hareket_kisitli')).toBe(false);
    const elsewhere = dest({ buildingCode: null, lat: 40.999 });
    expect(lacksAccessibleEntrance(data, elsewhere, 'hareket_kisitli')).toBe(false);
  });
});
