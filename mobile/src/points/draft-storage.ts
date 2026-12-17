import AsyncStorage from '@react-native-async-storage/async-storage';

import type { MapCoordinate } from '@/components/map/types';
import type { AccessibilityPointType, DraftPhoto } from '@/points/types';

export const ADD_POINT_DRAFT_KEY = 'sumru.addPoint.draft.v1';

export interface AddPointDraft {
  coordinate: MapCoordinate;
  type: AccessibilityPointType | null;
  description: string;
  photos: DraftPhoto[];
}

export async function saveAddPointDraft(draft: AddPointDraft): Promise<void> {
  try {
    await AsyncStorage.setItem(ADD_POINT_DRAFT_KEY, JSON.stringify(draft));
  } catch {
    // Depolama hatası kullanıcıyı engellemez.
  }
}

export async function loadAddPointDraft(): Promise<AddPointDraft | null> {
  try {
    const raw = await AsyncStorage.getItem(ADD_POINT_DRAFT_KEY);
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
    };
  } catch {
    return null;
  }
}

export async function clearAddPointDraft(): Promise<void> {
  try {
    await AsyncStorage.removeItem(ADD_POINT_DRAFT_KEY);
  } catch {
    // Depolama hatası kullanıcıyı engellemez.
  }
}
