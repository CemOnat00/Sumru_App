import type { ImageSourcePropType } from 'react-native';

import { isFixtureSource } from '@/config/data-source';
import { getSupabase } from '@/lib/supabase';

import { FIXTURE_PHOTO } from './fixtures/photo-asset';

export const PHOTO_BUCKET = 'point-photos';
export const FIXTURE_PHOTO_PREFIX = 'fixture/';

interface StorageLike {
  storage: {
    from: (bucket: string) => { getPublicUrl: (path: string) => { data: { publicUrl: string } } };
  };
}

// Saf: api_contract.md §3 (bucket herkese açık; URL istemcide üretilir, ağ isteği yok).
// İstemci null (ortam değişkeni yok), yol boş ya da üretim hata verirse null döner.
export function buildPhotoUrl(client: StorageLike | null, storagePath: string): string | null {
  if (!client || !storagePath) return null;
  try {
    const url = client.storage.from(PHOTO_BUCKET).getPublicUrl(storagePath).data.publicUrl;
    return url || null;
  } catch {
    return null;
  }
}

// Fixture modunda yalnızca uygulama içi yerel görsel (dış URL yok); canlıda genel URL.
export function resolvePhotoSource(storagePath: string): ImageSourcePropType | null {
  if (isFixtureSource()) {
    return storagePath.startsWith(FIXTURE_PHOTO_PREFIX) ? FIXTURE_PHOTO : null;
  }
  const uri = buildPhotoUrl(getSupabase(), storagePath);
  return uri ? { uri } : null;
}
