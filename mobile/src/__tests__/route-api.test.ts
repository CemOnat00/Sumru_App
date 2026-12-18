import { calculateRoute, calculateRouteBetweenBuildings } from '@/route/api';
import { routeErrorKey, RouteApiError } from '@/route/errors';
import { ROUTE_ERROR_KEYS } from '@/route/types';
import places from '@/route/fixtures/places.json';
import { ERROR_KEY_NETWORK, PointsApiError } from '@/points/errors';
import { shouldRetry } from '@/lib/query-client';
import tr from '@/i18n/locales/tr.json';
import routeErrors from '@/route/fixtures/route-errors.json';

const mockRpc = jest.fn();
let mockClient: { rpc: jest.Mock } | null;
jest.mock('@/lib/supabase', () => ({ getSupabase: () => mockClient }));

const START = { lat: 40.9969, lng: 39.7685 };
const END = { lat: 40.993042, lng: 39.775542 };

const liveEnv = process.env.EXPO_PUBLIC_DATA_SOURCE;
afterEach(() => {
  jest.useRealTimers();
  if (liveEnv === undefined) delete process.env.EXPO_PUBLIC_DATA_SOURCE;
  else process.env.EXPO_PUBLIC_DATA_SOURCE = liveEnv;
});

beforeEach(() => {
  mockRpc.mockReset();
  mockClient = { rpc: mockRpc };
  process.env.EXPO_PUBLIC_DATA_SOURCE = 'live';
});

const OK = {
  campus_slug: 'ktu-kanuni',
  profile: 'standart',
  written_steps: [
    {
      step_no: 1,
      turn: 'start',
      instruction_key: 'route.step.start',
      instruction_params: { start_label: null },
      is_steps: false,
    },
    {
      step_no: 2,
      turn: 'arrive',
      instruction_key: 'route.step.arrive',
      instruction_params: { destination: null },
      is_steps: false,
    },
  ],
  polyline: [],
  summary: {},
  start: {},
  end: {},
};

describe('live: calculateRoute', () => {
  it('RPC adı, parametreler, profil ve slug (config) doğru', async () => {
    mockRpc.mockResolvedValue({ data: OK, error: null });
    await calculateRoute({ start: START, end: END, profile: 'hareket_kisitli' });
    expect(mockRpc).toHaveBeenCalledWith('calculate_route', {
      p_campus_slug: 'ktu-kanuni',
      p_start_lat: START.lat,
      p_start_lng: START.lng,
      p_end_lat: END.lat,
      p_end_lng: END.lng,
      p_profile: 'hareket_kisitli',
    });
  });

  it('RPC adı almadığı için istemci adlarını yanıta işler', async () => {
    mockRpc.mockResolvedValue({ data: OK, error: null });
    const r = await calculateRoute({
      start: { ...START, name: 'Kapı' },
      end: { ...END, name: 'Bina' },
      profile: 'standart',
    });
    expect(r.start.name).toBe('Kapı');
    expect(r.written_steps[0].instruction_params.start_label).toBe('Kapı');
    expect(r.written_steps[1].instruction_params.destination).toBe('Bina');
  });

  it('ad verilmezse etiketler null kalır', async () => {
    mockRpc.mockResolvedValue({ data: OK, error: null });
    const r = await calculateRoute({ start: START, end: END, profile: 'standart' });
    expect(r.written_steps[0].instruction_params.start_label).toBeNull();
  });

  it('bozuk yanıt genel hata verir', async () => {
    mockRpc.mockResolvedValue({ data: { foo: 1 }, error: null });
    await expect(
      calculateRoute({ start: START, end: END, profile: 'standart' }),
    ).rejects.toMatchObject({ i18nKey: 'route.error.generic' });
  });

  it('istemci yoksa notConfigured', async () => {
    mockClient = null;
    await expect(
      calculateRoute({ start: START, end: END, profile: 'standart' }),
    ).rejects.toMatchObject({ i18nKey: 'route.error.notConfigured' });
  });
});

describe('live: calculateRouteBetweenBuildings', () => {
  it('RPC adı ve parametreler doğru', async () => {
    mockRpc.mockResolvedValue({ data: OK, error: null });
    await calculateRouteBetweenBuildings({ startCode: 'A', endCode: 'B', profile: 'standart' });
    expect(mockRpc).toHaveBeenCalledWith('calculate_route_between_buildings', {
      p_campus_slug: 'ktu-kanuni',
      p_start_building_code: 'A',
      p_end_building_code: 'B',
      p_profile: 'standart',
    });
  });
});

