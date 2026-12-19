import { useMemo } from 'react';
import { Tabs } from 'expo-router';
import { AudioLines, Layers3, ListMusic, Music2, Presentation, UsersRound } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../contexts/AuthContext';
import { useTranslation } from '../../i18n';
import { colors } from '../../lib/theme';

export default function TabLayout() {
  const { user, isLoading } = useAuth();
  const { t, locale } = useTranslation();
  const insets = useSafeAreaInsets();
  const bottomPadding = Math.max(insets.bottom, 6);
  const canManageTemplates = !isLoading && (user?.role === 'editor' || user?.role === 'admin');

  const screenOptions = useMemo(() => ({
    headerShown: false,
    sceneStyle: { backgroundColor: colors.paper },
    tabBarActiveTintColor: colors.forest,
    tabBarInactiveTintColor: colors.muted,
    tabBarStyle: {
      height: 50 + bottomPadding,
      paddingTop: 6,
      paddingBottom: bottomPadding,
      borderTopColor: colors.line,
      backgroundColor: colors.surface,
    },
    tabBarLabelStyle: { fontSize: 10, fontWeight: '600' as const, marginTop: 1 },
  }), [bottomPadding]);

  return (
    <Tabs screenOptions={screenOptions}>
      <Tabs.Screen
        name="index"
        key={`songs-${locale}`}
        options={{
          title: t('tabs.songs'),
          tabBarIcon: ({ color, size }) => <Music2 color={color} size={Math.min(size, 20)} strokeWidth={1.8} />,
        }}
      />
      <Tabs.Screen
        name="singers"
        key={`singers-${locale}`}
        options={{
          title: t('tabs.singers'),
          href: isLoading || !user ? null : undefined,
          tabBarIcon: ({ color, size }) => <UsersRound color={color} size={Math.min(size, 20)} strokeWidth={1.8} />,
        }}
      />
      <Tabs.Screen
        name="pitches"
        key={`pitches-${locale}`}
        options={{
          title: t('tabs.pitches'),
          href: isLoading || !user ? null : undefined,
          tabBarIcon: ({ color, size }) => <AudioLines color={color} size={Math.min(size, 20)} strokeWidth={1.8} />,
        }}
      />
      <Tabs.Screen
        name="live"
        key={`live-${locale}`}
        options={{
          title: t('tabs.live'),
          tabBarIcon: ({ color, size }) => <ListMusic color={color} size={Math.min(size, 20)} strokeWidth={1.8} />,
        }}
      />
      <Tabs.Screen
        name="presentation"
        key={`presentation-${locale}`}
        options={{
          title: t('tabs.presentations'),
          tabBarIcon: ({ color, size }) => <Presentation color={color} size={Math.min(size, 20)} strokeWidth={1.8} />,
        }}
      />
      <Tabs.Screen
        name="templates"
        key={`templates-${locale}`}
        options={{
          title: t('tabs.templates'),
          href: canManageTemplates ? undefined : null,
          tabBarIcon: ({ color, size }) => <Layers3 color={color} size={Math.min(size, 20)} strokeWidth={1.8} />,
        }}
      />
    </Tabs>
  );
}