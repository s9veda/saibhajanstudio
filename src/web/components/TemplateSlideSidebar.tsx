import { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Plus,
  Star,
  Trash2,
} from 'lucide-react-native';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useTranslation } from '../i18n';
import type { PresentationTemplateSlide } from '../lib/presentation';
import type { AspectRatio } from '../lib/templateLayout';
import { colors } from '../lib/theme';
import { TemplateSlidePreview } from './TemplateSlidePreview';

interface TemplateSlideSidebarProps {
  slides: PresentationTemplateSlide[];
  aspectRatio: AspectRatio;
  selectedSlideIndex: number;
  referenceSlideIndex: number;
  compact?: boolean;
  maxHeight?: number;
  onSelectSlide: (index: number) => void;
  onMoveSlide: (fromIndex: number, toIndex: number) => void;
  onAddSlide: () => void;
  onDuplicateSlide: () => void;
  onSetReferenceSlide: () => void;
  onRemoveSlide: () => void;
  onInsertSlideAfter?: (index: number) => void;
  onDuplicateSlideAt?: (index: number) => void;
  onSetReferenceSlideAt?: (index: number) => void;
  onRemoveSlideAt?: (index: number) => void;
  menuSlideIndex?: number | null;
  onMenuSlideIndexChange?: (index: number | null) => void;
}

