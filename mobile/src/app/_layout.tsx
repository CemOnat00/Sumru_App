import { QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';

import { AuthProvider } from '@/auth/AuthContext';
import { AnimatedSplash } from '@/components/splash/AnimatedSplash';
import { createQueryClient } from '@/lib/query-client';
import { useClearDraftOnSignOut } from '@/points/useClearDraftOnSignOut';
import { ProfileProvider } from '@/profile/ProfileProvider';

import '@/i18n';

// Oturum kapanınca o kullanıcının nokta taslağını siler (uygulamanın her ekranından çıkış için).
function DraftCleaner() {
  useClearDraftOnSignOut();
  return null;
}

export default function RootLayout() {
  const [queryClient] = useState(() => createQueryClient());
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <DraftCleaner />
        <ProfileProvider>
          <StatusBar style="dark" />
          {/* iOS'ta durum çubuğu görünümü ekran denetleyicisine bağlıdır (expo-status-bar etkisiz):
              koyu temalı telefonda da beyaz sayfada koyu simgeler. */}
          <Stack screenOptions={{ headerShown: false, statusBarStyle: 'dark' }}>
            {/* İlk açılış sorusu geri hareketiyle kapanmaz; Android geri tuşu "Daha sonra" sayılır. */}
            <Stack.Screen name="onboarding/profile" options={{ gestureEnabled: false }} />
            {/* Konum izni ön ekranı (F3) geri hareketiyle kapanmaz; Android geri tuşu "Şimdi değil" sayılır. */}
            <Stack.Screen name="location-permission" options={{ gestureEnabled: false }} />
            {/* Nokta ekleme geri hareketiyle kapanmaz; kapatma onay soran düğme / Android geri tuşuyla. */}
            <Stack.Screen name="add-point" options={{ gestureEnabled: false }} />
          </Stack>
          {/* Yığının üstünde; uygulama altında yüklenmeye devam eder. */}
          <AnimatedSplash />
        </ProfileProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}
