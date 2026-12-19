import { memo, useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Plus,
  Star,
  Trash2,
} from 'lucide-react-native';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type ScrollViewInstance,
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

interface SlideThumbItemProps {
  slide: PresentationTemplateSlide;
  index: number;
  slidesCount: number;
  aspectRatio: AspectRatio;
  isSelected: boolean;
  isReference: boolean;
  isStatic: boolean;
  isIntro: boolean;
  thumbMaxWidth: number;
  thumbMaxHeight: number;
  isDragging: boolean;
  showDropBefore: boolean;
  showDropAfter: boolean;
  onSelectSlide: (index: number) => void;
  onOpenContextMenu: (index: number, x: number, y: number) => void;
  onCloseContextMenu: () => void;
  onDragStartIndex: (index: number) => void;
  onDragOverIndex: (index: number) => void;
  onDropIndex: (index: number) => void;
  onDragEndIndex: () => void;
  onItemLayout: (index: number, y: number, height: number) => void;
}

const SlideThumbItem = memo(function SlideThumbItem({
  slide,
  index,
  aspectRatio,
  isSelected,
  isReference,
  isStatic,
  isIntro,
  thumbMaxWidth,
  thumbMaxHeight,
  isDragging,
  showDropBefore,
  showDropAfter,
  onSelectSlide,
  onOpenContextMenu,
  onCloseContextMenu,
  onDragStartIndex,
  onDragOverIndex,
  onDropIndex,
  onDragEndIndex,
  onItemLayout,
}: SlideThumbItemProps) {
  const { t } = useTranslation();

  const webDragProps = Platform.OS === 'web'
    ? ({
        draggable: true,
        onDragStart: () => onDragStartIndex(index),
        onDragOver: (event: { preventDefault: () => void }) => {
          event.preventDefault();
          onDragOverIndex(index);
        },
        onDrop: (event: { preventDefault: () => void }) => {
          event.preventDefault();
          onDropIndex(index);
        },
        onDragEnd: () => {
          onDragEndIndex();
        },
      } as object)
    : {};

  return (
    <View
      {...webDragProps}
      {...(Platform.OS === 'web'
        ? ({
            onContextMenu: (event: {
              preventDefault: () => void;
              stopPropagation?: () => void;
              clientX?: number;
              clientY?: number;
              nativeEvent?: { clientX?: number; clientY?: number; pageX?: number; pageY?: number };
            }) => {
              event.preventDefault();
              event.stopPropagation?.();
              const x = Math.round(event.clientX ?? event.nativeEvent?.clientX ?? event.nativeEvent?.pageX ?? 120);
              const y = Math.round(event.clientY ?? event.nativeEvent?.clientY ?? event.nativeEvent?.pageY ?? 120);
              onSelectSlide(index);
              onOpenContextMenu(index, x, y);
            },
          } as object)
        : {})}
      onLayout={(event) => {
        const { y, height } = event.nativeEvent.layout;
        onItemLayout(index, y, height);
      }}
      style={styles.thumbSlot}
    >
      {showDropBefore ? <View style={styles.dropLine} /> : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('templates.slideNumber', { number: index + 1 })}
        onPress={() => {
          onCloseContextMenu();
          onSelectSlide(index);
        }}
        onLongPress={(event) => {
          const x = Math.round(event.nativeEvent.pageX ?? 120);
          const y = Math.round(event.nativeEvent.pageY ?? 120);
          onSelectSlide(index);
          onOpenContextMenu(index, x, y);
        }}
        style={[
          styles.thumbCard,
          isSelected && styles.thumbCardActive,
          isDragging && styles.thumbCardDragging,
        ]}
      >
        <View pointerEvents="none" style={styles.previewWrap}>
          <TemplateSlidePreview
            slide={slide}
            aspectRatio={aspectRatio}
            showSongOverlay={isReference}
            useExactBounds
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
          {isReference ? (
            <Text style={styles.thumbRefLabel}>{t('templates.referenceLabel')}</Text>
          ) : null}
        </View>
      </Pressable>
      {showDropAfter ? <View style={styles.dropLine} /> : null}
    </View>
  );
});

