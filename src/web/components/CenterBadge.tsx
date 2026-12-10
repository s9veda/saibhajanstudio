import { StyleSheet, Text } from 'react-native';
import { colors } from '../lib/theme';

interface CenterBadgeProps {
  name: string;
  color?: string | null;
}

export function centerBadgeTint(color: string): string {
  return /^#[0-9a-fA-F]{6}$/.test(color) ? `${color}18` : 'transparent';
}

export function CenterBadge({ name, color }: CenterBadgeProps) {
  const badgeColor = color || colors.forest;
  return (
    <Text
      numberOfLines={1}
      style={[
        styles.badge,
        {
          color: badgeColor,
          borderColor: badgeColor,
          backgroundColor: centerBadgeTint(badgeColor),
        },
      ]}
    >
      {name}
    </Text>
  );
}

const styles = StyleSheet.create({
  badge: {
    fontSize: 11,
    fontWeight: '700',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    borderWidth: 1,
    overflow: 'hidden',
    flexShrink: 1,
  },
});
