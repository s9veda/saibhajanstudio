import { StyleSheet } from 'react-native';
import { colors } from '../lib/theme';
import { Text } from './AppText';
import { fg, themed } from '@saicommons/drawer';

interface CenterBadgeProps {
  name: string;
  color?: string | null;
}

function lightenHex(hex: string, amount = 0.3): string {
  if (!/^#[0-9a-fA-F]{6}$/.test(hex)) return hex;
  const channels = [1, 3, 5].map((offset) => {
    const value = parseInt(hex.slice(offset, offset + 2), 16);
    return Math.round(value + (255 - value) * amount).toString(16).padStart(2, '0');
  });
  return `#${channels.join('')}`;
}

export function CenterBadge({ name, color }: CenterBadgeProps) {
  const badgeColor = lightenHex(color || colors.forest);
  return (
    <Text
      style={[
        styles.badge,
        {
          color: fg(colors.white),
          backgroundColor: badgeColor,
        },
      ]}
    >
      {name}
    </Text>
  );
}

const styles = themed(StyleSheet.create({
  badge: {
    fontSize: 10,
    lineHeight: 13,
    fontWeight: '400',
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 999,
    overflow: 'hidden',
    flexShrink: 1,
  },
}));
