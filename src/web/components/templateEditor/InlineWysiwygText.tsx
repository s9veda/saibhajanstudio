import {
  createElement,
  useEffect,
  useRef,
  type CSSProperties,
  type MutableRefObject,
} from 'react';
import { Platform, StyleSheet, TextInput, View } from 'react-native';
import { nativeHtml, sanitizeSlideHtml } from '../../lib/presentationHtml';
import { templateVerticalJustify } from '../../lib/templateLayout';
import {
  EMPTY_WYSIWYG_SELECTION,
  cssColorToHex6,
  normalizeWysiwygHtml,
  type WysiwygEditorHandle,
  type WysiwygSelectionState,
} from '../../lib/wysiwygHtml';
import { themed } from '@saicommons/drawer';
import { useLatestRef } from '../../hooks/useLatestRef';

interface InlineWysiwygTextProps {
  overlayId: string;
  content: string;
  color: string;
  fontSize: number;
  fontWeight: CSSProperties['fontWeight'];
  fontStyle: 'normal' | 'italic';
  textAlign: 'left' | 'center' | 'right';
  verticalAlign?: 'top' | 'middle' | 'bottom';
  fontFamily?: string;
  lineHeight: number;
  opacity?: number;
  editorHandleRef?: MutableRefObject<WysiwygEditorHandle | null>;
  onChangeContent: (next: string) => void;
  onEndEdit: () => void;
  onSelectionStateChange?: (state: WysiwygSelectionState) => void;
}

function getWebSelectionState(el: HTMLDivElement): WysiwygSelectionState {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return EMPTY_WYSIWYG_SELECTION;
  }
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return EMPTY_WYSIWYG_SELECTION;
  const range = sel.getRangeAt(0);
  if (!el.contains(range.commonAncestorContainer)) return EMPTY_WYSIWYG_SELECTION;

  let bold = false;
  let italic = false;
  let underline = false;
  let color: string | null = null;
  try {
    bold = document.queryCommandState('bold');
    italic = document.queryCommandState('italic');
    underline = document.queryCommandState('underline');
    const rawColor = String(document.queryCommandValue('foreColor') || '');
    color = cssColorToHex6(rawColor);
  } catch {
    // Ignore browser queryCommand errors
  }

  return {
    hasSelection: !sel.isCollapsed,
    bold,
    italic,
    underline,
    color,
  };
}

