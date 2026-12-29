import { Stack } from 'expo-router';
import { useEffect } from 'react';

import { clearHerePosition } from '@/route/here-position';

// Rota akışı (hedef, başlangıç, sonuç, adımlar) tek yığında; akıştan çıkınca paylaşılan konum silinir.
export default function RouteLayout() {
  useEffect(() => clearHerePosition, []);
  return <Stack screenOptions={{ headerShown: false, statusBarStyle: 'dark' }} />;
}
