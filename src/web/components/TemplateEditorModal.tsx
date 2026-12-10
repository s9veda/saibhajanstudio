import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Bug,
  Check,
  ClipboardPaste,
  Copy,
  Edit3,
  Eye,
  Film,
  Layers,
  Music,
  Plus,
  Redo2,
  Trash2,
  Undo2,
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
import type { Song } from '../lib/songs';
import {
  AVAILABLE_TEMPLATE_FONTS,
  adjustElementZIndex,
  applyGroupAlignment,
  applySameDimension,
  buildImportedSongOverlays,
  cloneClipboardItems,
  deleteSelectedElements,
  elementRefKey,
  getCanvasElementBox,
  getSlideZIndexRange,
  isOverlayRef,
  moveElementsByDelta,
  pasteClipboardItems,
  reorderSlidesKeepRef,
  resolveSongStyleForKey,
  updateElementBounds,
  type CanvasElementRef,
  type ClipboardOverlayItem,
  type ElementBox,
  type SlideAlignment,
  type SongStyleKey,
} from '../lib/templateEditorOps';
import {
  createDefaultSlide,
  duplicateSlideWithFreshIds,
  ensureSongContentStyles,
  parseTemplateLayoutJson,
  serializeTemplateLayout,
  type AspectRatio,
  type NormalizedTemplateDraft,
} from '../lib/templateLayout';
import { colors } from '../lib/theme';
import { useWebKeyEvents } from '../lib/webKeyboard';
import { InteractiveTemplateCanvas } from './InteractiveTemplateCanvas';
import { TemplateSlideSidebar } from './TemplateSlideSidebar';
import { TemplateSongPickerModal } from './TemplateSongPickerModal';

interface TemplateEditorModalProps {
  visible: boolean;
  isEditingExisting: boolean;
  initialDraft: NormalizedTemplateDraft;
  onClose: () => void;
  onSave: (draft: NormalizedTemplateDraft) => Promise<void>;
  onPreview: (draft: NormalizedTemplateDraft, slideIndex: number) => void;
}

interface HistoryState {
  items: NormalizedTemplateDraft[];
  index: number;
}

const MAX_HISTORY_STEPS = 50;
const BG_SWATCHES = ['#152D33', '#1A1A2E', '#008080', '#21483B', '#4A2C2A', '#1E293B'];
const TEXT_SWATCHES = ['#ffffff', '#F7F4EC', '#FB7832', '#E6C08B', '#97A338', '#CCCCCC'];
const ALIGNMENTS: SlideAlignment[] = ['left', 'center', 'right', 'top', 'middle', 'bottom'];
const Z_ACTIONS = ['front', 'forward', 'backward', 'back'] as const;

function BoundsInspector({
  box,
  rotation,
  onChangeBounds,
  onChangeRotation,
  positionLabel,
  rotationLabel,
}: {
  box: ElementBox;
  rotation?: number;
  onChangeBounds: (patch: Partial<ElementBox>) => void;
  onChangeRotation?: (degrees: number) => void;
  positionLabel: string;
  rotationLabel: string;
}) {
  const fields: Array<{ key: keyof ElementBox; title: string }> = [
    { key: 'x', title: 'X' },
    { key: 'y', title: 'Y' },
    { key: 'width', title: 'W' },
    { key: 'height', title: 'H' },
    { key: 'zIndex', title: 'Z' },
  ];
  return (
    <View style={styles.fieldGroup}>
      <Text style={styles.fieldLabel}>{positionLabel}</Text>
      <View style={styles.rowGap}>
        {fields.map((field) => (
          <View key={field.key} style={styles.smallField}>
            <Text style={styles.subLabel}>{field.title}</Text>
            <TextInput
              value={String(Math.round(box[field.key]))}
              keyboardType="numeric"
              onChangeText={(value) => {
                const parsed = Number.parseFloat(value);
                if (!Number.isFinite(parsed)) return;
                onChangeBounds({ [field.key]: Math.round(parsed) });
              }}
              style={[styles.input, styles.smallInput]}
            />
          </View>
        ))}
        {onChangeRotation ? (
          <View style={styles.smallField}>
            <Text style={styles.subLabel}>{rotationLabel.slice(0, 3)}</Text>
            <TextInput
              value={String(Math.round(rotation ?? 0))}
              keyboardType="numeric"
              onChangeText={(value) => {
                const parsed = Number.parseFloat(value);
                if (!Number.isFinite(parsed)) return;
                onChangeRotation(Math.round(parsed));
              }}
              style={[styles.input, styles.smallInput]}
            />
          </View>
        ) : null}
      </View>
    </View>
  );
}

function TogglePill({
  label,
  checked,
  onPress,
}: {
  label: string;
  checked: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={[styles.chipButton, checked && styles.chipButtonActive]}
    >
      <Text style={[styles.chipButtonText, checked && styles.chipButtonTextActive]}>{label}</Text>
    </Pressable>
  );
}

