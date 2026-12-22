import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AlertDialogHost } from '../components/AlertDialogHost';
import { AppHeader } from '../components/AppHeader';
import { ShareFeedbackHost } from '../components/ShareFeedbackHost';
import { WebTooltipHost } from '../components/WebTooltipHost';
import { AuthProvider } from '../contexts/AuthContext';
import { LiveSessionProvider } from '../contexts/LiveSessionContext';
import { SongsProvider } from '../contexts/SongsContext';
import { LocaleProvider } from '../i18n';
import { colors } from '../lib/theme';
import { registerWebServiceWorker } from '../lib/webServiceWorker';

export default function RootLayout() {
  useEffect(() => {
    registerWebServiceWorker();
  }, []);

  return (
    <SafeAreaProvider>
      <LocaleProvider>
        <AuthProvider>
          <LiveSessionProvider>
            <SongsProvider>
              <StatusBar style="light" />
              <View style={{ flex: 1 }}>
                <AppHeader />
                <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.paper } }}>
                  <Stack.Screen name="(tabs)" />
                  <Stack.Screen name="song/[id]" />
                  <Stack.Screen name="presentation/[id]" />
                  <Stack.Screen name="saved" />
                </Stack>
                <ShareFeedbackHost />
                <AlertDialogHost />
                <WebTooltipHost />
              </View>
            </SongsProvider>
          </LiveSessionProvider>
        </AuthProvider>
      </LocaleProvider>
    </SafeAreaProvider>
  );
}