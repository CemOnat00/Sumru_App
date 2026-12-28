import { RouteApiError } from '@/route/errors';
import { fetchPlaces } from '@/route/places';

let mockClient: { from: jest.Mock } | null;
jest.mock('@/lib/supabase', () => ({ getSupabase: () => mockClient }));

interface Call {
  table: string;
  select?: string;
  eq?: [string, string];
}

let calls: Call[];
let results: Record<string, { data: unknown; error: unknown }>;

beforeEach(() => {
  process.env.EXPO_PUBLIC_DATA_SOURCE = 'live';
  calls = [];
  results = {
    buildings: {
      data: [
        { id: 'b1', code: 'A', name: 'Alfa', lat: 1, lng: 2, campuses: { slug: 'ktu-kanuni' } },
      ],
      error: null,
    },
    building_entrances: {
      data: [
        {
          id: 'e1',
          building_id: 'b1',
          label: 'Giriş',
          is_main: true,
          is_accessible: true,
          description: null,
          lat: 1,
          lng: 2,
          buildings: { campuses: { slug: 'ktu-kanuni' } },
        },
      ],
      error: null,
    },
    pois: {
      data: [
        {
          id: 'p1',
          building_id: 'b1',
          default_entrance_id: null,
          name: 'Amfi',
          category: 'academic',
          lat: 1,
          lng: 2,
          campuses: { slug: 'ktu-kanuni' },
        },
      ],
      error: null,
    },
  };
  mockClient = {
    from: jest.fn((table: string) => {
      const call: Call = { table };
      calls.push(call);
      const builder = {
        select: (s: string) => {
          call.select = s;
          return builder;
        },
        eq: (col: string, val: string) => {
          call.eq = [col, val];
          return Promise.resolve(results[table]);
        },
      };
      return builder;
    }),
  };
});

afterEach(() => {
  delete process.env.EXPO_PUBLIC_DATA_SOURCE;
});

describe('fetchPlaces (canlı)', () => {
  it('üç tabloyu kampüs slug süzgeciyle okur', async () => {
    await fetchPlaces();
    const by = Object.fromEntries(calls.map((c) => [c.table, c]));
    expect(Object.keys(by).sort()).toEqual(['building_entrances', 'buildings', 'pois']);
    expect(by.buildings.select).toBe('id,code,name,lat,lng,campuses!inner(slug)');
    expect(by.buildings.eq).toEqual(['campuses.slug', 'ktu-kanuni']);
    expect(by.building_entrances.select).toContain('buildings!inner(campuses!inner(slug))');
    expect(by.building_entrances.eq).toEqual(['buildings.campuses.slug', 'ktu-kanuni']);
    expect(by.pois.select).toContain('default_entrance_id');
    expect(by.pois.eq).toEqual(['campuses.slug', 'ktu-kanuni']);
  });

  it('gömülü süzgeç alanlarını (campuses, buildings) atar', async () => {
    const data = await fetchPlaces();
    expect(data.buildings[0]).toEqual({ id: 'b1', code: 'A', name: 'Alfa', lat: 1, lng: 2 });
    expect(data.entrances[0]).not.toHaveProperty('buildings');
    expect(data.entrances[0].building_id).toBe('b1');
    expect(data.pois[0]).not.toHaveProperty('campuses');
    expect(data.destinationBuildingIds).toBeUndefined();
  });

  it('hata durumunda RouteApiError verir', async () => {
    results.pois = { data: null, error: { code: '42501', message: 'denied' } };
    await expect(fetchPlaces()).rejects.toBeInstanceOf(RouteApiError);
    results.pois = { data: null, error: { code: '', message: 'Network request failed' } };
    await expect(fetchPlaces()).rejects.toMatchObject({ i18nKey: 'errors.network' });
  });

  it('istemci yoksa notConfigured', async () => {
    mockClient = null;
    await expect(fetchPlaces()).rejects.toMatchObject({ i18nKey: 'route.error.notConfigured' });
  });
});
