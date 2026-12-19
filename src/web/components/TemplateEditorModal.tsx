import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlignCenterHorizontal,
  AlignEndHorizontal,
  AlignStartHorizontal,
  Bug,
  ClipboardPaste,
  Copy,
  Edit3,
  Eye,
  Film,
  Image as ImageIcon,
  Layers,
  Music,
  Redo2,
  TextAlignCenter,
  TextAlignEnd,
  TextAlignStart,
  Trash2,
  Undo2,
  Upload,
  Volume2,
  X,
} from 'lucide-react-native';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useTranslation } from '../i18n';
import type {
  PresentationAudioOverlay,
  PresentationBackground,
  PresentationImageOverlay,
  PresentationTemplateSlide,
  PresentationTextOverlay,
  PresentationTextStyle,
  PresentationVideoOverlay,
} from '../lib/presentation';
import { isEditableEventTarget, isEscapeKey } from '../lib/presentationNavigation';
import { measureTextOverlayInDom } from '../lib/measureSlideText';
import { buildTemplateMediaFolder, pickAndUploadTemplateMedia, type MediaUploadKind } from '../lib/mediaUpload';
import type { AccountCenter } from '../lib/singers';
import type { Song } from '../lib/songs';
import {
  TEMPLATE_FONT_GROUPS,
  adjustElementZIndex,
  applyGroupAlignment,
  applySameDimension,
  buildImportedSongOverlays,
  cloneClipboardItems,
  deleteSelectedElements,
  elementRefKey,
  getCanvasElementBox,
  getSlideZIndexRange,
  insertBlankSlideAfter,
  isElementLocked,
  isOverlayRef,
  moveElementsByDelta,
  pasteClipboardItems,
  reorderSlidesKeepRef,
  resolveSongStyleForKey,
  resolveTemplateFontValue,
  setElementsLocked,
  trimTextOverlaysToContent,
  updateElementBounds,
  type CanvasElementRef,
  type ClipboardOverlayItem,
  type SongStyleKey,
} from '../lib/templateEditorOps';
import {
  duplicateSlideWithFreshIds,
  ensureSongContentStyles,
  getSlideDimensions,
  parseTemplateLayoutJson,
  serializeTemplateLayout,
  type AspectRatio,
  type NormalizedTemplateDraft,
} from '../lib/templateLayout';
import { colors } from '../lib/theme';
import { useWebKeyEvents } from '../lib/webKeyboard';
import { InteractiveTemplateCanvas } from './InteractiveTemplateCanvas';
import { TemplateCenterPicker } from './TemplateCenterPicker';
import {
  PropertyCheckbox,
  PropertyColorField,
  PropertySelect,
  PropertySlider,
} from './TemplatePropertiesControls';
import { TemplateSlideSidebar } from './TemplateSlideSidebar';
import { TemplateSongPickerModal } from './TemplateSongPickerModal';

interface TemplateEditorModalProps {
  visible: boolean;
  isPreviewOpen?: boolean;
  templateId?: string | null;
  isEditingExisting: boolean;
  initialDraft: NormalizedTemplateDraft;
  centers?: AccountCenter[];
  userRole?: 'admin' | 'editor' | 'viewer';
  editableCenterIds?: number[];
  onClose: () => void;
  onSave: (draft: NormalizedTemplateDraft) => Promise<void>;
  onPreview: (draft: NormalizedTemplateDraft, slideIndex: number) => void;
}

interface HistoryState {
  items: NormalizedTemplateDraft[];
  index: number;
}

const MAX_HISTORY_STEPS = 50;
const TEMPLATE_CLIPBOARD_KEY = 'saibhajanstudio-template-clipboard-v1';
const BG_SWATCHES = ['#152D33', '#1A1A2E', '#008080', '#21483B', '#4A2C2A', '#1E293B'];
const TEXT_SWATCHES = ['#ffffff', '#F7F4EC', '#FB7832', '#E6C08B', '#97A338', '#CCCCCC'];

function readWebClipboard(): ClipboardOverlayItem[] {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage?.getItem(TEMPLATE_CLIPBOARD_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ClipboardOverlayItem[]) : [];
  } catch {
    return [];
  }
}

function writeWebClipboard(items: ClipboardOverlayItem[]): void {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return;
  try {
    window.localStorage?.setItem(TEMPLATE_CLIPBOARD_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota / privacy errors
  }
}

const ASPECT_RATIO_OPTIONS: Array<{ label: string; value: AspectRatio }> = [
  { label: '16:9 (1920×1080)', value: '16:9' },
  { label: '4:3 (1600×1200)', value: '4:3' },
];

function NumericField({
  label,
  value,
  disabled = false,
  placeholder,
  onChangeNumber,
}: {
  label: string;
  value: number | null;
  disabled?: boolean;
  placeholder?: string;
  onChangeNumber: (nextValue: number) => void;
}) {
  return (
    <View style={styles.fieldGroup}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        value={disabled || value === null ? '' : String(Math.round(value))}
        editable={!disabled}
        placeholder={placeholder}
        placeholderTextColor="#9CA3AF"
        keyboardType="numeric"
        onChangeText={(raw) => {
          const parsed = Number.parseInt(raw, 10);
          if (Number.isFinite(parsed)) {
            onChangeNumber(parsed);
          }
        }}
        style={[styles.input, disabled && styles.disabledInput]}
      />
    </View>
  );
}

function TextStyleControls({
  styleValue,
  onPatchStyle,
  fontFamilyLabel,
  fontSizeLabel,
  fontStyleLabel,
  colorLabel,
  horizontalAlignLabel,
  verticalAlignLabel,
  alignLeftLabel,
  alignCenterLabel,
  alignRightLabel,
  alignTopLabel,
  alignMiddleLabel,
  alignBottomLabel,
  selectColorLabel,
}: {
  styleValue: PresentationTextStyle;
  onPatchStyle: (patch: Partial<PresentationTextStyle>) => void;
  fontFamilyLabel: string;
  fontSizeLabel: string;
  fontStyleLabel: string;
  colorLabel: string;
  horizontalAlignLabel: string;
  verticalAlignLabel: string;
  alignLeftLabel: string;
  alignCenterLabel: string;
  alignRightLabel: string;
  alignTopLabel: string;
  alignMiddleLabel: string;
  alignBottomLabel: string;
  selectColorLabel: (color: string) => string;
}) {
  const isBold = styleValue.fontWeight === 'bold' || styleValue.fontWeight === '700';
  const isItalic = styleValue.fontStyle === 'italic';
  const currentAlign = styleValue.textAlign || 'center';
  const currentVerticalAlign = styleValue.verticalAlign || 'top';
  const parsedFontSize = Number.parseInt(String(styleValue.fontSize || '28'), 10);
  const displayFontSize = Number.isFinite(parsedFontSize) ? parsedFontSize : 28;
  const resolvedFontValue = resolveTemplateFontValue(styleValue.fontFamily);

  const fontGroups = useMemo(
    () =>
      TEMPLATE_FONT_GROUPS.map((group) => ({
        label: group.label,
        options: group.options.map((opt) => ({
          label: opt.label,
          value: opt.value,
          fontFamily: opt.value || undefined,
        })),
      })),
    [],
  );

  return (
    <>
      <View style={styles.fieldGroup}>
        <Text style={styles.fieldLabel}>{fontFamilyLabel}</Text>
        <PropertySelect
          title={fontFamilyLabel}
          accessibilityLabel={fontFamilyLabel}
          value={resolvedFontValue}
          groups={fontGroups}
          onChange={(nextFont) => onPatchStyle({ fontFamily: nextFont || undefined })}
        />
      </View>

      <View style={styles.twoColRow}>
        <View style={styles.twoColCell}>
          <Text style={styles.fieldLabel}>{fontSizeLabel}</Text>
          <TextInput
            value={String(displayFontSize)}
            keyboardType="numeric"
            onChangeText={(raw) => {
              const parsed = Number.parseInt(raw, 10);
              if (!Number.isFinite(parsed)) return;
              onPatchStyle({ fontSize: `${Math.max(8, parsed)}px` });
            }}
            style={styles.input}
          />
        </View>
        <View style={styles.twoColCell}>
          <Text style={styles.fieldLabel}>{colorLabel}</Text>
          <PropertyColorField
            value={styleValue.color || '#ffffff'}
            onChange={(nextColor) => onPatchStyle({ color: nextColor })}
            presets={TEXT_SWATCHES}
            placeholder="#ffffff"
            fallbackHex="#ffffff"
            accessibilityLabel={colorLabel}
            selectColorLabel={selectColorLabel}
          />
        </View>
      </View>

      <View style={styles.fieldGroup}>
        <Text style={styles.fieldLabel}>{fontStyleLabel}</Text>
        <View style={styles.fontStyleRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected: isBold }}
            onPress={() => onPatchStyle({ fontWeight: isBold ? 'normal' : 'bold' })}
            style={[styles.fontStyleBtn, isBold && styles.fontStyleBtnActive]}
          >
            <Text style={[styles.fontStyleBoldText, isBold && styles.fontStyleBtnTextActive]}>B</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected: isItalic }}
            onPress={() => onPatchStyle({ fontStyle: isItalic ? 'normal' : 'italic' })}
            style={[styles.fontStyleBtn, isItalic && styles.fontStyleBtnActive]}
          >
            <Text style={[styles.fontStyleItalicText, isItalic && styles.fontStyleBtnTextActive]}>I</Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.fieldGroup}>
        <Text style={styles.fieldLabel}>{horizontalAlignLabel}</Text>
        <View style={styles.fontStyleRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={alignLeftLabel}
            accessibilityState={{ selected: currentAlign === 'left' }}
            onPress={() => onPatchStyle({ textAlign: 'left' })}
            style={[styles.fontStyleBtn, currentAlign === 'left' && styles.fontStyleBtnActive]}
          >
            <TextAlignStart size={15} color={currentAlign === 'left' ? '#FFFFFF' : '#374151'} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={alignCenterLabel}
            accessibilityState={{ selected: currentAlign === 'center' }}
            onPress={() => onPatchStyle({ textAlign: 'center' })}
            style={[styles.fontStyleBtn, currentAlign === 'center' && styles.fontStyleBtnActive]}
          >
            <TextAlignCenter size={15} color={currentAlign === 'center' ? '#FFFFFF' : '#374151'} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={alignRightLabel}
            accessibilityState={{ selected: currentAlign === 'right' }}
            onPress={() => onPatchStyle({ textAlign: 'right' })}
            style={[styles.fontStyleBtn, currentAlign === 'right' && styles.fontStyleBtnActive]}
          >
            <TextAlignEnd size={15} color={currentAlign === 'right' ? '#FFFFFF' : '#374151'} />
          </Pressable>
        </View>
      </View>

      <View style={styles.fieldGroup}>
        <Text style={styles.fieldLabel}>{verticalAlignLabel}</Text>
        <View style={styles.fontStyleRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={alignTopLabel}
            accessibilityState={{ selected: currentVerticalAlign === 'top' }}
            onPress={() => onPatchStyle({ verticalAlign: 'top' })}
            style={[
              styles.fontStyleBtn,
              currentVerticalAlign === 'top' && styles.fontStyleBtnActive,
            ]}
          >
            <AlignStartHorizontal
              size={15}
              color={currentVerticalAlign === 'top' ? '#FFFFFF' : '#374151'}
            />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={alignMiddleLabel}
            accessibilityState={{ selected: currentVerticalAlign === 'middle' }}
            onPress={() => onPatchStyle({ verticalAlign: 'middle' })}
            style={[
              styles.fontStyleBtn,
              currentVerticalAlign === 'middle' && styles.fontStyleBtnActive,
            ]}
          >
            <AlignCenterHorizontal
              size={15}
              color={currentVerticalAlign === 'middle' ? '#FFFFFF' : '#374151'}
            />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={alignBottomLabel}
            accessibilityState={{ selected: currentVerticalAlign === 'bottom' }}
            onPress={() => onPatchStyle({ verticalAlign: 'bottom' })}
            style={[
              styles.fontStyleBtn,
              currentVerticalAlign === 'bottom' && styles.fontStyleBtnActive,
            ]}
          >
            <AlignEndHorizontal
              size={15}
              color={currentVerticalAlign === 'bottom' ? '#FFFFFF' : '#374151'}
            />
          </Pressable>
        </View>
      </View>
    </>
  );
}

function newDraftMediaFolderKey(): string {
  return Math.random().toString(36).slice(2, 10) || 'draft';
}

