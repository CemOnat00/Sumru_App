import 'react-native-url-polyfill/auto';

import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import { secureStorageAdapter } from '@/lib/secure-storage';

// Oturum belirteçleri expo-secure-store parçalı bağdaştırıcısında saklanır (architecture.md §7,
// TD-13). EXPO_PUBLIC_ değişkenleri pakete gömülür; yalnızca URL ve anon/publishable anahtar
// kullanılır, service_role / sb_secret_ istemciye asla girmez. Anahtar ve belirteç loglanmaz.
let client: SupabaseClient | null | undefined;

// Değişken eksikse null döner (uygulama çökmez; ilgili katmanlar hata/yapılandırma durumunu gösterir).
export function getSupabase(): SupabaseClient | null {
  if (client !== undefined) return client;
  // Metro yalnızca bu doğrudan biçimdeki erişimi pakete gömer.
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    client = null;
    return null;
  }
  client = createClient(url, anonKey, {
    auth: {
      storage: secureStorageAdapter,
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
    },
  });
  return client;
}
