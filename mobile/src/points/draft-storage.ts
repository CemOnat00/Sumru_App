import AsyncStorage from '@react-native-async-storage/async-storage';

import type { MapCoordinate } from '@/components/map/types';
import type { AccessibilityPointType, DraftPhoto } from '@/points/types';

// Taslak kullanıcıya bağlıdır: başka bir hesap bu cihazda başkasının taslağını görmez.
export const ADD_POINT_DRAFT_KEY_PREFIX = 'sumru.addPoint.draft.v1';
// Kullanıcıya bağlı olmayan eski anahtar (yayınlanmadı); açılışta silinir.
const LEGACY_DRAFT_KEY = ADD_POINT_DRAFT_KEY_PREFIX;

export function addPointDraftKey(userId: string): string {
  return `${ADD_POINT_DRAFT_KEY_PREFIX}.${userId}`;
}

export interface AddPointDraft {
  coordinate: MapCoordinate;
  type: AccessibilityPointType | null;
  description: string;
  photos: DraftPhoto[];
  // Nokta sunucuda oluştuysa (fotoğraf yarıda kaldı) kimliği; "Tekrar dene" noktayı yeniden oluşturmaz.
  pointId: string | null;
}

export async function saveAddPointDraft(userId: string, draft: AddPointDraft): Promise<void> {
  try {
    await AsyncStorage.setItem(addPointDraftKey(userId), JSON.stringify(draft));
  } catch {
    // Depolama hatası kullanıcıyı engellemez.
  }
}

export async function loadAddPointDraft(userId: string): Promise<AddPointDraft | null> {
  try {
    await AsyncStorage.removeItem(LEGACY_DRAFT_KEY);
    const raw = await AsyncStorage.getItem(addPointDraftKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AddPointDraft>;
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      !parsed.coordinate ||
      typeof parsed.coordinate.latitude !== 'number' ||
      typeof parsed.coordinate.longitude !== 'number'
    ) {
      return null;
    }
    return {
      coordinate: parsed.coordinate,
      type: parsed.type ?? null,
      description: typeof parsed.description === 'string' ? parsed.description : '',
      photos: Array.isArray(parsed.photos) ? parsed.photos : [],
      pointId: typeof parsed.pointId === 'string' ? parsed.pointId : null,
    };
  } catch {
    return null;
  }
}

export async function clearAddPointDraft(userId: string): Promise<void> {
  try {
    await AsyncStorage.removeItem(addPointDraftKey(userId));
  } catch {
    // Depolama hatası kullanıcıyı engellemez.
  }
}

// Taslağın fotoğraflarından yerel dosyası artık olmayanları ayırır (yüklenmiş olanlar dosya istemez).
export async function splitAvailablePhotos(
  photos: readonly DraftPhoto[],
  exists: (uri: string) => Promise<boolean>,
): Promise<{ kept: DraftPhoto[]; dropped: number }> {
  const kept: DraftPhoto[] = [];
  let dropped = 0;
  for (const photo of photos) {
    if (photo.status === 'uploaded' || (await exists(photo.uri))) {
      kept.push(photo);
    } else {
      dropped += 1;
    }
  }
  return { kept, dropped };
}
