export type ShareOutcome = 'shared' | 'copied' | 'cancelled' | 'unavailable';

export interface SharePayload {
  message?: string;
  title?: string;
  url?: string;
}

export interface WebShareNavigator {
  share?: (data: { title?: string; text?: string; url?: string }) => Promise<void>;
  canShare?: (data: { title?: string; text?: string; url?: string }) => boolean;
  clipboard?: {
    writeText?: (text: string) => Promise<void>;
  };
}

export interface WebShareDocument {
  body?: {
    appendChild: (node: unknown) => void;
    removeChild: (node: unknown) => void;
  } | null;
  createElement?: (tagName: string) => {
    value: string;
    readOnly: boolean;
    style: Record<string, string>;
    focus: () => void;
    select: () => void;
    setSelectionRange?: (start: number, end: number) => void;
  };
  execCommand?: (commandId: string) => boolean;
}

export function formatShareClipboardText(payload: SharePayload): string {
  const message = (payload.message || '').trim();
  const url = (payload.url || '').trim();
  if (message && url && !message.includes(url)) {
    return `${message}\n${url}`;
  }
  return message || url;
}

export function isShareAbortError(error: unknown): boolean {
  return Boolean(error && typeof error === 'object' && 'name' in error && (error as { name?: unknown }).name === 'AbortError');
}

export async function copyTextWithWebApis(
  text: string,
  navigatorObj: WebShareNavigator | undefined = typeof navigator !== 'undefined' ? navigator : undefined,
  documentObj: WebShareDocument | undefined = typeof document !== 'undefined' ? (document as unknown as WebShareDocument) : undefined,
): Promise<boolean> {
  if (!text) return false;

  if (typeof navigatorObj?.clipboard?.writeText === 'function') {
    try {
      await navigatorObj.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to textarea + execCommand fallback when Clipboard API is restricted.
    }
  }

  if (
    documentObj?.body &&
    typeof documentObj.createElement === 'function' &&
    typeof documentObj.execCommand === 'function'
  ) {
    const textarea = documentObj.createElement('textarea');
    textarea.value = text;
    textarea.readOnly = true;
    textarea.style.position = 'fixed';
    textarea.style.top = '0';
    textarea.style.left = '-9999px';
    textarea.style.opacity = '0';
    documentObj.body.appendChild(textarea);
    try {
      textarea.focus();
      textarea.select();
      textarea.setSelectionRange?.(0, text.length);
      return Boolean(documentObj.execCommand('copy'));
    } catch {
      return false;
    } finally {
      documentObj.body.removeChild(textarea);
    }
  }

  return false;
}

/**
 * Shares content on Web via `navigator.share` when permitted, falling back to
 * clipboard copy (or `'unavailable'`) when Web Share is unsupported or blocked.
 */
export async function executeWebShare(
  payload: SharePayload,
  deps: {
    navigatorObj?: WebShareNavigator;
    documentObj?: WebShareDocument;
  } = {},
): Promise<ShareOutcome> {
  const navigatorObj = deps.navigatorObj ?? (typeof navigator !== 'undefined' ? navigator : undefined);
  const documentObj = deps.documentObj ?? (typeof document !== 'undefined' ? (document as unknown as WebShareDocument) : undefined);

  const shareData: { title?: string; text?: string; url?: string } = {};
  if (payload.title) shareData.title = payload.title;
  if (payload.message) shareData.text = payload.message;
  if (payload.url) shareData.url = payload.url;

  if (typeof navigatorObj?.share === 'function' && (shareData.text || shareData.url)) {
    const canInvokeShare = typeof navigatorObj.canShare !== 'function' || (() => {
      try {
        return navigatorObj.canShare(shareData);
      } catch {
        return false;
      }
    })();

    if (canInvokeShare) {
      try {
        await navigatorObj.share(shareData);
        return 'shared';
      } catch (error: unknown) {
        if (isShareAbortError(error)) {
          return 'cancelled';
        }
        // NotAllowedError / TypeError / unsupported desktop context -> fall back to clipboard.
      }
    }
  }

  const text = formatShareClipboardText(payload);
  const copied = await copyTextWithWebApis(text, navigatorObj, documentObj);
  return copied ? 'copied' : 'unavailable';
}
