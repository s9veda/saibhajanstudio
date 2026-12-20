import { useState } from 'react';
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignStartHorizontal,
  AlignStartVertical,
  ArrowDown,
  ArrowDownToLine,
  ArrowUp,
  ArrowUpToLine,
  Braces,
  ClipboardPaste,
  Copy,
  Crop,
  Image as ImageIcon,
  Lock,
  LockOpen,
  Trash2,
  X,
} from 'lucide-react-native';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from '../../i18n';
import { measureTextOverlayInDom } from '../../lib/measureSlideText';
import type { PresentationTemplateSlide } from '../../lib/presentation';
import {
  adjustElementZIndex,
  applyGroupAlignment,
  isElementLocked,
  isOverlayRef,
  setElementsLocked,
  trimTextOverlaysToContent,
  type CanvasElementRef,
} from '../../lib/templateEditorOps';
import type { AspectRatio } from '../../lib/templateLayout';
import { templateEditorStyles as styles } from './templateEditorStyles';

interface TemplateElementContextMenuProps {
  elementMenu: { ref: CanvasElementRef; x: number; y: number } | null;
  primarySelection: CanvasElementRef | null;
  validatedSelections: CanvasElementRef[];
  currentSlide: PresentationTemplateSlide;
  currentSlideIndex: number;
  isReferenceSlide: boolean;
  aspectRatio: AspectRatio;
  windowWidth: number;
  windowHeight: number;
  hasDeletableSelection: boolean;
  clipboardCount: number;
  onClose: () => void;
  updateSlideAt: (
    slideIndex: number,
    updater: (slide: PresentationTemplateSlide) => PresentationTemplateSlide,
  ) => void;
  onCopySelection: () => void;
  onPasteClipboard: () => void;
  onClearSelection: () => void;
  onDeleteSelected: () => void;
  onShowInJsonTree: (ref: CanvasElementRef) => void;
}