describe('hata eşleme', () => {
  it('details yokken SQLSTATE yedeği', () => {
    expect(routeErrorKey({ code: 'P0002', message: 'x' })).toBe('route.error.no_route');
    expect(routeErrorKey({ code: 'P0002', details: '', message: 'x' })).toBe(
      'route.error.no_route',
    );
    expect(routeErrorKey({ code: '22023', message: 'x' })).toBe('route.error.generic');
  });

  it('P0002 + details: details önceliklidir', () => {
    expect(routeErrorKey({ code: 'P0002', details: 'route.error.building_not_found' })).toBe(
      'route.error.building_not_found',
    );
  });

  it.each(ROUTE_ERROR_KEYS)('%s -> aynı anahtar, tr.json metni var', async (key) => {
    mockRpc.mockResolvedValue({
      data: null,
      error: { code: '22023', message: 'x', details: key },
    });
    await expect(
      calculateRoute({ start: START, end: END, profile: 'standart' }),
    ).rejects.toMatchObject({ i18nKey: key });
    expect(
      (tr.route.error as Record<string, string>)[key.replace('route.error.', '')],
    ).toBeTruthy();
  });

  it('no_route metni 9 Aralık kararındaki gibi', () => {
    expect(tr.route.error.no_route).toBe('Bu iki nokta arasında erişilebilir rota bulunamadı.');
  });

  it('ağ hatası errors.network ve 1 kez yeniden denenir', () => {
    expect(routeErrorKey(new TypeError('Network request failed'))).toBe(ERROR_KEY_NETWORK);
    expect(routeErrorKey({ code: '', message: 'Failed to fetch' })).toBe(ERROR_KEY_NETWORK);
    expect(shouldRetry(0, new RouteApiError(ERROR_KEY_NETWORK))).toBe(true);
    expect(shouldRetry(0, new RouteApiError('route.error.no_route'))).toBe(false);
  });

  it('bilinmeyen hata ve bilinmeyen route.error anahtarı genel hata', () => {
    expect(routeErrorKey({ code: 'XX000', message: 'boom' })).toBe('route.error.generic');
    expect(routeErrorKey({ details: 'route.error.baska' })).toBe('route.error.generic');
    expect(routeErrorKey(null)).toBe('route.error.generic');
  });

  it('PointsApiError olduğu gibi geçer', () => {
    expect(routeErrorKey(new PointsApiError('errors.network'))).toBe('errors.network');
  });
});

