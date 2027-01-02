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
import { usePageHeading } from '../lib/pageHeading';
import { colors } from '../lib/theme';
import { Text } from './AppText';

/** Below this width the icon and spacing shrink, so the buttons stay on one row beside the title. */
const FULL_SIZE_MIN_WIDTH = 500;
/** From here the heading's full line fits; below it only the count is shown. */
const FULL_LINE_MIN_WIDTH = 700;
/** From here the app's name fits beside a screen's heading. */
const NAME_MIN_WIDTH = 1000;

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
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [headerHeight, setHeaderHeight] = useState(0);

  const heading = usePageHeading(pathname);
  // A screen's heading takes the room of the app's name when both do not fit.
  const showName = !heading || width >= NAME_MIN_WIDTH;
  const line = heading && (width >= FULL_LINE_MIN_WIDTH ? heading.detail : heading.count);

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
      <View style={[styles.bar, isCompact && styles.barCompact]}>
        <View style={[styles.brand, !heading && styles.fill]}>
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
            style={[styles.home, isCompact && styles.homeCompact, !heading && styles.fill]}
          >
            <View>
              <Image source={require('../assets/saibhajanstudio-header.png')} style={{ width: iconSize, height: iconSize }} />
              <View style={styles.appIconDot}>
                <ConnectionDot />
              </View>
            </View>
            {showName ? <Text accessibilityRole={heading ? undefined : 'header'} adjustsFontSizeToFit minimumFontScale={0.75} numberOfLines={2} style={[styles.title, isCompact && styles.titleCompact, !heading && styles.fill]}>{t('app.headerTitle')}</Text> : null}
          </Pressable>
        </View>
        {heading ? (
          <View style={styles.heading}>
            <Text accessibilityRole="header" numberOfLines={1} style={[styles.headingTitle, isCompact && styles.headingTitleCompact]}>{heading.title}</Text>
            {line ? <Text numberOfLines={1} style={styles.headingLine}>{line}</Text> : null}
          </View>
        ) : null}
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
  bar: { minHeight: 48, paddingHorizontal: 18, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  barCompact: { paddingHorizontal: 10 },
  brand: { minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 12 },
  // Only without a heading: beside one, the icon and name keep their own width. Not overridden with flexBasis
  // 'auto', because on iOS and Android `flex: 1` would still collapse them to no width.
  fill: { flex: 1 },
  heading: { flex: 1, minWidth: 0, alignItems: 'center', marginLeft: 12 },
  headingTitle: { maxWidth: '100%', color: '#E6C08B', fontSize: 22, lineHeight: 30, fontWeight: '700' },
  headingTitleCompact: { fontSize: 16, lineHeight: 22 },
  headingLine: { maxWidth: '100%', color: '#D6EEEE', fontSize: 12, lineHeight: 16 },
  menuButton: { width: 34, height: 38, marginLeft: -8, marginRight: -8, alignItems: 'center', justifyContent: 'center' },
  home: { minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 12 },
  homeCompact: { gap: 8 },
  appIconDot: { position: 'absolute', right: -8, bottom: 0 },
  title: { fontSize: 18, color: colors.white, fontWeight: '800' },
  titleCompact: { fontSize: 15 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 6, marginLeft: 12 },
  actionsCompact: { gap: 4, marginLeft: 8 },
  actionButton: { width: 38, height: 38, borderRadius: 19, backgroundColor: '#006D6D', alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.72 },
}));
