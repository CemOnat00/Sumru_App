import { buildPhotoUrl, resolvePhotoSource } from '@/points/photos';

const client = (url: string | (() => never)) => ({
  storage: {
    from: jest.fn((bucket: string) => ({
      getPublicUrl: (path: string) => {
        if (typeof url === 'function') return url();
        return { data: { publicUrl: `${url}/${bucket}/${path}` } };
      },
    })),
  },
});

describe('buildPhotoUrl', () => {
  it('point-photos kovasından genel URL üretir', () => {
    const c = client('https://x.test/storage');
    expect(buildPhotoUrl(c, 'u/p/1.jpg')).toBe('https://x.test/storage/point-photos/u/p/1.jpg');
    expect(c.storage.from).toHaveBeenCalledWith('point-photos');
  });
  it('istemci null, yol boş, URL boş veya üretim hata verirse null', () => {
    expect(buildPhotoUrl(null, 'a.jpg')).toBeNull();
    expect(buildPhotoUrl(client('x'), '')).toBeNull();
    expect(
      buildPhotoUrl(
        { storage: { from: () => ({ getPublicUrl: () => ({ data: { publicUrl: '' } }) }) } },
        'a',
      ),
    ).toBeNull();
    expect(
      buildPhotoUrl(
        client(() => {
          throw new Error('x');
        }),
        'a',
      ),
    ).toBeNull();
  });
});

describe('resolvePhotoSource', () => {
  const prev = process.env.EXPO_PUBLIC_DATA_SOURCE;
  afterEach(() => {
    process.env.EXPO_PUBLIC_DATA_SOURCE = prev;
  });
  it('fixture: fixture/ yolu yerel görsel (uri yok), diğerleri null; dış URL yok', () => {
    process.env.EXPO_PUBLIC_DATA_SOURCE = 'fixture';
    const src = resolvePhotoSource('fixture/photo-1.png');
    expect(src).not.toBeNull();
    expect(src).not.toHaveProperty('uri');
    expect(resolvePhotoSource('u/p/1.jpg')).toBeNull();
  });
  it('canlı: Supabase ortam değişkeni yoksa istemci null, çökmez, null döner', () => {
    process.env.EXPO_PUBLIC_DATA_SOURCE = 'live';
    expect(resolvePhotoSource('u/p/1.jpg')).toBeNull();
  });
});
