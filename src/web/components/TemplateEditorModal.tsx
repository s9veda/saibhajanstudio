import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react-native';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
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
import {
  EMPTY_WYSIWYG_SELECTION,
  type WysiwygEditorHandle,
  type WysiwygSelectionState,
} from '../lib/wysiwygHtml';
import { buildTemplateMediaFolder, pickAndUploadTemplateMedia, type MediaUploadKind } from '../lib/mediaUpload';
import { invalidateTemplateFolderMedia } from '../lib/templateFiles';
import type { AccountCenter } from '../lib/singers';
import type { Song } from '../lib/songs';
import {
  applyElementAlignment,
  applyGroupAlignment,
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
  setElementsLocked,
  trimTextOverlaysToContent,
  updateElementBounds,
  type CanvasElementRef,
  type ClipboardOverlayItem,
  type SlideAlignment,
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
import { TemplateSlideSidebar } from './TemplateSlideSidebar';
import { TemplateSongPickerModal } from './TemplateSongPickerModal';
import { TemplateCanvasStage } from './templateEditor/TemplateCanvasStage';
import { TemplateFilesPanel } from './templateEditor/TemplateFilesPanel';
import { TemplateJsonTree } from './templateEditor/TemplateJsonTree';
import { TemplateJsonTextEditor } from './templateEditor/TemplateJsonTextEditor';
import {
  type TemplateMediaField,
} from './templateEditor/TemplateEditorControls';
import { TemplateElementContextMenu } from './templateEditor/TemplateElementContextMenu';
import { TemplateMetadataCard } from './templateEditor/TemplateMetadataCard';
import { TemplatePropertiesPanel } from './templateEditor/TemplatePropertiesPanel';
import { TemplateSlidePanel } from './templateEditor/TemplateSlidePanel';
import { templateEditorStyles as styles } from './templateEditor/templateEditorStyles';
import { Text } from './AppText';
import { fg } from '@saicommons/drawer';
import { useLatestRef } from '../hooks/useLatestRef';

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
  source?: NormalizedTemplateDraft;
}

