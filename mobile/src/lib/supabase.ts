import 'react-native-url-polyfill/auto';

import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// Yalnızca girişsiz okuma için istemci. Oturum saklanmaz (expo-secure-store bağdaştırıcısı giriş
// kartında eklenecek, tech-debt.md TD-13). EXPO_PUBLIC_ değişkenleri pakete gömülür; yalnızca
// URL ve anon/publishable anahtar kullanılır, service_role / sb_secret_ istemciye asla girmez.
// Anahtar loglanmaz.
let client: SupabaseClient | null | undefined;

// Değişken eksikse null döner (uygulama çökmez; nokta katmanı hata durumunu gösterir).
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
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  return client;
}
