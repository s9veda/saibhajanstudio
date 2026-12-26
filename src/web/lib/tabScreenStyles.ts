import { StyleSheet } from 'react-native';
import { colors } from './theme';
import { themed } from '@saicommons/drawer';

export const tabScreenStyles = themed(StyleSheet.create({
  header: {
    backgroundColor: colors.forest,
    paddingHorizontal: 20,
    paddingTop: 2,
    paddingBottom: 12,
  },
  bulkControls: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    paddingHorizontal: 16,
    paddingTop: 6,
    paddingBottom: 2,
  },
  heading: {
    color: '#E6C08B',
    fontSize: 25,
    lineHeight: 30,
    fontWeight: '700',
    textAlign: 'center',
    marginTop: -8,
  },
  intro: {
    color: '#C3D2C8',
    fontSize: 12,
    lineHeight: 16,
    marginTop: 3,
    textAlign: 'center',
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
