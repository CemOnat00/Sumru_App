import { QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';

import { AuthProvider } from '@/auth/AuthContext';
import { AuthSessionProvider } from '@/auth/session';
import { createQueryClient } from '@/lib/query-client';
import { ProfileProvider } from '@/profile/ProfileProvider';

import '@/i18n';

export default function RootLayout() {
  const [queryClient] = useState(() => createQueryClient());
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <AuthSessionProvider>
          <ProfileProvider>
            <StatusBar style="dark" />
            <Stack screenOptions={{ headerShown: false }}>
              {/* İlk açılış sorusu geri hareketiyle kapanmaz; Android geri tuşu "Daha sonra" sayılır. */}
              <Stack.Screen name="onboarding/profile" options={{ gestureEnabled: false }} />
              {/* Konum izni ön ekranı (F3) geri hareketiyle kapanmaz; Android geri tuşu "Şimdi değil" sayılır. */}
              <Stack.Screen name="location-permission" options={{ gestureEnabled: false }} />
            </Stack>
          </ProfileProvider>
        </AuthSessionProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}
