import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Copy, X } from 'lucide-react-native';
import { Modal, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useTranslation } from '../i18n';
import { subscribeShareFeedback } from '../lib/shareSong';
import { colors } from '../lib/theme';
import { copyTextWithWebApis } from '../lib/webShare';
import { Text } from './AppText';
import { fg, themed } from '@saicommons/drawer';

export function ShareFeedbackHost() {
  const { t } = useTranslation();
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [manualShare, setManualShare] = useState<{ text: string; title?: string } | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((message: string) => {
    setToastMessage(message);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      toastTimerRef.current = null;
      setToastMessage(null);
    }, 2400);
  }, []);

  useEffect(() => {
    const unsubscribe = subscribeShareFeedback((event) => {
      if (event.type === 'copied') {
        setManualShare(null);
        showToast(event.message);
      } else {
        setToastMessage(null);
        setManualShare({ text: event.text, title: event.title });
      }
    });
    return () => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
        toastTimerRef.current = null;
      }
      unsubscribe();
    };
  }, [showToast]);

  async function retryCopy() {
    if (!manualShare) return;
    const copied = await copyTextWithWebApis(manualShare.text);
    if (copied) {
      setManualShare(null);
      showToast(t('common.copiedToClipboard'));
    }
  }

  return (
    <>
      {toastMessage ? (
        <View pointerEvents="none" style={styles.toastWrap}>
          <View accessibilityRole="alert" style={styles.toast}>
            <Check color={fg(colors.white)} size={15} strokeWidth={2.4} />
            <Text style={styles.toastLabel}>{toastMessage}</Text>
          </View>
        </View>
      ) : null}
      <Modal
        animationType="fade"
        onRequestClose={() => setManualShare(null)}
        transparent
        visible={manualShare !== null}
      >
        <View style={styles.backdrop}>
          <Pressable accessibilityRole="button" accessibilityLabel={t('common.close')} onPress={() => setManualShare(null)} style={styles.scrim} />
          <View style={styles.sheet}>
            <View style={styles.header}>
              <Text numberOfLines={1} style={styles.title}>{manualShare?.title || t('common.share')}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel={t('common.close')} onPress={() => setManualShare(null)} style={styles.closeButton}>
                <X color={fg(colors.ink)} size={18} />
              </Pressable>
            </View>
            <Text style={styles.hint}>{t('common.shareUnavailableHint')}</Text>
            <ScrollView style={styles.textWrap}>
              <TextInput
                editable={false}
                multiline
                selectTextOnFocus
                style={styles.textBox}
                value={manualShare?.text || ''}
              />
            </ScrollView>
            <View style={styles.actions}>
              <Pressable accessibilityRole="button" onPress={() => void retryCopy()} style={styles.copyButton}>
                <Copy color={fg(colors.white)} size={15} />
                <Text style={styles.copyLabel}>{t('common.copy')}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = themed(StyleSheet.create({
  toastWrap: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 72,
    alignItems: 'center',
    zIndex: 100,
  },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 999,
    backgroundColor: colors.forestDeep,
    shadowColor: '#000000',
    shadowOpacity: 0.18,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
  toastLabel: {
    color: colors.white,
    fontSize: 13,
    fontWeight: '600',
  },
  backdrop: {
    flex: 1,
    justifyContent: 'center',
    padding: 20,
    backgroundColor: 'rgba(16, 29, 23, 0.48)',
  },
  scrim: {
    ...StyleSheet.absoluteFill,
  },
  sheet: {
    backgroundColor: colors.paper,
    borderRadius: 14,
    padding: 16,
    maxHeight: '75%',
    borderWidth: 1,
    borderColor: colors.line,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  title: {
    flex: 1,
    color: colors.ink,
    fontSize: 16,
    fontWeight: '700',
  },
  closeButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hint: {
    color: colors.muted,
    fontSize: 12,
    marginTop: 8,
    marginBottom: 8,
  },
  textWrap: {
    maxHeight: 220,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
  textBox: {
    color: colors.ink,
    fontSize: 13,
    lineHeight: 20,
    padding: 12,
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginTop: 12,
  },
  copyButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.forest,
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  copyLabel: {
    color: colors.white,
    fontSize: 13,
    fontWeight: '600',
  },
}));
