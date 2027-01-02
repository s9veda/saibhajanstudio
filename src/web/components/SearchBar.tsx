import type { ReactNode } from 'react';
import { Search, X } from 'lucide-react-native';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { colors } from '../lib/theme';
import { fg, themed } from '@saicommons/drawer';
import { useTranslation } from '../i18n';

/** `children` are the screen's buttons, shown beside the box, which narrows to fit them. */
export function SearchBar({ label, value, onChangeText, children }: { label: string; value: string; onChangeText: (text: string) => void; children?: ReactNode }) {
  const { t } = useTranslation();
  return (
    <View style={styles.row}>
      <View style={styles.wrap}>
        <Search color={fg(colors.muted)} size={18} strokeWidth={1.8} />
        <TextInput
          accessibilityLabel={label}
          onChangeText={onChangeText}
          placeholder={label}
          placeholderTextColor={fg(colors.muted)}
          returnKeyType="search"
          style={styles.input}
          value={value}
        />
        {value ? (
          <Pressable accessibilityRole="button" accessibilityLabel={t('common.clear')} hitSlop={10} onPress={() => onChangeText('')}>
            <X color={fg(colors.muted)} size={16} />
          </Pressable>
        ) : null}
      </View>
      {children}
    </View>
  );
}

const styles = themed(StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 16, marginTop: 8, marginBottom: 4 },
  wrap: { flex: 1, minWidth: 0, minHeight: 44, backgroundColor: colors.surface, borderColor: colors.line, borderWidth: 1, borderRadius: 7, paddingHorizontal: 11, flexDirection: 'row', alignItems: 'center' },
  input: { flex: 1, minHeight: 42, color: colors.ink, fontSize: 13, marginLeft: 8, paddingVertical: 0 },
}));
