import AsyncStorage from '@react-native-async-storage/async-storage';
import { ImageManipulator } from 'expo-image-manipulator';

import { PHOTO_MAX_BYTES, PHOTO_MAX_LONG_EDGE_PX } from '@/config/add-point';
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
  ADD_POINT_DRAFT_KEY_PREFIX,
  clearAddPointDraft,
  loadAddPointDraft,
  saveAddPointDraft,
  splitAvailablePhotos,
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
  ERROR_KEY_PHOTO_TOO_LARGE,
  ERROR_KEY_PHOTO_UNREADABLE,
  isLocalPhotoError,
  isNearbyDuplicateError,
  isNetworkError,
  isPartialSubmitError,
  PartialSubmitError,
  pointsErrorKey,
  ERROR_KEY_SUBMIT_FAILED,
  toCreateApiError,
} from '@/points/errors';
import { prepareImageForUpload } from '@/points/photo-processing';

jest.mock('@/lib/supabase', () => ({ getSupabase: jest.fn() }));
const mockGetSupabase = jest.mocked(getSupabase);

const savedDataSource = process.env.EXPO_PUBLIC_DATA_SOURCE;

beforeEach(() => {
  process.env.EXPO_PUBLIC_DATA_SOURCE = 'live';
  clearLocalCreatedPoints();
  mockGetSupabase.mockReset();
});

afterEach(() => {
  if (savedDataSource === undefined) delete process.env.EXPO_PUBLIC_DATA_SOURCE;
  else process.env.EXPO_PUBLIC_DATA_SOURCE = savedDataSource;
});

