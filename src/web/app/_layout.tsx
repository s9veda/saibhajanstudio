import { ThemeRoot, useAppearance, bg } from '@saicommons/drawer';
import { Stack, usePathname } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { useFonts } from 'expo-font';
import * as SplashScreen from 'expo-splash-screen';
import { useWindowDimensions, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AlertDialogHost } from '../components/AlertDialogHost';
import { AppHeader } from '../components/AppHeader';
import { PinnedSideNav } from '../components/SideNav';
import { ShareFeedbackHost } from '../components/ShareFeedbackHost';
import { WebTooltipHost } from '../components/WebTooltipHost';
import { AuthProvider } from '../contexts/AuthContext';
import { LiveSessionProvider } from '../contexts/LiveSessionContext';
import { SongsProvider } from '../contexts/SongsContext';
import { LocaleProvider } from '../i18n';
import { PINNED_NAV_MIN_WIDTH, useNavLayout } from '../lib/navLayout';
import { colors } from '../lib/theme';
import { installWebFocusRingSuppression } from '../lib/webFocusRing';
import { registerWebServiceWorker } from '../lib/webServiceWorker';
import { APP_FONT_DEFINITIONS } from '../lib/templateFontAssets';

SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  // Colors used here must follow the light or dark mode too.
  useAppearance();
  const isLeftNav = useNavLayout() === 'left';
  const isWideWindow = useWindowDimensions().width >= PINNED_NAV_MIN_WIDTH;
  const isPresenting = usePathname().startsWith('/presentation/');
  const [fontsLoaded, fontError] = useFonts(APP_FONT_DEFINITIONS);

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
              <ThemeRoot>
                <View style={{ flex: 1 }}>
                  <AppHeader />
                  <View style={{ flex: 1, flexDirection: 'row' }}>
                    {isLeftNav && isWideWindow && !isPresenting ? <PinnedSideNav /> : null}
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: bg(colors.paper) } }}>
                        <Stack.Screen name="(tabs)" />
                        <Stack.Screen name="song/[id]" />
                        <Stack.Screen name="presentation/[id]" />
                        <Stack.Screen name="saved" />
                      </Stack>
                    </View>
                  </View>
                  <ShareFeedbackHost />
                  <AlertDialogHost />
                  <WebTooltipHost />
                </View>
              </ThemeRoot>
            </SongsProvider>
          </LiveSessionProvider>
        </AuthProvider>
      </LocaleProvider>
    </SafeAreaProvider>
  );
}