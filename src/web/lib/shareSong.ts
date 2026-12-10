import { Platform, Share } from 'react-native';
import type { TranslateFn } from '../i18n';
import { formatReferencePitch } from './pitch';
import type { Song } from './songs';
import { executeWebShare, formatShareClipboardText, type ShareOutcome, type SharePayload } from './webShare';

export const SHARE_BASE_URL = 'https://saibhajanstudio.s9veda.org';

export type ShareFeedbackEvent =
  | { type: 'copied'; message: string; title?: string }
  | { type: 'unavailable'; text: string; title?: string };

type ShareFeedbackListener = (event: ShareFeedbackEvent) => void;

const shareFeedbackListeners = new Set<ShareFeedbackListener>();

export function subscribeShareFeedback(listener: ShareFeedbackListener): () => void {
  shareFeedbackListeners.add(listener);
  return () => {
    shareFeedbackListeners.delete(listener);
  };
}

function emitShareFeedback(event: ShareFeedbackEvent) {
  shareFeedbackListeners.forEach((listener) => listener(event));
}

export async function shareContent(payload: SharePayload, t?: TranslateFn): Promise<ShareOutcome> {
  const message = payload.message || payload.url || '';
  if (!message) return 'cancelled';

  if (Platform.OS === 'web') {
    const outcome = await executeWebShare(payload);
    if (outcome === 'copied') {
      emitShareFeedback({
        type: 'copied',
        message: t ? t('common.copiedToClipboard') : 'Copied to clipboard',
        title: payload.title,
      });
    } else if (outcome === 'unavailable') {
      emitShareFeedback({
        type: 'unavailable',
        text: formatShareClipboardText(payload),
        title: payload.title,
      });
    }
    return outcome;
  }

  try {
    const result = await Share.share({
      message,
      ...(payload.title ? { title: payload.title } : {}),
      ...(payload.url ? { url: payload.url } : {}),
    });
    return result.action === Share.dismissedAction ? 'cancelled' : 'shared';
  } catch {
    return 'unavailable';
  }
}

export function shareSong(song: Song, t?: TranslateFn) {
  const gentsLabel = t ? t('common.gents') : 'Gents';
  const ladiesLabel = t ? t('common.ladies') : 'Ladies';
  const pitches = [
    song.refGents ? `${gentsLabel}: ${formatReferencePitch(song.refGents)}` : null,
    song.refLadies ? `${ladiesLabel}: ${formatReferencePitch(song.refLadies)}` : null,
  ].filter(Boolean).join(' • ');
  // Custom-scheme URLs are not linkified by WhatsApp and similar apps, so share an https link.
  const link = `${SHARE_BASE_URL}/song/${encodeURIComponent(song.id)}`;
  const openLine = t ? t('common.openInApp', { link }) : `Open in Sai Bhajan Studio: ${link}`;
  const message = [song.name, pitches, openLine, song.externalSourceUrl].filter(Boolean).join('\n');
  return shareContent({ message, title: song.name }, t);
}
