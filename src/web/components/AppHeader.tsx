import { DrawerLanguageProvider, ThemeToggle, fg, themed } from '@saicommons/drawer';
import { router, usePathname } from 'expo-router';
import { ArrowLeft, Heart, Menu } from 'lucide-react-native';
import { useState } from 'react';
import { Image, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ProfileButton } from './ProfileDrawer';
import { NavLayoutToggle } from './NavLayoutToggle';
import { SideNavDrawer } from './SideNav';
import { PINNED_NAV_MIN_WIDTH, PINNED_NAV_WIDTH, useNavLayout } from '../lib/navLayout';
import { useTranslation } from '../i18n';
import { colors } from '../lib/theme';
import { Text } from './AppText';

/** The four header buttons with their gaps and the bar's padding. */
const ACTIONS_WIDTH = 192;
const MIN_TITLE_WIDTH = 200;

export function AppHeader() {
  const pathname = usePathname();
  const { t, locale } = useTranslation();
  const isSavedScreen = pathname === '/saved';
  const isPresenting = pathname.startsWith('/presentation/');
  const isLeftNav = useNavLayout() === 'left';
  const { width } = useWindowDimensions();
  const showMenuButton = isLeftNav && width < PINNED_NAV_MIN_WIDTH;
  const showLogo = width >= 360;
  // The title is centered over the screen's own title, which sits right of a pinned navigation column.
  const navWidth = isLeftNav && width >= PINNED_NAV_MIN_WIDTH ? PINNED_NAV_WIDTH : 0;
  // It needs equal room on both sides of that center; without it, the title takes its own row.
  const isTitleInBar = width - navWidth - 2 * ACTIONS_WIDTH >= MIN_TITLE_WIDTH;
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

  const title = (
    <Text adjustsFontSizeToFit minimumFontScale={0.75} numberOfLines={2} style={styles.title}>{t('app.headerTitle')}</Text>
  );

  return (
    <SafeAreaView edges={['top']} style={styles.safeArea} onLayout={(event) => setHeaderHeight(event.nativeEvent.layout.height)}>
      <View style={styles.bar}>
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
          <Image
            accessibilityLabel={t('app.portraitAlt')}
            source={require('../assets/sai.png')}
            resizeMode="cover"
            style={styles.portrait}
          />
          {showLogo ? (
            <Image
              accessibilityLabel={t('app.logoAlt')}
              source={require('../assets/sai-values-logo-transparent.png')}
              resizeMode="contain"
              style={styles.logo}
            />
          ) : null}
        </View>
        {isTitleInBar ? (
          <View pointerEvents="none" style={[styles.titleWrap, { left: navWidth + ACTIONS_WIDTH, right: ACTIONS_WIDTH }]}>
            {title}
          </View>
        ) : null}
        <View style={styles.actions}>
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
            <ThemeToggle />
          </DrawerLanguageProvider>
          <ProfileButton />
        </View>
      </View>
      {isTitleInBar ? null : <View style={styles.titleRow}>{title}</View>}
      <SideNavDrawer visible={showMenuButton && isMenuOpen} top={headerHeight} onClose={() => setIsMenuOpen(false)} />
    </SafeAreaView>
  );
}

const styles = themed(StyleSheet.create({
  safeArea: { backgroundColor: colors.forest },
  bar: { minHeight: 48, paddingHorizontal: 18, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  brand: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center' },
  menuButton: { width: 34, height: 38, marginLeft: -8, marginRight: 4, alignItems: 'center', justifyContent: 'center' },
  portrait: { width: 38, height: 38, borderRadius: 19, marginRight: 8 },
  logo: { width: 38, height: 38 },
  titleWrap: { position: 'absolute', top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  titleRow: { alignItems: 'center', paddingHorizontal: 16, paddingBottom: 6 },
  title: { color: colors.white, fontSize: 15, fontWeight: '600', textAlign: 'center' },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 6, marginLeft: 12 },
  actionButton: { width: 38, height: 38, borderRadius: 19, backgroundColor: '#426756', alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.72 },
}));
