import type { ReactNode } from 'react';
import { X } from 'lucide-react-native';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { colors } from '../lib/theme';
import { Text } from './AppText';
import { fg, themed } from '@saicommons/drawer';

interface BottomSheetModalProps {
  visible: boolean;
  title: string;
  onClose: () => void;
  onBackdropPress?: () => void;
  closeLabel: string;
  backdropLabel?: string;
  headerRight?: ReactNode;
  contentMaxWidth?: number;
  maxHeightRatio?: number;
  children: ReactNode;
}

export function BottomSheetModal({
  visible,
  title,
  onClose,
  onBackdropPress,
  closeLabel,
  backdropLabel,
  headerRight,
  contentMaxWidth = 560,
  maxHeightRatio = 0.86,
  children,
}: BottomSheetModalProps) {
  const { height } = useWindowDimensions();
  return (
    <Modal
      animationType="fade"
      onRequestClose={onClose}
      presentationStyle="overFullScreen"
      transparent
      visible={visible}
    >
      <View style={styles.backdrop}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={backdropLabel || closeLabel}
          onPress={onBackdropPress || onClose}
          style={styles.scrim}
        />
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          pointerEvents="box-none"
          style={styles.keyboardAvoiding}
        >
          <View
            style={[
              styles.sheet,
              { maxWidth: contentMaxWidth, maxHeight: Math.round(height * maxHeightRatio) },
            ]}
          >
            <View style={styles.header}>
              <Text style={styles.title}>{title}</Text>
              <View style={styles.headerActions}>
                {headerRight}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={closeLabel}
                  onPress={onClose}
                  style={styles.closeButton}
                >
                  <X color={fg(colors.ink)} size={19} />
                </Pressable>
              </View>
            </View>
            {children}
          </View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

const styles = themed(StyleSheet.create({
  backdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
    backgroundColor: 'rgba(16, 29, 23, 0.42)',
  },
  scrim: { ...StyleSheet.absoluteFill },
  keyboardAvoiding: { width: '100%', maxWidth: 560, alignItems: 'center' },
  sheet: {
    width: '100%',
    maxWidth: 560,
    overflow: 'hidden',
    backgroundColor: colors.paper,
    borderRadius: 16,
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 24,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    color: colors.ink,
    fontSize: 21,
    flexShrink: 1,
  },
  closeButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
}));
