import AsyncStorage from '@react-native-async-storage/async-storage';

import { CAMPUS_BBOX, CAMPUS_SLUG, isWithinCampusBbox } from '@/config/campus';
import { getSupabase } from '@/lib/supabase';
import { fetchPointDetail, fetchPointsInBbox } from '@/points/api';
import {
  buildPhotoStoragePath,
  checkNearbyPoints,
  clearLocalCreatedPoints,
  createAccessibilityPoint,
  resolvePhotoExtension,
  submitPointWithPhotos,
} from '@/points/create-api';
import {
  ADD_POINT_DRAFT_KEY,
  clearAddPointDraft,
  loadAddPointDraft,
  saveAddPointDraft,
} from '@/points/draft-storage';
import {
  ERROR_KEY_DAILY_LIMIT,
  ERROR_KEY_DESCRIPTION_REQUIRED,
  ERROR_KEY_DESCRIPTION_TOO_LONG,
  ERROR_KEY_INVALID_PHOTO,
  ERROR_KEY_MAX_PHOTOS,
  ERROR_KEY_NEARBY_DUPLICATE,
  ERROR_KEY_NETWORK,
  ERROR_KEY_OUTSIDE_CAMPUS,
  isNearbyDuplicateError,
  isNetworkError,
  pointsErrorKey,
} from '@/points/errors';

jest.mock('@/lib/supabase', () => ({ getSupabase: jest.fn() }));
const mockGetSupabase = jest.mocked(getSupabase);

const savedDataSource = process.env.EXPO_PUBLIC_DATA_SOURCE;

beforeEach(() => {
  process.env.EXPO_PUBLIC_DATA_SOURCE = 'live';
  clearLocalCreatedPoints();
  mockGetSupabase.mockReset();
});

afterAll(() => {
  process.env.EXPO_PUBLIC_DATA_SOURCE = savedDataSource;
});

describe('T-56 hata kodu eşlemesi (api_contract.md §5)', () => {
  it.each([
    [{ code: '23505', details: 'point.error.nearby_duplicate' }, ERROR_KEY_NEARBY_DUPLICATE],
    [{ code: 'P0001', message: 'point.error.daily_limit_exceeded' }, ERROR_KEY_DAILY_LIMIT],
    [{ code: '23514', details: 'enforce_point_within_campus' }, ERROR_KEY_OUTSIDE_CAMPUS],
    [
      { code: '23514', message: 'point.error.description_required' },
      ERROR_KEY_DESCRIPTION_REQUIRED,
    ],
    [
      { code: '23514', message: 'point.error.description_too_long' },
      ERROR_KEY_DESCRIPTION_TOO_LONG,
    ],
    [{ code: '23514', details: 'photo.error.max_photos_reached' }, ERROR_KEY_MAX_PHOTOS],
    [{ code: '23514', details: 'photo.error.invalid_extension' }, ERROR_KEY_INVALID_PHOTO],
    [{ code: '23514', details: 'photo.error.invalid_folder' }, ERROR_KEY_INVALID_PHOTO],
    [{ code: '22023', details: 'point.error.invalid_type' }, 'errors.invalidValue'],
    [{ code: '42501', details: 'point.error.auth_required' }, 'errors.unauthorized'],
    [{ message: 'Network request failed' }, ERROR_KEY_NETWORK],
  ])('%o -> %s', (err, expected) => {
    expect(pointsErrorKey(err)).toBe(expected);
  });

  it('ağ ve yakın yinelenen hata yardımcılarını doğru ayırt eder', () => {
    expect(isNetworkError({ message: 'Failed to fetch' })).toBe(true);
    expect(isNetworkError({ code: '23505', details: 'point.error.nearby_duplicate' })).toBe(false);
    expect(isNearbyDuplicateError({ code: '23505', details: 'point.error.nearby_duplicate' })).toBe(
      true,
    );
  });
});

