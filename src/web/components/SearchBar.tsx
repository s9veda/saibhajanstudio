import { Search } from 'lucide-react-native';
import { StyleSheet, TextInput, View } from 'react-native';
import { colors } from '../lib/theme';
import { fg, themed } from '@saicommons/drawer';

export function SearchBar({ label, value, onChangeText }: { label: string; value: string; onChangeText: (text: string) => void }) {
  return (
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
    </View>
  );
}

const styles = themed(StyleSheet.create({
  wrap: { minHeight: 44, backgroundColor: colors.surface, borderColor: colors.line, borderWidth: 1, borderRadius: 7, marginHorizontal: 16, marginTop: 8, marginBottom: 4, paddingHorizontal: 11, flexDirection: 'row', alignItems: 'center' },
  input: { flex: 1, minHeight: 42, color: colors.ink, fontSize: 13, marginLeft: 8, paddingVertical: 0 },
}));
