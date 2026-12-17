import type { SupportedStorage } from '@supabase/supabase-js';
import * as SecureStore from 'expo-secure-store';

// expo-secure-store her anahtar için ~2048 bayt sınır uyarısı/kısıtı uygular; Supabase oturum
// JSON'u (JWT + kullanıcı bilgisi) bu sınırı aşabilir. Uzun değerler UTF-8 bayt uzunluğuna göre
// parçalara bölünür; anahtar veya değer asla loglanmaz (architecture.md §7-§8, TD-13).
export const SECURE_STORE_CHUNK_BYTE_LIMIT = 1800;

const CHUNKS_SUFFIX = '__chunks';
const CHUNK_PREFIX = '__chunk_';

// expo-secure-store anahtarları yalnızca [A-Za-z0-9._-] karakterlerine izin verir. İzin verilmeyen
// her karakter kod noktasıyla kodlanır (':' -> '_x3a_', '/' -> '_x2f_'): ikisi artık aynı anahtara
// düşmez. Supabase anahtarları (sb-<proje>-auth-token) değişmeden kalır.
function sanitizeKey(key: string): string {
  return key.replace(/[^a-zA-Z0-9._-]/g, (char) => `_x${(char.codePointAt(0) ?? 0).toString(16)}_`);
}

function chunksMetaKey(safeKey: string): string {
  return `${safeKey}${CHUNKS_SUFFIX}`;
}

function chunkKey(safeKey: string, index: number): string {
  return `${safeKey}${CHUNK_PREFIX}${index}`;
}

function utf8ByteLength(char: string): number {
  const code = char.codePointAt(0) ?? 0;
  if (code <= 0x7f) return 1;
  if (code <= 0x7ff) return 2;
  if (code <= 0xffff) return 3;
  return 4;
}

// Çok baytlı UTF-8 karakterleri bölmeden en çok `byteLimit` baytlık parçalara ayırır.
export function splitIntoUtf8Chunks(
  value: string,
  byteLimit = SECURE_STORE_CHUNK_BYTE_LIMIT,
): string[] {
  if (value.length === 0) return [''];
  const chunks: string[] = [];
  let current = '';
  let currentBytes = 0;

  for (const char of value) {
    const charBytes = utf8ByteLength(char);
    if (currentBytes + charBytes > byteLimit && current.length > 0) {
      chunks.push(current);
      current = char;
      currentBytes = charBytes;
    } else {
      current += char;
      currentBytes += charBytes;
    }
  }
  if (current.length > 0) chunks.push(current);
  return chunks;
}

async function readChunkCount(safeKey: string): Promise<number> {
  const raw = await SecureStore.getItemAsync(chunksMetaKey(safeKey));
  if (!raw) return 0;
  const parsed = Number.parseInt(raw, 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : 0;
}

async function deleteRange(safeKey: string, start: number, endExclusive: number): Promise<void> {
  const deletions: Promise<void>[] = [];
  for (let i = start; i < endExclusive; i += 1) {
    deletions.push(SecureStore.deleteItemAsync(chunkKey(safeKey, i)));
  }
  await Promise.all(deletions);
}

// Not: çok parçalı yazma atomik değildir (parçalar, sonra parça sayısı yazılır). Yazma yarıda
// kalırsa okuma eksik parçayı görüp null döner; kullanıcı yeniden giriş yapar (düşük olasılık).
// SecureStore hataları (ör. Android'de yedekten geri yükleme sonrası KeyStore şifre çözme hatası)
// uygulamayı çökertmez: bozuk kayıt silinir, oturum yokmuş gibi davranılır. Hata ayrıntısı loglanmaz.
async function readItem(safeKey: string): Promise<string | null> {
  const count = await readChunkCount(safeKey);
  if (count > 0) {
    const parts = await Promise.all(
      Array.from({ length: count }, (_, i) => SecureStore.getItemAsync(chunkKey(safeKey, i))),
    );
    if (parts.some((part) => part === null)) return null;
    return parts.join('');
  }
  return SecureStore.getItemAsync(safeKey);
}

async function removeAll(safeKey: string): Promise<void> {
  const count = await readChunkCount(safeKey).catch(() => 0);
  const results = await Promise.allSettled([
    SecureStore.deleteItemAsync(chunksMetaKey(safeKey)),
    SecureStore.deleteItemAsync(safeKey),
    ...Array.from({ length: count }, (_, i) => SecureStore.deleteItemAsync(chunkKey(safeKey, i))),
  ]);
  void results;
}

export const secureStorageAdapter: SupportedStorage = {
  async getItem(key: string): Promise<string | null> {
    const safeKey = sanitizeKey(key);
    try {
      return await readItem(safeKey);
    } catch {
      await removeAll(safeKey);
      return null;
    }
  },

  async setItem(key: string, value: string): Promise<void> {
    const safeKey = sanitizeKey(key);
    try {
      const previousCount = await readChunkCount(safeKey);
      const chunks = splitIntoUtf8Chunks(value);

      if (chunks.length <= 1) {
        await SecureStore.setItemAsync(safeKey, value);
        if (previousCount > 0) {
          await SecureStore.deleteItemAsync(chunksMetaKey(safeKey));
          await deleteRange(safeKey, 0, previousCount);
        }
        return;
      }

      await Promise.all(
        chunks.map((chunk, i) => SecureStore.setItemAsync(chunkKey(safeKey, i), chunk)),
      );
      await SecureStore.setItemAsync(chunksMetaKey(safeKey), String(chunks.length));
      await SecureStore.deleteItemAsync(safeKey);
      if (previousCount > chunks.length) {
        await deleteRange(safeKey, chunks.length, previousCount);
      }
    } catch {
      // Oturum bellekte geçerli kalır; yalnızca uygulama yeniden açılınca tekrar giriş gerekir.
      await removeAll(safeKey);
    }
  },

  async removeItem(key: string): Promise<void> {
    await removeAll(sanitizeKey(key));
  },
};
