import { fetchPointDetail, fetchPointsInBbox } from '@/points/api';
import { bboxFromKey, bboxKey, regionToBbox, roundBbox } from '@/points/bbox';
import { errorMessageKey, PointsApiError, pointsErrorKey } from '@/points/errors';
import { SAMPLE_POINT_ROWS } from '@/points/sample-points';

const mockRpc = jest.fn();
let mockClient: { rpc: jest.Mock } | null;
jest.mock('@/lib/supabase', () => ({ getSupabase: () => mockClient }));

const BBOX = { minLng: 39.76, minLat: 40.99, maxLng: 39.78, maxLat: 41.0 };

const savedDataSource = process.env.EXPO_PUBLIC_DATA_SOURCE;

beforeEach(() => {
  process.env.EXPO_PUBLIC_DATA_SOURCE = 'live';
  mockRpc.mockReset();
  mockClient = { rpc: mockRpc };
});

afterEach(() => {
  if (savedDataSource === undefined) delete process.env.EXPO_PUBLIC_DATA_SOURCE;
  else process.env.EXPO_PUBLIC_DATA_SOURCE = savedDataSource;
});

describe('fetchPointsInBbox', () => {
  it('points_in_bbox RPC adını ve sözleşme parametrelerini kullanır', async () => {
    mockRpc.mockResolvedValue({ data: [...SAMPLE_POINT_ROWS], error: null });

    const rows = await fetchPointsInBbox(BBOX);

    expect(mockRpc).toHaveBeenCalledWith('points_in_bbox', {
      min_lng: 39.76,
      min_lat: 40.99,
      max_lng: 39.78,
      max_lat: 41.0,
      point_types: null,
    });
    expect(rows).toEqual(SAMPLE_POINT_ROWS);
  });

  it('tür filtresini point_types olarak iletir', async () => {
    mockRpc.mockResolvedValue({ data: [], error: null });

    await fetchPointsInBbox(BBOX, ['ramp', 'elevator']);

    expect(mockRpc.mock.calls[0][1].point_types).toEqual(['ramp', 'elevator']);
  });

  it('data null ise boş dizi döner', async () => {
    mockRpc.mockResolvedValue({ data: null, error: null });

    expect(await fetchPointsInBbox(BBOX)).toEqual([]);
  });

  it('Postgres hata kodunu i18n anahtarına çevirir', async () => {
    mockRpc.mockResolvedValue({ data: null, error: { code: '42501', message: 'denied' } });

    await expect(fetchPointsInBbox(BBOX)).rejects.toMatchObject({ i18nKey: 'errors.unauthorized' });
  });

  it('ağ hatasını (kodsuz, fetch iletisi) ve fırlatılan hatayı errors.network yapar', async () => {
    mockRpc.mockResolvedValueOnce({
      data: null,
      error: { code: '', message: 'TypeError: Network request failed' },
    });
    await expect(fetchPointsInBbox(BBOX)).rejects.toMatchObject({ i18nKey: 'errors.network' });

    mockRpc.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await expect(fetchPointsInBbox(BBOX)).rejects.toMatchObject({ i18nKey: 'errors.network' });
  });

  it('bilinmeyen hatayı errors.unknown yapar', async () => {
    mockRpc.mockResolvedValue({ data: null, error: { code: 'XX000', message: 'boom' } });

    await expect(fetchPointsInBbox(BBOX)).rejects.toMatchObject({ i18nKey: 'errors.unknown' });
  });

  it('istemci yoksa (ortam değişkeni eksik) errors.notConfigured fırlatır', async () => {
    mockClient = null;

    const err = await fetchPointsInBbox(BBOX).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(PointsApiError);
    expect((err as PointsApiError).i18nKey).toBe('errors.notConfigured');
  });
});

