import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AlertDialogHost } from '../components/AlertDialogHost';
import { AppHeader } from '../components/AppHeader';
import { ShareFeedbackHost } from '../components/ShareFeedbackHost';
import { AuthProvider } from '../contexts/AuthContext';
import { LiveSessionProvider } from '../contexts/LiveSessionContext';
import { SongsProvider } from '../contexts/SongsContext';
import { LocaleProvider } from '../i18n';
import { colors } from '../lib/theme';

export default function RootLayout() {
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
                  <Stack.Screen name="singers/[id]" />
                  <Stack.Screen name="presentation/[id]" />
                  <Stack.Screen name="centers" />
                  <Stack.Screen name="templates" />
                  <Stack.Screen name="saved" />
                </Stack>
                <ShareFeedbackHost />
                <AlertDialogHost />
              </View>
            </SongsProvider>
          </LiveSessionProvider>
        </AuthProvider>
      </LocaleProvider>
    </SafeAreaProvider>
  );
}