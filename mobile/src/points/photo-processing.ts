import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

import { PHOTO_JPEG_QUALITY, PHOTO_MAX_LONG_EDGE_PX } from '@/config/add-point';

import { ERROR_KEY_PHOTO_UNREADABLE, PointsApiError } from './errors';

export interface ProcessedPhoto {
  uri: string;
  width: number;
  height: number;
  mimeType: 'image/jpeg';
}

// Seçilen fotoğrafı yüklemeden önce küçültür: uzun kenar en fazla PHOTO_MAX_LONG_EDGE_PX, JPEG.
// Yerel dosya okunamazsa (ağ hatası değildir) "fotoğraf okunamadı" hatası fırlatır.
export async function prepareImageForUpload(uri: string): Promise<ProcessedPhoto> {
  try {
    const loaded = await ImageManipulator.manipulate(uri).renderAsync();
    const longEdge = Math.max(loaded.width, loaded.height);
    const resized =
      longEdge > PHOTO_MAX_LONG_EDGE_PX
        ? await ImageManipulator.manipulate(loaded)
            .resize(
              loaded.width >= loaded.height
                ? { width: PHOTO_MAX_LONG_EDGE_PX }
                : { height: PHOTO_MAX_LONG_EDGE_PX },
            )
            .renderAsync()
        : loaded;
    const saved = await resized.saveAsync({
      format: SaveFormat.JPEG,
      compress: PHOTO_JPEG_QUALITY,
    });
    return { uri: saved.uri, width: saved.width, height: saved.height, mimeType: 'image/jpeg' };
  } catch {
    throw new PointsApiError(ERROR_KEY_PHOTO_UNREADABLE);
  }
}
