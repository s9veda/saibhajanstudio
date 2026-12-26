import type { MutableRefObject } from 'react';
import {
  Bug,
  ClipboardPaste,
  Copy,
  Eye,
  Film,
  Image as ImageIcon,
  Layers,
  Music,
  Redo2,
  Trash2,
  Undo2,
  Volume2,
} from 'lucide-react-native';
import { Pressable, View } from 'react-native';
import { useTranslation } from '../../i18n';
import type {
  PresentationTemplateSlide,
  PresentationTextOverlay,
  PresentationTextStyle,
} from '../../lib/presentation';
import type { WysiwygEditorHandle, WysiwygSelectionState } from '../../lib/wysiwygHtml';
import { isElementLocked, isOverlayRef, type CanvasElementRef, type SlideAlignment } from '../../lib/templateEditorOps';
import type { AspectRatio } from '../../lib/templateLayout';
import { colors } from '../../lib/theme';
import { InteractiveTemplateCanvas } from '../InteractiveTemplateCanvas';
import { TemplateWysiwygToolbar } from './TemplateWysiwygToolbar';
import { templateEditorStyles as styles } from './templateEditorStyles';
import { Text } from '../AppText';
import { fg } from '@saicommons/drawer';

interface TemplateCanvasStageProps {
  isWideWorkspace: boolean;
  isSaving: boolean;
  canUndo: boolean;
  canRedo: boolean;
  clipboardCount: number;
  hasDeletableSelection: boolean;
  multiSelectMode: boolean;
  debugMode: boolean;
  aspectRatio: AspectRatio;
  currentSlide: PresentationTemplateSlide;
  isReferenceSlide: boolean;
  validatedSelections: CanvasElementRef[];
  primarySelection: CanvasElementRef | null;
  editingTextId: string | null;
  activeTextStyle: PresentationTextStyle | null;
  selectedTextOverlay: PresentationTextOverlay | null;
  hasSelection: boolean;
  hasUnlockedSelection: boolean;
  allSelectedLocked: boolean;
  wysiwygSelection: WysiwygSelectionState;
  wysiwygHandleRef: MutableRefObject<WysiwygEditorHandle | null>;
  onWysiwygSelectionChange: (state: WysiwygSelectionState) => void;
  onPatchTextStyle: (patch: Partial<PresentationTextStyle>) => void;
  onClearOverlayFormatting: () => void;
  onAlignSelection: (alignment: SlideAlignment) => void;
  onToggleLock: () => void;
  onTrimSelectedText: () => void;
  onTrimAndCenterAllText: () => void;
  canvasMaxWidth: number;
  canvasMaxHeight: number;
  onUndo: () => void;
  onRedo: () => void;
  onAddText: () => void;
  onAddImage: () => void;
  onAddAudio: () => void;
  onAddVideo: () => void;
  onOpenSongPicker: () => void;
  onCopySelection: () => void;
  onPasteClipboard: () => void;
  onDeleteSelected: () => void;
  onToggleMultiSelect: () => void;
  onPreview: () => void;
  onToggleDebugMode: () => void;
  onStageLayout: (size: { width: number; height: number }) => void;
  onSelectElement: (ref: CanvasElementRef | null, toggle?: boolean) => void;
  onUpdateBounds: (
    ref: CanvasElementRef,
    patch: { x?: number; y?: number; width?: number; height?: number },
  ) => void;
  onMoveSelection: (dx: number, dy: number) => void;
  onStartInlineEdit: (id: string) => void;
  onChangeInlineText: (id: string, content: string) => void;
  onEndInlineEdit: () => void;
  onElementContextMenu: (ref: CanvasElementRef, canvasX: number, canvasY: number) => void;
}