const MAX_HISTORY_STEPS = 50;
const TEMPLATE_CLIPBOARD_KEY = 'saibhajanstudio-template-clipboard-v1';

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
  const wysiwygHandleRef = useRef<WysiwygEditorHandle | null>(null);
  const alignRepeatRef = useRef<{
    key: string;
    alignment: SlideAlignment;
    step: number;
    at: number;
  } | null>(null);
  const [wysiwygSelection, setWysiwygSelection] = useState<WysiwygSelectionState>(
    EMPTY_WYSIWYG_SELECTION,
  );
  const [elementMenu, setElementMenu] = useState<{ x: number; y: number; ref: CanvasElementRef } | null>(null);
  const [stageSize, setStageSize] = useState<{ width: number; height: number } | null>(null);
  const [slideMenuIndex, setSlideMenuIndex] = useState<number | null>(null);
  const [showDiscardConfirm, setShowDiscardConfirm] = useState(false);
  const [editorMode, setEditorMode] = useState<'visual' | 'json' | 'files'>('visual');
  const [jsonText, setJsonText] = useState('');
  const [jsonViewMode, setJsonViewMode] = useState<'text' | 'tree'>('tree');
  const [jsonFocusPath, setJsonFocusPath] = useState<string | null>(null);
  const [showSongPicker, setShowSongPicker] = useState(false);
  const [draftMediaFolderKey, setDraftMediaFolderKey] = useState<string>(newDraftMediaFolderKey);
  const [uploadingField, setUploadingField] = useState<TemplateMediaField | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const draft = visible && history.source !== initialDraft
    ? initialDraft
    : (history.items[history.index] || initialDraft);
  const editorSessionKey = useMemo(() => JSON.stringify(initialDraft), [initialDraft]);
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

  // Start from a clean editor each time it opens or the template changes (adjusted during render).
  const [openedWith, setOpenedWith] = useState<{ visible: boolean; draft: typeof initialDraft | null }>({ visible: false, draft: null });
  if (openedWith.visible !== visible || openedWith.draft !== initialDraft) {
    setOpenedWith({ visible, draft: initialDraft });
    if (visible) {
      setHistory({ items: [initialDraft], index: 0, source: initialDraft });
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
      setJsonViewMode('tree');
      setJsonFocusPath(null);
      setShowSongPicker(false);
      setDraftMediaFolderKey(newDraftMediaFolderKey());
      setUploadingField(null);
      setError(null);
    }
  }

  const mediaFolder = useMemo(
    () => buildTemplateMediaFolder(templateId, draftMediaFolderKey, draft.name),
    [templateId, draftMediaFolderKey, draft.name],
  );

  const handleMediaUpload = useCallback(async (
    field: TemplateMediaField,
    kind: MediaUploadKind,
    onUploaded: (url: string) => void,
  ) => {
    if (uploadingField) return;
    setUploadingField(field);
    setError(null);
    try {
      const uploaded = await pickAndUploadTemplateMedia(kind, mediaFolder);
      if (uploaded?.url) {
        void invalidateTemplateFolderMedia(mediaFolder);
        onUploaded(uploaded.url);
      }
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : t('templates.uploadFailed'));
    } finally {
      setUploadingField(null);
    }
  }, [mediaFolder, t, uploadingField]);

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
        return { ...prev, items: trimmed, index: trimmed.length - 1 };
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

  const handleAlignSelection = useCallback(
    (refs: CanvasElementRef[], alignment: SlideAlignment) => {
      const isEdge =
        alignment === 'left' || alignment === 'right' || alignment === 'top' || alignment === 'bottom';
      const now = Date.now();
      let inset = 0;

      if (isEdge && refs.length === 1) {
        const key = `${currentSlideIndex}:${elementRefKey(refs[0])}`;
        const prev = alignRepeatRef.current;
        if (prev && prev.key === key && prev.alignment === alignment && now - prev.at <= 2000) {
          const nextStep = prev.step >= 5 ? 0 : prev.step + 1;
          alignRepeatRef.current = { key, alignment, step: nextStep, at: now };
        } else {
          alignRepeatRef.current = { key, alignment, step: 0, at: now };
        }
        const dims = getSlideDimensions(draft.aspectRatio);
        const span = alignment === 'left' || alignment === 'right' ? dims.width : dims.height;
        inset = alignRepeatRef.current.step * Math.max(1, Math.round(span / 100));
      } else {
        alignRepeatRef.current = null;
      }

      updateSlideAt(currentSlideIndex, (slide) =>
        applyGroupAlignment(slide, refs, alignment, draft.aspectRatio, inset),
      );
    },
    [currentSlideIndex, draft.aspectRatio, updateSlideAt],
  );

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

  const keyStateRef = useLatestRef({
    draft,
    currentSlide,
    currentSlideIndex,
    validatedSelections,
    editingTextId,
    elementMenu,
    slideMenuIndex,
    showDiscardConfirm,
    debugMode,
  });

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
        if (keyStateRef.current.debugMode) {
          setDebugMode(false);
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

  function switchEditorMode(mode: 'visual' | 'json' | 'files') {
    if (mode === editorMode) return;
    if (mode === 'json') {
      setJsonText(serializeTemplateLayout(draft));
      setJsonFocusPath(null);
      setError(null);
      setEditorMode('json');
      return;
    }
    if (editorMode === 'json') {
      try {
        const parsed = parseTemplateLayoutJson(jsonText);
        commitDraft((current) => ({ ...current, ...parsed }));
        setSelectedSlideIndex(0);
        setSelectedElements([]);
        setEditingTextId(null);
      } catch {
        setError(t('templates.invalidJson'));
        return;
      }
    }
    setError(null);
    setEditorMode(mode);
  }

  const handleOpenSlideFromFiles = useCallback((slideIndex: number) => {
    setSelectedSlideIndex(slideIndex);
    setSelectedElements([]);
    setEditingTextId(null);
    setElementMenu(null);
    setError(null);
    setEditorMode('visual');
  }, []);

  function handleShowSlideInJsonTree(index: number) {
    setJsonText(serializeTemplateLayout(draft));
    setError(null);
    setEditorMode('json');
    setJsonViewMode('tree');
    setJsonFocusPath(`/slides/${index}`);
    setSlideMenuIndex(null);
    setElementMenu(null);
  }

  function handleShowElementInJsonTree(ref: CanvasElementRef) {
    let path: string | null = null;
    if (ref.kind === 'songStyle') {
      if (draft.slides[draft.referenceSlideIndex]?.[ref.key] !== undefined) {
        path = `/slides/${draft.referenceSlideIndex}/${ref.key}`;
      }
    } else {
      const listKey = ref.kind === 'text' ? 'text' : ref.kind === 'image' ? 'images' : ref.kind === 'video' ? 'videos' : 'audios';
      const list = (currentSlide as unknown as Record<string, { id: string }[] | undefined>)[listKey] || [];
      const index = list.findIndex((item) => item.id === ref.id);
      if (index >= 0) {
        path = `/slides/${currentSlideIndex}/${listKey}/${index}`;
      }
    }
    setJsonText(serializeTemplateLayout(draft));
    setError(null);
    setEditorMode('json');
    setJsonViewMode('tree');
    setJsonFocusPath(path);
    setElementMenu(null);
  }

  function resolvedDraft(): NormalizedTemplateDraft | null {
    if (editorMode !== 'json') return draft;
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


  const canvasMaxWidth = isWideWorkspace
    ? (stageSize ? Math.max(200, stageSize.width - 2) : Math.max(320, windowWidth - 536))
    : Math.max(200, windowWidth - 156);
  const canvasMaxHeight = isWideWorkspace
    ? (stageSize ? Math.max(160, stageSize.height - 2) : Math.max(200, windowHeight - 480))
    : Math.max(180, Math.round(windowHeight * 0.34));

  if (!visible) return null;

  const metadataCard = (
    <TemplateMetadataCard
      key={`template-${editorSessionKey}`}
      draft={draft}
      centers={centers}
      selectableCenters={selectableCenters}
      readOnlyCenterIds={readOnlyCenterIds}
      isAdmin={isAdmin}
      commitDraft={commitDraft}
      onAspectRatioChange={setAspectRatio}
    />
  );

  const slidePanel = (
    <TemplateSlidePanel
      key={`slide-${currentSlideIndex}-${editorSessionKey}`}
      draft={draft}
      currentSlide={currentSlide}
      uploadingField={uploadingField}
      onUploadMedia={(field, kind, onUploaded) => void handleMediaUpload(field, kind, onUploaded)}
      commitDraft={commitDraft}
      updateBackground={updateBackground}
    />
  );

  const propertiesPanel = (
    <TemplatePropertiesPanel
      draft={draft}
      currentSlide={currentSlide}
      currentSlideIndex={currentSlideIndex}
      isReferenceSlide={isReferenceSlide}
      validatedSelections={validatedSelections}
      primarySelection={primarySelection}
      selectedBox={selectedBox}
      uploadingField={uploadingField}
      onUploadMedia={(field, kind, onUploaded) => void handleMediaUpload(field, kind, onUploaded)}
      updateSlideAt={updateSlideAt}
      updateTextOverlay={updateTextOverlay}
      updateImageOverlay={updateImageOverlay}
      updateVideoOverlay={updateVideoOverlay}
      updateAudioOverlay={updateAudioOverlay}
      onClearSelection={() => {
        setSelectedElements([]);
        setEditingTextId(null);
      }}
      onSelectElements={setSelectedElements}
    />
  );

  const singleTextOverlay =
    validatedSelections.length === 1 && primarySelection?.kind === 'text'
      ? (currentSlide.text?.find((item) => item.id === primarySelection.id) ?? null)
      : null;
  const singleSongStyle =
    validatedSelections.length === 1 && primarySelection?.kind === 'songStyle'
      ? resolveSongStyleForKey(currentSlide, primarySelection.key, draft.aspectRatio)
      : null;
  const activeTextStyle = singleTextOverlay ?? singleSongStyle;
  const hasSelection = validatedSelections.length > 0;
  const hasUnlockedSelection = validatedSelections.some((ref) => !isElementLocked(currentSlide, ref));
  const allSelectedLocked = hasSelection && !hasUnlockedSelection;

  const canvasStage = (
    <TemplateCanvasStage
      isWideWorkspace={isWideWorkspace}
      isSaving={isSaving}
      canUndo={canUndo}
      canRedo={canRedo}
      clipboardCount={clipboard.length}
      hasDeletableSelection={hasDeletableSelection}
      multiSelectMode={multiSelectMode}
      debugMode={debugMode}
      aspectRatio={draft.aspectRatio}
      currentSlide={currentSlide}
      isReferenceSlide={isReferenceSlide}
      validatedSelections={validatedSelections}
      primarySelection={primarySelection}
      editingTextId={editingTextId}
      activeTextStyle={activeTextStyle}
      selectedTextOverlay={singleTextOverlay}
      hasSelection={hasSelection}
      hasUnlockedSelection={hasUnlockedSelection}
      allSelectedLocked={allSelectedLocked}
      wysiwygSelection={wysiwygSelection}
      wysiwygHandleRef={wysiwygHandleRef}
      onWysiwygSelectionChange={setWysiwygSelection}
      onPatchTextStyle={(patch) => {
        if (singleTextOverlay) {
          updateTextOverlay(singleTextOverlay.id, patch);
        } else if (validatedSelections.length === 1 && primarySelection?.kind === 'songStyle') {
          updateSongStyle(primarySelection.key, patch);
        }
      }}
      onClearOverlayFormatting={() => {
        if (!singleTextOverlay) return;
        const stripped = (singleTextOverlay.content || '').replace(
          /<\/?(?:c(?::#?[\da-f]{3}(?:[\da-f]{3})?)?|b|strong|i|em|u|span|font)(?:\s+[^>]*)?>/gi,
          '',
        );
        if (stripped !== singleTextOverlay.content) {
          updateTextOverlay(singleTextOverlay.id, { content: stripped });
        }
      }}
      onAlignSelection={(alignment) => handleAlignSelection(validatedSelections, alignment)}
      onToggleLock={() => {
        if (!hasSelection) return;
        updateSlideAt(currentSlideIndex, (slide) =>
          setElementsLocked(slide, validatedSelections, !allSelectedLocked, draft.aspectRatio),
        );
      }}
      onTrimSelectedText={() => {
        if (!singleTextOverlay) return;
        updateSlideAt(currentSlideIndex, (slide) =>
          trimTextOverlaysToContent(
            slide,
            [{ kind: 'text', id: singleTextOverlay.id }],
            draft.aspectRatio,
            measureTextOverlayInDom,
          ),
        );
      }}
      onTrimAndCenterAllText={() => {
        const textRefs = (currentSlide.text || [])
          .filter((item) => !isElementLocked(currentSlide, { kind: 'text', id: item.id }))
          .map((item) => ({ kind: 'text' as const, id: item.id }));
        if (textRefs.length === 0) return;
        setSelectedElements(textRefs);
        setEditingTextId(null);
        updateSlideAt(currentSlideIndex, (slide) => {
          const trimmed = trimTextOverlaysToContent(
            slide,
            textRefs,
            draft.aspectRatio,
            measureTextOverlayInDom,
          );
          return textRefs.reduce(
            (acc, ref) => applyElementAlignment(acc, ref, 'center', draft.aspectRatio),
            trimmed,
          );
        });
      }}
      canvasMaxWidth={canvasMaxWidth}
      canvasMaxHeight={canvasMaxHeight}
      onUndo={handleUndo}
      onRedo={handleRedo}
      onAddText={addTextOverlay}
      onAddImage={addImageOverlay}
      onAddAudio={addAudioOverlay}
      onAddVideo={addVideoOverlay}
      onOpenSongPicker={() => setShowSongPicker(true)}
      onCopySelection={handleCopySelection}
      onPasteClipboard={handlePasteClipboard}
      onDeleteSelected={handleDeleteSelected}
      onToggleMultiSelect={() => setMultiSelectMode((prev) => !prev)}
      onPreview={() => {
        const candidate = resolvedDraft();
        if (candidate) onPreview(candidate, currentSlideIndex);
      }}
      onToggleDebugMode={() => {
        setDebugMode((prev) => {
          if (!prev) {
            setSelectedElements([]);
            setEditingTextId(null);
          }
          return !prev;
        });
      }}
      onStageLayout={(nextSize) => {
        setStageSize((prev) =>
          prev && prev.width === nextSize.width && prev.height === nextSize.height
            ? prev
            : nextSize,
        );
      }}
      onSelectElement={handleSelectCanvasElement}
      onUpdateBounds={handleUpdateElementBounds}
      onMoveSelection={handleMoveSelection}
      onStartInlineEdit={handleStartInlineEdit}
      onChangeInlineText={handleChangeInlineText}
      onEndInlineEdit={handleEndInlineEdit}
      onElementContextMenu={handleElementContextMenu}
    />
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
            <Pressable
              accessibilityRole="button"
              onPress={() => switchEditorMode('files')}
              style={[styles.modeTab, editorMode === 'files' && styles.modeTabActive]}
            >
              <Text style={[styles.modeTabText, editorMode === 'files' && styles.modeTabTextActive]}>
                {t('templates.filesMode')}
              </Text>
            </Pressable>
          </View>

          {error ? (
            <View style={styles.errorBanner}>
              <Text style={styles.errorBannerText}>{error}</Text>
            </View>
          ) : null}

          {editorMode === 'files' ? (
            <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent}>
              <TemplateFilesPanel
                slides={draft.slides}
                backgroundAudio={draft.backgroundAudio}
                templateFolder={mediaFolder}
                onOpenSlide={handleOpenSlideFromFiles}
              />
            </ScrollView>
          ) : editorMode === 'json' ? (
            <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent}>
              {!isWideWorkspace ? metadataCard : null}
              <View style={styles.card}>
                <Text style={styles.fieldLabel}>{t('templates.layoutJsonLabel')}</Text>
                <View style={styles.jsonViewToggleRow}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ selected: jsonViewMode === 'tree' }}
                    onPress={() => setJsonViewMode('tree')}
                    style={[styles.jsonViewToggleButton, jsonViewMode === 'tree' && styles.jsonViewToggleButtonActive]}
                  >
                    <Text style={[styles.jsonViewToggleText, jsonViewMode === 'tree' && styles.jsonViewToggleTextActive]}>
                      {t('templates.jsonTreeView')}
                    </Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ selected: jsonViewMode === 'text' }}
                    onPress={() => setJsonViewMode('text')}
                    style={[styles.jsonViewToggleButton, jsonViewMode === 'text' && styles.jsonViewToggleButtonActive]}
                  >
                    <Text style={[styles.jsonViewToggleText, jsonViewMode === 'text' && styles.jsonViewToggleTextActive]}>
                      {t('templates.jsonTextView')}
                    </Text>
                  </Pressable>
                </View>
                {jsonViewMode === 'tree' ? (
                  <TemplateJsonTree
                    jsonText={jsonText}
                    invalidMessage={t('templates.invalidJson')}
                    focusPath={jsonFocusPath}
                  />
                ) : (
                  <TemplateJsonTextEditor jsonText={jsonText} onChangeText={setJsonText} />
                )}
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
                onShowInJsonTreeAt={handleShowSlideInJsonTree}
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
                  {metadataCard}
                  {slidePanel}
                  {propertiesPanel}
                </ScrollView>
              </View>
            </View>
          ) : (
            <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent}>
              <View style={styles.compactTopSplit}>
                <TemplateSlideSidebar
                  compact
                  maxHeight={Math.max(360, Math.round(windowHeight * 0.6))}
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
                  onShowInJsonTreeAt={handleShowSlideInJsonTree}
                />
                <View style={styles.compactCanvasCell}>{canvasStage}</View>
              </View>
              {metadataCard}
              {slidePanel}
              {propertiesPanel}
            </ScrollView>
          )}

          <View style={styles.bottomFooter}>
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
                  <ActivityIndicator size="small" color={fg(colors.white)} />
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

      <TemplateElementContextMenu
        elementMenu={elementMenu}
        primarySelection={primarySelection}
        validatedSelections={validatedSelections}
        currentSlide={currentSlide}
        currentSlideIndex={currentSlideIndex}
        isReferenceSlide={isReferenceSlide}
        aspectRatio={draft.aspectRatio}
        windowWidth={windowWidth}
        windowHeight={windowHeight}
        hasDeletableSelection={hasDeletableSelection}
        clipboardCount={clipboard.length}
        onClose={() => setElementMenu(null)}
        updateSlideAt={updateSlideAt}
        onAlignSelection={handleAlignSelection}
        onCopySelection={handleCopySelection}
        onPasteClipboard={handlePasteClipboard}
        onClearSelection={() => setSelectedElements([])}
        onDeleteSelected={handleDeleteSelected}
        onShowInJsonTree={handleShowElementInJsonTree}
      />
    </>
  );
}
