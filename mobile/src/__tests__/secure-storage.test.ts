import * as SecureStore from 'expo-secure-store';

import {
  SECURE_STORE_CHUNK_BYTE_LIMIT,
  secureStorageAdapter,
  splitIntoUtf8Chunks,
} from '@/lib/secure-storage';

function utf8Bytes(str: string): number {
  let bytes = 0;
  for (const ch of str) {
    const code = ch.codePointAt(0) ?? 0;
    bytes += code <= 0x7f ? 1 : code <= 0x7ff ? 2 : code <= 0xffff ? 3 : 4;
  }
  return bytes;
}

describe('secureStorageAdapter', () => {
  it('kısa değeri parçalamadan yazar, okur ve siler', async () => {
    await secureStorageAdapter.setItem('sb-test-auth-token', '{"access_token":"abc"}');

    expect(await secureStorageAdapter.getItem('sb-test-auth-token')).toBe('{"access_token":"abc"}');
    expect(SecureStore.setItemAsync).toHaveBeenCalledTimes(1);

    await secureStorageAdapter.removeItem('sb-test-auth-token');
    expect(await secureStorageAdapter.getItem('sb-test-auth-token')).toBeNull();
  });

  it('2048 baytı aşan uzun oturumu parçalara böler ve eksiksiz birleştirir', async () => {
    const longSession = JSON.stringify({
      access_token: 'a'.repeat(2400),
      refresh_token: 'b'.repeat(2000),
      user: { note: 'ğüşöçıİ'.repeat(50) },
    });

    await secureStorageAdapter.setItem('sb-long-token', longSession);

    const chunks = splitIntoUtf8Chunks(longSession);
    expect(chunks.length).toBeGreaterThan(2);
    for (const chunk of chunks) {
      expect(utf8Bytes(chunk)).toBeLessThanOrEqual(SECURE_STORE_CHUNK_BYTE_LIMIT);
    }
    expect(await secureStorageAdapter.getItem('sb-long-token')).toBe(longSession);
  });

  it('büyük değerden küçük değere geçince eski parçaları temizler', async () => {
    const key = 'sb-shrink-token';
    await secureStorageAdapter.setItem(key, 'x'.repeat(4200));
    expect(await SecureStore.getItemAsync(`${key}__chunks`)).toBe('3');

    await secureStorageAdapter.setItem(key, 'short');

    expect(await secureStorageAdapter.getItem(key)).toBe('short');
    expect(await SecureStore.getItemAsync(`${key}__chunks`)).toBeNull();
    expect(await SecureStore.getItemAsync(`${key}__chunk_0`)).toBeNull();
    expect(await SecureStore.getItemAsync(`${key}__chunk_2`)).toBeNull();
  });

  it('parçalı değer küçülürken artan sondaki parçaları siler', async () => {
    const key = 'sb-resize-token';
    await secureStorageAdapter.setItem(key, 'y'.repeat(5600));
    expect(await SecureStore.getItemAsync(`${key}__chunks`)).toBe('4');

    await secureStorageAdapter.setItem(key, 'z'.repeat(2100));
    expect(await SecureStore.getItemAsync(`${key}__chunks`)).toBe('2');
    expect(await SecureStore.getItemAsync(`${key}__chunk_2`)).toBeNull();
    expect(await SecureStore.getItemAsync(`${key}__chunk_3`)).toBeNull();
    expect(await secureStorageAdapter.getItem(key)).toBe('z'.repeat(2100));
  });

  it('eksik parça varsa bozuk veri yerine null döner', async () => {
    const key = 'sb-corrupt-token';
    await secureStorageAdapter.setItem(key, 'q'.repeat(4000));
    await SecureStore.deleteItemAsync(`${key}__chunk_1`);

    expect(await secureStorageAdapter.getItem(key)).toBeNull();
  });

  it('removeItem parçalı kaydın tüm parçalarını ve üst verisini siler', async () => {
    const key = 'sb-remove-token';
    await secureStorageAdapter.setItem(key, 'k'.repeat(4000));

    await secureStorageAdapter.removeItem(key);

    expect(await secureStorageAdapter.getItem(key)).toBeNull();
    expect(await SecureStore.getItemAsync(`${key}__chunks`)).toBeNull();
    expect(await SecureStore.getItemAsync(`${key}__chunk_0`)).toBeNull();
  });

  it('SecureStore için geçersiz karakter içeren anahtarları güvenli hale getirir', async () => {
    await secureStorageAdapter.setItem('auth:session/1', 'ok');
    expect(await secureStorageAdapter.getItem('auth:session/1')).toBe('ok');
    expect(await SecureStore.getItemAsync('auth_x3a_session_x2f_1')).toBe('ok');
  });

  it("':' ve '/' farklı anahtarlara kodlanır (çakışmaz)", async () => {
    await secureStorageAdapter.setItem('a:b', 'iki-nokta');
    await secureStorageAdapter.setItem('a/b', 'egik-cizgi');

    expect(await secureStorageAdapter.getItem('a:b')).toBe('iki-nokta');
    expect(await secureStorageAdapter.getItem('a/b')).toBe('egik-cizgi');
  });

  it('SecureStore okuma hatası fırlatırsa (ör. KeyStore şifre çözme) null döner ve kaydı temizler', async () => {
    const key = 'sb-broken-token';
    await secureStorageAdapter.setItem(key, 'w'.repeat(4000));
    (SecureStore.getItemAsync as jest.Mock).mockRejectedValueOnce(new Error('decrypt failed'));

    expect(await secureStorageAdapter.getItem(key)).toBeNull();
    expect(await SecureStore.getItemAsync(`${key}__chunks`)).toBeNull();
    expect(await SecureStore.getItemAsync(`${key}__chunk_0`)).toBeNull();
  });

  it('SecureStore yazma hatası fırlatırsa çökmez ve yarım kaydı bırakmaz', async () => {
    const key = 'sb-write-fail';
    (SecureStore.setItemAsync as jest.Mock).mockRejectedValueOnce(new Error('keystore'));

    await expect(secureStorageAdapter.setItem(key, 'v'.repeat(4000))).resolves.toBeUndefined();
    expect(await secureStorageAdapter.getItem(key)).toBeNull();
  });

  it('removeItem silme hatasında çökmez', async () => {
    (SecureStore.deleteItemAsync as jest.Mock).mockRejectedValueOnce(new Error('keystore'));
    await expect(secureStorageAdapter.removeItem('sb-any')).resolves.toBeUndefined();
  });
});
