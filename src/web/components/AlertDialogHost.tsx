import { X } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import { Modal, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from '../i18n';
import { subscribeDialogs, type DialogRequest } from '../lib/alertDialogQueue';
import { isEscapeKey } from '../lib/presentationNavigation';
import { colors } from '../lib/theme';
import { useWebKeyEvents } from '../lib/webKeyboard';
import { Text } from './AppText';
import { fg, themed } from '@saicommons/drawer';

export function AlertDialogHost() {
  const { t } = useTranslation();
  const [queue, setQueue] = useState<DialogRequest[]>([]);
  const activeRequest = queue[0] ?? null;

  useEffect(() => {
    return subscribeDialogs((request) => {
      setQueue((current) => [...current, request]);
    });
  }, []);

  const dismiss = useCallback(() => {
    setQueue((current) => current.slice(1));
  }, []);

  const acceptConfirm = useCallback(() => {
    if (activeRequest?.kind !== 'confirm') return;
    const { onConfirm } = activeRequest.options;
    setQueue((current) => current.slice(1));
    void onConfirm();
  }, [activeRequest]);

  useWebKeyEvents((event) => {
    if (!isEscapeKey(event)) return false;
    dismiss();
    return true;
  }, activeRequest !== null);

  if (!activeRequest) return null;

  const isConfirm = activeRequest.kind === 'confirm';
  const title = isConfirm ? activeRequest.options.title : activeRequest.title;
  const message = isConfirm ? activeRequest.options.message : activeRequest.message;
  const isDestructive = isConfirm && Boolean(activeRequest.options.destructive);

  return (
    <Modal
      animationType="fade"
      onRequestClose={Platform.OS === 'web' ? undefined : dismiss}
      transparent
      visible
    >
      <View style={styles.backdrop}>
        <Pressable accessibilityRole="button" accessibilityLabel={t('common.close')} onPress={dismiss} style={styles.scrim} />
        <View accessibilityRole="alert" style={styles.card}>
          <View style={styles.header}>
            <Text style={styles.title}>{title}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel={t('common.close')} onPress={dismiss} style={styles.closeButton}>
              <X color={fg(colors.ink)} size={18} />
            </Pressable>
          </View>
          {message ? <Text style={styles.body}>{message}</Text> : null}
          <View style={styles.actions}>
            {isConfirm ? (
              <>
                <Pressable accessibilityRole="button" onPress={dismiss} style={styles.cancelButton}>
                  <Text style={styles.cancelLabel}>{activeRequest.options.cancelLabel || t('common.cancel')}</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={acceptConfirm}
                  style={[styles.confirmButton, isDestructive && styles.destructiveButton]}
                >
                  <Text style={styles.confirmLabel}>{activeRequest.options.confirmLabel || t('common.delete')}</Text>
                </Pressable>
              </>
            ) : (
              <Pressable accessibilityRole="button" onPress={dismiss} style={styles.confirmButton}>
                <Text style={styles.confirmLabel}>{t('common.close')}</Text>
              </Pressable>
            )}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = themed(StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'center', padding: 20, backgroundColor: 'rgba(26, 20, 14, 0.48)' },
  scrim: { ...StyleSheet.absoluteFill },
  card: { width: '100%', maxWidth: 420, alignSelf: 'center', backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.line, padding: 18, gap: 14 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  title: { flex: 1, color: colors.ink, fontSize: 16, fontWeight: '700' },
  closeButton: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  body: { color: colors.ink, fontSize: 13, lineHeight: 19 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 2 },
  cancelButton: { minHeight: 38, paddingHorizontal: 14, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' },
  cancelLabel: { color: colors.ink, fontSize: 13, fontWeight: '600' },
  confirmButton: { minHeight: 38, paddingHorizontal: 16, backgroundColor: colors.forest, alignItems: 'center', justifyContent: 'center' },
  destructiveButton: { backgroundColor: colors.rose },
  confirmLabel: { color: colors.white, fontSize: 13, fontWeight: '700' },
}));
