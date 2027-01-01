import { StyleSheet, View } from 'react-native';
import { useOnline } from '../hooks/useOnline';
import { useTranslation } from '../i18n';
// Carries the app's Inter, which is loaded under a different name than in the sibling apps.
import { Text } from './AppText';

/** On the header icon: "online" in green or "offline" in red. */
export function ConnectionDot() {
  const { t } = useTranslation();
  const online = useOnline();
  const label = online ? t('header.online') : t('header.offline');

  return (
    <View style={styles.badge}>
      <Text allowFontScaling={false} numberOfLines={1} style={[styles.text, { color: online ? '#15803D' : '#DC2626' }]}>{label}</Text>
    </View>
  );
}

// Not themed: the badge stays white on the colored header in dark mode too.
const styles = StyleSheet.create({
  badge: { paddingHorizontal: 4, borderRadius: 6, backgroundColor: '#FFFFFF' },
  text: { fontSize: 9, lineHeight: 12, textTransform: 'lowercase', fontWeight: '700' },
});