describe('fixture kaynağı', () => {
  beforeEach(() => {
    delete process.env.EXPO_PUBLIC_DATA_SOURCE;
    jest.useFakeTimers();
  });

  async function run<T>(p: Promise<T>): Promise<T> {
    await jest.advanceTimersByTimeAsync(600);
    return p;
  }

  it('RPC çağırmaz, 600 ms gecikmeyle döner', async () => {
    const p = calculateRoute({ start: START, end: END, profile: 'standart' });
    let done = false;
    void p.then(() => (done = true));
    await jest.advanceTimersByTimeAsync(599);
    expect(done).toBe(false);
    await jest.advanceTimersByTimeAsync(1);
    await p;
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it('hareket kısıtlı profil merdivensiz rota seçer, profil iletilir', async () => {
    const r = await run(calculateRoute({ start: START, end: END, profile: 'hareket_kisitli' }));
    expect(r.profile).toBe('hareket_kisitli');
    expect(r.written_steps.some((s) => s.is_steps)).toBe(false);
  });

  it('standart + adlı uçlar merdivenli rota, adlar işlenir', async () => {
    const r = await run(
      calculateRoute({
        start: { ...START, name: 'Kapı' },
        end: { ...END, name: 'Bina' },
        profile: 'standart',
      }),
    );
    expect(r.written_steps.some((s) => s.is_steps)).toBe(true);
    expect(r.written_steps[0].instruction_params.start_label).toBe('Kapı');
  });

  it('standart + adsız uçlar kısa adsız rota', async () => {
    const r = await run(
      calculateRoute({ start: { lat: 40.9944, lng: 39.7743 }, end: END, profile: 'standart' }),
    );
    expect(r.written_steps.some((s) => s.is_steps)).toBe(false);
    expect(r.written_steps[0].instruction_params.start_label).toBeNull();
  });

  it('aynı nokta -> already_at_destination', async () => {
    const r = await run(calculateRoute({ start: END, end: END, profile: 'standart' }));
    expect(r.already_at_destination).toBe(true);
  });

  it('bina rotası: bilinmeyen kod building_not_found', async () => {
    const p = calculateRouteBetweenBuildings({
      startCode: 'YOK',
      endCode: 'YOK2',
      profile: 'standart',
    });
    const assertion = expect(p).rejects.toMatchObject({
      i18nKey: 'route.error.building_not_found',
    });
    await jest.advanceTimersByTimeAsync(600);
    await assertion;
  });

  it('en yakın başlangıçlı fixture seçilir; start istenen nokta olur, uzaksa polyline başa eklenir', async () => {
    const rek = { lat: 40.99776, lng: 39.77068 };
    const near = await run(calculateRoute({ start: rek, end: END, profile: 'hareket_kisitli' }));
    expect(near.start.latitude).toBe(rek.lat);
    expect(near.polyline[0]).toEqual({ latitude: 40.99776, longitude: 39.77068 });
    expect(near.polyline).toHaveLength(near.summary.polyline_points_count);
    const far = { lat: rek.lat + 0.0005, lng: rek.lng };
    const r = await run(calculateRoute({ start: far, end: END, profile: 'hareket_kisitli' }));
    expect(r.polyline[0]).toEqual({ latitude: far.lat, longitude: far.lng });
    expect(r.polyline).toHaveLength(near.polyline.length + 1);
    expect(r.polyline).toHaveLength(r.summary.polyline_points_count);
  });

  it('bina rotası: başka binadan odak binaya anlamlı rota', async () => {
    const other = places.buildings.find((b) => !places.destinationBuildingIds.includes(b.id));
    const focus = places.buildings.find((b) => places.destinationBuildingIds.includes(b.id));
    const r = await run(
      calculateRouteBetweenBuildings({
        startCode: other?.code as string,
        endCode: focus?.code as string,
        profile: 'hareket_kisitli',
      }),
    );
    expect(r.already_at_destination).toBe(false);
    expect(r.summary.total_distance_m).toBeGreaterThan(100);
    expect(r.written_steps.some((s) => s.is_steps)).toBe(false);
    expect(r.written_steps[0].instruction_params.start_label).toBe(other?.name);
  });

  it('bina rotası: bina adları işlenir', async () => {
    const b = places.buildings[0];
    const r = await run(
      calculateRouteBetweenBuildings({ startCode: b.code, endCode: b.code, profile: 'standart' }),
    );
    expect(r.already_at_destination).toBe(true);
    expect(r.written_steps[0].instruction_params.destination).toBe(b.name);
  });
});

describe('fixture: kampüs dışı ve rota yok', () => {
  beforeEach(() => {
    delete process.env.EXPO_PUBLIC_DATA_SOURCE;
  });
  const inside = { lat: 40.9978, lng: 39.7707, name: 'A' };
  const end = { lat: 40.993042, lng: 39.775542, name: 'B' };

  it('kampüs sınır kutusu dışındaki başlangıç ya da hedef out_of_campus', async () => {
    await expect(
      calculateRoute({
        start: { lat: 41.5, lng: 39.77, name: 'X' },
        end,
        profile: 'hareket_kisitli',
      }),
    ).rejects.toMatchObject({ i18nKey: 'route.error.out_of_campus' });
    await expect(
      calculateRoute({ start: inside, end: { ...end, lng: 40.5 }, profile: 'standart' }),
    ).rejects.toMatchObject({ i18nKey: 'route.error.out_of_campus' });
  });

  it('route-errors.json noktası: yalnızca listelenen profilde no_route', async () => {
    const n = routeErrors.noRoute[0];
    const point = { lat: n.lat, lng: n.lng, name: 'Acil' };
    await expect(
      calculateRoute({ start: point, end, profile: 'hareket_kisitli' }),
    ).rejects.toMatchObject({ i18nKey: 'route.error.no_route' });
    await expect(
      calculateRoute({ start: inside, end: point, profile: 'hareket_kisitli' }),
    ).rejects.toMatchObject({ i18nKey: 'route.error.no_route' });
    await expect(calculateRoute({ start: point, end, profile: 'standart' })).resolves.toBeTruthy();
  });
});
