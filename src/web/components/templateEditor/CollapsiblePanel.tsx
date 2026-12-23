import { useState, type ReactNode } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react-native';
import { Pressable, View } from 'react-native';
import { templateEditorStyles as styles } from './templateEditorStyles';
import { Text } from '../AppText';

interface CollapsiblePanelProps {
  title: string;
  defaultCollapsed?: boolean;
  children: ReactNode;
}

export function CollapsiblePanel({ title, defaultCollapsed = false, children }: CollapsiblePanelProps) {
  const [collapsed, setCollapsed] = useState(defaultCollapsed);

  return (
    <View style={styles.propertiesCard}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: !collapsed }}
        onPress={() => setCollapsed((prev) => !prev)}
        style={styles.cardLegend}
      >
        {collapsed
          ? <ChevronRight size={12} color="#111827" />
          : <ChevronDown size={12} color="#111827" />}
        <Text style={styles.cardLegendText}>{title}</Text>
      </Pressable>
      {collapsed ? null : children}
    </View>
  );
}