describe('kampüs sınır kontrolü ve fotoğraf yardımcıları', () => {
  it('isWithinCampusBbox kampüs içi ve dışı koordinatları ayırır', () => {
    expect(isWithinCampusBbox(40.995, 39.771)).toBe(true);
    expect(isWithinCampusBbox(41.5, 39.771)).toBe(false);
  });

  it('izinli MIME türlerini ve depolama yolunu doğru üretir', () => {
    expect(resolvePhotoExtension('image/jpeg')).toBe('jpg');
    expect(resolvePhotoExtension('image/png')).toBe('png');
    expect(resolvePhotoExtension('image/webp')).toBe('webp');
    expect(resolvePhotoExtension('application/pdf', 'file:///doc.pdf')).toBeNull();
    expect(buildPhotoStoragePath('u1', 'p1', 0, 'jpg', 12345)).toBe('u1/p1/12345-0.jpg');
  });
});

describe('T-56 RPC istemcisi (live mod)', () => {
  it('checkNearbyPoints doğru RPC parametreleriyle çağrılır', async () => {
    const rpc = jest.fn().mockResolvedValue({ data: [], error: null });
    mockGetSupabase.mockReturnValue({ rpc } as never);

    await checkNearbyPoints({ type: 'ramp', lat: 40.995, lng: 39.771 });

    expect(rpc).toHaveBeenCalledWith('check_nearby_points', {
      p_type: 'ramp',
      p_lat: 40.995,
      p_lng: 39.771,
      p_radius_m: 15,
    });
  });

  it('createAccessibilityPoint doğru RPC parametreleriyle pending kayıt oluşturur', async () => {
    const created = {
      id: 'pt-1',
      campus_id: 'c-1',
      type: 'ramp',
      lat: 40.995,
      lng: 39.771,
      description: 'Kütüphane giriş rampası',
      status: 'pending',
      slope_pct: null,
      width_cm: null,
      created_at: '2026-12-17T10:00:00Z',
      updated_at: '2026-12-17T10:00:00Z',
    };
    const single = jest.fn().mockResolvedValue({ data: created, error: null });
    const rpc = jest.fn().mockReturnValue({ single });
    mockGetSupabase.mockReturnValue({ rpc } as never);

    const row = await createAccessibilityPoint({
      type: 'ramp',
      lat: 40.995,
      lng: 39.771,
      description: '  Kütüphane giriş rampası  ',
    });

    expect(row).toEqual(created);
    expect(rpc).toHaveBeenCalledWith('create_accessibility_point', {
      p_type: 'ramp',
      p_lat: 40.995,
      p_lng: 39.771,
      p_description: 'Kütüphane giriş rampası',
      p_slope_pct: null,
      p_width_cm: null,
      p_campus_slug: CAMPUS_SLUG,
      p_confirm_duplicate: false,
      p_duplicate_radius_m: 15,
    });
  });

  it('submitPointWithPhotos noktayı açar, point-photos bucketına yükler ve attach_point_photo çağırır', async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = jest.fn(async () => ({
      arrayBuffer: async () => new ArrayBuffer(8),
    })) as never;

    try {
      const upload = jest.fn().mockResolvedValue({ error: null });
      const from = jest.fn().mockReturnValue({ upload });
      const rpc = jest.fn((name: string) => ({
        single: jest.fn().mockResolvedValue(
          name === 'create_accessibility_point'
            ? {
                data: {
                  id: 'point-99',
                  campus_id: 'campus-1',
                  type: 'elevator',
                  lat: 40.995,
                  lng: 39.771,
                  description: 'Ana bina asansörü',
                  status: 'pending',
                  slope_pct: null,
                  width_cm: null,
                  created_at: '2026-12-17T10:00:00Z',
                  updated_at: '2026-12-17T10:00:00Z',
                },
                error: null,
              }
            : {
                data: {
                  id: 'photo-1',
                  point_id: 'point-99',
                  storage_path: 'user-1/point-99/1-0.jpg',
                  created_at: '2026-12-17T10:00:01Z',
                },
                error: null,
              },
        ),
      }));
      mockGetSupabase.mockReturnValue({ rpc, storage: { from } } as never);

      const statuses: string[] = [];
      const result = await submitPointWithPhotos({
        userId: 'user-1',
        input: {
          type: 'elevator',
          lat: 40.995,
          lng: 39.771,
          description: 'Ana bina asansörü',
        },
        photos: [{ id: 'p1', uri: 'file:///photo.jpg', mimeType: 'image/jpeg', status: 'ready' }],
        onPhotoStatus: (_id, status) => statuses.push(status),
      });

      expect(result.point.id).toBe('point-99');
      expect(result.attachedPhotos).toHaveLength(1);
      expect(from).toHaveBeenCalledWith('point-photos');
      expect(upload).toHaveBeenCalledWith(
        expect.stringMatching(/^user-1\/point-99\/\d+-0\.jpg$/),
        expect.any(ArrayBuffer),
        { contentType: 'image/jpeg', upsert: false },
      );
      expect(rpc).toHaveBeenCalledWith(
        'attach_point_photo',
        expect.objectContaining({
          p_point_id: 'point-99',
          p_storage_path: expect.stringMatching(/^user-1\/point-99\/\d+-0\.jpg$/),
        }),
      );
      expect(statuses).toEqual(['uploading', 'uploaded']);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('5 fotoğraftan fazlasını sunucuya gitmeden reddeder', async () => {
    const photos = Array.from({ length: 6 }, (_, i) => ({
      id: `p-${i}`,
      uri: `file:///p-${i}.jpg`,
      mimeType: 'image/jpeg',
      status: 'ready' as const,
    }));

    await expect(
      submitPointWithPhotos({
        userId: 'user-1',
        input: { type: 'ramp', lat: 40.995, lng: 39.771, description: 'Test' },
        photos,
      }),
    ).rejects.toMatchObject({ i18nKey: ERROR_KEY_MAX_PHOTOS });
  });
});

describe('fixture modu nokta ekleme akışı', () => {
  beforeEach(() => {
    process.env.EXPO_PUBLIC_DATA_SOURCE = 'fixture';
  });

  it('pending kayıt oluşturur, yakın yinelenen kontrolü yapar ve harita/detay sorgularında görünür', async () => {
    const { point } = await submitPointWithPhotos({
      userId: 'mock-user',
      input: { type: 'ramp', lat: 40.995, lng: 39.771, description: 'Yeni test rampası' },
      photos: [{ id: 'p1', uri: 'file:///a.jpg', mimeType: 'image/jpeg', status: 'ready' }],
    });

    expect(point.status).toBe('pending');
    const inBbox = await fetchPointsInBbox(CAMPUS_BBOX);
    expect(inBbox.some((p) => p.id === point.id && p.photo_count === 1)).toBe(true);
    const detail = await fetchPointDetail(point.id);
    expect(detail?.description).toBe('Yeni test rampası');

    // Aynı konuma confirmDuplicate=false ile ikinci kez eklenince nearbyDuplicate verir.
    await expect(
      createAccessibilityPoint({
        type: 'ramp',
        lat: 40.995,
        lng: 39.771,
        description: 'İkinci rampa',
      }),
    ).rejects.toMatchObject({ i18nKey: ERROR_KEY_NEARBY_DUPLICATE });

    // confirmDuplicate=true ile onaylanınca eklenir.
    const confirmed = await createAccessibilityPoint({
      type: 'ramp',
      lat: 40.995,
      lng: 39.771,
      description: 'İkinci rampa onaylı',
      confirmDuplicate: true,
    });
    expect(confirmed.status).toBe('pending');
  });
});

describe('çevrimdışı taslak depolama (draft-storage)', () => {
  it('taslağı kaydeder, okur, temizler ve bozuk JSON karşısında çökmez', async () => {
    expect(await loadAddPointDraft()).toBeNull();

    const draft = {
      coordinate: { latitude: 40.995, longitude: 39.771 },
      type: 'accessible_wc' as const,
      description: 'Zemin kat engelli WC',
      photos: [
        { id: 'p1', uri: 'file:///wc.jpg', mimeType: 'image/jpeg', status: 'ready' as const },
      ],
    };
    await saveAddPointDraft(draft);
    expect(await loadAddPointDraft()).toEqual(draft);

    await clearAddPointDraft();
    expect(await loadAddPointDraft()).toBeNull();

    await AsyncStorage.setItem(ADD_POINT_DRAFT_KEY, '{bozuk-json');
    expect(await loadAddPointDraft()).toBeNull();
  });
});
