import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  Inter_800ExtraBold,
  Inter_900Black,
  useFonts,
} from '@expo-google-fonts/inter';
import * as SplashScreen from 'expo-splash-screen';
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
import { installWebFocusRingSuppression } from '../lib/webFocusRing';
import { registerWebServiceWorker } from '../lib/webServiceWorker';

SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    Inter_800ExtraBold,
    Inter_900Black,
  });

  useEffect(() => {
    registerWebServiceWorker();
    return installWebFocusRingSuppression();
  }, []);

  useEffect(() => {
    if (fontsLoaded || fontError) SplashScreen.hideAsync().catch(() => {});
  }, [fontsLoaded, fontError]);

  if (!fontsLoaded && !fontError) return null;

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