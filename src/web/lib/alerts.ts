import { Alert, Platform } from 'react-native';
import { emitDialogEvent, type ConfirmActionOptions } from './alertDialogQueue';

export type { ConfirmActionOptions };

/**
 * Displays a cross-platform alert dialog. Uses React Native's `Alert.alert` on native
 * and routes to `AlertDialogHost` on web (with `window.alert` fallback).
 */
export function showAlert(title: string, message?: string): void {
  if (Platform.OS !== 'web') {
    Alert.alert(title, message);
    return;
  }
  if (emitDialogEvent({ kind: 'alert', title, message })) return;
  if (typeof window !== 'undefined' && typeof window.alert === 'function') {
    window.alert(message ? `${title}\n\n${message}` : title);
  }
}

/**
 * Displays a cross-platform confirmation dialog. Uses native `Alert.alert` on iOS/Android
 * and routes to `AlertDialogHost` on web (with `window.confirm` fallback) because
 * React Native Web's `Alert.alert` ignores action buttons.
 */
export function confirmAction(options: ConfirmActionOptions): void {
  if (Platform.OS !== 'web') {
    Alert.alert(options.title, options.message, [
      { text: options.cancelLabel || 'Cancel', style: 'cancel' },
      {
        text: options.confirmLabel || 'OK',
        style: options.destructive ? 'destructive' : 'default',
        onPress: () => {
          void options.onConfirm();
        },
      },
    ]);
    return;
  }
  if (emitDialogEvent({ kind: 'confirm', options })) return;
  if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
    const promptText = options.message ? `${options.title}\n\n${options.message}` : options.title;
    if (window.confirm(promptText)) {
      void options.onConfirm();
    }
  }
}
