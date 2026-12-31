import type { AccessibilityPointType } from '@/points/types';

// Bina içi yönlendirme bu sürümde yok: bina içindeki noktaya istenen rota en yakın yolda, kapıdan
// uzakta biter. Bu türler haritada ve listede görünür ama rota hedefi olmaz; hedef olarak bina seçilir.
export const INDOOR_POINT_TYPES: readonly AccessibilityPointType[] = ['elevator', 'accessible_wc'];

// Aynı kural hedef listesi için: binaya bağlı ve bu kategorideki yer kaydı (ör. engelli WC, saha
// formu kuralı) listede çıkmaz. Binaya bağlı olmayan `other` kampüs kapısıdır, etkilenmez.
export const INDOOR_POI_CATEGORIES: readonly string[] = ['other'];