describe('fetchPointDetail', () => {
  const maybeSingle = jest.fn();
  beforeEach(() => {
    maybeSingle.mockReset();
    mockRpc.mockReturnValue({ maybeSingle });
  });

  it('get_point_detail RPC adını ve p_point_id parametresini kullanır', async () => {
    const detail = { id: 'abc', photos: [], approve_count: 1, reject_count: 0 };
    maybeSingle.mockResolvedValue({ data: detail, error: null });

    expect(await fetchPointDetail('abc')).toEqual(detail);
    expect(mockRpc).toHaveBeenCalledWith('get_point_detail', { p_point_id: 'abc' });
  });

  it('kayıt yoksa null döner', async () => {
    maybeSingle.mockResolvedValue({ data: null, error: null });

    expect(await fetchPointDetail('abc')).toBeNull();
  });

  it('hatayı eşler', async () => {
    maybeSingle.mockResolvedValue({ data: null, error: { code: '42501', message: 'x' } });

    await expect(fetchPointDetail('abc')).rejects.toMatchObject({ i18nKey: 'errors.unauthorized' });
  });
});

describe('pointsErrorKey (sözleşme §5)', () => {
  it.each([
    ['42501', 'errors.unauthorized'],
    ['23514', 'errors.invalidValue'],
    ['23505', 'errors.alreadyVoted'],
    ['99999', 'errors.unknown'],
  ])('%s -> %s', (code, key) => {
    expect(pointsErrorKey({ code, message: 'x' })).toBe(key);
  });

  it.each(['TypeError: Network request failed', 'TypeError: Failed to fetch', 'Request timed out'])(
    'ağ deseni: "%s" -> errors.network',
    (message) => {
      expect(pointsErrorKey({ code: '', message })).toBe('errors.network');
      expect(pointsErrorKey(new TypeError(message))).toBe('errors.network');
    },
  );

  it.each(['network', 'fetch', 'offline', 'internet', 'syntax error near fetch_row', 'timeout'])(
    'sıkı desen: "%s" tek başına ağ hatası sayılmaz',
    (message) => {
      expect(pointsErrorKey({ message })).toBe('errors.unknown');
    },
  );

  it('kodu olan hata ileti ağ gibi görünse de ağ sayılmaz', () => {
    expect(pointsErrorKey({ code: 'XX000', message: 'Network request failed' })).toBe(
      'errors.unknown',
    );
  });

  it('boş/garip değerlerde errors.unknown', () => {
    expect(pointsErrorKey(null)).toBe('errors.unknown');
    expect(pointsErrorKey({ message: 'ilgisiz' })).toBe('errors.unknown');
    expect(errorMessageKey(new Error('x'))).toBe('errors.unknown');
  });

  it('eşlemedeki her anahtar tr.json içinde var', () => {
    const tr = require('@/i18n/locales/tr.json');
    for (const k of [
      'errors.unauthorized',
      'errors.invalidValue',
      'errors.alreadyVoted',
      'errors.network',
      'errors.unknown',
      'errors.notConfigured',
    ]) {
      const [a, b] = k.split('.');
      expect(typeof tr[a][b]).toBe('string');
    }
  });
});

describe('bbox', () => {
  it('bölgeyi bbox yapar ve dışa doğru yuvarlar (görünen alan kapsanır)', () => {
    const b = regionToBbox({
      latitude: 10,
      longitude: 20,
      latitudeDelta: 0.0021,
      longitudeDelta: 0.004,
    });
    expect(b).toEqual({ minLng: 19.998, minLat: 9.99895, maxLng: 20.002, maxLat: 10.00105 });
    const r = roundBbox(b);
    expect(r).toEqual({ minLng: 19.998, minLat: 9.998, maxLng: 20.002, maxLat: 10.002 });
    expect(r.minLat).toBeLessThanOrEqual(b.minLat);
    expect(r.maxLat).toBeGreaterThanOrEqual(b.maxLat);
  });

  it('anahtar gidiş dönüş korunur; küçük kaydırma aynı anahtarı verir', () => {
    const base = { latitude: 10.0003, longitude: 20, latitudeDelta: 0.01, longitudeDelta: 0.01 };
    const key = bboxKey(roundBbox(regionToBbox(base)));
    expect(bboxFromKey(key)).toEqual(roundBbox(regionToBbox(base)));
    const nudged = bboxKey(roundBbox(regionToBbox({ ...base, latitude: 10.0004 })));
    expect(nudged).toBe(key);
  });
});