export function TemplateSlideSidebar({
  slides,
  aspectRatio,
  selectedSlideIndex,
  referenceSlideIndex,
  compact = false,
  maxHeight,
  onSelectSlide,
  onMoveSlide,
  onAddSlide,
  onDuplicateSlide,
  onSetReferenceSlide,
  onRemoveSlide,
  onInsertSlideAfter,
  onDuplicateSlideAt,
  onSetReferenceSlideAt,
  onRemoveSlideAt,
  menuSlideIndex: controlledMenuSlideIndex,
  onMenuSlideIndexChange,
}: TemplateSlideSidebarProps) {
  const { t } = useTranslation();
  const [draggingIndex, setDraggingIndex] = useState<number | null>(null);
  const [dropTargetIndex, setDropTargetIndex] = useState<number | null>(null);
  const [uncontrolledMenuSlideIndex, setUncontrolledMenuSlideIndex] = useState<number | null>(null);
  const menuSlideIndex = controlledMenuSlideIndex !== undefined
    ? controlledMenuSlideIndex
    : uncontrolledMenuSlideIndex;
  const setMenuSlideIndex = (
    next: number | null | ((prev: number | null) => number | null),
  ) => {
    const resolved = typeof next === 'function' ? next(menuSlideIndex) : next;
    if (onMenuSlideIndexChange) onMenuSlideIndexChange(resolved);
    else setUncontrolledMenuSlideIndex(resolved);
  };

  const isReferenceSelected = selectedSlideIndex === referenceSlideIndex;
  const thumbMaxWidth = compact ? 102 : 176;
  const thumbMaxHeight = compact ? 76 : 112;

  return (
    <View
      style={[
        styles.sidebar,
        compact ? styles.sidebarCompact : styles.sidebarWide,
        maxHeight ? { maxHeight } : null,
      ]}
    >
      <View style={styles.toolbarHeader}>
        <Text style={styles.countText}>
          {slides.length} {t('templates.slidesHeading')}
        </Text>
        <View style={styles.actionsRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('templates.addSlide')}
            onPress={onAddSlide}
            style={styles.toolButton}
          >
            <Plus size={13} color={colors.white} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('templates.duplicateSlide')}
            onPress={onDuplicateSlide}
            style={styles.toolButton}
          >
            <Copy size={12} color={colors.white} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('templates.moveSlideUp')}
            disabled={selectedSlideIndex <= 0}
            onPress={() => onMoveSlide(selectedSlideIndex, selectedSlideIndex - 1)}
            style={[styles.toolButton, selectedSlideIndex <= 0 && styles.disabledButton]}
          >
            <ArrowUp size={12} color={colors.white} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('templates.moveSlideDown')}
            disabled={selectedSlideIndex >= slides.length - 1}
            onPress={() => onMoveSlide(selectedSlideIndex, selectedSlideIndex + 1)}
            style={[
              styles.toolButton,
              selectedSlideIndex >= slides.length - 1 && styles.disabledButton,
            ]}
          >
            <ArrowDown size={12} color={colors.white} />
          </Pressable>
          {!isReferenceSelected ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('templates.setReferenceSlide')}
              onPress={onSetReferenceSlide}
              style={styles.toolButton}
            >
              <Star size={12} color={colors.saffron} />
            </Pressable>
          ) : null}
          {slides.length > 1 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('common.delete')}
              onPress={onRemoveSlide}
              style={[styles.toolButton, styles.deleteToolButton]}
            >
              <Trash2 size={12} color="#FCA5A5" />
            </Pressable>
          ) : null}
        </View>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator
        nestedScrollEnabled
      >
        {slides.map((slide, index) => {
          const isSelected = index === selectedSlideIndex;
          const isReference = index === referenceSlideIndex;
          const isStatic = slides.length > 1 && !isReference;
          const isIntro = isStatic && index < referenceSlideIndex;
          const showDropBefore =
            dropTargetIndex === index && draggingIndex !== null && draggingIndex > index;
          const showDropAfter =
            dropTargetIndex === index && draggingIndex !== null && draggingIndex < index;

          const webDragProps = Platform.OS === 'web'
            ? ({
                draggable: true,
                onDragStart: () => setDraggingIndex(index),
                onDragOver: (event: { preventDefault: () => void }) => {
                  event.preventDefault();
                  if (dropTargetIndex !== index) {
                    setDropTargetIndex(index);
                  }
                },
                onDrop: (event: { preventDefault: () => void }) => {
                  event.preventDefault();
                  if (draggingIndex !== null && draggingIndex !== index) {
                    onMoveSlide(draggingIndex, index);
                  }
                  setDraggingIndex(null);
                  setDropTargetIndex(null);
                },
                onDragEnd: () => {
                  setDraggingIndex(null);
                  setDropTargetIndex(null);
                },
              } as object)
            : {};

          return (
            <View
              key={`thumb-slide-${index}`}
              {...webDragProps}
              {...(Platform.OS === 'web'
                ? ({
                    onContextMenu: (event: { preventDefault: () => void }) => {
                      event.preventDefault();
                      onSelectSlide(index);
                      setMenuSlideIndex((prev) => (prev === index ? null : index));
                    },
                  } as object)
                : {})}
              style={styles.thumbSlot}
            >
              {showDropBefore ? <View style={styles.dropLine} /> : null}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('templates.slideNumber', { number: index + 1 })}
                onPress={() => {
                  setMenuSlideIndex(null);
                  onSelectSlide(index);
                }}
                onLongPress={() => {
                  onSelectSlide(index);
                  setMenuSlideIndex((prev) => (prev === index ? null : index));
                }}
                style={[
                  styles.thumbCard,
                  isSelected && styles.thumbCardActive,
                  draggingIndex === index && styles.thumbCardDragging,
                ]}
              >
                <View pointerEvents="none" style={styles.previewWrap}>
                  <TemplateSlidePreview
                    slide={slide}
                    aspectRatio={aspectRatio}
                    showSongOverlay={isReference}
                    maxWidth={thumbMaxWidth}
                    maxHeight={thumbMaxHeight}
                  />
                  {isReference ? (
                    <View style={styles.refBadge}>
                      <Text style={styles.refBadgeText}>{t('templates.referenceShort')}</Text>
                    </View>
                  ) : null}
                  {isStatic ? (
                    <View style={styles.staticBadge}>
                      <Text style={styles.staticBadgeText}>
                        {isIntro ? t('templates.introBadge') : t('templates.outroBadge')}
                      </Text>
                    </View>
                  ) : null}
                  <View style={styles.numberBadge}>
                    <Text style={styles.numberBadgeText}>{index + 1}</Text>
                  </View>
                </View>

                <View style={styles.thumbFooter}>
                  <Text
                    numberOfLines={1}
                    style={[styles.thumbLabel, isSelected && styles.thumbLabelActive]}
                  >
                    {t('templates.slideNumber', { number: index + 1 })}
                  </Text>
                </View>
              </Pressable>
              {menuSlideIndex === index ? (
                <View style={styles.slideContextMenu}>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      setMenuSlideIndex(null);
                      onInsertSlideAfter ? onInsertSlideAfter(index) : onAddSlide();
                    }}
                    style={styles.menuItem}
                  >
                    <Text style={styles.menuItemText}>{t('templates.insertSlideAfter')}</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      setMenuSlideIndex(null);
                      onDuplicateSlideAt ? onDuplicateSlideAt(index) : onDuplicateSlide();
                    }}
                    style={styles.menuItem}
                  >
                    <Text style={styles.menuItemText}>{t('templates.duplicateSlide')}</Text>
                  </Pressable>
                  {index > 0 ? (
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => {
                        setMenuSlideIndex(null);
                        onMoveSlide(index, index - 1);
                      }}
                      style={styles.menuItem}
                    >
                      <Text style={styles.menuItemText}>{t('templates.moveSlideUp')}</Text>
                    </Pressable>
                  ) : null}
                  {index < slides.length - 1 ? (
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => {
                        setMenuSlideIndex(null);
                        onMoveSlide(index, index + 1);
                      }}
                      style={styles.menuItem}
                    >
                      <Text style={styles.menuItemText}>{t('templates.moveSlideDown')}</Text>
                    </Pressable>
                  ) : null}
                  {!isReference ? (
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => {
                        setMenuSlideIndex(null);
                        onSetReferenceSlideAt ? onSetReferenceSlideAt(index) : onSetReferenceSlide();
                      }}
                      style={styles.menuItem}
                    >
                      <Text style={[styles.menuItemText, styles.menuItemRef]}>{t('templates.setReferenceSlide')}</Text>
                    </Pressable>
                  ) : null}
                  {slides.length > 1 ? (
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => {
                        setMenuSlideIndex(null);
                        onRemoveSlideAt ? onRemoveSlideAt(index) : onRemoveSlide();
                      }}
                      style={styles.menuItem}
                    >
                      <Text style={[styles.menuItemText, styles.menuItemDanger]}>{t('common.delete')}</Text>
                    </Pressable>
                  ) : null}
                  <Pressable
                    accessibilityRole="button"
                    onPress={(event) => {
                      event.stopPropagation?.();
                      setMenuSlideIndex(null);
                    }}
                    style={[styles.menuItem, styles.menuItemLast]}
                  >
                    <Text style={styles.menuItemMuted}>{t('common.cancel')}</Text>
                  </Pressable>
                </View>
              ) : null}
              {showDropAfter ? <View style={styles.dropLine} /> : null}
            </View>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  sidebar: {
    backgroundColor: '#13241E',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    overflow: 'hidden',
  },
  sidebarWide: {
    width: 206,
    flexShrink: 0,
    flexGrow: 0,
  },
  sidebarCompact: {
    width: 120,
    flexShrink: 0,
  },
  toolbarHeader: {
    paddingHorizontal: 8,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.1)',
    gap: 6,
  },
  countText: {
    color: 'rgba(255, 255, 255, 0.78)',
    fontSize: 11,
    fontWeight: '700',
  },
  actionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 4,
  },
  toolButton: {
    width: 24,
    height: 24,
    borderRadius: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  deleteToolButton: {
    backgroundColor: 'rgba(166, 66, 55, 0.35)',
  },
  disabledButton: {
    opacity: 0.35,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    padding: 8,
    gap: 8,
  },
  thumbSlot: {
    gap: 4,
  },
  dropLine: {
    height: 3,
    borderRadius: 999,
    backgroundColor: '#38BDF8',
  },
  thumbCard: {
    borderRadius: 8,
    borderWidth: 2,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    backgroundColor: '#0E1B16',
    overflow: 'hidden',
  },
  thumbCardActive: {
    borderColor: colors.white,
    backgroundColor: '#1E3A30',
  },
  thumbCardDragging: {
    opacity: 0.45,
  },
  previewWrap: {
    position: 'relative',
    padding: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  refBadge: {
    position: 'absolute',
    top: 6,
    left: 6,
    borderRadius: 4,
    backgroundColor: colors.saffron,
    paddingHorizontal: 5,
    paddingVertical: 1,
  },
  refBadgeText: {
    color: colors.white,
    fontSize: 9,
    fontWeight: '800',
  },
  staticBadge: {
    position: 'absolute',
    top: 6,
    right: 6,
    borderRadius: 4,
    backgroundColor: 'rgba(13, 31, 27, 0.8)',
    paddingHorizontal: 5,
    paddingVertical: 1,
  },
  staticBadgeText: {
    color: 'rgba(255, 255, 255, 0.9)',
    fontSize: 9,
    fontWeight: '600',
  },
  numberBadge: {
    position: 'absolute',
    bottom: 6,
    left: 6,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  numberBadgeText: {
    color: colors.white,
    fontSize: 10,
    fontWeight: '700',
  },
  thumbFooter: {
    paddingHorizontal: 6,
    paddingVertical: 4,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.08)',
  },
  thumbLabel: {
    color: 'rgba(255, 255, 255, 0.72)',
    fontSize: 10,
    fontWeight: '600',
  },
  thumbLabelActive: {
    color: colors.white,
    fontWeight: '700',
  },
  slideContextMenu: {
    borderRadius: 8,
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
    overflow: 'hidden',
  },
  menuItem: {
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.08)',
  },
  menuItemText: {
    color: colors.white,
    fontSize: 11,
    fontWeight: '600',
  },
  menuItemRef: {
    color: '#FBBF24',
  },
  menuItemDanger: {
    color: '#FCA5A5',
  },
  menuItemLast: {
    borderBottomWidth: 0,
  },
  menuItemMuted: {
    color: 'rgba(255, 255, 255, 0.72)',
    fontSize: 11,
    fontWeight: '600',
  },
});