export const TemplateSlideSidebar = memo(function TemplateSlideSidebar({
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
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const [draggingIndex, setDraggingIndex] = useState<number | null>(null);
  const [dropTargetIndex, setDropTargetIndex] = useState<number | null>(null);
  const [uncontrolledMenuSlideIndex, setUncontrolledMenuSlideIndex] = useState<number | null>(null);
  const [menuCoords, setMenuCoords] = useState<{ x: number; y: number }>({ x: 120, y: 120 });
  const [menuSize, setMenuSize] = useState<{ width: number; height: number }>({ width: 176, height: 240 });
  const menuSlideIndex = controlledMenuSlideIndex !== undefined
    ? controlledMenuSlideIndex
    : uncontrolledMenuSlideIndex;
  const setMenuSlideIndex = useCallback(
    (next: number | null) => {
      if (onMenuSlideIndexChange) onMenuSlideIndexChange(next);
      else setUncontrolledMenuSlideIndex(next);
    },
    [onMenuSlideIndexChange],
  );
  const handleOpenContextMenu = useCallback(
    (index: number, x: number, y: number) => {
      setMenuCoords({ x, y });
      setMenuSlideIndex(index);
    },
    [setMenuSlideIndex],
  );
  const handleCloseContextMenu = useCallback(() => {
    setMenuSlideIndex(null);
  }, [setMenuSlideIndex]);
  const handleDragStartIndex = useCallback((index: number) => {
    setDraggingIndex(index);
  }, []);
  const handleDragOverIndex = useCallback((index: number) => {
    setDropTargetIndex((prev) => (prev === index ? prev : index));
  }, []);
  const handleDropIndex = useCallback(
    (index: number) => {
      if (draggingIndex !== null && draggingIndex !== index) {
        onMoveSlide(draggingIndex, index);
      }
      setDraggingIndex(null);
      setDropTargetIndex(null);
    },
    [draggingIndex, onMoveSlide],
  );
  const handleDragEndIndex = useCallback(() => {
    setDraggingIndex(null);
    setDropTargetIndex(null);
  }, []);

  const scrollRef = useRef<ScrollViewInstance | null>(null);
  const viewportHeightRef = useRef(0);
  const scrollOffsetRef = useRef(0);
  const itemLayoutsRef = useRef<Map<number, { y: number; height: number }>>(new Map());
  const selectedSlideIndexRef = useRef(selectedSlideIndex);

  const ensureSlideVisible = useCallback((index: number) => {
    const layout = itemLayoutsRef.current.get(index);
    const viewportH = viewportHeightRef.current;
    if (!layout || viewportH <= 0 || !scrollRef.current) return;
    const padding = 8;
    const currentOffset = scrollOffsetRef.current;
    let nextY: number | null = null;
    if (layout.y < currentOffset + padding) {
      nextY = Math.max(0, layout.y - padding);
    } else if (layout.y + layout.height > currentOffset + viewportH - padding) {
      nextY = Math.max(0, layout.y + layout.height - viewportH + padding);
    }
    if (nextY !== null && nextY !== currentOffset) {
      scrollOffsetRef.current = nextY;
      scrollRef.current.scrollTo({ y: nextY, animated: true });
    }
  }, []);

  const handleItemLayout = useCallback(
    (index: number, y: number, height: number) => {
      itemLayoutsRef.current.set(index, { y, height });
      if (index === selectedSlideIndexRef.current) {
        ensureSlideVisible(index);
      }
    },
    [ensureSlideVisible],
  );

  useEffect(() => {
    selectedSlideIndexRef.current = selectedSlideIndex;
    for (const key of itemLayoutsRef.current.keys()) {
      if (key >= slides.length) {
        itemLayoutsRef.current.delete(key);
      }
    }
    ensureSlideVisible(selectedSlideIndex);
  }, [selectedSlideIndex, slides.length, ensureSlideVisible]);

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
        ref={scrollRef}
        onLayout={(event) => {
          viewportHeightRef.current = event.nativeEvent.layout.height;
          ensureSlideVisible(selectedSlideIndexRef.current);
        }}
        onScroll={(event) => {
          scrollOffsetRef.current = event.nativeEvent.contentOffset.y;
        }}
        scrollEventThrottle={16}
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator
        nestedScrollEnabled
      >
        {slides.map((slide, index) => (
          <SlideThumbItem
            key={`thumb-slide-${index}`}
            slide={slide}
            index={index}
            slidesCount={slides.length}
            aspectRatio={aspectRatio}
            isSelected={index === selectedSlideIndex}
            isReference={index === referenceSlideIndex}
            isStatic={slides.length > 1 && index !== referenceSlideIndex}
            isIntro={slides.length > 1 && index !== referenceSlideIndex && index < referenceSlideIndex}
            thumbMaxWidth={thumbMaxWidth}
            thumbMaxHeight={thumbMaxHeight}
            isDragging={draggingIndex === index}
            showDropBefore={dropTargetIndex === index && draggingIndex !== null && draggingIndex > index}
            showDropAfter={dropTargetIndex === index && draggingIndex !== null && draggingIndex < index}
            onSelectSlide={onSelectSlide}
            onOpenContextMenu={handleOpenContextMenu}
            onCloseContextMenu={handleCloseContextMenu}
            onDragStartIndex={handleDragStartIndex}
            onDragOverIndex={handleDragOverIndex}
            onDropIndex={handleDropIndex}
            onDragEndIndex={handleDragEndIndex}
            onItemLayout={handleItemLayout}
          />
        ))}
      </ScrollView>

      {menuSlideIndex !== null && menuSlideIndex >= 0 && menuSlideIndex < slides.length ? (
        <Modal
          visible
          transparent
          animationType="none"
          onRequestClose={handleCloseContextMenu}
        >
          <View style={styles.contextMenuOverlay}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('common.cancel')}
              onPress={handleCloseContextMenu}
              {...(Platform.OS === 'web'
                ? ({
                    onContextMenu: (event: { preventDefault: () => void }) => {
                      event.preventDefault();
                      handleCloseContextMenu();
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
                setMenuSize((prev) => (prev.width === w && prev.height === h ? prev : { width: w, height: h }));
              }}
              style={[
                styles.slideContextMenu,
                {
                  left: Math.max(8, Math.min(windowWidth - menuSize.width - 8, menuCoords.x)),
                  top: Math.max(8, Math.min(windowHeight - menuSize.height - 8, menuCoords.y)),
                  maxHeight: Math.max(160, windowHeight - 16),
                },
              ]}
            >
              <ScrollView bounces={false}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    const target = menuSlideIndex;
                    handleCloseContextMenu();
                    if (onInsertSlideAfter) onInsertSlideAfter(target);
                    else onAddSlide();
                  }}
                  style={styles.menuItem}
                >
                  <Text style={styles.menuItemText}>{t('templates.insertSlideAfter')}</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    const target = menuSlideIndex;
                    handleCloseContextMenu();
                    if (onDuplicateSlideAt) onDuplicateSlideAt(target);
                    else onDuplicateSlide();
                  }}
                  style={styles.menuItem}
                >
                  <Text style={styles.menuItemText}>{t('templates.duplicateSlide')}</Text>
                </Pressable>
                {menuSlideIndex > 0 ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      const target = menuSlideIndex;
                      handleCloseContextMenu();
                      onMoveSlide(target, target - 1);
                    }}
                    style={styles.menuItem}
                  >
                    <Text style={styles.menuItemText}>{t('templates.moveSlideUp')}</Text>
                  </Pressable>
                ) : null}
                {menuSlideIndex < slides.length - 1 ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      const target = menuSlideIndex;
                      handleCloseContextMenu();
                      onMoveSlide(target, target + 1);
                    }}
                    style={styles.menuItem}
                  >
                    <Text style={styles.menuItemText}>{t('templates.moveSlideDown')}</Text>
                  </Pressable>
                ) : null}
                {menuSlideIndex !== referenceSlideIndex ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      const target = menuSlideIndex;
                      handleCloseContextMenu();
                      if (onSetReferenceSlideAt) onSetReferenceSlideAt(target);
                      else onSetReferenceSlide();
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
                      const target = menuSlideIndex;
                      handleCloseContextMenu();
                      if (onRemoveSlideAt) onRemoveSlideAt(target);
                      else onRemoveSlide();
                    }}
                    style={styles.menuItem}
                  >
                    <Text style={[styles.menuItemText, styles.menuItemDanger]}>{t('common.delete')}</Text>
                  </Pressable>
                ) : null}
                <Pressable
                  accessibilityRole="button"
                  onPress={handleCloseContextMenu}
                  style={[styles.menuItem, styles.menuItemLast]}
                >
                  <Text style={styles.menuItemMuted}>{t('common.cancel')}</Text>
                </Pressable>
              </ScrollView>
            </View>
          </View>
        </Modal>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  sidebar: {
    backgroundColor: '#111827',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    overflow: 'hidden',
  },
  sidebarWide: {
    width: 192,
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
    height: 4,
    borderRadius: 999,
    backgroundColor: '#3B82F6',
  },
  thumbCard: {
    borderRadius: 8,
    borderWidth: 2,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    backgroundColor: '#111827',
    overflow: 'hidden',
  },
  thumbCardActive: {
    borderWidth: 3,
    borderColor: colors.white,
    backgroundColor: '#1F2937',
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
    backgroundColor: '#FACC15',
    paddingHorizontal: 5,
    paddingVertical: 1,
  },
  refBadgeText: {
    color: '#111827',
    fontSize: 9,
    fontWeight: '700',
  },
  staticBadge: {
    position: 'absolute',
    top: 6,
    right: 6,
    borderRadius: 4,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    paddingHorizontal: 5,
    paddingVertical: 1,
  },
  staticBadgeText: {
    color: '#F3F4F6',
    fontSize: 9,
    fontWeight: '600',
  },
  numberBadge: {
    position: 'absolute',
    bottom: 6,
    left: 6,
    width: 20,
    height: 20,
    borderRadius: 10,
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
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4,
    paddingHorizontal: 6,
    paddingVertical: 4,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.08)',
  },
  thumbLabel: {
    color: '#D1D5DB',
    fontSize: 10,
    fontWeight: '600',
  },
  thumbLabelActive: {
    color: colors.white,
    fontWeight: '700',
  },
  thumbRefLabel: {
    color: '#FACC15',
    fontSize: 10,
    fontWeight: '600',
  },
  contextMenuOverlay: {
    flex: 1,
  },
  slideContextMenu: {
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
