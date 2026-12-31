import { DrawerLanguageProvider, ThemeToggle, fg, themed } from '@saicommons/drawer';
import { router, usePathname } from 'expo-router';
import { ArrowLeft, Heart, Menu } from 'lucide-react-native';
import { useState } from 'react';
import { Image, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ProfileButton } from './ProfileDrawer';
import { NavLayoutToggle } from './NavLayoutToggle';
import { ConnectionDot } from './ConnectionDot';
import { SideNavDrawer } from './SideNav';
import { PINNED_NAV_MIN_WIDTH, useNavLayout } from '../lib/navLayout';
import { useTranslation } from '../i18n';
import { colors } from '../lib/theme';
import { Text } from './AppText';

/** Below this width the icon and spacing shrink, so the buttons stay on one row beside the title. */
const FULL_SIZE_MIN_WIDTH = 500;

/** These screens start with a centered heading, so the icon can hang into them without covering anything. */
const TAB_PATHS = ['/', '/live', '/pitches', '/presentation', '/templates'];

export function AppHeader() {
  const pathname = usePathname();
  const { t, locale } = useTranslation();
  const isSavedScreen = pathname === '/saved';
  const isPresenting = pathname.startsWith('/presentation/');
  const isLeftNav = useNavLayout() === 'left';
  const { width } = useWindowDimensions();
  const showMenuButton = isLeftNav && width < PINNED_NAV_MIN_WIDTH;
  const isCompact = width < FULL_SIZE_MIN_WIDTH;
  const iconSize = isCompact ? (width < 360 ? 56 : 72) : 88;
  const isTabScreen = TAB_PATHS.includes(pathname);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [headerHeight, setHeaderHeight] = useState(0);

  function openSavedSongs() {
    if (isSavedScreen) {
      router.replace('/(tabs)');
    } else {
      router.push('/saved');
    }
  }

  if (isPresenting) return null;

  return (
    <SafeAreaView edges={['top']} style={styles.safeArea} onLayout={(event) => setHeaderHeight(event.nativeEvent.layout.height)}>
      <View style={[styles.bar, isCompact && styles.barCompact, isTabScreen && !isCompact && styles.barOverhang]}>
        <View style={styles.brand}>
          {showMenuButton ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('nav.openMenu')}
              accessibilityState={{ expanded: isMenuOpen }}
              onPress={() => setIsMenuOpen(true)}
              style={({ pressed }) => [styles.menuButton, pressed && styles.pressed]}
            >
              <Menu color={fg(colors.white)} size={22} strokeWidth={1.8} />
            </Pressable>
          ) : null}
          <Pressable
            accessibilityRole="link"
            accessibilityLabel={t('app.headerTitle')}
            onPress={() => router.dismissTo('/')}
            style={[styles.home, isCompact && styles.homeCompact]}
          >
            <View>
              <Image source={require('../assets/saibhajanstudio-header.png')} style={{ width: iconSize, height: iconSize }} />
              <View style={styles.appIconDot}>
                <ConnectionDot />
              </View>
            </View>
            <Text accessibilityRole="header" adjustsFontSizeToFit minimumFontScale={0.75} numberOfLines={2} style={[styles.title, isCompact && styles.titleCompact]}>{t('app.headerTitle')}</Text>
          </Pressable>
        </View>
        <View style={[styles.actions, isCompact && styles.actionsCompact]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={isSavedScreen ? t('header.backToSongs') : t('header.openFavorites')}
            onPress={openSavedSongs}
            style={({ pressed }) => [styles.actionButton, pressed && styles.pressed]}
          >
            {isSavedScreen
              ? <ArrowLeft color={fg(colors.white)} size={19} strokeWidth={1.8} />
              : <Heart color={fg(colors.white)} size={19} strokeWidth={1.8} />}
          </Pressable>
          <NavLayoutToggle />
          <DrawerLanguageProvider locale={locale}>
            <ThemeToggle color={colors.forestDeep} />
          </DrawerLanguageProvider>
          <ProfileButton />
        </View>
      </View>
      <SideNavDrawer visible={showMenuButton && isMenuOpen} top={headerHeight} onClose={() => setIsMenuOpen(false)} />
    </SafeAreaView>
  );
}

const styles = themed(StyleSheet.create({
  safeArea: { backgroundColor: colors.forest, zIndex: 1 },
  bar: { minHeight: 48, paddingHorizontal: 18, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  barCompact: { paddingHorizontal: 10 },
  barOverhang: { marginBottom: -18 },
  brand: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 12 },
  menuButton: { width: 34, height: 38, marginLeft: -8, marginRight: -8, alignItems: 'center', justifyContent: 'center' },
  home: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 12 },
  homeCompact: { gap: 8 },
  appIconDot: { position: 'absolute', right: 0, bottom: 0 },
  title: { flex: 1, fontSize: 18, color: colors.white, fontWeight: '800' },
  titleCompact: { fontSize: 15 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 6, marginLeft: 12 },
  actionsCompact: { gap: 4, marginLeft: 8 },
  actionButton: { width: 38, height: 38, borderRadius: 19, backgroundColor: '#006D6D', alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.72 },
}));