function TextStyleControls({
  styleValue,
  opacityValue,
  onPatchStyle,
  onChangeOpacity,
  colorLabel,
  fontSizeLabel,
  fontFamilyLabel,
  opacityLabel,
  boldLabel,
  normalLabel,
  italicLabel,
  selectColorLabel,
}: {
  styleValue: PresentationTextStyle;
  opacityValue?: number;
  onPatchStyle: (patch: Partial<PresentationTextStyle>) => void;
  onChangeOpacity?: (opacity: number) => void;
  colorLabel: string;
  fontSizeLabel: string;
  fontFamilyLabel: string;
  opacityLabel: string;
  boldLabel: string;
  normalLabel: string;
  italicLabel: string;
  selectColorLabel: (color: string) => string;
}) {
  const isBold = styleValue.fontWeight === 'bold' || styleValue.fontWeight === '700';
  const isItalic = styleValue.fontStyle === 'italic';
  const currentAlign = styleValue.textAlign || 'center';

  return (
    <>
      <View style={styles.fieldGroup}>
        <Text style={styles.fieldLabel}>{fontFamilyLabel}</Text>
        <View style={styles.rowGap}>
          {AVAILABLE_TEMPLATE_FONTS.map((font) => {
            const active = (styleValue.fontFamily || '') === font.value;
            return (
              <Pressable
                key={font.label}
                accessibilityRole="button"
                onPress={() => onPatchStyle({ fontFamily: font.value || undefined })}
                style={[styles.chipButton, active && styles.chipButtonActive]}
              >
                <Text style={[styles.chipButtonText, active && styles.chipButtonTextActive]}>
                  {font.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={styles.fieldGroup}>
        <Text style={styles.fieldLabel}>{colorLabel}</Text>
        <View style={styles.swatchRow}>
          {TEXT_SWATCHES.map((swatch) => {
            const active = (styleValue.color || '').toLowerCase() === swatch.toLowerCase();
            return (
              <Pressable
                key={swatch}
                accessibilityRole="button"
                accessibilityLabel={selectColorLabel(swatch)}
                onPress={() => onPatchStyle({ color: swatch })}
                style={[styles.swatch, { backgroundColor: swatch }, active && styles.swatchActive]}
              />
            );
          })}
          <TextInput
            value={styleValue.color || '#ffffff'}
            onChangeText={(value) => onPatchStyle({ color: value })}
            placeholder="#ffffff"
            placeholderTextColor={colors.muted}
            autoCapitalize="none"
            style={[styles.input, styles.hexInput]}
          />
        </View>
      </View>

      <View style={styles.rowGap}>
        <View style={styles.flexField}>
          <Text style={styles.fieldLabel}>{fontSizeLabel}</Text>
          <TextInput
            value={styleValue.fontSize || '28px'}
            onChangeText={(value) => onPatchStyle({ fontSize: value })}
            placeholder="28px"
            placeholderTextColor={colors.muted}
            style={styles.input}
          />
        </View>
        {onChangeOpacity ? (
          <View style={styles.smallField}>
            <Text style={styles.fieldLabel}>{opacityLabel}</Text>
            <TextInput
              value={String(opacityValue ?? 1)}
              keyboardType="decimal-pad"
              onChangeText={(value) => {
                const parsed = Number.parseFloat(value);
                if (!Number.isFinite(parsed)) return;
                onChangeOpacity(Math.min(1, Math.max(0, parsed)));
              }}
              style={[styles.input, styles.smallInput]}
            />
          </View>
        ) : null}
      </View>

      <View style={styles.rowGap}>
        <Pressable
          accessibilityRole="button"
          onPress={() => onPatchStyle({ fontWeight: isBold ? 'normal' : 'bold' })}
          style={[styles.segmentButton, isBold && styles.segmentButtonActive]}
        >
          <Text style={[styles.segmentText, isBold && styles.segmentTextActive]}>
            {isBold ? boldLabel : normalLabel}
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={() => onPatchStyle({ fontStyle: isItalic ? 'normal' : 'italic' })}
          style={[styles.segmentButton, isItalic && styles.segmentButtonActive]}
        >
          <Text style={[styles.segmentText, isItalic && styles.segmentTextActive]}>
            {italicLabel}
          </Text>
        </Pressable>
        {(['left', 'center', 'right'] as const).map((align) => {
          const active = currentAlign === align;
          return (
            <Pressable
              key={align}
              accessibilityRole="button"
              onPress={() => onPatchStyle({ textAlign: align })}
              style={[styles.chipButton, active && styles.chipButtonActive]}
            >
              <Text style={[styles.chipButtonText, active && styles.chipButtonTextActive]}>
                {align[0].toUpperCase()}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </>
  );
}

export function TemplateEditorModal({
  visible,
  isEditingExisting,
  initialDraft,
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
  const [clipboard, setClipboard] = useState<ClipboardOverlayItem[]>([]);
  const [multiSelectMode, setMultiSelectMode] = useState(false);
  const [debugMode, setDebugMode] = useState(false);
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const [elementMenu, setElementMenu] = useState<{ x: number; y: number } | null>(null);
  const [slideMenuIndex, setSlideMenuIndex] = useState<number | null>(null);
  const [showDiscardConfirm, setShowDiscardConfirm] = useState(false);
  const [editorMode, setEditorMode] = useState<'visual' | 'json'>('visual');
  const [jsonText, setJsonText] = useState('');
  const [showSongPicker, setShowSongPicker] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const draft = history.items[history.index] || initialDraft;
  const canUndo = history.index > 0;
  const canRedo = history.index < history.items.length - 1;
  const isDirty = useMemo(
    () =>
      draft.name !== initialDraft.name
      || draft.description !== initialDraft.description
      || draft.isDefault !== initialDraft.isDefault
      || serializeTemplateLayout(draft) !== serializeTemplateLayout(initialDraft),
    [draft, initialDraft],
  );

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
    setError(null);
  }, [visible, initialDraft]);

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
    if (items.length > 0) setClipboard(items);
  }, [currentSlide, validatedSelections]);

  const handlePasteClipboard = useCallback(() => {
    if (clipboard.length === 0) return;
    let nextPasted: CanvasElementRef[] = [];
    updateSlideAt(currentSlideIndex, (slide) => {
      const result = pasteClipboardItems(slide, clipboard, draft.aspectRatio);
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
    if (isDirty) {
      setShowDiscardConfirm(true);
      return;
    }
    onClose();
  }, [isSaving, elementMenu, slideMenuIndex, isDirty, onClose]);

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
    visible && editorMode === 'visual' && !showSongPicker,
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

  function insertSlideAfter(atIndex: number) {
    const insertAt = atIndex + 1;
    commitDraft((current) => {
      const nextSlides = [...current.slides];
      nextSlides.splice(insertAt, 0, createDefaultSlide(current.aspectRatio));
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
  }

  function duplicateSlideAt(atIndex: number) {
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
  }

  function removeSlideAt(atIndex: number) {
    if (draft.slides.length <= 1) return;
    commitDraft((current) => {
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
  }

  function setReferenceSlideAt(atIndex: number) {
    commitDraft((current) => ({
      ...current,
      referenceSlideIndex: atIndex,
      slides: current.slides.map((slide, index) =>
        index === atIndex ? ensureSongContentStyles(slide, current.aspectRatio) : slide,
      ),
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

  function updateTextOverlay(id: string, patch: Partial<PresentationTextOverlay>) {
    updateSlideAt(currentSlideIndex, (slide) => ({
      ...slide,
      text: (slide.text || []).map((item) => (item.id === id ? { ...item, ...patch } : item)),
    }));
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

  const alignLabels: Record<SlideAlignment, string> = {
    left: t('templates.alignLeft'),
    center: t('templates.alignCenter'),
    right: t('templates.alignRight'),
    top: t('templates.alignTop'),
    middle: t('templates.alignMiddle'),
    bottom: t('templates.alignBottom'),
  };

  const zLabels: Record<(typeof Z_ACTIONS)[number], string> = {
    front: t('templates.bringFront'),
    forward: t('templates.bringForward'),
    backward: t('templates.sendBackward'),
    back: t('templates.sendBack'),
  };

  const isMultiSelect = validatedSelections.length > 1;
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

  const canvasMaxWidth = isWideWorkspace
    ? Math.max(460, windowWidth - 490)
    : Math.max(200, windowWidth - 156);
  const canvasMaxHeight = isWideWorkspace
    ? Math.max(400, windowHeight - 170)
    : Math.max(180, Math.round(windowHeight * 0.34));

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

      <View style={styles.rowGap}>
        <View style={styles.flexField}>
          <Text style={styles.fieldLabel}>{t('templates.aspectRatioLabel')}</Text>
          <View style={styles.rowGap}>
            {(['16:9', '4:3'] as const).map((ratio) => {
              const active = draft.aspectRatio === ratio;
              return (
                <Pressable
                  key={ratio}
                  accessibilityRole="button"
                  onPress={() => setAspectRatio(ratio)}
                  style={[styles.segmentButton, active && styles.segmentButtonActive]}
                >
                  <Text style={[styles.segmentText, active && styles.segmentTextActive]}>
                    {ratio}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <Pressable
          accessibilityRole="button"
          onPress={() => commitDraft((current) => ({ ...current, isDefault: !current.isDefault }))}
          style={styles.defaultToggle}
        >
          <View style={[styles.checkbox, draft.isDefault && styles.checkboxChecked]}>
            {draft.isDefault ? <Check size={12} color={colors.white} /> : null}
          </View>
          <Text style={styles.defaultToggleText}>{t('templates.defaultLabel')}</Text>
        </Pressable>
      </View>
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

  const inspectorCard = primarySelection && selectedBox ? (
    <View style={styles.card}>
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

      <View style={styles.fieldGroup}>
        <Text style={styles.fieldLabel}>{t('templates.alignmentLabel')}</Text>
        <View style={styles.rowGap}>
          {ALIGNMENTS.map((alignment) => (
            <Pressable
              key={alignment}
              accessibilityRole="button"
              onPress={() =>
                updateSlideAt(currentSlideIndex, (slide) =>
                  applyGroupAlignment(slide, validatedSelections, alignment, draft.aspectRatio),
                )
              }
              style={styles.chipButton}
            >
              <Text style={styles.chipButtonText}>{alignLabels[alignment]}</Text>
            </Pressable>
          ))}
        </View>
      </View>

      {isMultiSelect ? (
        <View style={styles.fieldGroup}>
          <Text style={styles.fieldLabel}>{t('templates.groupSizeLabel')}</Text>
          <View style={styles.rowGap}>
            <Pressable
              accessibilityRole="button"
              onPress={() =>
                updateSlideAt(currentSlideIndex, (slide) =>
                  applySameDimension(slide, validatedSelections, 'width', draft.aspectRatio),
                )
              }
              style={styles.chipButton}
            >
              <Text style={styles.chipButtonText}>{t('templates.sameWidth')}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() =>
                updateSlideAt(currentSlideIndex, (slide) =>
                  applySameDimension(slide, validatedSelections, 'height', draft.aspectRatio),
                )
              }
              style={styles.chipButton}
            >
              <Text style={styles.chipButtonText}>{t('templates.sameHeight')}</Text>
            </Pressable>
          </View>
        </View>
      ) : (
        <View style={styles.fieldGroup}>
          <Text style={styles.fieldLabel}>{t('templates.layerOrderLabel')}</Text>
          <View style={styles.rowGap}>
            {Z_ACTIONS.map((action) => (
              <Pressable
                key={action}
                accessibilityRole="button"
                onPress={() =>
                  updateSlideAt(currentSlideIndex, (slide) =>
                    adjustElementZIndex(
                      slide,
                      primarySelection,
                      action,
                      isReferenceSlide,
                      draft.aspectRatio,
                    ),
                  )
                }
                style={styles.chipButton}
              >
                {action === 'front' || action === 'forward' ? (
                  <ArrowUp size={12} color={colors.forestDeep} />
                ) : (
                  <ArrowDown size={12} color={colors.forestDeep} />
                )}
                <Text style={styles.chipButtonText}>{zLabels[action]}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      )}

      {!isMultiSelect && primarySelection.kind === 'songStyle' && selectedSongStyle ? (
        <>
          <View style={styles.rowGap}>
            {songStyleTabs.map((item) => {
              const active = primarySelection.key === item.key;
              return (
                <Pressable
                  key={item.key}
                  accessibilityRole="button"
                  onPress={() => setSelectedElements([{ kind: 'songStyle', key: item.key }])}
                  style={[styles.chipButton, active && styles.chipButtonActive]}
                >
                  <Text style={[styles.chipButtonText, active && styles.chipButtonTextActive]}>
                    {item.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <TextStyleControls
            styleValue={selectedSongStyle}
            onPatchStyle={(patch) => updateSongStyle(primarySelection.key, patch)}
            colorLabel={t('templates.colorLabel')}
            fontSizeLabel={t('templates.fontSizeLabel')}
            fontFamilyLabel={t('templates.fontFamilyLabel')}
            opacityLabel={t('templates.opacityLabel')}
            boldLabel={t('templates.boldLabel')}
            normalLabel={t('templates.normalLabel')}
            italicLabel={t('templates.italicLabel')}
            selectColorLabel={(color) => t('centers.selectColor', { color })}
          />
          <BoundsInspector
            positionLabel={t('templates.positionLabel')}
            rotationLabel={t('templates.rotationLabel')}
            box={selectedBox}
            onChangeBounds={(patch) =>
              updateSlideAt(currentSlideIndex, (slide) =>
                updateElementBounds(slide, primarySelection, patch, draft.aspectRatio),
              )
            }
          />
        </>
      ) : null}

      {!isMultiSelect && primarySelection.kind === 'text' && selectedTextOverlay ? (
        <>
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
              placeholderTextColor={colors.muted}
              multiline
              style={[styles.input, styles.multilineInput]}
            />
          </View>
          <TextStyleControls
            styleValue={selectedTextOverlay}
            opacityValue={selectedTextOverlay.opacity}
            onPatchStyle={(patch) => updateTextOverlay(selectedTextOverlay.id, patch)}
            onChangeOpacity={(opacity) => updateTextOverlay(selectedTextOverlay.id, { opacity })}
            colorLabel={t('templates.colorLabel')}
            fontSizeLabel={t('templates.fontSizeLabel')}
            fontFamilyLabel={t('templates.fontFamilyLabel')}
            opacityLabel={t('templates.opacityLabel')}
            boldLabel={t('templates.boldLabel')}
            normalLabel={t('templates.normalLabel')}
            italicLabel={t('templates.italicLabel')}
            selectColorLabel={(color) => t('centers.selectColor', { color })}
          />
          <BoundsInspector
            positionLabel={t('templates.positionLabel')}
            rotationLabel={t('templates.rotationLabel')}
            box={selectedBox}
            rotation={selectedTextOverlay.rotation}
            onChangeBounds={(patch) =>
              updateSlideAt(currentSlideIndex, (slide) =>
                updateElementBounds(slide, primarySelection, patch, draft.aspectRatio),
              )
            }
            onChangeRotation={(rotation) => updateTextOverlay(selectedTextOverlay.id, { rotation })}
          />
        </>
      ) : null}

      {!isMultiSelect && primarySelection.kind === 'image' && selectedImageOverlay ? (
        <>
          <View style={styles.rowGap}>
            <View style={styles.flexField}>
              <Text style={styles.fieldLabel}>{t('templates.bgImageUrl')}</Text>
              <TextInput
                value={selectedImageOverlay.url}
                onChangeText={(value) => updateImageOverlay(selectedImageOverlay.id, { url: value })}
                placeholder="https://..."
                placeholderTextColor={colors.muted}
                autoCapitalize="none"
                style={styles.input}
              />
            </View>
            <View style={styles.smallField}>
              <Text style={styles.fieldLabel}>{t('templates.opacityLabel')}</Text>
              <TextInput
                value={String(selectedImageOverlay.opacity ?? 1)}
                keyboardType="decimal-pad"
                onChangeText={(value) => {
                  const parsed = Number.parseFloat(value);
                  if (!Number.isFinite(parsed)) return;
                  updateImageOverlay(selectedImageOverlay.id, {
                    opacity: Math.min(1, Math.max(0, parsed)),
                  });
                }}
                style={[styles.input, styles.smallInput]}
              />
            </View>
          </View>
          <BoundsInspector
            positionLabel={t('templates.positionLabel')}
            rotationLabel={t('templates.rotationLabel')}
            box={selectedBox}
            rotation={selectedImageOverlay.rotation}
            onChangeBounds={(patch) =>
              updateSlideAt(currentSlideIndex, (slide) =>
                updateElementBounds(slide, primarySelection, patch, draft.aspectRatio),
              )
            }
            onChangeRotation={(rotation) => updateImageOverlay(selectedImageOverlay.id, { rotation })}
          />
        </>
      ) : null}

      {!isMultiSelect && primarySelection.kind === 'video' && selectedVideoOverlay ? (
        <>
          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>{t('templates.videoUrlLabel')}</Text>
            <TextInput
              value={selectedVideoOverlay.url}
              onChangeText={(value) => updateVideoOverlay(selectedVideoOverlay.id, { url: value })}
              placeholder="https://..."
              placeholderTextColor={colors.muted}
              autoCapitalize="none"
              style={styles.input}
            />
          </View>
          <View style={styles.rowGap}>
            <TogglePill
              label={t('templates.autoPlayLabel')}
              checked={selectedVideoOverlay.autoPlay ?? true}
              onPress={() =>
                updateVideoOverlay(selectedVideoOverlay.id, {
                  autoPlay: !(selectedVideoOverlay.autoPlay ?? true),
                })
              }
            />
            <TogglePill
              label={t('templates.loopLabel')}
              checked={selectedVideoOverlay.loop ?? false}
              onPress={() =>
                updateVideoOverlay(selectedVideoOverlay.id, { loop: !selectedVideoOverlay.loop })
              }
            />
            <TogglePill
              label={t('templates.mutedLabel')}
              checked={selectedVideoOverlay.muted ?? false}
              onPress={() =>
                updateVideoOverlay(selectedVideoOverlay.id, { muted: !selectedVideoOverlay.muted })
              }
            />
            <TogglePill
              label={t('templates.hideVideoLabel')}
              checked={selectedVideoOverlay.hideVideo ?? false}
              onPress={() =>
                updateVideoOverlay(selectedVideoOverlay.id, {
                  hideVideo: !selectedVideoOverlay.hideVideo,
                })
              }
            />
            <TogglePill
              label={t('templates.hideAudioLabel')}
              checked={selectedVideoOverlay.hideAudio ?? false}
              onPress={() =>
                updateVideoOverlay(selectedVideoOverlay.id, {
                  hideAudio: !selectedVideoOverlay.hideAudio,
                })
              }
            />
          </View>
          <BoundsInspector
            positionLabel={t('templates.positionLabel')}
            rotationLabel={t('templates.rotationLabel')}
            box={selectedBox}
            rotation={selectedVideoOverlay.rotation}
            onChangeBounds={(patch) =>
              updateSlideAt(currentSlideIndex, (slide) =>
                updateElementBounds(slide, primarySelection, patch, draft.aspectRatio),
              )
            }
            onChangeRotation={(rotation) => updateVideoOverlay(selectedVideoOverlay.id, { rotation })}
          />
        </>
      ) : null}

      {!isMultiSelect && primarySelection.kind === 'audio' && selectedAudioOverlay ? (
        <>
          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>{t('templates.audioUrlLabel')}</Text>
            <TextInput
              value={selectedAudioOverlay.url}
              onChangeText={(value) => updateAudioOverlay(selectedAudioOverlay.id, { url: value })}
              placeholder="https://...audio.mp3"
              placeholderTextColor={colors.muted}
              autoCapitalize="none"
              style={styles.input}
            />
          </View>
          <View style={styles.rowGap}>
            <TogglePill
              label={t('templates.autoPlayLabel')}
              checked={selectedAudioOverlay.autoPlay ?? true}
              onPress={() =>
                updateAudioOverlay(selectedAudioOverlay.id, {
                  autoPlay: !(selectedAudioOverlay.autoPlay ?? true),
                })
              }
            />
            <TogglePill
              label={t('templates.loopLabel')}
              checked={selectedAudioOverlay.loop ?? false}
              onPress={() =>
                updateAudioOverlay(selectedAudioOverlay.id, { loop: !selectedAudioOverlay.loop })
              }
            />
            <TogglePill
              label={t('templates.playAcrossSlidesLabel')}
              checked={selectedAudioOverlay.playAcrossAllSlides ?? false}
              onPress={() =>
                updateAudioOverlay(selectedAudioOverlay.id, {
                  playAcrossAllSlides: !selectedAudioOverlay.playAcrossAllSlides,
                })
              }
            />
            <TogglePill
              label={t('templates.hideAudioLabel')}
              checked={selectedAudioOverlay.visualHidden ?? false}
              onPress={() =>
                updateAudioOverlay(selectedAudioOverlay.id, {
                  visualHidden: !selectedAudioOverlay.visualHidden,
                })
              }
            />
          </View>
          <View style={styles.rowGap}>
            <View style={styles.smallField}>
              <Text style={styles.fieldLabel}>{t('templates.volumeLabel')}</Text>
              <TextInput
                value={String(selectedAudioOverlay.volume ?? 1)}
                keyboardType="decimal-pad"
                onChangeText={(value) => {
                  const parsed = Number.parseFloat(value);
                  if (!Number.isFinite(parsed)) return;
                  updateAudioOverlay(selectedAudioOverlay.id, {
                    volume: Math.min(1, Math.max(0, parsed)),
                  });
                }}
                style={[styles.input, styles.smallInput]}
              />
            </View>
            {!selectedAudioOverlay.playAcrossAllSlides ? (
              <>
                <View style={styles.smallField}>
                  <Text style={styles.fieldLabel}>{t('templates.startSlideLabel')}</Text>
                  <TextInput
                    value={String(selectedAudioOverlay.startSlide ?? currentSlideIndex + 1)}
                    keyboardType="numeric"
                    onChangeText={(value) => {
                      const parsed = Number.parseInt(value, 10);
                      if (!Number.isFinite(parsed)) return;
                      updateAudioOverlay(selectedAudioOverlay.id, {
                        startSlide: Math.max(1, Math.min(draft.slides.length, parsed)),
                      });
                    }}
                    style={[styles.input, styles.smallInput]}
                  />
                </View>
                <View style={styles.smallField}>
                  <Text style={styles.fieldLabel}>{t('templates.endSlideLabel')}</Text>
                  <TextInput
                    value={String(selectedAudioOverlay.endSlide ?? currentSlideIndex + 1)}
                    keyboardType="numeric"
                    onChangeText={(value) => {
                      const parsed = Number.parseInt(value, 10);
                      if (!Number.isFinite(parsed)) return;
                      updateAudioOverlay(selectedAudioOverlay.id, {
                        endSlide: Math.max(1, Math.min(draft.slides.length, parsed)),
                      });
                    }}
                    style={[styles.input, styles.smallInput]}
                  />
                </View>
              </>
            ) : null}
          </View>
          <BoundsInspector
            positionLabel={t('templates.positionLabel')}
            rotationLabel={t('templates.rotationLabel')}
            box={selectedBox}
            rotation={selectedAudioOverlay.rotation}
            onChangeBounds={(patch) =>
              updateSlideAt(currentSlideIndex, (slide) =>
                updateElementBounds(slide, primarySelection, patch, draft.aspectRatio),
              )
            }
            onChangeRotation={(rotation) => updateAudioOverlay(selectedAudioOverlay.id, { rotation })}
          />
        </>
      ) : null}
    </View>
  ) : (
    <View style={styles.card}>
      <Text style={styles.sectionTitle}>{t('templates.backgroundHeading')}</Text>
      <View style={styles.rowGap}>
        {(['color', 'image', 'video'] as const).map((bgType) => {
          const active = (currentSlide.background?.type || 'color') === bgType;
          const label = bgType === 'color'
            ? t('templates.bgColor')
            : bgType === 'image'
              ? t('templates.bgImage')
              : t('templates.bgVideo');
          return (
            <Pressable
              key={bgType}
              accessibilityRole="button"
              onPress={() =>
                updateBackground({
                  type: bgType,
                  value: bgType === 'color' ? '#152D33' : '',
                })
              }
              style={[styles.segmentButton, active && styles.segmentButtonActive]}
            >
              <Text style={[styles.segmentText, active && styles.segmentTextActive]}>{label}</Text>
            </Pressable>
          );
        })}
      </View>

      {(currentSlide.background?.type || 'color') === 'color' ? (
        <>
          <View style={styles.swatchRow}>
            {BG_SWATCHES.map((swatch) => {
              const active =
                (currentSlide.background?.value || '').toLowerCase() === swatch.toLowerCase();
              return (
                <Pressable
                  key={swatch}
                  accessibilityRole="button"
                  accessibilityLabel={t('centers.selectColor', { color: swatch })}
                  onPress={() => updateBackground({ type: 'color', value: swatch })}
                  style={[
                    styles.swatch,
                    { backgroundColor: swatch },
                    active && styles.swatchActive,
                  ]}
                />
              );
            })}
          </View>
          <Text style={styles.fieldLabel}>{t('templates.bgColorHex')}</Text>
          <TextInput
            value={currentSlide.background?.value || '#152D33'}
            onChangeText={(value) => updateBackground({ type: 'color', value })}
            placeholder="#152D33"
            placeholderTextColor={colors.muted}
            autoCapitalize="none"
            style={styles.input}
          />
        </>
      ) : (
        <>
          <Text style={styles.fieldLabel}>
            {currentSlide.background?.type === 'video'
              ? t('templates.bgVideoUrl')
              : t('templates.bgImageUrl')}
          </Text>
          <TextInput
            value={currentSlide.background?.value || ''}
            onChangeText={(value) =>
              updateBackground({
                type: currentSlide.background?.type === 'video' ? 'video' : 'image',
                value,
              })
            }
            placeholder="https://..."
            placeholderTextColor={colors.muted}
            autoCapitalize="none"
            style={styles.input}
          />
        </>
      )}

      <View style={styles.smallField}>
        <Text style={styles.fieldLabel}>{t('templates.opacityLabel')}</Text>
        <TextInput
          value={String(currentSlide.background?.opacity ?? 1)}
          keyboardType="decimal-pad"
          onChangeText={(value) => {
            const parsed = Number.parseFloat(value);
            if (!Number.isFinite(parsed)) return;
            updateBackground({ opacity: Math.min(1, Math.max(0, parsed)) });
          }}
          style={[styles.input, styles.smallInput]}
        />
      </View>

      {isReferenceSlide ? (
        <View style={styles.fieldGroup}>
          <Text style={styles.fieldLabel}>{t('templates.songStylesHeading')}</Text>
          <View style={styles.rowGap}>
            {songStyleTabs.map((item) => (
              <Pressable
                key={item.key}
                accessibilityRole="button"
                onPress={() => setSelectedElements([{ kind: 'songStyle', key: item.key }])}
                style={styles.chipButton}
              >
                <Text style={styles.chipButtonText}>{item.label}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}

      <View style={styles.fieldGroup}>
        <Text style={styles.fieldLabel}>{t('templates.bgAudioHeading')}</Text>
        <TextInput
          value={draft.backgroundAudio?.url || ''}
          onChangeText={(value) =>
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
            }))
          }
          placeholder="https://...audio.mp3"
          placeholderTextColor={colors.muted}
          autoCapitalize="none"
          style={styles.input}
        />
        {draft.backgroundAudio?.url ? (
          <View style={styles.rowGap}>
            <TogglePill
              label={t('templates.autoPlayLabel')}
              checked={draft.backgroundAudio.autoPlay ?? true}
              onPress={() =>
                commitDraft((current) => ({
                  ...current,
                  backgroundAudio: current.backgroundAudio
                    ? {
                        ...current.backgroundAudio,
                        autoPlay: !(current.backgroundAudio.autoPlay ?? true),
                      }
                    : undefined,
                }))
              }
            />
            <TogglePill
              label={t('templates.loopLabel')}
              checked={draft.backgroundAudio.loop ?? true}
              onPress={() =>
                commitDraft((current) => ({
                  ...current,
                  backgroundAudio: current.backgroundAudio
                    ? {
                        ...current.backgroundAudio,
                        loop: !(current.backgroundAudio.loop ?? true),
                      }
                    : undefined,
                }))
              }
            />
            <View style={styles.smallField}>
              <Text style={styles.subLabel}>{t('templates.volumeLabel')}</Text>
              <TextInput
                value={String(draft.backgroundAudio.volume ?? 0.5)}
                keyboardType="decimal-pad"
                onChangeText={(value) => {
                  const parsed = Number.parseFloat(value);
                  if (!Number.isFinite(parsed)) return;
                  commitDraft((current) => ({
                    ...current,
                    backgroundAudio: current.backgroundAudio
                      ? { ...current.backgroundAudio, volume: Math.min(1, Math.max(0, parsed)) }
                      : undefined,
                  }));
                }}
                style={[styles.input, styles.smallInput]}
              />
            </View>
          </View>
        ) : null}
      </View>
    </View>
  );

  const canvasStage = (
    <View style={styles.stageColumn}>
      <View style={styles.stageStatusRow}>
        <Text style={styles.stageCounterText}>
          {t('templates.slideCounter', {
            current: currentSlideIndex + 1,
            total: draft.slides.length,
          })}
        </Text>
        <View
          style={[
            styles.slideRolePill,
            isReferenceSlide ? styles.slideRoleRefPill : styles.slideRoleStaticPill,
          ]}
        >
          <Text style={styles.slideRolePillText}>
            {isReferenceSlide ? t('templates.referenceBadge') : t('templates.staticSlideBadge')}
          </Text>
        </View>
      </View>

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
          onUpdateBounds={(ref, patch) =>
            updateSlideAt(currentSlideIndex, (slide) =>
              updateElementBounds(slide, ref, patch, draft.aspectRatio),
            )
          }
          onMoveSelection={(dx, dy) =>
            updateSlideAt(currentSlideIndex, (slide) =>
              moveElementsByDelta(slide, validatedSelections, dx, dy, draft.aspectRatio),
            )
          }
          onStartInlineEdit={(id) => setEditingTextId(id)}
          onChangeInlineText={(id, value) => updateTextOverlay(id, { content: value })}
          onEndInlineEdit={() => setEditingTextId(null)}
          onElementContextMenu={(ref, cx, cy) => {
            if (!validatedSelections.some((item) => elementRefKey(item) === elementRefKey(ref))) {
              setSelectedElements([ref]);
            }
            setElementMenu({ x: cx, y: cy });
          }}
          maxWidth={canvasMaxWidth}
          maxHeight={canvasMaxHeight}
        />

        {elementMenu && primarySelection ? (
          <View
            style={[
              styles.elementContextPopup,
              {
                left: Math.max(8, Math.min(canvasMaxWidth - 170, elementMenu.x)),
                top: Math.max(8, Math.min(canvasMaxHeight - 160, elementMenu.y)),
              },
            ]}
          >
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                updateSlideAt(currentSlideIndex, (slide) =>
                  adjustElementZIndex(
                    slide,
                    primarySelection,
                    'front',
                    isReferenceSlide,
                    draft.aspectRatio,
                  ),
                );
                setElementMenu(null);
              }}
              style={styles.contextMenuRow}
            >
              <Text style={styles.contextMenuText}>{t('templates.bringFront')}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                updateSlideAt(currentSlideIndex, (slide) =>
                  adjustElementZIndex(
                    slide,
                    primarySelection,
                    'back',
                    isReferenceSlide,
                    draft.aspectRatio,
                  ),
                );
                setElementMenu(null);
              }}
              style={styles.contextMenuRow}
            >
              <Text style={styles.contextMenuText}>{t('templates.sendBack')}</Text>
            </Pressable>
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
            {isMultiSelect ? (
              <>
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
          </View>
        ) : null}
      </View>

      <Text style={styles.hintText}>{t('templates.tapCanvasHint')}</Text>
    </View>
  );

  return (
    <>
      <Modal
        visible={visible}
        animationType="slide"
        presentationStyle={isWideWorkspace ? 'fullScreen' : 'pageSheet'}
        onRequestClose={Platform.OS === 'web' ? undefined : attemptClose}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalShell}
        >
          <View style={styles.header}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('common.cancel')}
              disabled={isSaving}
              onPress={attemptClose}
              style={styles.headerIconButton}
            >
              <X size={20} color={colors.ink} />
            </Pressable>
            <Text numberOfLines={1} style={styles.headerTitle}>
              {isEditingExisting ? t('templates.editTitle') : t('templates.createTitle')}
            </Text>
            <View style={styles.headerActions}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('templates.preview')}
                disabled={isSaving}
                onPress={() => {
                  const candidate = resolvedDraft();
                  if (candidate) onPreview(candidate, currentSlideIndex);
                }}
                style={styles.previewButton}
              >
                <Eye size={15} color={colors.forest} />
                <Text style={styles.previewButtonText}>{t('templates.preview')}</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={isSaving}
                onPress={() => void handleSave()}
                style={[styles.saveButton, isSaving && styles.disabledButton]}
              >
                {isSaving ? (
                  <ActivityIndicator size="small" color={colors.white} />
                ) : (
                  <Text style={styles.saveButtonText}>{t('common.save')}</Text>
                )}
              </Pressable>
            </View>
          </View>

          <View style={styles.modeToolbar}>
            <View style={styles.modeSwitch}>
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

            {editorMode === 'visual' ? (
              <View style={styles.toolbarGroup}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('templates.undo')}
                  disabled={!canUndo}
                  onPress={handleUndo}
                  style={[styles.iconPillButton, !canUndo && styles.disabledButton]}
                >
                  <Undo2 size={14} color={colors.forestDeep} />
                  <Text style={styles.iconPillText}>{t('templates.undo')}</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('templates.redo')}
                  disabled={!canRedo}
                  onPress={handleRedo}
                  style={[styles.iconPillButton, !canRedo && styles.disabledButton]}
                >
                  <Redo2 size={14} color={colors.forestDeep} />
                  <Text style={styles.iconPillText}>{t('templates.redo')}</Text>
                </Pressable>
                <Pressable accessibilityRole="button" onPress={addTextOverlay} style={styles.addChipButton}>
                  <Plus size={13} color={colors.forest} />
                  <Text style={styles.addChipText}>{t('templates.addText')}</Text>
                </Pressable>
                <Pressable accessibilityRole="button" onPress={addImageOverlay} style={styles.addChipButton}>
                  <Plus size={13} color={colors.forest} />
                  <Text style={styles.addChipText}>{t('templates.addImage')}</Text>
                </Pressable>
                <Pressable accessibilityRole="button" onPress={addVideoOverlay} style={styles.addChipButton}>
                  <Film size={13} color={colors.forest} />
                  <Text style={styles.addChipText}>{t('templates.addVideo')}</Text>
                </Pressable>
                <Pressable accessibilityRole="button" onPress={addAudioOverlay} style={styles.addChipButton}>
                  <Volume2 size={13} color={colors.forest} />
                  <Text style={styles.addChipText}>{t('templates.addAudio')}</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setShowSongPicker(true)}
                  style={styles.addChipButton}
                >
                  <Music size={13} color={colors.forest} />
                  <Text style={styles.addChipText}>{t('templates.importSong')}</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  disabled={!validatedSelections.some(isOverlayRef)}
                  onPress={handleCopySelection}
                  style={[
                    styles.iconPillButton,
                    !validatedSelections.some(isOverlayRef) && styles.disabledButton,
                  ]}
                >
                  <Copy size={13} color={colors.forestDeep} />
                  <Text style={styles.iconPillText}>{t('templates.copyElement')}</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  disabled={clipboard.length === 0}
                  onPress={handlePasteClipboard}
                  style={[styles.iconPillButton, clipboard.length === 0 && styles.disabledButton]}
                >
                  <ClipboardPaste size={13} color={colors.forestDeep} />
                  <Text style={styles.iconPillText}>{t('templates.pasteElement')}</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setMultiSelectMode((prev) => !prev)}
                  style={[styles.iconPillButton, multiSelectMode && styles.activeTogglePill]}
                >
                  <Layers size={13} color={multiSelectMode ? colors.white : colors.forestDeep} />
                  <Text
                    style={[
                      styles.iconPillText,
                      multiSelectMode && styles.activeTogglePillText,
                    ]}
                  >
                    {t('templates.multiSelect')}
                  </Text>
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
                  style={[styles.iconPillButton, debugMode && styles.debugTogglePill]}
                >
                  <Bug size={13} color={debugMode ? colors.white : colors.forestDeep} />
                  <Text style={[styles.iconPillText, debugMode && styles.activeTogglePillText]}>
                    {t('templates.debugMode')}
                  </Text>
                </Pressable>
              </View>
            ) : null}
          </View>

          {error ? (
            <View style={styles.errorBanner}>
              <Text style={styles.errorBannerText}>{error}</Text>
            </View>
          ) : null}

          {editorMode === 'json' ? (
            <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent}>
              {metadataCard}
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
                onSelectSlide={(idx) => {
                  setSelectedSlideIndex(idx);
                  setSelectedElements([]);
                  setEditingTextId(null);
                  setElementMenu(null);
                }}
                onMoveSlide={moveSlideTo}
                onAddSlide={() => insertSlideAfter(currentSlideIndex)}
                onDuplicateSlide={() => duplicateSlideAt(currentSlideIndex)}
                onSetReferenceSlide={() => setReferenceSlideAt(currentSlideIndex)}
                onRemoveSlide={() => removeSlideAt(currentSlideIndex)}
                onInsertSlideAfter={insertSlideAfter}
                onDuplicateSlideAt={duplicateSlideAt}
                onSetReferenceSlideAt={setReferenceSlideAt}
                onRemoveSlideAt={removeSlideAt}
                menuSlideIndex={slideMenuIndex}
                onMenuSlideIndexChange={(nextIndex) => {
                  setElementMenu(null);
                  setSlideMenuIndex(nextIndex);
                }}
              />

              <View style={styles.centerPaneWrap}>
                <ScrollView
                  style={styles.fillScroll}
                  contentContainerStyle={styles.centerPaneContent}
                >
                  {canvasStage}
                </ScrollView>
              </View>

              <View style={styles.rightInspectorRail}>
                <ScrollView
                  style={styles.fillScroll}
                  contentContainerStyle={styles.rightInspectorContent}
                >
                  {inspectorCard}
                  {metadataCard}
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
                  onSelectSlide={(idx) => {
                    setSelectedSlideIndex(idx);
                    setSelectedElements([]);
                    setEditingTextId(null);
                    setElementMenu(null);
                  }}
                  onMoveSlide={moveSlideTo}
                  onAddSlide={() => insertSlideAfter(currentSlideIndex)}
                  onDuplicateSlide={() => duplicateSlideAt(currentSlideIndex)}
                  onSetReferenceSlide={() => setReferenceSlideAt(currentSlideIndex)}
                  onRemoveSlide={() => removeSlideAt(currentSlideIndex)}
                  onInsertSlideAfter={insertSlideAfter}
                  onDuplicateSlideAt={duplicateSlideAt}
                  onSetReferenceSlideAt={setReferenceSlideAt}
                  onRemoveSlideAt={removeSlideAt}
                />
                <View style={styles.compactCanvasCell}>{canvasStage}</View>
              </View>
              {inspectorCard}
              {metadataCard}
            </ScrollView>
          )}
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
    </>
  );
}

const styles = StyleSheet.create({
  modalShell: {
    flex: 1,
    backgroundColor: colors.paper,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
    backgroundColor: colors.white,
  },
  headerIconButton: {
    padding: 6,
  },
  headerTitle: {
    flex: 1,
    color: colors.forestDeep,
    fontSize: 16,
    fontWeight: '700',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  previewButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.forest,
    backgroundColor: colors.sage,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  previewButtonText: {
    color: colors.forestDeep,
    fontSize: 13,
    fontWeight: '600',
  },
  saveButton: {
    borderRadius: 10,
    backgroundColor: colors.forest,
    paddingHorizontal: 14,
    paddingVertical: 8,
    minWidth: 68,
    alignItems: 'center',
  },
  saveButtonText: {
    color: colors.white,
    fontSize: 13,
    fontWeight: '700',
  },
  disabledButton: {
    opacity: 0.45,
  },
  modeToolbar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
    backgroundColor: colors.white,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  modeSwitch: {
    flexDirection: 'row',
    gap: 6,
  },
  modeTab: {
    borderRadius: 9,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: colors.surface,
  },
  modeTabActive: {
    backgroundColor: colors.forestDeep,
    borderColor: colors.forestDeep,
  },
  modeTabText: {
    color: colors.forestDeep,
    fontSize: 12,
    fontWeight: '600',
  },
  modeTabTextActive: {
    color: colors.white,
  },
  toolbarGroup: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  iconPillButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.white,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  activeTogglePill: {
    backgroundColor: colors.forest,
    borderColor: colors.forest,
  },
  debugTogglePill: {
    backgroundColor: '#D97706',
    borderColor: '#B45309',
  },
  iconPillText: {
    color: colors.forestDeep,
    fontSize: 12,
    fontWeight: '600',
  },
  activeTogglePillText: {
    color: colors.white,
  },
  addChipButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.forest,
    backgroundColor: colors.sage,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  addChipText: {
    color: colors.forestDeep,
    fontSize: 12,
    fontWeight: '600',
  },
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
    gap: 12,
    padding: 12,
  },
  centerPaneWrap: {
    flex: 1,
    flexBasis: 0,
    minWidth: 0,
  },
  fillScroll: {
    flex: 1,
  },
  centerPaneContent: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'stretch',
    paddingVertical: 4,
  },
  rightInspectorRail: {
    width: 240,
    flexShrink: 0,
    flexGrow: 0,
  },
  rightInspectorContent: {
    gap: 10,
    paddingBottom: 24,
  },
  compactTopSplit: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  compactCanvasCell: {
    flex: 1,
  },
  stageColumn: {
    width: '100%',
    borderRadius: 14,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 10,
    gap: 8,
  },
  stageStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  stageCounterText: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: '600',
  },
  slideRolePill: {
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  slideRoleRefPill: {
    backgroundColor: colors.saffron,
  },
  slideRoleStaticPill: {
    backgroundColor: colors.muted,
  },
  slideRolePillText: {
    color: colors.white,
    fontSize: 10,
    fontWeight: '700',
  },
  body: {
    flex: 1,
  },
  bodyContent: {
    padding: 12,
    gap: 10,
    paddingBottom: 36,
  },
  card: {
    borderRadius: 14,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 12,
    gap: 10,
  },
  sectionHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  sectionTitle: {
    color: colors.forestDeep,
    fontSize: 14,
    fontWeight: '700',
  },
  fieldGroup: {
    gap: 5,
  },
  fieldLabel: {
    color: colors.muted,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  subLabel: {
    color: colors.muted,
    fontSize: 10,
    fontWeight: '700',
  },
  input: {
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 9,
    paddingHorizontal: 10,
    paddingVertical: 6,
    color: colors.ink,
    backgroundColor: colors.surface,
    fontSize: 13,
  },
  multilineInput: {
    minHeight: 68,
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
  flexField: {
    flex: 1,
    minWidth: 96,
    gap: 4,
  },
  smallField: {
    minWidth: 38,
    gap: 3,
  },
  smallInput: {
    width: 39,
    textAlign: 'center',
    paddingHorizontal: 2,
  },
  segmentButton: {
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  segmentButtonActive: {
    backgroundColor: colors.forest,
    borderColor: colors.forest,
  },
  segmentText: {
    color: colors.forestDeep,
    fontSize: 12,
    fontWeight: '600',
  },
  segmentTextActive: {
    color: colors.white,
  },
  defaultToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingTop: 12,
  },
  checkbox: {
    width: 18,
    height: 18,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: colors.forest,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.white,
  },
  checkboxChecked: {
    backgroundColor: colors.forest,
  },
  defaultToggleText: {
    color: colors.forestDeep,
    fontSize: 13,
    fontWeight: '600',
  },
  chipButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  chipButtonActive: {
    backgroundColor: colors.forest,
    borderColor: colors.forest,
  },
  chipButtonText: {
    color: colors.forestDeep,
    fontSize: 11,
    fontWeight: '600',
  },
  chipButtonTextActive: {
    color: colors.white,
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
    paddingVertical: 4,
  },
  elementContextPopup: {
    position: 'absolute',
    minWidth: 156,
    borderRadius: 10,
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
    overflow: 'hidden',
    zIndex: 9999,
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
  hintText: {
    color: colors.muted,
    fontSize: 11,
  },
  swatchRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  swatch: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: colors.line,
  },
  swatchActive: {
    borderColor: colors.saffron,
  },
  hexInput: {
    minWidth: 86,
    paddingVertical: 5,
  },
  confirmBackdrop: {
    ...StyleSheet.absoluteFill,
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
