import { themed } from '@saicommons/drawer';
import { PanelBottom, PanelLeft } from 'lucide-react-native';
import { Pressable, StyleSheet } from 'react-native';
import { useTranslation } from '../i18n';
import { setNavLayout, useNavLayout } from '../lib/navLayout';

/** Header button that switches between bottom tabs and left navigation. Matches `ThemeToggle`. */
export function NavLayoutToggle() {
  const { t } = useTranslation();
  const isLeftNav = useNavLayout() === 'left';
  const Icon = isLeftNav ? PanelLeft : PanelBottom;
  const label = isLeftNav ? t('nav.useBottomTabs') : t('nav.useLeftNav');

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      // Web shows this as the hover tooltip.
      {...({ title: label } as object)}
      onPress={() => setNavLayout(isLeftNav ? 'bottom' : 'left')}
      style={({ pressed }) => [styles.button, pressed && styles.pressed]}
    >
      <Icon color="#FFFFFF" size={20} strokeWidth={1.8} />
    </Pressable>
  );
}

const styles = themed(StyleSheet.create({
  button: { width: 38, height: 38, borderRadius: 19, backgroundColor: '#426756', alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.72 },
}));