describe('T-56 hata kodu eşlemesi (api_contract.md §5)', () => {
  it.each([
    [{ code: '23505', details: 'point.error.nearby_duplicate' }, ERROR_KEY_NEARBY_DUPLICATE],
    [{ code: 'P0001', message: 'point.error.daily_limit_exceeded' }, ERROR_KEY_DAILY_LIMIT],
    [{ code: '23514', details: 'point.error.outside_campus' }, ERROR_KEY_OUTSIDE_CAMPUS],
    [
      { code: '23514', message: 'Nokta konumu seçilen kampüs sınırının dışında' },
      ERROR_KEY_OUTSIDE_CAMPUS,
    ],
    [
      { code: '23514', message: 'NOKTA KONUMU SEÇİLEN KAMPÜS SINIRININ DIŞINDA' },
      ERROR_KEY_OUTSIDE_CAMPUS,
    ],
    [{ code: '23514', message: 'başka bir kısıt ihlali' }, 'errors.invalidValue'],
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

  it('nokta akışında nearby_duplicate dışındaki 23505 oy mesajına düşmez; oy akışı korunur', () => {
    expect(pointsErrorKey({ code: '23505', message: 'x' }, 'create')).toBe(ERROR_KEY_SUBMIT_FAILED);
    expect(toCreateApiError({ code: '23505', message: 'x' }).i18nKey).toBe(ERROR_KEY_SUBMIT_FAILED);
    expect(
      toCreateApiError({ code: '23505', details: 'point.error.nearby_duplicate' }).i18nKey,
    ).toBe(ERROR_KEY_NEARBY_DUPLICATE);
    expect(pointsErrorKey({ code: '23505', message: 'x' })).toBe('errors.alreadyVoted');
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

      expect(result.point?.id).toBe('point-99');
      expect(result.pointId).toBe('point-99');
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
    const { point: created } = await submitPointWithPhotos({
      userId: 'mock-user',
      input: { type: 'ramp', lat: 40.995, lng: 39.771, description: 'Yeni test rampası' },
      photos: [{ id: 'p1', uri: 'file:///a.jpg', mimeType: 'image/jpeg', status: 'ready' }],
    });

    const point = created as NonNullable<typeof created>;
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
  const draft = {
    coordinate: { latitude: 40.995, longitude: 39.771 },
    type: 'accessible_wc' as const,
    description: 'Zemin kat engelli WC',
    photos: [{ id: 'p1', uri: 'file:///wc.jpg', mimeType: 'image/jpeg', status: 'ready' as const }],
    pointId: null,
  };

  it('taslağı kullanıcıya bağlı anahtarla kaydeder, okur, temizler ve bozuk JSON karşısında çökmez', async () => {
    expect(await loadAddPointDraft('user-a')).toBeNull();

    await saveAddPointDraft('user-a', draft);
    expect(await AsyncStorage.getItem(`${ADD_POINT_DRAFT_KEY_PREFIX}.user-a`)).not.toBeNull();
    expect(await loadAddPointDraft('user-a')).toEqual(draft);

    await clearAddPointDraft('user-a');
    expect(await loadAddPointDraft('user-a')).toBeNull();

    await AsyncStorage.setItem(`${ADD_POINT_DRAFT_KEY_PREFIX}.user-a`, '{bozuk-json');
    expect(await loadAddPointDraft('user-a')).toBeNull();
  });

  it('başka kullanıcının taslağı görünmez ve silinmez', async () => {
    await saveAddPointDraft('user-a', draft);

    expect(await loadAddPointDraft('user-b')).toBeNull();
    await clearAddPointDraft('user-b');
    expect(await loadAddPointDraft('user-a')).toEqual(draft);
  });

  it('pointId taslakta saklanır; eski kullanıcısız anahtar açılışta silinir', async () => {
    await saveAddPointDraft('user-a', { ...draft, pointId: 'point-7' });
    await AsyncStorage.setItem(ADD_POINT_DRAFT_KEY_PREFIX, JSON.stringify(draft));

    expect((await loadAddPointDraft('user-a'))?.pointId).toBe('point-7');
    expect(await AsyncStorage.getItem(ADD_POINT_DRAFT_KEY_PREFIX)).toBeNull();
  });

  it('cihazda artık olmayan fotoğrafları ayırır; yüklenmiş olanlar dosya istemez', async () => {
    const photos = [
      { id: 'a', uri: 'file:///var.jpg', mimeType: 'image/jpeg', status: 'ready' as const },
      { id: 'b', uri: 'file:///yok.jpg', mimeType: 'image/jpeg', status: 'ready' as const },
      { id: 'c', uri: 'file:///yok2.jpg', mimeType: 'image/jpeg', status: 'uploaded' as const },
    ];

    const result = await splitAvailablePhotos(photos, async (uri) => uri === 'file:///var.jpg');

    expect(result.kept.map((p) => p.id)).toEqual(['a', 'c']);
    expect(result.dropped).toBe(1);
  });
});

describe('kısmi hata, yeniden deneme ve fotoğraf doğrulaması (live mod)', () => {
  const originalFetch = globalThis.fetch;
  const createdRow = {
    id: 'point-1',
    campus_id: 'campus-1',
    type: 'ramp',
    lat: 40.995,
    lng: 39.771,
    description: 'Rampa',
    status: 'pending',
    slope_pct: null,
    width_cm: null,
    created_at: '2026-12-17T10:00:00Z',
    updated_at: '2026-12-17T10:00:00Z',
  };
  const input = { type: 'ramp' as const, lat: 40.995, lng: 39.771, description: 'Rampa' };
  const photo = (id: string, mimeType = 'image/jpeg') => ({
    id,
    uri: `file:///${id}.jpg`,
    mimeType,
    status: 'ready' as const,
  });

  // attachResults: her attach_point_photo çağrısı için sıradaki sonuç.
  function mockBackend(attachResults: ({ data: unknown; error: unknown } | 'ok')[]) {
    const upload = jest.fn().mockResolvedValue({ error: null });
    const from = jest.fn().mockReturnValue({ upload });
    let attachCall = 0;
    const rpc = jest.fn((name: string) => ({
      single: jest.fn(async () => {
        if (name === 'create_accessibility_point') return { data: createdRow, error: null };
        const next = attachResults[attachCall++] ?? 'ok';
        return next === 'ok'
          ? {
              data: {
                id: `ph-${attachCall}`,
                point_id: 'point-1',
                storage_path: 'x',
                created_at: '',
              },
              error: null,
            }
          : next;
      }),
    }));
    mockGetSupabase.mockReturnValue({ rpc, storage: { from } } as never);
    return { rpc, upload };
  }
  const createCalls = (rpc: jest.Mock) =>
    rpc.mock.calls.filter(([name]) => name === 'create_accessibility_point').length;

  beforeEach(() => {
    globalThis.fetch = jest.fn(async () => ({
      arrayBuffer: async () => new ArrayBuffer(8),
    })) as never;
  });
  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('attach başarısız olunca PartialSubmitError pointId ve yüklenen fotoğrafları taşır; yeniden denemede nokta tekrar oluşturulmaz', async () => {
    const { rpc } = mockBackend([
      'ok',
      { data: null, error: { message: 'Network request failed' } },
    ]);
    const photos = [photo('p1'), photo('p2'), photo('p3')];

    const failure = await submitPointWithPhotos({ userId: 'u1', input, photos }).catch(
      (e: unknown) => e,
    );

    expect(isPartialSubmitError(failure)).toBe(true);
    const partial = failure as PartialSubmitError;
    expect(partial.pointId).toBe('point-1');
    expect(partial.uploadedPhotoIds).toEqual(['p1']);
    expect(isNetworkError(partial)).toBe(true);
    expect(createCalls(rpc)).toBe(1);

    // Ekran durumu: p1 yüklendi, kalanlar yeniden denenecek.
    const retryPhotos = [{ ...photos[0], status: 'uploaded' as const }, photos[1], photos[2]];
    const statuses: string[] = [];
    const result = await submitPointWithPhotos({
      userId: 'u1',
      input,
      photos: retryPhotos,
      existingPointId: partial.pointId,
      onPhotoStatus: (id, status) => statuses.push(`${id}:${status}`),
    });

    expect(createCalls(rpc)).toBe(1); // ikinci kez oluşturulmadı
    expect(result.point).toBeNull();
    expect(result.pointId).toBe('point-1');
    expect(result.attachedPhotos).toHaveLength(2);
    expect(statuses).toEqual(['p2:uploading', 'p2:uploaded', 'p3:uploading', 'p3:uploaded']);
  });

  it('attach photo.error.max_photos_reached verirse tipli hata ve pointId döner', async () => {
    mockBackend([
      { data: null, error: { code: '23514', details: 'photo.error.max_photos_reached' } },
    ]);

    const failure = await submitPointWithPhotos({
      userId: 'u1',
      input,
      photos: [photo('p1')],
    }).catch((e: unknown) => e);

    expect(failure).toBeInstanceOf(PartialSubmitError);
    expect(failure).toMatchObject({ pointId: 'point-1', i18nKey: ERROR_KEY_MAX_PHOTOS });
  });

  it('5 MB üstü fotoğraf, nokta oluşturulmadan reddedilir', async () => {
    const { rpc } = mockBackend([]);
    globalThis.fetch = jest.fn(async () => ({
      arrayBuffer: async () => new ArrayBuffer(PHOTO_MAX_BYTES + 1),
    })) as never;

    await expect(
      submitPointWithPhotos({ userId: 'u1', input, photos: [photo('p1')] }),
    ).rejects.toMatchObject({ i18nKey: ERROR_KEY_PHOTO_TOO_LARGE });
    expect(createCalls(rpc)).toBe(0);
  });

  it.each(['image/gif', 'image/heic', 'application/pdf'])(
    'izinsiz MIME türü (%s) nokta oluşturulmadan reddedilir',
    async (mime) => {
      const { rpc } = mockBackend([]);

      await expect(
        submitPointWithPhotos({ userId: 'u1', input, photos: [photo('p1', mime)] }),
      ).rejects.toMatchObject({ i18nKey: ERROR_KEY_INVALID_PHOTO });
      expect(createCalls(rpc)).toBe(0);
    },
  );

  it('yerel dosya okuma hatası ağ hatasından ayrılır', async () => {
    const { rpc } = mockBackend([]);
    globalThis.fetch = jest.fn(async () => {
      throw new TypeError('Network request failed');
    }) as never;

    const failure = await submitPointWithPhotos({
      userId: 'u1',
      input,
      photos: [photo('p1')],
    }).catch((e: unknown) => e);

    expect(isLocalPhotoError(failure)).toBe(true);
    expect(isNetworkError(failure)).toBe(false);
    expect(createCalls(rpc)).toBe(0);
  });

  it('günlük sınır (P0001) ve yetkisiz (42501) hataları doğru anahtara eşlenir', async () => {
    mockGetSupabase.mockReturnValue({
      rpc: jest.fn(() => ({
        single: jest.fn().mockResolvedValue({
          data: null,
          error: { code: 'P0001', message: 'point.error.daily_limit_exceeded' },
        }),
      })),
    } as never);
    await expect(createAccessibilityPoint(input)).rejects.toMatchObject({
      i18nKey: ERROR_KEY_DAILY_LIMIT,
    });

    mockGetSupabase.mockReturnValue({
      rpc: jest.fn(() => ({
        single: jest.fn().mockResolvedValue({
          data: null,
          error: { code: '42501', details: 'point.error.auth_required' },
        }),
      })),
    } as never);
    await expect(createAccessibilityPoint(input)).rejects.toMatchObject({
      i18nKey: 'errors.unauthorized',
    });
  });
});

describe('fotoğraf küçültme (prepareImageForUpload)', () => {
  it('uzun kenarı 1600 pikselin üstündeyse indirir ve JPEG 0.8 kaydeder', async () => {
    const result = await prepareImageForUpload('file:///big.jpg');

    expect(Math.max(result.width, result.height)).toBe(PHOTO_MAX_LONG_EDGE_PX);
    expect(result.mimeType).toBe('image/jpeg');
    const ctx = jest.mocked(ImageManipulator.manipulate).mock.results.at(-1)?.value;
    expect(ctx.resize).toHaveBeenCalledWith({ width: PHOTO_MAX_LONG_EDGE_PX });
  });

  it('dosya okunamazsa photoUnreadable hatası verir', async () => {
    jest.mocked(ImageManipulator.manipulate).mockImplementationOnce(() => {
      throw new Error('yok');
    });

    await expect(prepareImageForUpload('file:///yok.jpg')).rejects.toMatchObject({
      i18nKey: ERROR_KEY_PHOTO_UNREADABLE,
    });
  });
});