export function InlineWysiwygText({
  overlayId,
  content,
  color,
  fontSize,
  fontWeight,
  fontStyle,
  textAlign,
  verticalAlign = 'top',
  fontFamily,
  lineHeight,
  opacity = 1,
  editorHandleRef,
  onChangeContent,
  onEndEdit,
  onSelectionStateChange,
}: InlineWysiwygTextProps) {
  const editorRef = useRef<HTMLDivElement | null>(null);
  const lastEmittedRef = useRef<string | null>(null);
  const savedRangeRef = useRef<Range | null>(null);
  const onChangeRef = useLatestRef(onChangeContent);
  const onSelectionRef = useLatestRef(onSelectionStateChange);
  const onEndRef = useLatestRef(onEndEdit);

  // Hydrate contentEditable HTML on mount, overlay switch, or external change
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const el = editorRef.current;
    if (!el) return;
    if (lastEmittedRef.current === content) return;

    const nextHtml = sanitizeSlideHtml(nativeHtml(content));
    if (el.innerHTML !== nextHtml) {
      el.innerHTML = nextHtml;
    }
    lastEmittedRef.current = content;
  }, [overlayId, content]);

  // Focus & move caret to end on mount / overlay switch
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const el = editorRef.current;
    if (!el) return;
    lastEmittedRef.current = null;
    savedRangeRef.current = null;

    const nextHtml = sanitizeSlideHtml(nativeHtml(content));
    el.innerHTML = nextHtml;
    lastEmittedRef.current = content;

    const rafId = requestAnimationFrame(() => {
      el.focus();
      try {
        const range = document.createRange();
        range.selectNodeContents(el);
        range.collapse(false);
        const sel = window.getSelection();
        if (sel) {
          sel.removeAllRanges();
          sel.addRange(range);
          savedRangeRef.current = range.cloneRange();
        }
      } catch {
        // Ignore selection errors
      }
      onSelectionRef.current?.(getWebSelectionState(el));
    });

    return () => {
      cancelAnimationFrame(rafId);
      // The latest callback is the one to notify, so read the ref at cleanup time.
      // eslint-disable-next-line react-hooks/exhaustive-deps
      onSelectionRef.current?.(EMPTY_WYSIWYG_SELECTION);
    };
    // Intentionally run only when switching which overlay is edited
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [overlayId]);

  // Track selection inside editor so toolbar buttons can restore & operate on it
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const handleSelectionChange = () => {
      const el = editorRef.current;
      if (!el) return;
      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0) return;
      const range = sel.getRangeAt(0);
      if (el.contains(range.commonAncestorContainer)) {
        savedRangeRef.current = range.cloneRange();
        onSelectionRef.current?.(getWebSelectionState(el));
      }
    };
    document.addEventListener('selectionchange', handleSelectionChange);
    return () => document.removeEventListener('selectionchange', handleSelectionChange);
  }, [onSelectionRef]);

  // Expose imperative formatting commands to the WYSIWYG toolbar
  useEffect(() => {
    if (Platform.OS !== 'web' || !editorHandleRef) return;

    const emitNormalized = (el: HTMLDivElement) => {
      const normalized = normalizeWysiwygHtml(el.innerHTML);
      lastEmittedRef.current = normalized;
      onChangeRef.current(normalized);
      onSelectionRef.current?.(getWebSelectionState(el));
    };

    const restoreRange = (el: HTMLDivElement): boolean => {
      el.focus();
      const sel = window.getSelection();
      if (!sel) return false;
      const saved = savedRangeRef.current;
      if (saved && el.contains(saved.commonAncestorContainer)) {
        sel.removeAllRanges();
        sel.addRange(saved);
        return !sel.isCollapsed;
      }
      return false;
    };

    const saveCurrentRange = (el: HTMLDivElement) => {
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0) {
        const range = sel.getRangeAt(0);
        if (el.contains(range.commonAncestorContainer)) {
          savedRangeRef.current = range.cloneRange();
        }
      }
    };

    editorHandleRef.current = {
      applyCommand(cmd) {
        const el = editorRef.current;
        if (!el) return false;
        const hasRange = restoreRange(el);
        if (!hasRange) return false;
        try {
          document.execCommand('styleWithCSS', false, 'false');
          if (cmd === 'clear') {
            document.execCommand('removeFormat', false);
          } else {
            document.execCommand(cmd, false);
          }
        } catch {
          return false;
        }
        saveCurrentRange(el);
        emitNormalized(el);
        return true;
      },
      applyColor(hex) {
        const el = editorRef.current;
        if (!el) return false;
        const normalizedHex = cssColorToHex6(hex);
        if (!normalizedHex) return false;
        const hasRange = restoreRange(el);
        if (!hasRange) return false;
        try {
          document.execCommand('styleWithCSS', false, 'false');
          document.execCommand('foreColor', false, `#${normalizedHex}`);
        } catch {
          return false;
        }
        saveCurrentRange(el);
        emitNormalized(el);
        return true;
      },
      focus() {
        editorRef.current?.focus();
      },
    };

    return () => {
      editorHandleRef.current = null;
    };
  }, [editorHandleRef, overlayId, onChangeRef, onSelectionRef]);

  if (Platform.OS !== 'web') {
    return (
      <TextInput
        value={content}
        onChangeText={onChangeContent}
        onBlur={onEndEdit}
        onKeyPress={(event) => {
          if ((event.nativeEvent as { key?: string }).key === 'Escape') {
            onEndEdit();
          }
        }}
        multiline
        autoFocus
        textAlignVertical={
          verticalAlign === 'middle' ? 'center' : verticalAlign === 'bottom' ? 'bottom' : 'top'
        }
        style={[
          styles.nativeInput,
          {
            color,
            fontSize: Math.max(10, fontSize),
            fontWeight: fontWeight as '400' | '700' | 'normal' | 'bold' | undefined,
            fontStyle,
            textAlign,
            ...(fontFamily ? { fontFamily } : {}),
          },
        ]}
      />
    );
  }

  return (
    <View
      style={[
        styles.webContainer,
        { justifyContent: templateVerticalJustify(verticalAlign) },
      ]}
    >
      {createElement('div', {
        ref: editorRef,
        contentEditable: true,
        suppressContentEditableWarning: true,
        role: 'textbox',
        'aria-multiline': true,
        spellCheck: false,
        onInput: (event: { currentTarget: HTMLDivElement }) => {
          const el = event.currentTarget;
          const normalized = normalizeWysiwygHtml(el.innerHTML);
          lastEmittedRef.current = normalized;
          onChangeRef.current(normalized);
        },
        onPaste: (event: {
          preventDefault: () => void;
          clipboardData?: { getData: (type: string) => string };
        }) => {
          event.preventDefault();
          const plain = event.clipboardData?.getData('text/plain') || '';
          if (plain && typeof document !== 'undefined') {
            try {
              document.execCommand('insertText', false, plain);
            } catch {
              // Ignore fallback error
            }
          }
        },
        onKeyDown: (event: {
          key: string;
          stopPropagation: () => void;
          preventDefault: () => void;
        }) => {
          if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            onEndRef.current();
          }
        },
        style: {
          width: '100%',
          minHeight: lineHeight,
          color,
          fontSize,
          fontWeight,
          fontStyle,
          textAlign,
          lineHeight: `${lineHeight}px`,
          opacity,
          ...(fontFamily ? { fontFamily } : {}),
          outline: 'none',
          cursor: 'text',
          whiteSpace: 'pre-wrap',
          wordBreak: 'break-word',
          overflowWrap: 'break-word',
          userSelect: 'text',
          boxSizing: 'border-box',
        } satisfies CSSProperties,
      })}
    </View>
  );
}

const styles = themed(StyleSheet.create({
  webContainer: {
    flex: 1,
    width: '100%',
    height: '100%',
    padding: 0,
    backgroundColor: 'rgba(13, 31, 27, 0.16)',
  },
  nativeInput: {
    flex: 1,
    padding: 2,
    backgroundColor: 'rgba(13, 31, 27, 0.72)',
    borderRadius: 4,
    textAlignVertical: 'top',
  },
}));