export function TemplateEditorModal({
  visible,
  isPreviewOpen = false,
  templateId,
  isEditingExisting,
  initialDraft,
  centers = [],
  userRole = 'admin',
  editableCenterIds = [],
  onClose,
  onSave,
  onPreview,
}: TemplateEditorModalProps) {
  const { t } = useTranslation();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const isWideWorkspace = windowWidth >= 900;

  const [history, setHistory] = useState<HistoryState>({ items: [initialDraft], index: 0 });
  const [selectedSlideIndex, setSelectedSlideIndex] = useState(0);
  const [selectedElements, setSelectedElements] = useState<CanvasElementRef[]>([]);
  const [clipboard, setClipboard] = useState<ClipboardOverlayItem[]>(() => readWebClipboard());
  const [multiSelectMode, setMultiSelectMode] = useState(false);
  const [debugMode, setDebugMode] = useState(false);
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const [elementMenu, setElementMenu] = useState<{ x: number; y: number; ref: CanvasElementRef } | null>(null);
  const [elementMenuSize, setElementMenuSize] = useState<{ width: number; height: number }>({ width: 172, height: 280 });
  const [stageSize, setStageSize] = useState<{ width: number; height: number } | null>(null);
  const [slideMenuIndex, setSlideMenuIndex] = useState<number | null>(null);
  const [showDiscardConfirm, setShowDiscardConfirm] = useState(false);
  const [editorMode, setEditorMode] = useState<'visual' | 'json'>('visual');
  const [jsonText, setJsonText] = useState('');
  const [showSongPicker, setShowSongPicker] = useState(false);
  const [draftMediaFolderKey, setDraftMediaFolderKey] = useState<string>(newDraftMediaFolderKey);
  const [uploadingField, setUploadingField] = useState<'bg' | 'image' | 'video' | 'audio' | 'bgAudio' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const draft = history.items[history.index] || initialDraft;
  const canUndo = history.index > 0;
  const canRedo = history.index < history.items.length - 1;
  const checkIsDirty = useCallback(() => {
    if (draft === initialDraft) return false;
    return (
      draft.name !== initialDraft.name
      || draft.description !== initialDraft.description
      || draft.isDefault !== initialDraft.isDefault
      || JSON.stringify(draft.centerIds) !== JSON.stringify(initialDraft.centerIds)
      || serializeTemplateLayout(draft) !== serializeTemplateLayout(initialDraft)
    );
  }, [draft, initialDraft]);

  const isAdmin = userRole === 'admin';
  const selectableCenters = useMemo(
    () => (isAdmin ? centers : centers.filter((center) => editableCenterIds.includes(center.id))),
    [isAdmin, centers, editableCenterIds],
  );
  const readOnlyCenterIds = useMemo(() => {
    if (isAdmin) return [];
    const locked = draft.centerIds.filter((id) => !editableCenterIds.includes(id));
    if (draft.centerIds.length === 1) {
      locked.push(draft.centerIds[0]);
    }
    return Array.from(new Set(locked));
  }, [isAdmin, draft.centerIds, editableCenterIds]);

  useEffect(() => {
    if (!visible) return;
    setHistory({ items: [initialDraft], index: 0 });
    setSelectedSlideIndex(0);
    setSelectedElements([]);
    setMultiSelectMode(false);
    setDebugMode(false);
    setEditingTextId(null);
    setElementMenu(null);
    setSlideMenuIndex(null);
    setShowDiscardConfirm(false);
    setEditorMode('visual');
    setJsonText(serializeTemplateLayout(initialDraft));
    setShowSongPicker(false);
    setDraftMediaFolderKey(newDraftMediaFolderKey());
    setUploadingField(null);
    setError(null);
  }, [visible, initialDraft]);

  const mediaFolder = useMemo(
    () => buildTemplateMediaFolder(templateId, draftMediaFolderKey, draft.name),
    [templateId, draftMediaFolderKey, draft.name],
  );

  const handleMediaUpload = useCallback(async (
    field: 'bg' | 'image' | 'video' | 'audio' | 'bgAudio',
    kind: MediaUploadKind,
    onUploaded: (url: string) => void,
  ) => {
    if (uploadingField) return;
    setUploadingField(field);
    setError(null);
    try {
      const uploaded = await pickAndUploadTemplateMedia(kind, mediaFolder);
      if (uploaded?.url) {
        onUploaded(uploaded.url);
      }
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : t('templates.uploadFailed'));
    } finally {
      setUploadingField(null);
    }
  }, [mediaFolder, t, uploadingField]);

  const renderMediaUrlInput = (
    field: 'bg' | 'image' | 'video' | 'audio' | 'bgAudio',
    kind: MediaUploadKind,
    value: string,
    placeholder: string,
    onChangeValue: (url: string) => void,
  ) => {
    const isBusy = uploadingField === field;
    const isDisabled = uploadingField !== null;
    return (
      <View style={styles.urlInputRow}>
        <TextInput
          value={value}
          onChangeText={onChangeValue}
          placeholder={placeholder}
          placeholderTextColor="#9CA3AF"
          autoCapitalize="none"
          style={[styles.input, styles.urlInputFlex]}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('templates.uploadMediaLabel', { kind })}
          accessibilityState={{ disabled: isDisabled, busy: isBusy }}
          disabled={isDisabled}
          onPress={() => void handleMediaUpload(field, kind, onChangeValue)}
          style={[styles.uploadUrlButton, isDisabled && styles.disabledButton]}
        >
          {isBusy
            ? <ActivityIndicator size="small" color={colors.white} />
            : <Upload size={13} color={colors.white} />}
          <Text style={styles.uploadUrlButtonText}>
            {isBusy ? t('templates.uploadingMedia') : t('templates.uploadMedia')}
          </Text>
        </Pressable>
      </View>
    );
  };

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const handleStorage = (event: StorageEvent) => {
      if (event.key !== TEMPLATE_CLIPBOARD_KEY) return;
      setClipboard(readWebClipboard());
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  const currentSlideIndex = Math.min(selectedSlideIndex, Math.max(0, draft.slides.length - 1));
  const currentSlide = draft.slides[currentSlideIndex] || draft.slides[0];
  const isReferenceSlide = currentSlideIndex === draft.referenceSlideIndex;

  const validatedSelections = useMemo(() => {
    if (!currentSlide) return [];
    return selectedElements.filter((ref) => {
      if (ref.kind === 'text') return currentSlide.text?.some((item) => item.id === ref.id);
      if (ref.kind === 'image') return currentSlide.images?.some((item) => item.id === ref.id);
      if (ref.kind === 'video') return currentSlide.videos?.some((item) => item.id === ref.id);
      if (ref.kind === 'audio') return currentSlide.audios?.some((item) => item.id === ref.id);
      return isReferenceSlide;
    });
  }, [selectedElements, currentSlide, isReferenceSlide]);

  const primarySelection = validatedSelections[0] ?? null;

  const selectedBox = useMemo(() => {
    if (!primarySelection || !currentSlide) return null;
    return getCanvasElementBox(currentSlide, primarySelection, draft.aspectRatio);
  }, [primarySelection, currentSlide, draft.aspectRatio]);

  const commitDraft = useCallback(
    (updater: (current: NormalizedTemplateDraft) => NormalizedTemplateDraft) => {
      setHistory((prev) => {
        const current = prev.items[prev.index] || initialDraft;
        const next = updater(current);
        if (next === current) return prev;
        const sliced = prev.items.slice(0, prev.index + 1);
        const appended = [...sliced, next];
        const trimmed = appended.length > MAX_HISTORY_STEPS
          ? appended.slice(appended.length - MAX_HISTORY_STEPS)
          : appended;
        return { items: trimmed, index: trimmed.length - 1 };
      });
    },
    [initialDraft],
  );

  const updateSlideAt = useCallback(
    (slideIndex: number, updater: (slide: PresentationTemplateSlide) => PresentationTemplateSlide) => {
      commitDraft((current) => ({
        ...current,
        slides: current.slides.map((slide, index) => (index === slideIndex ? updater(slide) : slide)),
      }));
    },
    [commitDraft],
  );

  const moveSlideTo = useCallback(
    (fromIndex: number, toIndex: number) => {
      if (fromIndex === toIndex || toIndex < 0) return;
      commitDraft((current) => {
        if (toIndex >= current.slides.length) return current;
        const reordered = reorderSlidesKeepRef(
          current.slides,
          current.referenceSlideIndex,
          fromIndex,
          toIndex,
        );
        return {
          ...current,
          slides: reordered.slides,
          referenceSlideIndex: reordered.referenceSlideIndex,
        };
      });
      setSelectedSlideIndex(toIndex);
      setElementMenu(null);
    },
    [commitDraft],
  );

  const handleSelectCanvasElement = useCallback((ref: CanvasElementRef | null, toggle = false) => {
    setElementMenu(null);
    setSlideMenuIndex(null);
    if (!ref) {
      setSelectedElements([]);
      setEditingTextId(null);
      return;
    }
    if (!toggle) {
      setSelectedElements([ref]);
      if (ref.kind !== 'text') setEditingTextId(null);
      return;
    }
    const targetKey = elementRefKey(ref);
    setSelectedElements((prev) => {
      const exists = prev.some((item) => elementRefKey(item) === targetKey);
      return exists ? prev.filter((item) => elementRefKey(item) !== targetKey) : [...prev, ref];
    });
  }, []);

  const handleUndo = useCallback(() => {
    setHistory((prev) => (prev.index > 0 ? { ...prev, index: prev.index - 1 } : prev));
  }, []);

  const handleRedo = useCallback(() => {
    setHistory((prev) => (prev.index < prev.items.length - 1 ? { ...prev, index: prev.index + 1 } : prev));
  }, []);

  const handleCopySelection = useCallback(() => {
    const items = cloneClipboardItems(currentSlide, validatedSelections);
    if (items.length > 0) {
      setClipboard(items);
      writeWebClipboard(items);
    }
  }, [currentSlide, validatedSelections]);

  const handlePasteClipboard = useCallback(() => {
    const stored = readWebClipboard();
    const itemsToPaste = stored.length > 0 ? stored : clipboard;
    if (itemsToPaste.length === 0) return;
    let nextPasted: CanvasElementRef[] = [];
    updateSlideAt(currentSlideIndex, (slide) => {
      const result = pasteClipboardItems(slide, itemsToPaste, draft.aspectRatio);
      nextPasted = result.pastedRefs;
      return result.slide;
    });
    if (nextPasted.length > 0) {
      setSelectedElements(nextPasted);
    }
  }, [clipboard, currentSlideIndex, draft.aspectRatio, updateSlideAt]);

  const hasDeletableSelection = useMemo(
    () => validatedSelections.some(isOverlayRef),
    [validatedSelections],
  );

  const handleDeleteSelected = useCallback(() => {
    const removable = validatedSelections.filter(isOverlayRef);
    if (removable.length === 0) return;
    updateSlideAt(currentSlideIndex, (slide) => deleteSelectedElements(slide, removable));
    setSelectedElements([]);
    setEditingTextId(null);
    setElementMenu(null);
  }, [validatedSelections, currentSlideIndex, updateSlideAt]);

  const attemptClose = useCallback(() => {
    if (isSaving) return;
    if (elementMenu || slideMenuIndex !== null) {
      setElementMenu(null);
      setSlideMenuIndex(null);
      return;
    }
    if (checkIsDirty()) {
      setShowDiscardConfirm(true);
      return;
    }
    onClose();
  }, [isSaving, elementMenu, slideMenuIndex, checkIsDirty, onClose]);

  const handleSelectSlide = useCallback((idx: number) => {
    setSelectedSlideIndex(idx);
    setSelectedElements([]);
    setEditingTextId(null);
    setElementMenu(null);
  }, []);

  const handleMenuSlideIndexChange = useCallback((nextIndex: number | null) => {
    setElementMenu(null);
    setSlideMenuIndex(nextIndex);
  }, []);

  const handleUpdateElementBounds = useCallback(
    (ref: CanvasElementRef, patch: { x?: number; y?: number; width?: number; height?: number; zIndex?: number }) => {
      updateSlideAt(currentSlideIndex, (slide) =>
        updateElementBounds(slide, ref, patch, draft.aspectRatio),
      );
    },
    [currentSlideIndex, draft.aspectRatio, updateSlideAt],
  );

  const handleMoveSelection = useCallback(
    (dx: number, dy: number) => {
      updateSlideAt(currentSlideIndex, (slide) =>
        moveElementsByDelta(slide, validatedSelections, dx, dy, draft.aspectRatio),
      );
    },
    [currentSlideIndex, draft.aspectRatio, updateSlideAt, validatedSelections],
  );

  const handleStartInlineEdit = useCallback((id: string) => {
    setEditingTextId(id);
  }, []);

  const handleEndInlineEdit = useCallback(() => {
    setEditingTextId(null);
  }, []);

  const handleElementContextMenu = useCallback(
    (ref: CanvasElementRef, cx: number, cy: number) => {
      if (!validatedSelections.some((item) => elementRefKey(item) === elementRefKey(ref))) {
        setSelectedElements([ref]);
      }
      setElementMenu({ x: cx, y: cy, ref });
    },
    [validatedSelections],
  );

  const insertSlideAfter = useCallback(
    (atIndex: number) => {
      let nextSlideIndex = atIndex + 1;
      commitDraft((current) => {
        const res = insertBlankSlideAfter(current.slides, atIndex, current.referenceSlideIndex);
        nextSlideIndex = res.newSlideIndex;
        return {
          ...current,
          slides: res.slides,
          referenceSlideIndex: res.referenceSlideIndex,
        };
      });
      setSelectedSlideIndex(nextSlideIndex);
      setSelectedElements([]);
      setEditingTextId(null);
    },
    [commitDraft],
  );

  const duplicateSlideAt = useCallback(
    (atIndex: number) => {
      const insertAt = atIndex + 1;
      commitDraft((current) => {
        const nextSlides = [...current.slides];
        nextSlides.splice(insertAt, 0, duplicateSlideWithFreshIds(current.slides[atIndex]));
        return {
          ...current,
          slides: nextSlides,
          referenceSlideIndex: current.referenceSlideIndex >= insertAt
            ? current.referenceSlideIndex + 1
            : current.referenceSlideIndex,
        };
      });
      setSelectedSlideIndex(insertAt);
      setSelectedElements([]);
      setEditingTextId(null);
    },
    [commitDraft],
  );

  const removeSlideAt = useCallback(
    (atIndex: number) => {
      if (draft.slides.length <= 1) return;
      commitDraft((current) => {
        if (current.slides.length <= 1) return current;
        const nextSlides = current.slides.filter((_, index) => index !== atIndex);
        let nextReference = current.referenceSlideIndex;
        if (nextReference === atIndex) {
          nextReference = 0;
          nextSlides[0] = ensureSongContentStyles(nextSlides[0], current.aspectRatio);
        } else if (nextReference > atIndex) {
          nextReference -= 1;
        }
        return {
          ...current,
          slides: nextSlides,
          referenceSlideIndex: nextReference,
        };
      });
      setSelectedSlideIndex((prev) => Math.max(0, prev >= atIndex ? prev - 1 : prev));
      setSelectedElements([]);
      setEditingTextId(null);
    },
    [commitDraft, draft.slides.length],
  );

  const setReferenceSlideAt = useCallback(
    (atIndex: number) => {
      commitDraft((current) => ({
        ...current,
        referenceSlideIndex: atIndex,
        slides: current.slides.map((slide, index) =>
          index === atIndex ? ensureSongContentStyles(slide, current.aspectRatio) : slide,
        ),
      }));
    },
    [commitDraft],
  );

  const handleAddCurrentSlide = useCallback(() => insertSlideAfter(currentSlideIndex), [insertSlideAfter, currentSlideIndex]);
  const handleDuplicateCurrentSlide = useCallback(() => duplicateSlideAt(currentSlideIndex), [duplicateSlideAt, currentSlideIndex]);
  const handleSetReferenceCurrentSlide = useCallback(() => setReferenceSlideAt(currentSlideIndex), [setReferenceSlideAt, currentSlideIndex]);
  const handleRemoveCurrentSlide = useCallback(() => removeSlideAt(currentSlideIndex), [removeSlideAt, currentSlideIndex]);

  const updateTextOverlay = useCallback(
    (id: string, patch: Partial<PresentationTextOverlay>) => {
      updateSlideAt(currentSlideIndex, (slide) => ({
        ...slide,
        text: (slide.text || []).map((item) => (item.id === id ? { ...item, ...patch } : item)),
      }));
    },
    [currentSlideIndex, updateSlideAt],
  );

  const handleChangeInlineText = useCallback(
    (id: string, value: string) => updateTextOverlay(id, { content: value }),
    [updateTextOverlay],
  );

  const keyStateRef = useRef({
    draft,
    currentSlide,
    currentSlideIndex,
    validatedSelections,
    editingTextId,
    elementMenu,
    slideMenuIndex,
    showDiscardConfirm,
  });
  keyStateRef.current = {
    draft,
    currentSlide,
    currentSlideIndex,
    validatedSelections,
    editingTextId,
    elementMenu,
    slideMenuIndex,
    showDiscardConfirm,
  };

  useWebKeyEvents(
    (event) => {
      if (isEditableEventTarget(event.target)) {
        if (isEscapeKey(event) && keyStateRef.current.editingTextId) {
          setEditingTextId(null);
          return true;
        }
        return false;
      }

      if (isEscapeKey(event)) {
        if (keyStateRef.current.editingTextId) {
          setEditingTextId(null);
          return true;
        }
        if (keyStateRef.current.elementMenu || keyStateRef.current.slideMenuIndex !== null) {
          setElementMenu(null);
          setSlideMenuIndex(null);
          return true;
        }
        if (keyStateRef.current.showDiscardConfirm) {
          setShowDiscardConfirm(false);
          return true;
        }
        if (keyStateRef.current.validatedSelections.length > 0) {
          setSelectedElements([]);
          return true;
        }
        attemptClose();
        return true;
      }

      const hasMod = event.metaKey || event.ctrlKey;
      const keyLower = event.key.toLowerCase();
      if (hasMod && !event.shiftKey && keyLower === 'z') {
        handleUndo();
        return true;
      }
      if ((hasMod && event.shiftKey && keyLower === 'z') || (hasMod && keyLower === 'y')) {
        handleRedo();
        return true;
      }

      const activeRefs = keyStateRef.current.validatedSelections;
      if (hasMod && keyLower === 'c' && activeRefs.length > 0) {
        handleCopySelection();
        return true;
      }
      if (hasMod && keyLower === 'v') {
        handlePasteClipboard();
        return true;
      }

      const slideIdx = keyStateRef.current.currentSlideIndex;
      const primary = activeRefs[0];
      if (hasMod && primary?.kind === 'text' && (keyLower === 'b' || keyLower === 'i')) {
        updateSlideAt(slideIdx, (slide) => ({
          ...slide,
          text: (slide.text || []).map((item) => {
            if (item.id !== primary.id) return item;
            if (keyLower === 'b') {
              return { ...item, fontWeight: item.fontWeight === 'bold' ? 'normal' : 'bold' };
            }
            return { ...item, fontStyle: item.fontStyle === 'italic' ? 'normal' : 'italic' };
          }),
        }));
        return true;
      }

      const slideCount = keyStateRef.current.draft.slides.length;
      if (activeRefs.length === 0) {
        if (event.key === 'ArrowUp' && slideIdx > 0) {
          if (event.shiftKey) moveSlideTo(slideIdx, slideIdx - 1);
          else setSelectedSlideIndex(slideIdx - 1);
          return true;
        }
        if (event.key === 'ArrowDown' && slideIdx < slideCount - 1) {
          if (event.shiftKey) moveSlideTo(slideIdx, slideIdx + 1);
          else setSelectedSlideIndex(slideIdx + 1);
          return true;
        }
        return false;
      }

      if (event.key === 'Backspace' || event.key === 'Delete') {
        if (activeRefs.some(isOverlayRef)) {
          handleDeleteSelected();
          return true;
        }
        return false;
      }

      const step = event.shiftKey ? 10 : 2;
      if (
        event.key === 'ArrowLeft'
        || event.key === 'ArrowRight'
        || event.key === 'ArrowUp'
        || event.key === 'ArrowDown'
      ) {
        const dx = event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0;
        const dy = event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0;
        const aspect = keyStateRef.current.draft.aspectRatio;
        updateSlideAt(slideIdx, (slide) => moveElementsByDelta(slide, activeRefs, dx, dy, aspect));
        return true;
      }

      return false;
    },
    visible && !isPreviewOpen && editorMode === 'visual' && !showSongPicker,
  );

  function setAspectRatio(aspectRatio: AspectRatio) {
    commitDraft((current) => ({ ...current, aspectRatio }));
  }

  function updateBackground(patch: Partial<PresentationBackground>) {
    updateSlideAt(currentSlideIndex, (slide) => ({
      ...slide,
      background: {
        type: slide.background?.type || 'color',
        value: slide.background?.value || '#152D33',
        opacity: slide.background?.opacity ?? 1,
        ...patch,
      },
    }));
  }

  function nextOverlayZ(): number {
    return getSlideZIndexRange(currentSlide, isReferenceSlide, draft.aspectRatio).max + 1;
  }

  function addTextOverlay() {
    const id = `text-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const item: PresentationTextOverlay = {
      id,
      content: 'Sai Ram',
      x: 120,
      y: 120,
      width: 640,
      height: 120,
      fontSize: '36px',
      fontWeight: 'bold',
      textAlign: 'center',
      color: '#ffffff',
      opacity: 1,
      zIndex: nextOverlayZ(),
    };
    updateSlideAt(currentSlideIndex, (slide) => ({
      ...slide,
      text: [...(slide.text || []), item],
    }));
    setSelectedElements([{ kind: 'text', id }]);
    setDebugMode(false);
  }

  function addImageOverlay() {
    const id = `img-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const item: PresentationImageOverlay = {
      id,
      url: '',
      x: 80,
      y: 80,
      width: 320,
      height: 180,
      opacity: 1,
      zIndex: nextOverlayZ(),
    };
    updateSlideAt(currentSlideIndex, (slide) => ({
      ...slide,
      images: [...(slide.images || []), item],
    }));
    setSelectedElements([{ kind: 'image', id }]);
    setDebugMode(false);
  }

  function addVideoOverlay() {
    const id = `video-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const item: PresentationVideoOverlay = {
      id,
      url: '',
      x: 100,
      y: 100,
      width: 480,
      height: 270,
      opacity: 1,
      autoPlay: true,
      loop: false,
      muted: false,
      hideVideo: false,
      hideAudio: false,
      zIndex: nextOverlayZ(),
    };
    updateSlideAt(currentSlideIndex, (slide) => ({
      ...slide,
      videos: [...(slide.videos || []), item],
    }));
    setSelectedElements([{ kind: 'video', id }]);
    setDebugMode(false);
  }

  function addAudioOverlay() {
    const id = `audio-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const slideNum = currentSlideIndex + 1;
    const item: PresentationAudioOverlay = {
      id,
      url: '',
      x: 80,
      y: 80,
      width: 180,
      height: 80,
      opacity: 1,
      autoPlay: true,
      loop: false,
      volume: 1,
      visualHidden: false,
      playAcrossAllSlides: false,
      startSlide: slideNum,
      endSlide: slideNum,
      zIndex: nextOverlayZ(),
    };
    updateSlideAt(currentSlideIndex, (slide) => ({
      ...slide,
      audios: [...(slide.audios || []), item],
    }));
    setSelectedElements([{ kind: 'audio', id }]);
    setDebugMode(false);
  }

  function updateImageOverlay(id: string, patch: Partial<PresentationImageOverlay>) {
    updateSlideAt(currentSlideIndex, (slide) => ({
      ...slide,
      images: (slide.images || []).map((item) => (item.id === id ? { ...item, ...patch } : item)),
    }));
  }

  function updateVideoOverlay(id: string, patch: Partial<PresentationVideoOverlay>) {
    updateSlideAt(currentSlideIndex, (slide) => ({
      ...slide,
      videos: (slide.videos || []).map((item) => (item.id === id ? { ...item, ...patch } : item)),
    }));
  }

  function updateAudioOverlay(id: string, patch: Partial<PresentationAudioOverlay>) {
    updateSlideAt(currentSlideIndex, (slide) => ({
      ...slide,
      audios: (slide.audios || []).map((item) => (item.id === id ? { ...item, ...patch } : item)),
    }));
  }

  function updateSongStyle(key: SongStyleKey, patch: Partial<PresentationTextStyle>) {
    updateSlideAt(currentSlideIndex, (slide) => {
      const existing = resolveSongStyleForKey(slide, key, draft.aspectRatio);
      return {
        ...slide,
        [key]: { ...existing, ...patch },
      };
    });
  }

  function handleImportSong(song: Song) {
    const newOverlays = buildImportedSongOverlays(song, draft.aspectRatio, nextOverlayZ());
    if (newOverlays.length === 0) {
      setShowSongPicker(false);
      return;
    }
    updateSlideAt(currentSlideIndex, (slide) => ({
      ...slide,
      text: [...(slide.text || []), ...newOverlays],
    }));
    setSelectedElements([{ kind: 'text', id: newOverlays[0].id }]);
    setShowSongPicker(false);
  }

  function switchEditorMode(mode: 'visual' | 'json') {
    if (mode === editorMode) return;
    if (mode === 'json') {
      setJsonText(serializeTemplateLayout(draft));
      setError(null);
      setEditorMode('json');
      return;
    }
    try {
      const parsed = parseTemplateLayoutJson(jsonText);
      commitDraft((current) => ({ ...current, ...parsed }));
      setSelectedSlideIndex(0);
      setSelectedElements([]);
      setEditingTextId(null);
      setError(null);
      setEditorMode('visual');
    } catch {
      setError(t('templates.invalidJson'));
    }
  }

  function resolvedDraft(): NormalizedTemplateDraft | null {
    if (editorMode === 'visual') return draft;
    try {
      return { ...draft, ...parseTemplateLayoutJson(jsonText) };
    } catch {
      setError(t('templates.invalidJson'));
      return null;
    }
  }

  async function handleSave() {
    const candidate = resolvedDraft();
    if (!candidate) return;
    if (!candidate.name.trim()) {
      setError(t('templates.nameRequired'));
      return;
    }
    if (!isAdmin && candidate.centerIds.length === 0) {
      setError(t('templates.centerRequiredForEditor'));
      return;
    }
    setIsSaving(true);
    setError(null);
    try {
      await onSave({ ...candidate, name: candidate.name.trim() });
    } catch (err) {
      setError(err instanceof Error ? err.message : t('templates.unableToSave'));
    } finally {
      setIsSaving(false);
    }
  }

  const songStyleTabs: Array<{ key: SongStyleKey; label: string }> = [
    { key: 'songTitleStyle', label: t('templates.styleTitle') },
    { key: 'songLyricsStyle', label: t('templates.styleLyrics') },
    { key: 'songTranslationStyle', label: t('templates.styleMeaning') },
    { key: 'bottomLeftTextStyle', label: t('templates.styleBottomLeft') },
    { key: 'bottomRightTextStyle', label: t('templates.styleBottomRight') },
  ];

  const isMultiSelect = validatedSelections.length > 1;
  const isPrimaryLocked = Boolean(primarySelection && isElementLocked(currentSlide, primarySelection));
  const allSelectedLocked = validatedSelections.length > 0
    && validatedSelections.every((ref) => isElementLocked(currentSlide, ref));
  const lockMenuTargets = elementMenu
    ? (isMultiSelect ? validatedSelections : [elementMenu.ref])
    : [];
  const areMenuTargetsLocked = lockMenuTargets.length > 0
    && lockMenuTargets.every((ref) => isElementLocked(currentSlide, ref));
  const trimmableTextRefs = elementMenu
    ? (isMultiSelect
        ? validatedSelections.filter((item) => item.kind === 'text')
        : elementMenu.ref.kind === 'text'
          ? [elementMenu.ref]
          : []
      ).filter((ref) => !isElementLocked(currentSlide, ref))
    : [];
  const selectedTextOverlay = primarySelection?.kind === 'text'
    ? currentSlide.text?.find((item) => item.id === primarySelection.id)
    : undefined;
  const selectedImageOverlay = primarySelection?.kind === 'image'
    ? currentSlide.images?.find((item) => item.id === primarySelection.id)
    : undefined;
  const selectedVideoOverlay = primarySelection?.kind === 'video'
    ? currentSlide.videos?.find((item) => item.id === primarySelection.id)
    : undefined;
  const selectedAudioOverlay = primarySelection?.kind === 'audio'
    ? currentSlide.audios?.find((item) => item.id === primarySelection.id)
    : undefined;
  const selectedSongStyle = primarySelection?.kind === 'songStyle'
    ? resolveSongStyleForKey(currentSlide, primarySelection.key, draft.aspectRatio)
    : undefined;

  const slideDims = getSlideDimensions(draft.aspectRatio);
  const canvasMaxWidth = isWideWorkspace
    ? (stageSize ? Math.max(200, stageSize.width - 2) : Math.max(320, windowWidth - 536))
    : Math.max(200, windowWidth - 156);
  const canvasMaxHeight = isWideWorkspace
    ? (stageSize ? Math.max(160, stageSize.height - 2) : Math.max(200, windowHeight - 480))
    : Math.max(180, Math.round(windowHeight * 0.34));

  if (!visible) return null;

  const metadataCard = (
    <View style={styles.card}>
      <View style={styles.fieldGroup}>
        <Text style={styles.fieldLabel}>{t('templates.nameLabel')}</Text>
        <TextInput
          value={draft.name}
          onChangeText={(value) => commitDraft((current) => ({ ...current, name: value }))}
          placeholder={t('templates.namePlaceholder')}
          placeholderTextColor={colors.muted}
          style={styles.input}
        />
      </View>

      <View style={styles.fieldGroup}>
        <Text style={styles.fieldLabel}>{t('templates.descriptionLabel')}</Text>
        <TextInput
          value={draft.description}
          onChangeText={(value) => commitDraft((current) => ({ ...current, description: value }))}
          placeholder={t('templates.descriptionPlaceholder')}
          placeholderTextColor={colors.muted}
          style={styles.input}
        />
      </View>

      <View style={styles.twoColRow}>
        <View style={styles.twoColCell}>
          <Text style={styles.fieldLabel}>{t('templates.aspectRatioLabel')}</Text>
          <PropertySelect
            title={t('templates.aspectRatioLabel')}
            accessibilityLabel={t('templates.aspectRatioLabel')}
            value={draft.aspectRatio}
            options={ASPECT_RATIO_OPTIONS}
            onChange={(nextRatio) => {
              if (nextRatio === '16:9' || nextRatio === '4:3') {
                setAspectRatio(nextRatio);
              }
            }}
          />
        </View>

        <View style={styles.defaultCheckboxWrap}>
          <PropertyCheckbox
            label={t('templates.defaultLabel')}
            checked={draft.isDefault}
            onChange={(checked) => commitDraft((current) => ({ ...current, isDefault: checked }))}
          />
        </View>
      </View>

      {centers.length > 0 || draft.centerIds.length > 0 || !isAdmin ? (
        <TemplateCenterPicker
          compact
          centers={centers}
          selectableCenters={selectableCenters}
          selectedCenterIds={draft.centerIds}
          readOnlyCenterIds={readOnlyCenterIds}
          onChange={(centerIds) => commitDraft((current) => ({ ...current, centerIds }))}
          label={t('templates.centersLabel')}
          hint={isAdmin ? t('templates.centersAdminHint') : t('templates.centersEditorHint')}
        />
      ) : null}
    </View>
  );

  const selectionTitle = isMultiSelect
    ? t('templates.selectedCount', { count: validatedSelections.length })
    : primarySelection?.kind === 'songStyle'
      ? songStyleTabs.find((item) => item.key === primarySelection.key)?.label || ''
      : primarySelection?.kind === 'text'
        ? t('templates.textItemTitle', {
            index: (currentSlide.text?.findIndex((i) => i.id === primarySelection.id) ?? 0) + 1,
          })
        : primarySelection?.kind === 'image'
          ? t('templates.imageItemTitle', {
              index: (currentSlide.images?.findIndex((i) => i.id === primarySelection.id) ?? 0) + 1,
            })
          : primarySelection?.kind === 'video'
            ? t('templates.videoItemTitle', {
                index: (currentSlide.videos?.findIndex((i) => i.id === primarySelection.id) ?? 0) + 1,
              })
            : primarySelection?.kind === 'audio'
              ? t('templates.audioItemTitle', {
                  index: (currentSlide.audios?.findIndex((i) => i.id === primarySelection.id) ?? 0) + 1,
                })
              : '';

  const isSongStyleSelection = !isMultiSelect && primarySelection?.kind === 'songStyle' && Boolean(selectedSongStyle);
  const currentBgType = currentSlide.background?.type || 'color';
  const currentBgOpacityPct = Math.round((currentSlide.background?.opacity ?? 1) * 100);
  const primaryOverlayRotation = isMultiSelect
    ? null
    : (selectedTextOverlay?.rotation
        ?? selectedImageOverlay?.rotation
        ?? selectedVideoOverlay?.rotation
        ?? selectedAudioOverlay?.rotation
        ?? 0);
  const primaryOverlayOpacityPct = isMultiSelect
    ? 50
    : Math.round(
        (selectedTextOverlay?.opacity
          ?? selectedImageOverlay?.opacity
          ?? selectedVideoOverlay?.opacity
          ?? selectedAudioOverlay?.opacity
          ?? 1) * 100,
      );

  function updatePrimaryOverlayVisual(patch: { rotation?: number; opacity?: number }) {
    if (isMultiSelect || !primarySelection || primarySelection.kind === 'songStyle') return;
    if (primarySelection.kind === 'text') {
      updateTextOverlay(primarySelection.id, patch);
    } else if (primarySelection.kind === 'image') {
      updateImageOverlay(primarySelection.id, patch);
    } else if (primarySelection.kind === 'video') {
      updateVideoOverlay(primarySelection.id, patch);
    } else if (primarySelection.kind === 'audio') {
      updateAudioOverlay(primarySelection.id, patch);
    }
  }

  const propertiesPanel = (
    <View style={styles.propertiesCard}>
      <Text style={styles.propertiesHeading}>{t('templates.propertiesHeading')}</Text>

      <View style={styles.propertiesSectionDivider}>
        <Text style={styles.sectionTitle}>{t('templates.backgroundHeading')}</Text>

        <View style={styles.fieldGroup}>
          <Text style={styles.fieldLabel}>{t('templates.backgroundTypeLabel')}</Text>
          <PropertySelect
            title={t('templates.backgroundTypeLabel')}
            accessibilityLabel={t('templates.backgroundTypeLabel')}
            value={currentBgType}
            options={[
              { label: t('templates.bgColor'), value: 'color' },
              { label: t('templates.bgImage'), value: 'image' },
              { label: t('templates.bgVideo'), value: 'video' },
            ]}
            onChange={(nextType) => {
              if (nextType === 'color' || nextType === 'image' || nextType === 'video') {
                updateBackground({
                  type: nextType,
                  value: nextType === 'color' ? '#152D33' : '',
                });
              }
            }}
          />
        </View>

        {currentBgType === 'color' ? (
          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>{t('templates.colorLabel')}</Text>
            <PropertyColorField
              value={currentSlide.background?.value || '#152D33'}
              onChange={(value) => updateBackground({ type: 'color', value })}
              presets={BG_SWATCHES}
              placeholder="#152D33"
              fallbackHex="#152d33"
              accessibilityLabel={t('templates.colorLabel')}
              selectColorLabel={(color) => t('centers.selectColor', { color })}
            />
          </View>
        ) : (
          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>
              {currentBgType === 'video' ? t('templates.bgVideoUrl') : t('templates.bgImageUrl')}
            </Text>
            {renderMediaUrlInput(
              'bg',
              currentBgType === 'video' ? 'video' : 'image',
              currentSlide.background?.value || '',
              'https://...',
              (value) =>
                updateBackground({
                  type: currentBgType === 'video' ? 'video' : 'image',
                  value,
                }),
            )}
          </View>
        )}

        <PropertySlider
          label={t('templates.opacityLabel')}
          displayValue={`${currentBgOpacityPct}%`}
          value={currentBgOpacityPct}
          min={0}
          max={100}
          step={1}
          onChange={(pct) => updateBackground({ opacity: pct / 100 })}
        />
      </View>

      {primarySelection && selectedBox ? (
        <View style={styles.propertiesSectionBody}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>{selectionTitle}</Text>
            <View style={styles.rowGap}>
              {hasDeletableSelection ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={handleDeleteSelected}
                  style={[styles.chipButton, styles.dangerChip]}
                >
                  <Trash2 size={13} color={colors.error} />
                  <Text style={styles.dangerChipText}>{t('templates.deleteElement')}</Text>
                </Pressable>
              ) : null}
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setSelectedElements([]);
                  setEditingTextId(null);
                }}
                style={styles.chipButton}
              >
                <X size={13} color={colors.forestDeep} />
              </Pressable>
            </View>
          </View>

          <PropertyCheckbox
            label={t('templates.lockedLabel')}
            checked={allSelectedLocked}
            onChange={(locked) =>
              updateSlideAt(currentSlideIndex, (slide) =>
                setElementsLocked(slide, validatedSelections, locked, draft.aspectRatio),
              )
            }
          />

          {!isSongStyleSelection ? (
            <>
              <View style={styles.twoColRow}>
                <View style={styles.twoColCell}>
                  <NumericField
                    label={t('templates.xPositionLabel')}
                    value={isMultiSelect ? null : selectedBox.x}
                    disabled={isMultiSelect || isPrimaryLocked}
                    placeholder={isMultiSelect ? t('templates.mixedValue') : undefined}
                    onChangeNumber={(nextX) =>
                      updateSlideAt(currentSlideIndex, (slide) =>
                        updateElementBounds(slide, primarySelection, { x: nextX }, draft.aspectRatio),
                      )
                    }
                  />
                </View>
                <View style={styles.twoColCell}>
                  <NumericField
                    label={t('templates.yPositionLabel')}
                    value={isMultiSelect ? null : selectedBox.y}
                    disabled={isMultiSelect || isPrimaryLocked}
                    placeholder={isMultiSelect ? t('templates.mixedValue') : undefined}
                    onChangeNumber={(nextY) =>
                      updateSlideAt(currentSlideIndex, (slide) =>
                        updateElementBounds(slide, primarySelection, { y: nextY }, draft.aspectRatio),
                      )
                    }
                  />
                </View>
              </View>

              <NumericField
                label={t('templates.rotationLabel')}
                value={primaryOverlayRotation}
                disabled={isMultiSelect || isPrimaryLocked}
                placeholder={isMultiSelect ? t('templates.mixedValue') : undefined}
                onChangeNumber={(rotation) => updatePrimaryOverlayVisual({ rotation })}
              />

              <View style={styles.twoColRow}>
                <View style={styles.twoColCell}>
                  <NumericField
                    label={t('templates.widthLabel')}
                    value={isMultiSelect ? null : selectedBox.width}
                    disabled={isMultiSelect || isPrimaryLocked}
                    placeholder={isMultiSelect ? t('templates.mixedValue') : undefined}
                    onChangeNumber={(nextWidth) =>
                      updateSlideAt(currentSlideIndex, (slide) =>
                        updateElementBounds(
                          slide,
                          primarySelection,
                          { width: nextWidth },
                          draft.aspectRatio,
                        ),
                      )
                    }
                  />
                </View>
                <View style={styles.twoColCell}>
                  <NumericField
                    label={t('templates.heightLabel')}
                    value={isMultiSelect ? null : selectedBox.height}
                    disabled={isMultiSelect || isPrimaryLocked}
                    placeholder={isMultiSelect ? t('templates.mixedValue') : undefined}
                    onChangeNumber={(nextHeight) =>
                      updateSlideAt(currentSlideIndex, (slide) =>
                        updateElementBounds(
                          slide,
                          primarySelection,
                          { height: nextHeight },
                          draft.aspectRatio,
                        ),
                      )
                    }
                  />
                </View>
              </View>

              <PropertySlider
                label={t('templates.opacityLabel')}
                displayValue={isMultiSelect ? t('templates.mixedValue') : `${primaryOverlayOpacityPct}%`}
                value={primaryOverlayOpacityPct}
                min={0}
                max={100}
                step={1}
                disabled={isMultiSelect}
                onChange={(pct) => updatePrimaryOverlayVisual({ opacity: pct / 100 })}
              />

              {!isMultiSelect && primarySelection.kind === 'image' && selectedImageOverlay ? (
                <>
                  <View style={styles.sectionHr} />
                  <View style={styles.fieldGroup}>
                    <Text style={styles.fieldLabel}>{t('templates.bgImageUrl')}</Text>
                    {renderMediaUrlInput(
                      'image',
                      'image',
                      selectedImageOverlay.url,
                      'https://...',
                      (value) => updateImageOverlay(selectedImageOverlay.id, { url: value }),
                    )}
                  </View>
                  <NumericField
                    label={t('templates.zIndexLabel')}
                    value={selectedBox.zIndex}
                    onChangeNumber={(zIndex) =>
                      updateSlideAt(currentSlideIndex, (slide) =>
                        updateElementBounds(slide, primarySelection, { zIndex }, draft.aspectRatio),
                      )
                    }
                  />
                </>
              ) : null}

              {!isMultiSelect && primarySelection.kind === 'video' && selectedVideoOverlay ? (
                <>
                  <View style={styles.sectionHr} />
                  <View style={styles.fieldGroup}>
                    <Text style={styles.fieldLabel}>{t('templates.videoUrlLabel')}</Text>
                    {renderMediaUrlInput(
                      'video',
                      'video',
                      selectedVideoOverlay.url,
                      'https://...',
                      (value) => updateVideoOverlay(selectedVideoOverlay.id, { url: value }),
                    )}
                  </View>
                  <View style={styles.checkboxList}>
                    <PropertyCheckbox
                      label={t('templates.autoPlayLabel')}
                      checked={selectedVideoOverlay.autoPlay ?? true}
                      onChange={(autoPlay) => updateVideoOverlay(selectedVideoOverlay.id, { autoPlay })}
                    />
                    <PropertyCheckbox
                      label={t('templates.loopLabel')}
                      checked={selectedVideoOverlay.loop ?? false}
                      onChange={(loop) => updateVideoOverlay(selectedVideoOverlay.id, { loop })}
                    />
                    <PropertyCheckbox
                      label={t('templates.mutedLabel')}
                      checked={selectedVideoOverlay.muted ?? false}
                      onChange={(muted) => updateVideoOverlay(selectedVideoOverlay.id, { muted })}
                    />
                    <PropertyCheckbox
                      label={t('templates.hideVideoLabel')}
                      checked={selectedVideoOverlay.hideVideo ?? false}
                      onChange={(hideVideo) => updateVideoOverlay(selectedVideoOverlay.id, { hideVideo })}
                    />
                    <PropertyCheckbox
                      label={t('templates.hideAudioLabel')}
                      checked={selectedVideoOverlay.hideAudio ?? false}
                      onChange={(hideAudio) => updateVideoOverlay(selectedVideoOverlay.id, { hideAudio })}
                    />
                  </View>
                  <NumericField
                    label={t('templates.zIndexLabel')}
                    value={selectedBox.zIndex}
                    onChangeNumber={(zIndex) =>
                      updateSlideAt(currentSlideIndex, (slide) =>
                        updateElementBounds(slide, primarySelection, { zIndex }, draft.aspectRatio),
                      )
                    }
                  />
                </>
              ) : null}

              {!isMultiSelect && primarySelection.kind === 'audio' && selectedAudioOverlay ? (
                <>
                  <View style={styles.sectionHr} />
                  <View style={styles.fieldGroup}>
                    <Text style={styles.fieldLabel}>{t('templates.audioUrlLabel')}</Text>
                    {renderMediaUrlInput(
                      'audio',
                      'audio',
                      selectedAudioOverlay.url,
                      'https://...audio.mp3',
                      (value) => updateAudioOverlay(selectedAudioOverlay.id, { url: value }),
                    )}
                  </View>
                  <View style={styles.checkboxList}>
                    <PropertyCheckbox
                      label={t('templates.autoPlayLabel')}
                      checked={selectedAudioOverlay.autoPlay ?? true}
                      onChange={(autoPlay) => updateAudioOverlay(selectedAudioOverlay.id, { autoPlay })}
                    />
                    <PropertyCheckbox
                      label={t('templates.loopLabel')}
                      checked={selectedAudioOverlay.loop ?? false}
                      onChange={(loop) => updateAudioOverlay(selectedAudioOverlay.id, { loop })}
                    />
                    <PropertyCheckbox
                      label={t('templates.hideAudioLabel')}
                      checked={selectedAudioOverlay.visualHidden ?? false}
                      onChange={(visualHidden) =>
                        updateAudioOverlay(selectedAudioOverlay.id, { visualHidden })
                      }
                    />
                    <PropertyCheckbox
                      label={t('templates.playAcrossSlidesLabel')}
                      checked={selectedAudioOverlay.playAcrossAllSlides ?? false}
                      onChange={(playAcrossAllSlides) =>
                        updateAudioOverlay(selectedAudioOverlay.id, { playAcrossAllSlides })
                      }
                    />
                  </View>
                  <PropertySlider
                    label={t('templates.volumeLabel')}
                    displayValue={`${Math.round((selectedAudioOverlay.volume ?? 1) * 100)}%`}
                    value={Math.round((selectedAudioOverlay.volume ?? 1) * 100)}
                    min={0}
                    max={100}
                    step={5}
                    onChange={(pct) => updateAudioOverlay(selectedAudioOverlay.id, { volume: pct / 100 })}
                  />
                  {!selectedAudioOverlay.playAcrossAllSlides ? (
                    <View style={styles.twoColRow}>
                      <View style={styles.twoColCell}>
                        <NumericField
                          label={t('templates.startSlideLabel')}
                          value={selectedAudioOverlay.startSlide ?? currentSlideIndex + 1}
                          onChangeNumber={(parsed) =>
                            updateAudioOverlay(selectedAudioOverlay.id, {
                              startSlide: Math.max(1, Math.min(draft.slides.length, parsed)),
                            })
                          }
                        />
                      </View>
                      <View style={styles.twoColCell}>
                        <NumericField
                          label={t('templates.endSlideLabel')}
                          value={selectedAudioOverlay.endSlide ?? currentSlideIndex + 1}
                          onChangeNumber={(parsed) =>
                            updateAudioOverlay(selectedAudioOverlay.id, {
                              endSlide: Math.max(1, Math.min(draft.slides.length, parsed)),
                            })
                          }
                        />
                      </View>
                    </View>
                  ) : null}
                  <NumericField
                    label={t('templates.zIndexLabel')}
                    value={selectedBox.zIndex}
                    onChangeNumber={(zIndex) =>
                      updateSlideAt(currentSlideIndex, (slide) =>
                        updateElementBounds(slide, primarySelection, { zIndex }, draft.aspectRatio),
                      )
                    }
                  />
                </>
              ) : null}

              {!isMultiSelect && primarySelection.kind === 'text' && selectedTextOverlay ? (
                <>
                  <View style={styles.sectionHr} />
                  <View style={styles.fieldGroup}>
                    <View style={styles.sectionHeader}>
                      <Text style={styles.fieldLabel}>{t('templates.contentLabel')}</Text>
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => setEditingTextId(selectedTextOverlay.id)}
                        style={styles.chipButton}
                      >
                        <Edit3 size={11} color={colors.forestDeep} />
                        <Text style={styles.chipButtonText}>{t('templates.editInline')}</Text>
                      </Pressable>
                    </View>
                    <TextInput
                      value={selectedTextOverlay.content}
                      onChangeText={(value) => updateTextOverlay(selectedTextOverlay.id, { content: value })}
                      placeholder={t('templates.textContentPlaceholder')}
                      placeholderTextColor="#9CA3AF"
                      multiline
                      style={[styles.input, styles.multilineInput]}
                    />
                  </View>
                  <TextStyleControls
                    styleValue={selectedTextOverlay}
                    onPatchStyle={(patch) => updateTextOverlay(selectedTextOverlay.id, patch)}
                    fontFamilyLabel={t('templates.fontFamilyLabel')}
                    fontSizeLabel={t('templates.fontSizeLabel')}
                    fontStyleLabel={t('templates.fontStyleLabel')}
                    colorLabel={t('templates.colorLabel')}
                    horizontalAlignLabel={t('templates.horizontalAlignLabel')}
                    verticalAlignLabel={t('templates.verticalAlignLabel')}
                    alignLeftLabel={t('templates.alignLeft')}
                    alignCenterLabel={t('templates.alignCenter')}
                    alignRightLabel={t('templates.alignRight')}
                    alignTopLabel={t('templates.alignTop')}
                    alignMiddleLabel={t('templates.alignMiddle')}
                    alignBottomLabel={t('templates.alignBottom')}
                    selectColorLabel={(color) => t('centers.selectColor', { color })}
                  />
                  <NumericField
                    label={t('templates.zIndexLabel')}
                    value={selectedBox.zIndex}
                    onChangeNumber={(zIndex) =>
                      updateSlideAt(currentSlideIndex, (slide) =>
                        updateElementBounds(slide, primarySelection, { zIndex }, draft.aspectRatio),
                      )
                    }
                  />
                </>
              ) : null}
            </>
          ) : selectedSongStyle && primarySelection.kind === 'songStyle' ? (
            <>
              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>{t('templates.songStylesHeading')}</Text>
                <PropertySelect
                  title={t('templates.songStylesHeading')}
                  accessibilityLabel={t('templates.songStylesHeading')}
                  value={primarySelection.key}
                  options={songStyleTabs.map((item) => ({ label: item.label, value: item.key }))}
                  onChange={(nextKey) =>
                    setSelectedElements([{ kind: 'songStyle', key: nextKey as SongStyleKey }])
                  }
                />
              </View>

              <View style={styles.twoColRow}>
                <View style={styles.twoColCell}>
                  <NumericField
                    label={t('templates.xPositionLabel')}
                    value={selectedBox.x}
                    disabled={isPrimaryLocked}
                    onChangeNumber={(nextX) =>
                      updateSlideAt(currentSlideIndex, (slide) =>
                        updateElementBounds(slide, primarySelection, { x: nextX }, draft.aspectRatio),
                      )
                    }
                  />
                </View>
                <View style={styles.twoColCell}>
                  <NumericField
                    label={t('templates.yPositionLabel')}
                    value={selectedBox.y}
                    disabled={isPrimaryLocked}
                    onChangeNumber={(nextY) =>
                      updateSlideAt(currentSlideIndex, (slide) =>
                        updateElementBounds(slide, primarySelection, { y: nextY }, draft.aspectRatio),
                      )
                    }
                  />
                </View>
              </View>

              <View style={styles.twoColRow}>
                <View style={styles.twoColCell}>
                  <NumericField
                    label={t('templates.widthLabel')}
                    value={selectedBox.width}
                    disabled={isPrimaryLocked}
                    onChangeNumber={(nextWidth) =>
                      updateSlideAt(currentSlideIndex, (slide) =>
                        updateElementBounds(
                          slide,
                          primarySelection,
                          { width: nextWidth },
                          draft.aspectRatio,
                        ),
                      )
                    }
                  />
                </View>
                <View style={styles.twoColCell}>
                  <NumericField
                    label={t('templates.heightLabel')}
                    value={selectedBox.height}
                    disabled={isPrimaryLocked}
                    onChangeNumber={(nextHeight) =>
                      updateSlideAt(currentSlideIndex, (slide) =>
                        updateElementBounds(
                          slide,
                          primarySelection,
                          { height: nextHeight },
                          draft.aspectRatio,
                        ),
                      )
                    }
                  />
                </View>
              </View>

              <NumericField
                label={t('templates.zIndexLabel')}
                value={selectedBox.zIndex}
                onChangeNumber={(zIndex) =>
                  updateSlideAt(currentSlideIndex, (slide) =>
                    updateElementBounds(slide, primarySelection, { zIndex }, draft.aspectRatio),
                  )
                }
              />

              <View style={styles.sectionHr} />

              <TextStyleControls
                styleValue={selectedSongStyle}
                onPatchStyle={(patch) => updateSongStyle(primarySelection.key, patch)}
                fontFamilyLabel={t('templates.fontFamilyLabel')}
                fontSizeLabel={t('templates.fontSizeLabel')}
                fontStyleLabel={t('templates.fontStyleLabel')}
                colorLabel={t('templates.colorLabel')}
                horizontalAlignLabel={t('templates.horizontalAlignLabel')}
                verticalAlignLabel={t('templates.verticalAlignLabel')}
                alignLeftLabel={t('templates.alignLeft')}
                alignCenterLabel={t('templates.alignCenter')}
                alignRightLabel={t('templates.alignRight')}
                alignTopLabel={t('templates.alignTop')}
                alignMiddleLabel={t('templates.alignMiddle')}
                alignBottomLabel={t('templates.alignBottom')}
                selectColorLabel={(color) => t('centers.selectColor', { color })}
              />
            </>
          ) : null}

          {isMultiSelect ? (
            <>
              <View style={styles.sectionHr} />
              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>{t('templates.groupSizeLabel')}</Text>
                <PropertySelect
                  title={t('templates.groupSizeLabel')}
                  accessibilityLabel={t('templates.groupSizeLabel')}
                  value=""
                  placeholder={t('templates.selectOptionPlaceholder')}
                  options={[
                    { label: t('templates.sameWidth'), value: 'width' },
                    { label: t('templates.sameHeight'), value: 'height' },
                  ]}
                  onChange={(dim) => {
                    if (dim !== 'width' && dim !== 'height') return;
                    updateSlideAt(currentSlideIndex, (slide) =>
                      applySameDimension(slide, validatedSelections, dim, draft.aspectRatio),
                    );
                  }}
                />
              </View>
            </>
          ) : null}
        </View>
      ) : (
        <View style={styles.propertiesSectionBody}>
          <View style={styles.emptySelectionBox}>
            <Text style={styles.emptySelectionText}>{t('templates.selectElementPrompt')}</Text>
            <Text style={styles.emptySelectionSubText}>{t('templates.selectElementSubPrompt')}</Text>
          </View>
          {isReferenceSlide ? (
            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>{t('templates.songStylesHeading')}</Text>
              <PropertySelect
                title={t('templates.songStylesHeading')}
                accessibilityLabel={t('templates.songStylesHeading')}
                value=""
                placeholder={t('templates.selectOptionPlaceholder')}
                options={songStyleTabs.map((item) => ({ label: item.label, value: item.key }))}
                onChange={(nextKey) => {
                  if (!nextKey) return;
                  setSelectedElements([{ kind: 'songStyle', key: nextKey as SongStyleKey }]);
                }}
              />
            </View>
          ) : null}
        </View>
      )}

      <View style={styles.propertiesSectionTopDivider}>
        <Text style={styles.fieldLabel}>{t('templates.bgAudioHeading')}</Text>
        {renderMediaUrlInput(
          'bgAudio',
          'audio',
          draft.backgroundAudio?.url || '',
          'https://...audio.mp3',
          (value) =>
            commitDraft((current) => ({
              ...current,
              backgroundAudio: value.trim()
                ? {
                    id: current.backgroundAudio?.id || 'bg-audio',
                    autoPlay: current.backgroundAudio?.autoPlay ?? true,
                    loop: current.backgroundAudio?.loop ?? true,
                    volume: current.backgroundAudio?.volume ?? 0.5,
                    playAcrossAllSlides: true,
                    ...current.backgroundAudio,
                    url: value,
                  }
                : undefined,
            })),
        )}
        {draft.backgroundAudio?.url ? (
          <View style={styles.checkboxList}>
            <PropertyCheckbox
              label={t('templates.autoPlayLabel')}
              checked={draft.backgroundAudio.autoPlay ?? true}
              onChange={(autoPlay) =>
                commitDraft((current) => ({
                  ...current,
                  backgroundAudio: current.backgroundAudio
                    ? { ...current.backgroundAudio, autoPlay }
                    : undefined,
                }))
              }
            />
            <PropertyCheckbox
              label={t('templates.loopLabel')}
              checked={draft.backgroundAudio.loop ?? true}
              onChange={(loop) =>
                commitDraft((current) => ({
                  ...current,
                  backgroundAudio: current.backgroundAudio
                    ? { ...current.backgroundAudio, loop }
                    : undefined,
                }))
              }
            />
            <PropertySlider
              label={t('templates.volumeLabel')}
              displayValue={`${Math.round((draft.backgroundAudio.volume ?? 0.5) * 100)}%`}
              value={Math.round((draft.backgroundAudio.volume ?? 0.5) * 100)}
              min={0}
              max={100}
              step={5}
              onChange={(pct) =>
                commitDraft((current) => ({
                  ...current,
                  backgroundAudio: current.backgroundAudio
                    ? { ...current.backgroundAudio, volume: pct / 100 }
                    : undefined,
                }))
              }
            />
          </View>
        ) : null}
      </View>
    </View>
  );

  const canvasStage = (
    <View style={[styles.stageColumn, isWideWorkspace && styles.stageColumnWide]}>
      <View style={styles.floatingToolbar}>
        <View style={styles.toolbarHistoryGroup}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('templates.undo')}
            disabled={!canUndo}
            onPress={handleUndo}
            style={[styles.tbSquareBtn, styles.tbSlate, !canUndo && styles.disabledButton]}
          >
            <Undo2 size={13} color={colors.white} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('templates.redo')}
            disabled={!canRedo}
            onPress={handleRedo}
            style={[styles.tbSquareBtn, styles.tbSlate, !canRedo && styles.disabledButton]}
          >
            <Redo2 size={13} color={colors.white} />
          </Pressable>
        </View>
        <View style={styles.toolbarDivider} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('templates.addText')}
          onPress={addTextOverlay}
          style={[styles.tbSquareBtn, styles.tbGreen]}
        >
          <Text style={styles.tbTextGlyph}>T</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('templates.addImage')}
          onPress={addImageOverlay}
          style={[styles.tbSquareBtn, styles.tbBlue]}
        >
          <ImageIcon size={13} color={colors.white} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('templates.addAudio')}
          onPress={addAudioOverlay}
          style={[styles.tbSquareBtn, styles.tbViolet]}
        >
          <Volume2 size={13} color={colors.white} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('templates.addVideo')}
          onPress={addVideoOverlay}
          style={[styles.tbSquareBtn, styles.tbPurple]}
        >
          <Film size={13} color={colors.white} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={() => setShowSongPicker(true)}
          style={[styles.tbPillBtn, styles.tbAmber]}
        >
          <Music size={12} color={colors.white} />
          <Text style={styles.tbWhiteText}>{t('templates.importSong')}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('templates.copyElement')}
          disabled={!validatedSelections.some(isOverlayRef)}
          onPress={handleCopySelection}
          style={[
            styles.tbSquareBtn,
            styles.tbSlate,
            !validatedSelections.some(isOverlayRef) && styles.disabledButton,
          ]}
        >
          <Copy size={13} color={colors.white} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('templates.pasteElement')}
          disabled={clipboard.length === 0}
          onPress={handlePasteClipboard}
          style={[styles.tbSquareBtn, styles.tbTeal, clipboard.length === 0 && styles.disabledButton]}
        >
          <ClipboardPaste size={13} color={colors.white} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('templates.deleteElement')}
          disabled={!hasDeletableSelection}
          onPress={handleDeleteSelected}
          style={[styles.tbSquareBtn, styles.tbRed, !hasDeletableSelection && styles.disabledButton]}
        >
          <Trash2 size={13} color={colors.white} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={() => setMultiSelectMode((prev) => !prev)}
          style={[styles.tbPillBtn, multiSelectMode ? styles.tbBlue : styles.tbSlate]}
        >
          <Layers size={12} color={colors.white} />
          <Text style={styles.tbWhiteText}>{t('templates.multiSelect')}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('templates.preview')}
          disabled={isSaving}
          onPress={() => {
            const candidate = resolvedDraft();
            if (candidate) onPreview(candidate, currentSlideIndex);
          }}
          style={[styles.tbPillBtn, styles.tbNeutral]}
        >
          <Eye size={12} color="#374151" />
          <Text style={styles.tbNeutralText}>{t('templates.preview')}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            setDebugMode((prev) => {
              if (!prev) {
                setSelectedElements([]);
                setEditingTextId(null);
              }
              return !prev;
            });
          }}
          style={[styles.tbPillBtn, debugMode ? styles.tbDebugActive : styles.tbMuted]}
        >
          <Bug size={12} color={debugMode ? '#111827' : colors.white} />
          <Text style={debugMode ? styles.tbDebugActiveText : styles.tbWhiteText}>
            {t('templates.debugMode')}
          </Text>
        </Pressable>
      </View>

      <View style={styles.stageStatusRow}>
        <Text style={styles.stageCounterText}>
          {t('templates.slideCounter', {
            current: currentSlideIndex + 1,
            total: draft.slides.length,
          })}
          {' '}({slideDims.width}×{slideDims.height})
        </Text>
        <View
          style={[
            styles.slideRolePill,
            isReferenceSlide ? styles.slideRoleRefPill : styles.slideRoleStaticPill,
          ]}
        >
          <Text
            style={[
              styles.slideRolePillText,
              isReferenceSlide ? styles.slideRoleRefText : styles.slideRoleStaticText,
            ]}
          >
            {isReferenceSlide ? t('templates.referenceBadge') : t('templates.staticSlideBadge')}
          </Text>
        </View>
      </View>

      <View
        onLayout={
          isWideWorkspace
            ? (event) => {
                const nextW = Math.floor(event.nativeEvent.layout.width);
                const nextH = Math.floor(event.nativeEvent.layout.height);
                if (nextW <= 0 || nextH <= 0) return;
                setStageSize((prev) =>
                  prev && prev.width === nextW && prev.height === nextH
                    ? prev
                    : { width: nextW, height: nextH },
                );
              }
            : undefined
        }
        style={[styles.slideFrame, isWideWorkspace && styles.slideFrameWide]}
      >
        <View style={styles.previewWrap}>
          <InteractiveTemplateCanvas
            slide={currentSlide}
            aspectRatio={draft.aspectRatio}
            showSongOverlay={isReferenceSlide}
            selectedElements={validatedSelections}
            primaryElement={primarySelection}
            multiSelectMode={multiSelectMode}
            editingTextId={editingTextId}
            debugMode={debugMode}
            onSelectElement={handleSelectCanvasElement}
            onUpdateBounds={handleUpdateElementBounds}
            onMoveSelection={handleMoveSelection}
            onStartInlineEdit={handleStartInlineEdit}
            onChangeInlineText={handleChangeInlineText}
            onEndInlineEdit={handleEndInlineEdit}
            onElementContextMenu={handleElementContextMenu}
            maxWidth={canvasMaxWidth}
            maxHeight={canvasMaxHeight}
          />
        </View>
      </View>

      <View style={styles.hintPill}>
        <Text style={styles.hintText}>{t('templates.tapCanvasHint')}</Text>
      </View>
    </View>
  );

  return (
    <>
      <Modal
        visible={Platform.OS === 'web' ? visible : visible && !isPreviewOpen}
        animationType="slide"
        presentationStyle={isWideWorkspace ? 'fullScreen' : 'pageSheet'}
        onRequestClose={Platform.OS === 'web' ? undefined : attemptClose}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalShell}
        >
          <View style={styles.header}>
            <Text numberOfLines={1} style={styles.headerTitle}>
              {isEditingExisting ? t('templates.editTitle') : t('templates.createTitle')}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('common.cancel')}
              disabled={isSaving}
              onPress={attemptClose}
              style={styles.headerIconButton}
            >
              <X size={20} color="#6B7280" />
            </Pressable>
          </View>

          <View style={styles.modeTabBar}>
            <Pressable
              accessibilityRole="button"
              onPress={() => switchEditorMode('visual')}
              style={[styles.modeTab, editorMode === 'visual' && styles.modeTabActive]}
            >
              <Text style={[styles.modeTabText, editorMode === 'visual' && styles.modeTabTextActive]}>
                {t('templates.visualMode')}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => switchEditorMode('json')}
              style={[styles.modeTab, editorMode === 'json' && styles.modeTabActive]}
            >
              <Text style={[styles.modeTabText, editorMode === 'json' && styles.modeTabTextActive]}>
                {t('templates.jsonMode')}
              </Text>
            </Pressable>
          </View>

          {error ? (
            <View style={styles.errorBanner}>
              <Text style={styles.errorBannerText}>{error}</Text>
            </View>
          ) : null}

          {editorMode === 'json' ? (
            <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent}>
              {!isWideWorkspace ? metadataCard : null}
              <View style={styles.card}>
                <Text style={styles.fieldLabel}>{t('templates.layoutJsonLabel')}</Text>
                <TextInput
                  value={jsonText}
                  onChangeText={setJsonText}
                  multiline
                  textAlignVertical="top"
                  autoCapitalize="none"
                  autoCorrect={false}
                  style={[styles.input, styles.jsonInput]}
                />
              </View>
            </ScrollView>
          ) : isWideWorkspace ? (
            <View style={styles.desktopWorkspace}>
              <TemplateSlideSidebar
                slides={draft.slides}
                aspectRatio={draft.aspectRatio}
                selectedSlideIndex={currentSlideIndex}
                referenceSlideIndex={draft.referenceSlideIndex}
                onSelectSlide={handleSelectSlide}
                onMoveSlide={moveSlideTo}
                onAddSlide={handleAddCurrentSlide}
                onDuplicateSlide={handleDuplicateCurrentSlide}
                onSetReferenceSlide={handleSetReferenceCurrentSlide}
                onRemoveSlide={handleRemoveCurrentSlide}
                onInsertSlideAfter={insertSlideAfter}
                onDuplicateSlideAt={duplicateSlideAt}
                onSetReferenceSlideAt={setReferenceSlideAt}
                onRemoveSlideAt={removeSlideAt}
                menuSlideIndex={slideMenuIndex}
                onMenuSlideIndexChange={handleMenuSlideIndexChange}
              />

              <View style={styles.centerPaneWrap}>
                {canvasStage}
              </View>

              <View style={styles.rightInspectorRail}>
                <ScrollView
                  style={styles.fillScroll}
                  contentContainerStyle={styles.rightInspectorContent}
                >
                  {propertiesPanel}
                </ScrollView>
              </View>
            </View>
          ) : (
            <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent}>
              <View style={styles.compactTopSplit}>
                <TemplateSlideSidebar
                  compact
                  maxHeight={Math.max(220, Math.round(windowHeight * 0.36))}
                  slides={draft.slides}
                  aspectRatio={draft.aspectRatio}
                  selectedSlideIndex={currentSlideIndex}
                  referenceSlideIndex={draft.referenceSlideIndex}
                  onSelectSlide={handleSelectSlide}
                  onMoveSlide={moveSlideTo}
                  onAddSlide={handleAddCurrentSlide}
                  onDuplicateSlide={handleDuplicateCurrentSlide}
                  onSetReferenceSlide={handleSetReferenceCurrentSlide}
                  onRemoveSlide={handleRemoveCurrentSlide}
                  onInsertSlideAfter={insertSlideAfter}
                  onDuplicateSlideAt={duplicateSlideAt}
                  onSetReferenceSlideAt={setReferenceSlideAt}
                  onRemoveSlideAt={removeSlideAt}
                />
                <View style={styles.compactCanvasCell}>{canvasStage}</View>
              </View>
              {propertiesPanel}
              {metadataCard}
            </ScrollView>
          )}

          <View style={styles.bottomFooter}>
            {isWideWorkspace ? (
              <>
                <View style={styles.footerMetadataRow}>
                  <View style={styles.footerFieldCol}>
                    <Text style={styles.fieldLabel}>{t('templates.nameLabel')}</Text>
                    <TextInput
                      value={draft.name}
                      onChangeText={(value) => commitDraft((current) => ({ ...current, name: value }))}
                      placeholder={t('templates.namePlaceholder')}
                      placeholderTextColor={colors.muted}
                      style={styles.input}
                    />
                  </View>
                  <View style={styles.footerFieldCol}>
                    <Text style={styles.fieldLabel}>{t('templates.descriptionLabel')}</Text>
                    <TextInput
                      value={draft.description}
                      onChangeText={(value) => commitDraft((current) => ({ ...current, description: value }))}
                      placeholder={t('templates.descriptionPlaceholder')}
                      placeholderTextColor={colors.muted}
                      style={styles.input}
                    />
                  </View>
                  <View style={styles.footerFieldCol}>
                    <Text style={styles.fieldLabel}>{t('templates.aspectRatioLabel')}</Text>
                    <View style={styles.footerAspectRow}>
                      <View style={styles.footerSelectWrap}>
                        <PropertySelect
                          title={t('templates.aspectRatioLabel')}
                          accessibilityLabel={t('templates.aspectRatioLabel')}
                          value={draft.aspectRatio}
                          options={ASPECT_RATIO_OPTIONS}
                          onChange={(nextRatio) => {
                            if (nextRatio === '16:9' || nextRatio === '4:3') {
                              setAspectRatio(nextRatio);
                            }
                          }}
                        />
                      </View>
                      <PropertyCheckbox
                        label={t('templates.defaultLabel')}
                        checked={draft.isDefault}
                        onChange={(checked) =>
                          commitDraft((current) => ({ ...current, isDefault: checked }))
                        }
                      />
                    </View>
                  </View>
                </View>

                {centers.length > 0 || draft.centerIds.length > 0 || !isAdmin ? (
                  <View style={styles.footerCentersSection}>
                    <TemplateCenterPicker
                      centers={centers}
                      selectableCenters={selectableCenters}
                      selectedCenterIds={draft.centerIds}
                      readOnlyCenterIds={readOnlyCenterIds}
                      onChange={(centerIds) => commitDraft((current) => ({ ...current, centerIds }))}
                      label={t('templates.centersLabel')}
                      hint={isAdmin ? t('templates.centersAdminHint') : t('templates.centersEditorHint')}
                    />
                  </View>
                ) : null}
              </>
            ) : null}

            <View style={styles.footerActionsRow}>
              <Pressable
                accessibilityRole="button"
                disabled={isSaving}
                onPress={attemptClose}
                style={[styles.footerCancelButton, isSaving && styles.disabledButton]}
              >
                <Text style={styles.footerCancelText}>{t('common.cancel')}</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={isSaving}
                onPress={() => void handleSave()}
                style={[styles.footerSaveButton, isSaving && styles.disabledButton]}
              >
                {isSaving ? (
                  <ActivityIndicator size="small" color={colors.white} />
                ) : (
                  <Text style={styles.footerSaveText}>{t('common.save')}</Text>
                )}
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>

        {showDiscardConfirm ? (
          <View style={styles.confirmBackdrop}>
            <View style={styles.confirmCard}>
              <Text style={styles.confirmTitle}>{t('templates.discardTitle')}</Text>
              <Text style={styles.confirmBody}>{t('templates.discardBody')}</Text>
              <View style={styles.confirmActions}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setShowDiscardConfirm(false)}
                  style={styles.confirmCancelButton}
                >
                  <Text style={styles.confirmCancelText}>{t('templates.keepEditing')}</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    setShowDiscardConfirm(false);
                    onClose();
                  }}
                  style={styles.confirmDiscardButton}
                >
                  <Text style={styles.confirmDiscardText}>{t('templates.discardChanges')}</Text>
                </Pressable>
              </View>
            </View>
          </View>
        ) : null}
      </Modal>

      <TemplateSongPickerModal
        visible={visible && showSongPicker}
        onClose={() => setShowSongPicker(false)}
        onSelectSong={handleImportSong}
      />

      {elementMenu && primarySelection ? (
        <Modal
          visible
          transparent
          animationType="none"
          onRequestClose={() => setElementMenu(null)}
        >
          <View style={styles.contextMenuOverlay}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('common.cancel')}
              onPress={() => setElementMenu(null)}
              {...(Platform.OS === 'web'
                ? ({
                    onContextMenu: (event: { preventDefault: () => void }) => {
                      event.preventDefault();
                      setElementMenu(null);
                    },
                  } as object)
                : {})}
              style={StyleSheet.absoluteFill}
            />
            <View
              onLayout={(event) => {
                const { width, height } = event.nativeEvent.layout;
                const w = Math.ceil(width);
                const h = Math.ceil(height);
                setElementMenuSize((prev) => (prev.width === w && prev.height === h ? prev : { width: w, height: h }));
              }}
              style={[
                styles.elementContextPopup,
                {
                  left: Math.max(8, Math.min(windowWidth - elementMenuSize.width - 8, elementMenu.x)),
                  top: Math.max(8, Math.min(windowHeight - elementMenuSize.height - 8, elementMenu.y)),
                  maxHeight: Math.max(160, windowHeight - 16),
                },
              ]}
            >
              <ScrollView bounces={false}>
                {(
                  [
                    { action: 'front', label: t('templates.bringFront') },
                    { action: 'forward', label: t('templates.bringForward') },
                    { action: 'backward', label: t('templates.sendBackward') },
                    { action: 'back', label: t('templates.sendBack') },
                  ] as const
                ).map(({ action, label }) => (
                  <Pressable
                    key={action}
                    accessibilityRole="button"
                    onPress={() => {
                      updateSlideAt(currentSlideIndex, (slide) =>
                        adjustElementZIndex(
                          slide,
                          elementMenu.ref,
                          action,
                          isReferenceSlide,
                          draft.aspectRatio,
                        ),
                      );
                      setElementMenu(null);
                    }}
                    style={styles.contextMenuRow}
                  >
                    <Text style={styles.contextMenuText}>{label}</Text>
                  </Pressable>
                ))}
                {lockMenuTargets.length > 0 ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      updateSlideAt(currentSlideIndex, (slide) =>
                        setElementsLocked(
                          slide,
                          lockMenuTargets,
                          !areMenuTargetsLocked,
                          draft.aspectRatio,
                        ),
                      );
                      setElementMenu(null);
                    }}
                    style={styles.contextMenuRow}
                  >
                    <Text style={styles.contextMenuText}>
                      {t(areMenuTargetsLocked ? 'templates.unlockPosition' : 'templates.lockPosition')}
                    </Text>
                  </Pressable>
                ) : null}
                {validatedSelections.some(isOverlayRef) ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      handleCopySelection();
                      setElementMenu(null);
                    }}
                    style={styles.contextMenuRow}
                  >
                    <Text style={styles.contextMenuText}>{t('templates.copyElement')}</Text>
                  </Pressable>
                ) : null}
                {!isMultiSelect && elementMenu.ref.kind === 'image' && (() => {
                  const targetId = elementMenu.ref.id;
                  const targetImg = currentSlide.images?.find((item) => item.id === targetId);
                  if (!targetImg?.url?.trim()) return null;
                  return (
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => {
                        updateSlideAt(currentSlideIndex, (slide) => ({
                          ...slide,
                          background: {
                            type: 'image',
                            value: targetImg.url,
                            opacity: targetImg.opacity ?? 1,
                          },
                          images: (slide.images || []).filter((item) => item.id !== targetImg.id),
                        }));
                        setSelectedElements([]);
                        setElementMenu(null);
                      }}
                      style={styles.contextMenuRow}
                    >
                      <Text style={styles.contextMenuText}>{t('templates.setAsBackground')}</Text>
                    </Pressable>
                  );
                })()}
                {trimmableTextRefs.length > 0 ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      updateSlideAt(currentSlideIndex, (slide) =>
                        trimTextOverlaysToContent(
                          slide,
                          trimmableTextRefs,
                          draft.aspectRatio,
                          measureTextOverlayInDom,
                        ),
                      );
                      setElementMenu(null);
                    }}
                    style={styles.contextMenuRow}
                  >
                    <Text style={styles.contextMenuText}>{t('templates.trimToText')}</Text>
                  </Pressable>
                ) : null}
                {isMultiSelect ? (
                  <>
                    {(
                      [
                        { alignment: 'left', label: t('templates.alignGroupLeft') },
                        { alignment: 'center', label: t('templates.alignGroupCenter') },
                        { alignment: 'right', label: t('templates.alignGroupRight') },
                      ] as const
                    ).map(({ alignment, label }) => (
                      <Pressable
                        key={alignment}
                        accessibilityRole="button"
                        onPress={() => {
                          updateSlideAt(currentSlideIndex, (slide) =>
                            applyGroupAlignment(slide, validatedSelections, alignment, draft.aspectRatio),
                          );
                          setElementMenu(null);
                        }}
                        style={styles.contextMenuRow}
                      >
                        <Text style={styles.contextMenuText}>{label}</Text>
                      </Pressable>
                    ))}
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => {
                        updateSlideAt(currentSlideIndex, (slide) =>
                          applySameDimension(slide, validatedSelections, 'width', draft.aspectRatio),
                        );
                        setElementMenu(null);
                      }}
                      style={styles.contextMenuRow}
                    >
                      <Text style={styles.contextMenuText}>{t('templates.sameWidth')}</Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => {
                        updateSlideAt(currentSlideIndex, (slide) =>
                          applySameDimension(slide, validatedSelections, 'height', draft.aspectRatio),
                        );
                        setElementMenu(null);
                      }}
                      style={styles.contextMenuRow}
                    >
                      <Text style={styles.contextMenuText}>{t('templates.sameHeight')}</Text>
                    </Pressable>
                  </>
                ) : null}
                {hasDeletableSelection ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={handleDeleteSelected}
                    style={styles.contextMenuRow}
                  >
                    <Text style={[styles.contextMenuText, styles.contextMenuDanger]}>
                      {t('templates.deleteElement')}
                    </Text>
                  </Pressable>
                ) : null}
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setElementMenu(null)}
                  style={[styles.contextMenuRow, styles.contextMenuLastRow]}
                >
                  <Text style={styles.contextMenuMuted}>{t('common.cancel')}</Text>
                </Pressable>
              </ScrollView>
            </View>
          </View>
        </Modal>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  modalShell: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
    backgroundColor: '#FFFFFF',
  },
  headerIconButton: {
    padding: 6,
  },
  headerTitle: {
    flex: 1,
    color: '#111827',
    fontSize: 18,
    fontWeight: '700',
  },
  disabledButton: {
    opacity: 0.4,
  },
  modeTabBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
  },
  modeTab: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  modeTabActive: {
    borderBottomColor: '#2563EB',
  },
  modeTabText: {
    color: '#4B5563',
    fontSize: 13,
    fontWeight: '600',
  },
  modeTabTextActive: {
    color: '#2563EB',
  },
  floatingToolbar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    marginBottom: 4,
  },
  toolbarHistoryGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  toolbarDivider: {
    width: 1,
    height: 18,
    backgroundColor: '#D1D5DB',
    marginHorizontal: 2,
  },
  tbSquareBtn: {
    width: 24,
    height: 26,
    borderRadius: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tbPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    height: 26,
    borderRadius: 5,
    paddingHorizontal: 6,
  },
  tbTextGlyph: {
    color: colors.white,
    fontSize: 12,
    fontWeight: '800',
  },
  tbWhiteText: {
    color: colors.white,
    fontSize: 11,
    fontWeight: '600',
  },
  tbNeutralText: {
    color: '#374151',
    fontSize: 11,
    fontWeight: '600',
  },
  tbDebugActiveText: {
    color: '#111827',
    fontSize: 11,
    fontWeight: '700',
  },
  tbSlate: { backgroundColor: '#4B5563' },
  tbGreen: { backgroundColor: '#16A34A' },
  tbBlue: { backgroundColor: '#2563EB' },
  tbViolet: { backgroundColor: '#7C3AED' },
  tbPurple: { backgroundColor: '#9333EA' },
  tbAmber: { backgroundColor: '#D97706' },
  tbTeal: { backgroundColor: '#0D9488' },
  tbRed: { backgroundColor: '#DC2626' },
  tbMuted: { backgroundColor: '#6B7280' },
  tbNeutral: { backgroundColor: '#F3F4F6', borderWidth: 1, borderColor: '#E5E7EB' },
  tbDebugActive: { backgroundColor: '#F59E0B' },
  errorBanner: {
    marginHorizontal: 14,
    marginTop: 8,
    borderRadius: 10,
    backgroundColor: '#FCE8E8',
    borderWidth: 1,
    borderColor: '#E5AAAA',
    padding: 10,
  },
  errorBannerText: {
    color: colors.error,
    fontSize: 13,
    fontWeight: '600',
  },
  desktopWorkspace: {
    flex: 1,
    flexDirection: 'row',
    gap: 10,
    padding: 8,
    backgroundColor: '#FFFFFF',
  },
  centerPaneWrap: {
    flex: 1,
    flexBasis: 0,
    minWidth: 0,
    minHeight: 0,
  },
  fillScroll: {
    flex: 1,
  },
  centerPaneContent: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 4,
  },
  rightInspectorRail: {
    width: 288,
    flexShrink: 0,
    flexGrow: 0,
  },
  rightInspectorContent: {
    gap: 10,
    paddingBottom: 16,
  },
  compactTopSplit: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  compactCanvasCell: {
    flex: 1,
    minWidth: 0,
  },
  stageColumn: {
    width: '100%',
    alignItems: 'center',
    gap: 4,
  },
  stageColumnWide: {
    flex: 1,
    minHeight: 0,
  },
  stageStatusRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  stageCounterText: {
    color: '#6B7280',
    fontSize: 12,
    fontWeight: '600',
  },
  slideRolePill: {
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  slideRoleRefPill: {
    backgroundColor: '#EAB308',
  },
  slideRoleStaticPill: {
    backgroundColor: '#6B7280',
  },
  slideRolePillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  slideRoleRefText: {
    color: '#422006',
  },
  slideRoleStaticText: {
    color: '#FFFFFF',
  },
  slideFrame: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  slideFrameWide: {
    flex: 1,
    minHeight: 0,
  },
  body: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  bodyContent: {
    padding: 12,
    gap: 10,
    paddingBottom: 24,
  },
  card: {
    borderRadius: 10,
    backgroundColor: '#F9FAFB',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    padding: 12,
    gap: 10,
  },
  propertiesCard: {
    borderRadius: 10,
    backgroundColor: '#F9FAFB',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    padding: 14,
    gap: 14,
  },
  propertiesHeading: {
    color: '#111827',
    fontSize: 16,
    fontWeight: '700',
  },
  propertiesSectionDivider: {
    gap: 10,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
  },
  propertiesSectionBody: {
    gap: 10,
  },
  propertiesSectionTopDivider: {
    gap: 8,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: '#E5E7EB',
  },
  emptySelectionBox: {
    paddingVertical: 14,
    alignItems: 'center',
    gap: 6,
  },
  emptySelectionText: {
    color: '#6B7280',
    fontSize: 13,
    textAlign: 'center',
  },
  emptySelectionSubText: {
    color: '#9CA3AF',
    fontSize: 11,
    textAlign: 'center',
  },
  sectionHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  sectionTitle: {
    color: '#374151',
    fontSize: 13,
    fontWeight: '700',
  },
  fieldGroup: {
    gap: 4,
  },
  fieldLabel: {
    color: '#4B5563',
    fontSize: 12,
    fontWeight: '500',
  },
  twoColRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  twoColCell: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  sectionHr: {
    height: 1,
    backgroundColor: '#E5E7EB',
    marginVertical: 2,
  },
  checkboxList: {
    gap: 2,
  },
  fontStyleRow: {
    flexDirection: 'row',
    gap: 6,
  },
  fontStyleBtn: {
    flex: 1,
    height: 32,
    borderWidth: 1,
    borderColor: '#D1D5DB',
    borderRadius: 6,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fontStyleBtnActive: {
    backgroundColor: '#2563EB',
    borderColor: '#2563EB',
  },
  fontStyleBoldText: {
    color: '#374151',
    fontSize: 13,
    fontWeight: '700',
  },
  fontStyleItalicText: {
    color: '#374151',
    fontSize: 13,
    fontStyle: 'italic',
    fontWeight: '600',
  },
  fontStyleBtnTextActive: {
    color: '#FFFFFF',
  },
  defaultCheckboxWrap: {
    paddingTop: 22,
    justifyContent: 'center',
  },
  input: {
    borderWidth: 1,
    borderColor: '#D1D5DB',
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 6,
    color: '#111827',
    backgroundColor: '#FFFFFF',
    fontSize: 13,
  },
  urlInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  urlInputFlex: {
    flex: 1,
    minWidth: 0,
  },
  uploadUrlButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    backgroundColor: colors.forestDeep,
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
    minHeight: 32,
    flexShrink: 0,
  },
  uploadUrlButtonText: {
    color: colors.white,
    fontSize: 11,
    fontWeight: '600',
  },
  disabledInput: {
    opacity: 0.5,
    backgroundColor: '#F3F4F6',
  },
  multilineInput: {
    minHeight: 62,
    textAlignVertical: 'top',
  },
  jsonInput: {
    minHeight: 340,
    fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' }),
    fontSize: 12,
  },
  rowGap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  chipButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#D1D5DB',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  chipButtonText: {
    color: '#374151',
    fontSize: 11,
    fontWeight: '600',
  },
  dangerChip: {
    borderColor: '#E5AAAA',
    backgroundColor: '#FCE8E8',
  },
  dangerChipText: {
    color: colors.error,
    fontSize: 11,
    fontWeight: '600',
  },
  previewWrap: {
    width: '100%',
    position: 'relative',
    alignItems: 'center',
    paddingVertical: 0,
  },
  contextMenuOverlay: {
    flex: 1,
  },
  elementContextPopup: {
    position: 'absolute',
    minWidth: 164,
    borderRadius: 10,
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
    overflow: 'hidden',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.32,
    shadowRadius: 18,
    elevation: 16,
  },
  contextMenuRow: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.08)',
  },
  contextMenuText: {
    color: colors.white,
    fontSize: 12,
    fontWeight: '600',
  },
  contextMenuDanger: {
    color: '#FCA5A5',
  },
  contextMenuLastRow: {
    borderBottomWidth: 0,
  },
  contextMenuMuted: {
    color: 'rgba(255, 255, 255, 0.72)',
    fontSize: 12,
    fontWeight: '600',
  },
  hintPill: {
    backgroundColor: '#F3F4F6',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    alignSelf: 'center',
  },
  hintText: {
    color: '#4B5563',
    fontSize: 11,
    textAlign: 'center',
  },
  bottomFooter: {
    borderTopWidth: 1,
    borderTopColor: '#E5E7EB',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 10,
  },
  footerMetadataRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  footerFieldCol: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  footerAspectRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 10,
  },
  footerSelectWrap: {
    flex: 1,
    minWidth: 140,
  },
  footerCentersSection: {
    borderTopWidth: 1,
    borderTopColor: '#E5E7EB',
    paddingTop: 8,
  },
  footerActionsRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: 8,
  },
  footerCancelButton: {
    borderRadius: 8,
    backgroundColor: '#F3F4F6',
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  footerCancelText: {
    color: '#374151',
    fontSize: 13,
    fontWeight: '600',
  },
  footerSaveButton: {
    borderRadius: 8,
    backgroundColor: '#2563EB',
    paddingHorizontal: 16,
    paddingVertical: 8,
    minWidth: 80,
    alignItems: 'center',
  },
  footerSaveText: {
    color: colors.white,
    fontSize: 13,
    fontWeight: '600',
  },
  confirmBackdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(13, 31, 27, 0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
    zIndex: 9999,
  },
  confirmCard: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: colors.white,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 18,
    gap: 12,
  },
  confirmTitle: {
    color: colors.forestDeep,
    fontSize: 16,
    fontWeight: '700',
  },
  confirmBody: {
    color: colors.ink,
    fontSize: 14,
  },
  confirmActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
  },
  confirmCancelButton: {
    borderRadius: 9,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  confirmCancelText: {
    color: colors.ink,
    fontSize: 13,
    fontWeight: '600',
  },
  confirmDiscardButton: {
    borderRadius: 9,
    backgroundColor: colors.error,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  confirmDiscardText: {
    color: colors.white,
    fontSize: 13,
    fontWeight: '700',
  },
});
