import { StyleSheet, View } from 'react-native';
import { useOnline } from '../hooks/useOnline';
import { useTranslation } from '../i18n';

/** A big dot in the header: green while online, red while offline. */
export function ConnectionDot() {
  const { t } = useTranslation();
  const online = useOnline();
  const label = online ? t('header.online') : t('header.offline');

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
      // Web shows this as the hover tooltip.
      {...({ title: label } as object)}
      style={[styles.dot, { backgroundColor: online ? '#22C55E' : '#EF4444' }]}
    />
  );
}

const styles = StyleSheet.create({
  dot: { width: 16, height: 16, borderRadius: 8, borderWidth: 2, borderColor: '#FFFFFF' },
});
