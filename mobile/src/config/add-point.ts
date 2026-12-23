// Nokta ekleme akışı ayarları (T-63). Kampüse özgü değer içermez.

// WCAG 2.5.7: sürükleme alternatifi olan "kaydır" düğmelerinin adımı (metre).
export const LOCATION_NUDGE_STEP_M = 5;

// api_contract.md §3: istemci tarafı küçültme önerisi ve bucket sınırları.
export const PHOTO_MAX_LONG_EDGE_PX = 1600;
export const PHOTO_JPEG_QUALITY = 0.8;
export const PHOTO_MAX_BYTES = 5 * 1024 * 1024;
export const PHOTO_ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;

// Karakter sayacı: sınıra bu kadar karakter kalınca bir kez duyurulur.
export const DESCRIPTION_NEAR_LIMIT_REMAINING = 50;

// Yazı ölçeği bu değerin üstündeyse konum alt sayfası genişlemiş açılır.
export const LARGE_FONT_SCALE = 1.5;