export function TemplateCanvasStage({
  isWideWorkspace,
  isSaving,
  canUndo,
  canRedo,
  clipboardCount,
  hasDeletableSelection,
  multiSelectMode,
  debugMode,
  aspectRatio,
  currentSlide,
  isReferenceSlide,
  validatedSelections,
  primarySelection,
  editingTextId,
  activeTextStyle,
  selectedTextOverlay,
  hasSelection,
  hasUnlockedSelection,
  allSelectedLocked,
  wysiwygSelection,
  wysiwygHandleRef,
  onWysiwygSelectionChange,
  onPatchTextStyle,
  onClearOverlayFormatting,
  onAlignSelection,
  onToggleLock,
  onTrimSelectedText,
  onTrimAndCenterAllText,
  canvasMaxWidth,
  canvasMaxHeight,
  onUndo,
  onRedo,
  onAddText,
  onAddImage,
  onAddAudio,
  onAddVideo,
  onOpenSongPicker,
  onCopySelection,
  onPasteClipboard,
  onDeleteSelected,
  onToggleMultiSelect,
  onPreview,
  onToggleDebugMode,
  onStageLayout,
  onSelectElement,
  onUpdateBounds,
  onMoveSelection,
  onStartInlineEdit,
  onChangeInlineText,
  onEndInlineEdit,
  onElementContextMenu,
}: TemplateCanvasStageProps) {
  const { t } = useTranslation();
  const canCopy = validatedSelections.some(isOverlayRef);

  return (
    <View style={[styles.stageColumn, isWideWorkspace && styles.stageColumnWide]}>
      <View style={styles.toolbarDock}>
        <View style={styles.toolbarRow}>
        <View style={styles.toolbarHistoryGroup}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('templates.undo')}
            disabled={!canUndo}
            onPress={onUndo}
            style={[styles.tbSquareBtn, styles.tbSlate, !canUndo && styles.disabledButton]}
          >
            <Undo2 size={13} color={fg(colors.white)} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('templates.redo')}
            disabled={!canRedo}
            onPress={onRedo}
            style={[styles.tbSquareBtn, styles.tbSlate, !canRedo && styles.disabledButton]}
          >
            <Redo2 size={13} color={fg(colors.white)} />
          </Pressable>
        </View>
        <View style={styles.toolbarDivider} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('templates.addText')}
          onPress={onAddText}
          style={[styles.tbSquareBtn, styles.tbGreen]}
        >
          <Text style={styles.tbTextGlyph}>T</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('templates.addImage')}
          onPress={onAddImage}
          style={[styles.tbSquareBtn, styles.tbBlue]}
        >
          <ImageIcon size={13} color={fg(colors.white)} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('templates.addAudio')}
          onPress={onAddAudio}
          style={[styles.tbSquareBtn, styles.tbViolet]}
        >
          <Volume2 size={13} color={fg(colors.white)} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('templates.addVideo')}
          onPress={onAddVideo}
          style={[styles.tbSquareBtn, styles.tbPurple]}
        >
          <Film size={13} color={fg(colors.white)} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('templates.importSong')}
          onPress={onOpenSongPicker}
          style={[styles.tbPillBtn, styles.tbAmber]}
        >
          <Music size={12} color={fg(colors.white)} />
          <Text style={styles.tbWhiteText}>{t('templates.importSong')}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('templates.copyElement')}
          disabled={!canCopy}
          onPress={onCopySelection}
          style={[styles.tbSquareBtn, styles.tbSlate, !canCopy && styles.disabledButton]}
        >
          <Copy size={13} color={fg(colors.white)} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('templates.pasteElement')}
          disabled={clipboardCount === 0}
          onPress={onPasteClipboard}
          style={[styles.tbSquareBtn, styles.tbTeal, clipboardCount === 0 && styles.disabledButton]}
        >
          <ClipboardPaste size={13} color={fg(colors.white)} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('templates.deleteElement')}
          disabled={!hasDeletableSelection}
          onPress={onDeleteSelected}
          style={[styles.tbSquareBtn, styles.tbRed, !hasDeletableSelection && styles.disabledButton]}
        >
          <Trash2 size={13} color={fg(colors.white)} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('templates.multiSelect')}
          onPress={onToggleMultiSelect}
          style={[styles.tbPillBtn, multiSelectMode ? styles.tbBlue : styles.tbSlate]}
        >
          <Layers size={12} color={fg(colors.white)} />
          <Text style={styles.tbWhiteText}>{t('templates.multiSelect')}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('templates.preview')}
          disabled={isSaving}
          onPress={onPreview}
          style={[styles.tbPillBtn, styles.tbNeutral]}
        >
          <Eye size={12} color="#374151" />
          <Text style={styles.tbNeutralText}>{t('templates.preview')}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('templates.debugMode')}
          onPress={onToggleDebugMode}
          style={[styles.tbPillBtn, debugMode ? styles.tbDebugActive : styles.tbMuted]}
        >
          <Bug size={12} color={fg(debugMode ? '#111827' : colors.white)} />
          <Text style={debugMode ? styles.tbDebugActiveText : styles.tbWhiteText}>
            {t('templates.debugMode')}
          </Text>
        </Pressable>
        </View>

        <TemplateWysiwygToolbar
          activeTextStyle={activeTextStyle}
          selectedTextOverlay={selectedTextOverlay}
          isInlineEditing={Boolean(selectedTextOverlay && editingTextId === selectedTextOverlay.id)}
          hasSelection={hasSelection}
          hasUnlockedSelection={hasUnlockedSelection}
          allSelectedLocked={allSelectedLocked}
          selectionState={wysiwygSelection}
          wysiwygHandleRef={wysiwygHandleRef}
          onPatchTextStyle={onPatchTextStyle}
          onClearOverlayFormatting={onClearOverlayFormatting}
          onAlignSelection={onAlignSelection}
          onToggleLock={onToggleLock}
          onTrimToText={onTrimSelectedText}
          onTrimAndCenterAllText={onTrimAndCenterAllText}
          canTrimAndCenterAllText={currentSlide.text?.some(
            (item) => !isElementLocked(currentSlide, { kind: 'text', id: item.id }),
          ) ?? false}
          onToggleInlineEdit={() => {
            if (!selectedTextOverlay) return;
            if (editingTextId === selectedTextOverlay.id) {
              onEndInlineEdit();
            } else {
              onStartInlineEdit(selectedTextOverlay.id);
            }
          }}
        />
      </View>

      <View
        onLayout={
          isWideWorkspace
            ? (event) => {
                const nextW = Math.floor(event.nativeEvent.layout.width);
                const nextH = Math.floor(event.nativeEvent.layout.height);
                if (nextW <= 0 || nextH <= 0) return;
                onStageLayout({ width: nextW, height: nextH });
              }
            : undefined
        }
        style={[styles.slideFrame, isWideWorkspace && styles.slideFrameWide]}
      >
        <View style={styles.previewWrap}>
          <InteractiveTemplateCanvas
            slide={currentSlide}
            aspectRatio={aspectRatio}
            showSongOverlay={isReferenceSlide}
            selectedElements={validatedSelections}
            primaryElement={primarySelection}
            multiSelectMode={multiSelectMode}
            editingTextId={editingTextId}
            debugMode={debugMode}
            onSelectElement={onSelectElement}
            onUpdateBounds={onUpdateBounds}
            onMoveSelection={onMoveSelection}
            onStartInlineEdit={onStartInlineEdit}
            onChangeInlineText={onChangeInlineText}
            onEndInlineEdit={onEndInlineEdit}
            wysiwygHandleRef={wysiwygHandleRef}
            onWysiwygSelectionChange={onWysiwygSelectionChange}
            onElementContextMenu={onElementContextMenu}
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
}
