import { ChevronsDown, ChevronsUp } from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from '../i18n';
import { colors } from '../lib/theme';
import { fg, themed } from '@saicommons/drawer';

interface BulkCollapseButtonsProps {
  onCollapseAll: () => void;
  onExpandAll: () => void;
}

export function BulkCollapseButtons({ onCollapseAll, onExpandAll }: BulkCollapseButtonsProps) {
  const { t } = useTranslation();
  return (
    <View style={styles.row}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('common.collapseAll')}
        onPress={onCollapseAll}
        hitSlop={6}
        style={({ pressed }) => [styles.button, pressed && styles.pressed]}
      >
        <ChevronsUp color={fg(colors.forest)} size={16} strokeWidth={2} />
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('common.expandAll')}
        onPress={onExpandAll}
        hitSlop={6}
        style={({ pressed }) => [styles.button, pressed && styles.pressed]}
      >
        <ChevronsDown color={fg(colors.forest)} size={16} strokeWidth={2} />
      </Pressable>
    </View>
  );
}

const styles = themed(StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  button: { width: 28, height: 28, borderRadius: 14, backgroundColor: '#ECEEED', alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.72 },
}));
