import { bg, fg, themed } from '@saicommons/drawer';
import { router, usePathname } from 'expo-router';
import { AudioLines, Layers3, ListMusic, Music2, Presentation } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Animated, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../contexts/AuthContext';
import { useTranslation } from '../i18n';
import { PINNED_NAV_WIDTH } from '../lib/navLayout';
import { useTabHeaderHeight } from '../lib/tabHeader';
import { colors } from '../lib/theme';
import { useWebKeyEvents } from '../lib/webKeyboard';
import { Text } from './AppText';

const DRAWER_WIDTH = 240;
const TAB_PATHS = ['/', '/pitches', '/live', '/presentation', '/templates'] as const;

type TabPath = (typeof TAB_PATHS)[number];

function NavItems({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const { t } = useTranslation();
  const { user, isLoading } = useAuth();
  const canManageTemplates = !isLoading && (user?.role === 'editor' || user?.role === 'admin');
  const items = [
    { path: '/' as const, label: t('tabs.songs'), Icon: Music2, visible: true },
    { path: '/pitches' as const, label: t('tabs.pitches'), Icon: AudioLines, visible: !isLoading && Boolean(user) },
    { path: '/live' as const, label: t('tabs.live'), Icon: ListMusic, visible: true },
    { path: '/presentation' as const, label: t('tabs.presentations'), Icon: Presentation, visible: true },
    { path: '/templates' as const, label: t('tabs.templates'), Icon: Layers3, visible: canManageTemplates },
  ];

  function open(path: TabPath) {
    onNavigate?.();
    // From a screen stacked above the tabs, go back down to them instead of stacking another copy.
    if ((TAB_PATHS as readonly string[]).includes(pathname)) router.navigate(path);
    else router.dismissTo(path);
  }

  return (
    <ScrollView contentContainerStyle={styles.items}>
      {items.filter((item) => item.visible).map(({ path, label, Icon }) => {
        const selected = pathname === path;
        const color = fg(selected ? colors.forest : colors.muted);
        return (
          <Pressable
            key={path}
            accessibilityRole="link"
            accessibilityState={{ selected }}
            onPress={() => open(path)}
            style={({ pressed }) => [styles.item, selected && styles.itemSelected, pressed && styles.pressed]}
          >
            <Icon color={color} size={18} strokeWidth={1.8} />
            <Text numberOfLines={1} style={[styles.label, selected && styles.labelSelected]}>{label}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/** Left navigation that stays beside the screen on wide windows. */
export function PinnedSideNav() {
  const bandHeight = useTabHeaderHeight(usePathname());
  return (
    <View style={styles.pinnedColumn}>
      {/* Carries the screen's green title block across, so the navigation starts below it. */}
      <View style={[styles.band, { height: bandHeight }]} />
      <SafeAreaView edges={['left', 'bottom']} style={styles.pinned}>
        <NavItems />
      </SafeAreaView>
    </View>
  );
}

/** Left navigation that slides over the screen on narrow windows, below the app bar (`top` pixels) and the screen's green title block. */
export function SideNavDrawer({ visible, top, onClose }: { visible: boolean; top: number; onClose: () => void }) {
  const { t } = useTranslation();
  const bandHeight = useTabHeaderHeight(usePathname());
  useWebKeyEvents((event) => {
    if (event.key !== 'Escape') return false;
    onClose();
    return true;
  }, visible);

  // Slides in from the left with the same timing as the profile drawer, and stays mounted while sliding out.
  const [progress] = useState(() => new Animated.Value(0));
  const [isMounted, setIsMounted] = useState(visible);
  if (visible && !isMounted) setIsMounted(true);
  useEffect(() => {
    const animation = Animated.timing(progress, {
      toValue: visible ? 1 : 0,
      duration: visible ? 240 : 190,
      useNativeDriver: Platform.OS !== 'web',
    });
    animation.start();
    // Unmount on a timer: the animation's end callback does not run reliably everywhere.
    const timer = visible ? undefined : setTimeout(() => setIsMounted(false), 200);
    return () => {
      animation.stop();
      clearTimeout(timer);
    };
  }, [visible, progress]);
  const translateX = progress.interpolate({ inputRange: [0, 1], outputRange: [-DRAWER_WIDTH, 0] });

  return (
    // Translucent system bars keep `top` measured from the same edge as the header on Android.
    <Modal visible={isMounted} transparent statusBarTranslucent navigationBarTranslucent animationType="none" onRequestClose={onClose}>
      <SafeAreaProvider>
        {/* The header stays uncovered; pressing it closes the menu too. */}
        <Pressable accessible={false} onPress={onClose} style={{ height: top + bandHeight }} />
        <View style={styles.overlay}>
          <Animated.View style={[styles.backdrop, { opacity: progress }]}>
            <Pressable accessibilityRole="button" accessibilityLabel={t('nav.closeMenu')} onPress={onClose} style={StyleSheet.absoluteFill} />
          </Animated.View>
          <Animated.View style={[styles.drawer, { backgroundColor: bg(colors.white), transform: [{ translateX }] }]}>
            <SafeAreaView edges={['left', 'bottom']} style={styles.drawerContent}>
              <NavItems onNavigate={onClose} />
            </SafeAreaView>
          </Animated.View>
        </View>
      </SafeAreaProvider>
    </Modal>
  );
}

const styles = themed(StyleSheet.create({
  pinnedColumn: { width: PINNED_NAV_WIDTH },
  band: { backgroundColor: colors.forest },
  pinned: { flex: 1, backgroundColor: colors.white, borderRightWidth: 1, borderRightColor: colors.line },
  overlay: { flex: 1, overflow: 'hidden' },
  drawer: { position: 'absolute', top: 0, bottom: 0, left: 0, width: DRAWER_WIDTH, maxWidth: '80%' },
  drawerContent: { flex: 1 },
  backdrop: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(16,29,23,0.48)' },
  items: { padding: 10, gap: 2 },
  item: { minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 10, borderRadius: 8 },
  itemSelected: { backgroundColor: colors.sage },
  pressed: { opacity: 0.72 },
  label: { flex: 1, color: colors.muted, fontSize: 13, fontWeight: '600' },
  labelSelected: { color: colors.forest },
}));
