import { StyleSheet } from 'react-native';
import { colors } from './theme';
import { themed } from '@saicommons/drawer';

export const tabScreenStyles = themed(StyleSheet.create({
  bulkControls: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    paddingHorizontal: 16,
    paddingTop: 6,
    paddingBottom: 2,
  },
  rowActions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  actionHint: {
    color: colors.forest,
    fontSize: 8,
    lineHeight: 10,
    fontWeight: '600',
    textAlign: 'center',
  },
  actionHintMuted: {
    color: colors.muted,
    fontSize: 8,
    lineHeight: 10,
    fontWeight: '600',
    textAlign: 'center',
  },
  deleteHint: {
    color: colors.rose,
    fontSize: 8,
    lineHeight: 10,
    fontWeight: '600',
    textAlign: 'center',
  },
  separator: {
    height: 1,
    backgroundColor: colors.line,
  },
}));