export function TemplateElementContextMenu({
  elementMenu,
  primarySelection,
  validatedSelections,
  currentSlide,
  currentSlideIndex,
  isReferenceSlide,
  aspectRatio,
  windowWidth,
  windowHeight,
  hasDeletableSelection,
  clipboardCount,
  onClose,
  updateSlideAt,
  onCopySelection,
  onPasteClipboard,
  onClearSelection,
  onDeleteSelected,
  onShowInJsonTree,
}: TemplateElementContextMenuProps) {
  const { t } = useTranslation();
  const [elementMenuSize, setElementMenuSize] = useState({ width: 196, height: 260 });

  if (!elementMenu || !primarySelection) return null;

  const isMultiSelect = validatedSelections.length > 1;
  const alignMenuTargets = isMultiSelect ? validatedSelections : [elementMenu.ref];
  const areMenuTargetsLocked =
    alignMenuTargets.length > 0 && alignMenuTargets.every((ref) => isElementLocked(currentSlide, ref));
  const hasUnlockedAlignTarget = alignMenuTargets.some((ref) => !isElementLocked(currentSlide, ref));
  const canCopy = validatedSelections.some(isOverlayRef);
  const canPaste = clipboardCount > 0;
  const trimmableTextRefs = (
    isMultiSelect
      ? validatedSelections.filter((item) => item.kind === 'text')
      : elementMenu.ref.kind === 'text'
        ? [elementMenu.ref]
        : []
  ).filter((ref) => !isElementLocked(currentSlide, ref));

  return (
    <Modal
      visible
      transparent
      animationType="none"
      onRequestClose={onClose}
    >
      <View style={styles.contextMenuOverlay}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('common.cancel')}
          onPress={onClose}
          {...(Platform.OS === 'web'
            ? ({
                onContextMenu: (event: { preventDefault: () => void }) => {
                  event.preventDefault();
                  onClose();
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
            setElementMenuSize((prev) =>
              prev.width === w && prev.height === h ? prev : { width: w, height: h },
            );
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
            {/* Row 1: Front, Forward, Backward, Back */}
            <View style={styles.contextMenuIconRow}>
              {(
                [
                  { action: 'front', label: t('templates.bringFront'), Icon: ArrowUpToLine },
                  { action: 'forward', label: t('templates.bringForward'), Icon: ArrowUp },
                  { action: 'backward', label: t('templates.sendBackward'), Icon: ArrowDown },
                  { action: 'back', label: t('templates.sendBack'), Icon: ArrowDownToLine },
                ] as const
              ).map(({ action, label, Icon }) => (
                <Pressable
                  key={action}
                  accessibilityRole="button"
                  accessibilityLabel={label}
                  onPress={() => {
                    updateSlideAt(currentSlideIndex, (slide) =>
                      adjustElementZIndex(
                        slide,
                        elementMenu.ref,
                        action,
                        isReferenceSlide,
                        aspectRatio,
                      ),
                    );
                    onClose();
                  }}
                  style={({ pressed }) => [
                    styles.contextMenuIconTile,
                    pressed && styles.contextMenuIconTilePressed,
                  ]}
                >
                  <Icon size={15} color="#FFFFFF" />
                </Pressable>
              ))}
            </View>

            {/* Row 2: Lock Position, Copy, Paste, Trim Text */}
            <View style={styles.contextMenuIconRow}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t(
                  areMenuTargetsLocked ? 'templates.unlockPosition' : 'templates.lockPosition',
                )}
                onPress={() => {
                  updateSlideAt(currentSlideIndex, (slide) =>
                    setElementsLocked(
                      slide,
                      alignMenuTargets,
                      !areMenuTargetsLocked,
                      aspectRatio,
                    ),
                  );
                  onClose();
                }}
                style={({ pressed }) => [
                  styles.contextMenuIconTile,
                  areMenuTargetsLocked && styles.contextMenuIconTileActive,
                  pressed && styles.contextMenuIconTilePressed,
                ]}
              >
                {areMenuTargetsLocked
                  ? <LockOpen size={14} color="#FBBF24" />
                  : <Lock size={14} color="#FFFFFF" />}
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('templates.copyElement')}
                disabled={!canCopy}
                onPress={() => {
                  onCopySelection();
                  onClose();
                }}
                style={({ pressed }) => [
                  styles.contextMenuIconTile,
                  pressed && styles.contextMenuIconTilePressed,
                  !canCopy && styles.disabledButton,
                ]}
              >
                <Copy size={14} color="#FFFFFF" />
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('templates.pasteElement')}
                disabled={!canPaste}
                onPress={() => {
                  onPasteClipboard();
                  onClose();
                }}
                style={({ pressed }) => [
                  styles.contextMenuIconTile,
                  pressed && styles.contextMenuIconTilePressed,
                  !canPaste && styles.disabledButton,
                ]}
              >
                <ClipboardPaste size={14} color="#FFFFFF" />
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('templates.trimToText')}
                disabled={trimmableTextRefs.length === 0}
                onPress={() => {
                  updateSlideAt(currentSlideIndex, (slide) =>
                    trimTextOverlaysToContent(
                      slide,
                      trimmableTextRefs,
                      aspectRatio,
                      measureTextOverlayInDom,
                    ),
                  );
                  onClose();
                }}
                style={({ pressed }) => [
                  styles.contextMenuIconTile,
                  pressed && styles.contextMenuIconTilePressed,
                  trimmableTextRefs.length === 0 && styles.disabledButton,
                ]}
              >
                <Crop size={14} color="#FFFFFF" />
              </Pressable>
            </View>

            {/* Row 3: Horizontal alignment (Left, Center, Right) */}
            <View style={styles.contextMenuIconRow}>
              {(
                [
                  { alignment: 'left', label: t('templates.alignGroupLeft'), Icon: AlignStartVertical },
                  { alignment: 'center', label: t('templates.alignGroupCenter'), Icon: AlignCenterVertical },
                  { alignment: 'right', label: t('templates.alignGroupRight'), Icon: AlignEndVertical },
                ] as const
              ).map(({ alignment, label, Icon }) => (
                <Pressable
                  key={alignment}
                  accessibilityRole="button"
                  accessibilityLabel={label}
                  disabled={!hasUnlockedAlignTarget}
                  onPress={() => {
                    updateSlideAt(currentSlideIndex, (slide) =>
                      applyGroupAlignment(slide, alignMenuTargets, alignment, aspectRatio),
                    );
                    onClose();
                  }}
                  style={({ pressed }) => [
                    styles.contextMenuIconTile,
                    pressed && styles.contextMenuIconTilePressed,
                    !hasUnlockedAlignTarget && styles.disabledButton,
                  ]}
                >
                  <Icon size={15} color="#FFFFFF" />
                </Pressable>
              ))}
            </View>

            {/* Row 4: Vertical alignment (Top, Middle, Bottom) */}
            <View style={styles.contextMenuIconRow}>
              {(
                [
                  { alignment: 'top', label: t('templates.alignTop'), Icon: AlignStartHorizontal },
                  { alignment: 'middle', label: t('templates.alignMiddle'), Icon: AlignCenterHorizontal },
                  { alignment: 'bottom', label: t('templates.alignBottom'), Icon: AlignEndHorizontal },
                ] as const
              ).map(({ alignment, label, Icon }) => (
                <Pressable
                  key={alignment}
                  accessibilityRole="button"
                  accessibilityLabel={label}
                  disabled={!hasUnlockedAlignTarget}
                  onPress={() => {
                    updateSlideAt(currentSlideIndex, (slide) =>
                      applyGroupAlignment(slide, alignMenuTargets, alignment, aspectRatio),
                    );
                    onClose();
                  }}
                  style={({ pressed }) => [
                    styles.contextMenuIconTile,
                    pressed && styles.contextMenuIconTilePressed,
                    !hasUnlockedAlignTarget && styles.disabledButton,
                  ]}
                >
                  <Icon size={15} color="#FFFFFF" />
                </Pressable>
              ))}
            </View>

            {/* Contextual single-image action */}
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
                    onClearSelection();
                    onClose();
                  }}
                  style={styles.contextMenuRow}
                >
                  <ImageIcon size={14} color="#FFFFFF" />
                  <Text style={styles.contextMenuText}>{t('templates.setAsBackground')}</Text>
                </Pressable>
              );
            })()}

            {/* Jump to the element JSON in the JSON layout tree */}
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                const targetRef = elementMenu.ref;
                onClose();
                onShowInJsonTree(targetRef);
              }}
              style={styles.contextMenuRow}
            >
              <Braces size={14} color="#FFFFFF" />
              <Text style={styles.contextMenuText}>{t('templates.showInJsonTree')}</Text>
            </Pressable>

            {/* Row 5: Delete */}
            {hasDeletableSelection ? (
              <Pressable
                accessibilityRole="button"
                onPress={onDeleteSelected}
                style={styles.contextMenuRow}
              >
                <Trash2 size={14} color="#FCA5A5" />
                <Text style={[styles.contextMenuText, styles.contextMenuDanger]}>
                  {t('templates.deleteElement')}
                </Text>
              </Pressable>
            ) : null}

            {/* Row 6: Cancel */}
            <Pressable
              accessibilityRole="button"
              onPress={onClose}
              style={[styles.contextMenuRow, styles.contextMenuLastRow]}
            >
              <X size={14} color="rgba(255, 255, 255, 0.72)" />
              <Text style={styles.contextMenuMuted}>{t('common.cancel')}</Text>
            </Pressable>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
