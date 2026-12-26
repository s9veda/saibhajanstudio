import { memo, useCallback, useMemo, useRef, useState, type MutableRefObject } from 'react';
import {
  Image,
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  View,
  type ImageStyle,
  type ViewStyle,
} from 'react-native';
import { Lock } from 'lucide-react-native';
import type {
  PresentationAudioOverlay,
  PresentationImageOverlay,
  PresentationTemplateSlide,
  PresentationTextOverlay,
  PresentationVideoOverlay,
} from '../lib/presentation';
import { resolveMediaUrl } from '../lib/mediaUpload';
import {
  buildSlideLyricsHtml,
  nativeHtml,
} from '../lib/presentationHtml';
import { SlideHtmlText } from './SlideHtmlText';
import { InlineWysiwygText } from './templateEditor/InlineWysiwygText';
import type { WysiwygEditorHandle, WysiwygSelectionState } from '../lib/wysiwygHtml';
import {
  getSlideDimensions,
  rgbaFromHex,
  SLIDE_OVERLAY_TEXT_LINE_HEIGHT_RATIO,
  templateTextStyle,
  templateVerticalJustify,
  type AspectRatio,
} from '../lib/templateLayout';
import {
  computeResizedBounds,
  elementRefKey,
  getCanvasElementBox,
  getSlideMovableBounds,
  isSameElementRef,
  resolveSongStyleForKey,
  type CanvasElementRef,
  type ResizeDirection,
  type ElementBox,
  type SongStyleKey,
} from '../lib/templateEditorOps';
import { colors } from '../lib/theme';
import { Text } from './AppText';
import { themed } from '@saicommons/drawer';

interface InteractiveTemplateCanvasProps {
  slide: PresentationTemplateSlide;
  aspectRatio?: AspectRatio;
  showSongOverlay?: boolean;
  selectedElements: CanvasElementRef[];
  primaryElement: CanvasElementRef | null;
  multiSelectMode?: boolean;
  editingTextId?: string | null;
  debugMode?: boolean;
  onSelectElement: (ref: CanvasElementRef | null, toggle?: boolean) => void;
  onUpdateBounds: (ref: CanvasElementRef, patch: Partial<ElementBox>) => void;
  onMoveSelection?: (dx: number, dy: number) => void;
  onStartInlineEdit?: (id: string) => void;
  onChangeInlineText?: (id: string, value: string) => void;
  onEndInlineEdit?: () => void;
  wysiwygHandleRef?: MutableRefObject<WysiwygEditorHandle | null>;
  onWysiwygSelectionChange?: (state: WysiwygSelectionState) => void;
  onElementContextMenu?: (ref: CanvasElementRef, canvasX: number, canvasY: number) => void;
  maxWidth?: number;
  maxHeight?: number;
}

const SAMPLE_SONG_TITLE = 'Om Sai Ram';
const SAMPLE_SONG_LYRICS = 'Anandadayi Sai Ram\nParameshwara Partheeshwara';
const SAMPLE_SONG_MEANING = 'Lord Sai grants bliss to all.';

const SONG_STYLE_ITEMS: Array<{ key: SongStyleKey; label: string }> = [
  { key: 'songTitleStyle', label: 'Title' },
  { key: 'songLyricsStyle', label: 'Lyrics' },
  { key: 'songTranslationStyle', label: 'Meaning' },
  { key: 'bottomLeftTextStyle', label: 'Bottom L' },
  { key: 'bottomRightTextStyle', label: 'Bottom R' },
];

interface InteractiveElementProps {
  elementRef: CanvasElementRef;
  label: string;
  box: ElementBox;
  rotation?: number;
  scale: number;
  slideWidth: number;
  slideHeight: number;
  isSelected: boolean;
  isPrimary: boolean;
  isLocked?: boolean;
  selectedCount: number;
  isInlineEditing?: boolean;
  groupDragDelta: { dx: number; dy: number } | null;
  zOrder: number;
  onSelect: (ref: CanvasElementRef, toggle?: boolean) => void;
  onUpdateBounds: (ref: CanvasElementRef, patch: Partial<ElementBox>) => void;
  onGroupDragDelta: (delta: { dx: number; dy: number } | null) => void;
  onCommitGroupMove?: (dx: number, dy: number) => void;
  onDoubleActivate?: () => void;
  onContextOpen?: (canvasX: number, canvasY: number) => void;
  children: React.ReactNode;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

const InteractiveElement = memo(function InteractiveElement({
  elementRef,
  label,
  box,
  rotation = 0,
  scale,
  slideWidth,
  slideHeight,
  isSelected,
  isPrimary,
  isLocked = false,
  selectedCount,
  isInlineEditing = false,
  groupDragDelta,
  zOrder,
  onSelect,
  onUpdateBounds,
  onGroupDragDelta,
  onCommitGroupMove,
  onDoubleActivate,
  onContextOpen,
  children,
}: InteractiveElementProps) {
  const [dragOrigin, setDragOrigin] = useState<{ x: number; y: number } | null>(null);
  const [resizeBounds, setResizeBounds] = useState<{ x: number; y: number; width: number; height: number } | null>(null);

  const latestRef = useRef({
    elementRef,
    box,
    scale,
    slideWidth,
    slideHeight,
    isSelected,
    isLocked,
    selectedCount,
    isInlineEditing,
    onSelect,
    onUpdateBounds,
    onGroupDragDelta,
    onCommitGroupMove,
    onDoubleActivate,
  });
  latestRef.current = {
    elementRef,
    box,
    scale,
    slideWidth,
    slideHeight,
    isSelected,
    isLocked,
    selectedCount,
    isInlineEditing,
    onSelect,
    onUpdateBounds,
    onGroupDragDelta,
    onCommitGroupMove,
    onDoubleActivate,
  };

  const dragStartRef = useRef<{ x: number; y: number; groupMove: boolean }>({
    x: box.x,
    y: box.y,
    groupMove: false,
  });
  const resizeStartRef = useRef<{ x: number; y: number; width: number; height: number }>({
    x: box.x,
    y: box.y,
    width: box.width,
    height: box.height,
  });
  const lastTapTimeRef = useRef<number>(0);

  const moveResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: (event) =>
          !latestRef.current.isInlineEditing
          && (event.nativeEvent as unknown as { button?: number }).button !== 2,
        onMoveShouldSetPanResponder: (event) =>
          !latestRef.current.isInlineEditing
          && (event.nativeEvent as unknown as { button?: number }).button !== 2,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (event) => {
          const current = latestRef.current;
          const nativeEvt = event.nativeEvent as unknown as {
            ctrlKey?: boolean;
            metaKey?: boolean;
            shiftKey?: boolean;
          };
          const modToggle = Boolean(nativeEvt.ctrlKey || nativeEvt.metaKey || nativeEvt.shiftKey);
          const usingGroupMove = !modToggle && current.isSelected && current.selectedCount > 1;
          dragStartRef.current = {
            x: current.box.x,
            y: current.box.y,
            groupMove: usingGroupMove,
          };
          if (!usingGroupMove) {
            current.onSelect(current.elementRef, modToggle);
          }
        },
        onPanResponderMove: (_event, gesture) => {
          const current = latestRef.current;
          if (current.scale <= 0) return;
          const dxSlide = Math.round(gesture.dx / current.scale);
          const dySlide = Math.round(gesture.dy / current.scale);
          if (dragStartRef.current.groupMove) {
            current.onGroupDragDelta({ dx: dxSlide, dy: dySlide });
            return;
          }
          if (current.isLocked) return;
          const { minX, maxX, minY, maxY } = getSlideMovableBounds(
            current.slideWidth,
            current.slideHeight,
            current.box.width,
            current.box.height,
          );
          const nextX = clamp(dragStartRef.current.x + dxSlide, minX, maxX);
          const nextY = clamp(dragStartRef.current.y + dySlide, minY, maxY);
          setDragOrigin((prev) => (prev && prev.x === nextX && prev.y === nextY ? prev : { x: nextX, y: nextY }));
        },
        onPanResponderRelease: (_event, gesture) => {
          const current = latestRef.current;
          setDragOrigin(null);
          if (dragStartRef.current.groupMove) {
            current.onGroupDragDelta(null);
          }
          if (current.scale <= 0) return;
          if (Math.abs(gesture.dx) < 3 && Math.abs(gesture.dy) < 3) {
            const now = Date.now();
            if (now - lastTapTimeRef.current < 320) {
              lastTapTimeRef.current = 0;
              current.onDoubleActivate?.();
            } else {
              lastTapTimeRef.current = now;
            }
            return;
          }
          const dxSlide = Math.round(gesture.dx / current.scale);
          const dySlide = Math.round(gesture.dy / current.scale);
          if (dragStartRef.current.groupMove && current.onCommitGroupMove) {
            current.onCommitGroupMove(dxSlide, dySlide);
            return;
          }
          if (current.isLocked) return;
          const { minX, maxX, minY, maxY } = getSlideMovableBounds(
            current.slideWidth,
            current.slideHeight,
            current.box.width,
            current.box.height,
          );
          const nextX = clamp(dragStartRef.current.x + dxSlide, minX, maxX);
          const nextY = clamp(dragStartRef.current.y + dySlide, minY, maxY);
          current.onUpdateBounds(current.elementRef, { x: nextX, y: nextY });
        },
        onPanResponderTerminate: () => {
          setDragOrigin(null);
          latestRef.current.onGroupDragDelta(null);
        },
      }),
    [],
  );

  const resizeResponders = useMemo(() => {
    const map = {} as Record<ResizeDirection, ReturnType<typeof PanResponder.create>>;
    for (const dir of RESIZE_DIRECTIONS) {
      map[dir] = PanResponder.create({
        onStartShouldSetPanResponder: (event) =>
          !latestRef.current.isLocked
          && (event.nativeEvent as unknown as { button?: number }).button !== 2,
        onMoveShouldSetPanResponder: (event) =>
          !latestRef.current.isLocked
          && (event.nativeEvent as unknown as { button?: number }).button !== 2,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => {
          const current = latestRef.current;
          resizeStartRef.current = {
            x: current.box.x,
            y: current.box.y,
            width: current.box.width,
            height: current.box.height,
          };
          current.onSelect(current.elementRef, false);
        },
        onPanResponderMove: (_event, gesture) => {
          const current = latestRef.current;
          if (current.scale <= 0) return;
          const next = computeResizedBounds(
            resizeStartRef.current,
            dir,
            gesture.dx / current.scale,
            gesture.dy / current.scale,
            current.slideWidth,
            current.slideHeight,
          );
          setResizeBounds((prev) =>
            prev
            && prev.x === next.x
            && prev.y === next.y
            && prev.width === next.width
            && prev.height === next.height
              ? prev
              : next,
          );
        },
        onPanResponderRelease: (_event, gesture) => {
          const current = latestRef.current;
          setResizeBounds(null);
          if (current.scale <= 0) return;
          if (Math.abs(gesture.dx) < 2 && Math.abs(gesture.dy) < 2) {
            return;
          }
          const next = computeResizedBounds(
            resizeStartRef.current,
            dir,
            gesture.dx / current.scale,
            gesture.dy / current.scale,
            current.slideWidth,
            current.slideHeight,
          );
          current.onUpdateBounds(current.elementRef, next);
        },
        onPanResponderTerminate: () => {
          setResizeBounds(null);
        },
      });
    }
    return map;
  }, []);

  const movable = getSlideMovableBounds(slideWidth, slideHeight, box.width, box.height);
  const baseX = resizeBounds?.x ?? dragOrigin?.x ?? (
    isSelected && !isLocked && groupDragDelta
      ? clamp(box.x + groupDragDelta.dx, movable.minX, movable.maxX)
      : box.x
  );
  const baseY = resizeBounds?.y ?? dragOrigin?.y ?? (
    isSelected && !isLocked && groupDragDelta
      ? clamp(box.y + groupDragDelta.dy, movable.minY, movable.maxY)
      : box.y
  );
  const displayWidth = resizeBounds?.width ?? box.width;
  const displayHeight = resizeBounds?.height ?? box.height;
  const boxWidthPx = Math.max(12, displayWidth * scale);
  const boxHeightPx = Math.max(10, displayHeight * scale);

  const contextProps = Platform.OS === 'web' && onContextOpen
    ? ({
        onContextMenu: (event: {
          preventDefault: () => void;
          stopPropagation: () => void;
          clientX?: number;
          clientY?: number;
          nativeEvent?: {
            clientX?: number;
            clientY?: number;
            pageX?: number;
            pageY?: number;
            offsetX?: number;
            offsetY?: number;
          };
        }) => {
          event.preventDefault();
          event.stopPropagation();
          const cx = Math.round(
            event.clientX
            ?? event.nativeEvent?.clientX
            ?? event.nativeEvent?.pageX
            ?? ((event.nativeEvent?.offsetX ?? 0) + baseX * scale),
          );
          const cy = Math.round(
            event.clientY
            ?? event.nativeEvent?.clientY
            ?? event.nativeEvent?.pageY
            ?? ((event.nativeEvent?.offsetY ?? 0) + baseY * scale),
          );
          onContextOpen(cx, cy);
        },
      } as object)
    : {};

  return (
    <View
      {...contextProps}
      style={[
        styles.elementWrapper,
        {
          left: baseX * scale,
          top: baseY * scale,
          width: boxWidthPx,
          height: boxHeightPx,
          zIndex: isInlineEditing ? 500 + zOrder : Math.max(1, zOrder),
          ...(rotation ? { transform: [{ rotate: `${rotation}deg` }] } : {}),
        },
      ]}
    >
      <View
        {...moveResponder.panHandlers}
        style={[
          StyleSheet.absoluteFill,
          styles.elementSurface,
          isSelected
            ? (isLocked ? styles.elementSelectedLocked : styles.elementSelected)
            : styles.elementIdle,
          !isInlineEditing ? (isLocked ? webLockedCursorStyle : webDragStyle) : null,
        ]}
      >
        {children}
      </View>

      {isLocked && !isInlineEditing ? (
        <View pointerEvents="none" style={styles.lockBadge}>
          <Lock size={10} color="#FBBF24" />
        </View>
      ) : null}

      {isSelected && !isInlineEditing ? (
        <>
          <View
            pointerEvents="none"
            style={[
              styles.selectionBadge,
              isLocked ? styles.selectionBadgeLocked : null,
              { left: 10, top: baseY * scale < 22 ? 6 : -20 },
            ]}
          >
            <Text numberOfLines={1} style={styles.selectionBadgeText}>
              {label}
            </Text>
          </View>
          {isPrimary && !isLocked
            ? RESIZE_DIRECTIONS.map((dir) => {
                if ((dir === 'n' || dir === 's') && boxWidthPx < 36) return null;
                if ((dir === 'e' || dir === 'w') && boxHeightPx < 28) return null;
                const half = RESIZE_HIT_SIZE / 2;
                const left = dir.includes('w')
                  ? -half
                  : dir.includes('e')
                    ? boxWidthPx - half
                    : boxWidthPx / 2 - half;
                const top = dir.includes('n')
                  ? -half
                  : dir.includes('s')
                    ? boxHeightPx - half
                    : boxHeightPx / 2 - half;
                return (
                  <View
                    key={dir}
                    {...resizeResponders[dir].panHandlers}
                    accessibilityLabel={`Resize ${label} (${dir.toUpperCase()})`}
                    style={[
                      styles.resizeHandleHit,
                      { left, top },
                      webResizeStyles[dir],
                    ]}
                  >
                    <View style={styles.resizeHandleDot} />
                  </View>
                );
              })
            : null}
        </>
      ) : null}
    </View>
  );
});

export const InteractiveTemplateCanvas = memo(function InteractiveTemplateCanvas({
  slide,
  aspectRatio = '16:9',
  showSongOverlay = false,
  selectedElements,
  primaryElement,
  multiSelectMode = false,
  editingTextId = null,
  debugMode = false,
  onSelectElement,
  onUpdateBounds,
  onMoveSelection,
  onStartInlineEdit,
  onChangeInlineText,
  onEndInlineEdit,
  wysiwygHandleRef,
  onWysiwygSelectionChange,
  onElementContextMenu,
  maxWidth = 720,
  maxHeight = 320,
}: InteractiveTemplateCanvasProps) {
  const [measuredWidth, setMeasuredWidth] = useState<number | null>(null);
  const [groupDragDelta, setGroupDragDelta] = useState<{ dx: number; dy: number } | null>(null);
  const handleGroupDragDelta = useCallback((next: { dx: number; dy: number } | null) => {
    setGroupDragDelta((prev) => {
      if (next === null) return prev === null ? prev : null;
      if (prev && prev.dx === next.dx && prev.dy === next.dy) return prev;
      return next;
    });
  }, []);
  const [debugPoint, setDebugPoint] = useState<{ x: number; y: number } | null>(null);
  const [debugRect, setDebugRect] = useState<{ x: number; y: number; width: number; height: number } | null>(null);

  const slideDimensions = getSlideDimensions(aspectRatio);
  const availableWidth = measuredWidth !== null ? Math.min(measuredWidth, maxWidth) : maxWidth;
  const scale = availableWidth > 0
    ? Math.min(availableWidth / slideDimensions.width, maxHeight / slideDimensions.height)
    : 0;
  const canvasDimensions = {
    width: slideDimensions.width * scale,
    height: slideDimensions.height * scale,
  };

  const debugRef = useRef({ scale, slideWidth: slideDimensions.width, slideHeight: slideDimensions.height });
  debugRef.current = { scale, slideWidth: slideDimensions.width, slideHeight: slideDimensions.height };
  const debugStartRef = useRef<{ x: number; y: number } | null>(null);

  const debugResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (event) => {
          const s = debugRef.current.scale;
          if (s <= 0) return;
          const nativeEvt = event.nativeEvent as { locationX?: number; locationY?: number };
          const x = clamp(Math.round((nativeEvt.locationX ?? 0) / s), 0, debugRef.current.slideWidth);
          const y = clamp(Math.round((nativeEvt.locationY ?? 0) / s), 0, debugRef.current.slideHeight);
          debugStartRef.current = { x, y };
          setDebugPoint({ x, y });
          setDebugRect(null);
        },
        onPanResponderMove: (_event, gesture) => {
          const s = debugRef.current.scale;
          const start = debugStartRef.current;
          if (!start || s <= 0) return;
          const currX = clamp(Math.round(start.x + gesture.dx / s), 0, debugRef.current.slideWidth);
          const currY = clamp(Math.round(start.y + gesture.dy / s), 0, debugRef.current.slideHeight);
          setDebugRect({
            x: Math.min(start.x, currX),
            y: Math.min(start.y, currY),
            width: Math.abs(currX - start.x),
            height: Math.abs(currY - start.y),
          });
        },
        onPanResponderRelease: () => {
          debugStartRef.current = null;
        },
      }),
    [],
  );

  const selectedKeys = useMemo(
    () => new Set(selectedElements.map(elementRefKey)),
    [selectedElements],
  );

  const handleElementSelect = (ref: CanvasElementRef, toggleFromModifier?: boolean) => {
    onSelectElement(ref, toggleFromModifier || multiSelectMode);
  };

  const bg = slide.background;
  const stageColor = bg?.type === 'color'
    ? rgbaFromHex(bg.value, bg.opacity ?? 1)
    : bg?.type === 'video'
      ? '#090D16'
      : colors.forestDeep;

  const layers = [
    ...(slide.images || []).map((element: PresentationImageOverlay, index) => ({
      type: 'image' as const,
      index,
      element,
      zIndex: element.zIndex ?? 0,
    })),
    ...(slide.videos || []).map((element: PresentationVideoOverlay, index) => ({
      type: 'video' as const,
      index,
      element,
      zIndex: element.zIndex ?? 0,
    })),
    ...(slide.audios || []).map((element: PresentationAudioOverlay, index) => ({
      type: 'audio' as const,
      index,
      element,
      zIndex: element.zIndex ?? 0,
    })),
    ...(slide.text || []).map((element: PresentationTextOverlay, index) => ({
      type: 'text' as const,
      index,
      element,
      zIndex: element.zIndex ?? 0,
    })),
  ].sort((first, second) => first.zIndex - second.zIndex);

  return (
    <View
      onLayout={(event) => {
        if (event.nativeEvent.layout.width > 0) {
          setMeasuredWidth(event.nativeEvent.layout.width);
        }
      }}
      style={styles.frame}
    >
      {scale > 0 ? (
        <View
          style={[
            styles.canvas,
            {
              width: canvasDimensions.width,
              height: canvasDimensions.height,
              backgroundColor: stageColor,
            },
            webCanvasNoSelectStyle,
          ]}
        >
          {bg?.type === 'image' && bg.value ? (
            <Image
              source={{ uri: resolveMediaUrl(bg.value) }}
              resizeMode="cover"
              pointerEvents="none"
              style={[styles.fill, webImageNoDragStyle, { opacity: bg.opacity ?? 1 }]}
            />
          ) : null}

          {bg?.type === 'video' && bg.value ? (
            <View pointerEvents="none" style={styles.videoBgBadge}>
              <Text numberOfLines={1} style={styles.videoBgBadgeText}>
                ▶ Video background
              </Text>
            </View>
          ) : null}

          <Pressable
            accessibilityLabel="Deselect canvas element"
            onPress={() => {
              if (editingTextId && onEndInlineEdit) {
                onEndInlineEdit();
              } else {
                onSelectElement(null);
              }
            }}
            style={StyleSheet.absoluteFill}
          />

          {layers.map((layer) => {
            if (layer.type === 'image') {
              const ref: CanvasElementRef = { kind: 'image', id: layer.element.id };
              const box = getCanvasElementBox(slide, ref, aspectRatio);
              if (!box) return null;
              return (
                <InteractiveElement
                  key={`image:${layer.element.id}`}
                  elementRef={ref}
                  label={`Image #${layer.index + 1}`}
                  box={box}
                  rotation={layer.element.rotation}
                  scale={scale}
                  slideWidth={slideDimensions.width}
                  slideHeight={slideDimensions.height}
                  isSelected={selectedKeys.has(elementRefKey(ref))}
                  isPrimary={isSameElementRef(primaryElement, ref)}
                  isLocked={Boolean(layer.element.locked)}
                  selectedCount={selectedElements.length}
                  groupDragDelta={groupDragDelta}
                  zOrder={box.zIndex + 10}
                  onSelect={handleElementSelect}
                  onUpdateBounds={onUpdateBounds}
                  onGroupDragDelta={handleGroupDragDelta}
                  onCommitGroupMove={onMoveSelection}
                  onContextOpen={
                    onElementContextMenu ? (cx, cy) => onElementContextMenu(ref, cx, cy) : undefined
                  }
                >
                  {layer.element.url ? (
                    <Image
                      source={{ uri: resolveMediaUrl(layer.element.url) }}
                      resizeMode="stretch"
                      pointerEvents="none"
                      style={[styles.fill, webImageNoDragStyle, { opacity: layer.element.opacity ?? 1 }]}
                    />
                  ) : (
                    <View style={styles.emptyOverlay}>
                      <Text numberOfLines={1} style={styles.emptyOverlayText}>
                        Image URL
                      </Text>
                    </View>
                  )}
                </InteractiveElement>
              );
            }

            if (layer.type === 'video') {
              const ref: CanvasElementRef = { kind: 'video', id: layer.element.id };
              const box = getCanvasElementBox(slide, ref, aspectRatio);
              if (!box) return null;
              return (
                <InteractiveElement
                  key={`video:${layer.element.id}`}
                  elementRef={ref}
                  label={`Video #${layer.index + 1}`}
                  box={box}
                  rotation={layer.element.rotation}
                  scale={scale}
                  slideWidth={slideDimensions.width}
                  slideHeight={slideDimensions.height}
                  isSelected={selectedKeys.has(elementRefKey(ref))}
                  isPrimary={isSameElementRef(primaryElement, ref)}
                  isLocked={Boolean(layer.element.locked)}
                  selectedCount={selectedElements.length}
                  groupDragDelta={groupDragDelta}
                  zOrder={box.zIndex + 10}
                  onSelect={handleElementSelect}
                  onUpdateBounds={onUpdateBounds}
                  onGroupDragDelta={handleGroupDragDelta}
                  onCommitGroupMove={onMoveSelection}
                  onContextOpen={
                    onElementContextMenu ? (cx, cy) => onElementContextMenu(ref, cx, cy) : undefined
                  }
                >
                  <View style={[styles.mediaOverlay, styles.videoOverlay, { opacity: layer.element.opacity ?? 1 }]}>
                    <Text numberOfLines={1} style={styles.mediaOverlayTitle}>
                      ▶ Video
                    </Text>
                    {layer.element.url ? (
                      <Text numberOfLines={1} style={styles.mediaOverlaySub}>
                        {layer.element.url}
                      </Text>
                    ) : null}
                  </View>
                </InteractiveElement>
              );
            }

            if (layer.type === 'audio') {
              const ref: CanvasElementRef = { kind: 'audio', id: layer.element.id };
              const box = getCanvasElementBox(slide, ref, aspectRatio);
              if (!box) return null;
              return (
                <InteractiveElement
                  key={`audio:${layer.element.id}`}
                  elementRef={ref}
                  label={`Audio #${layer.index + 1}`}
                  box={box}
                  rotation={layer.element.rotation}
                  scale={scale}
                  slideWidth={slideDimensions.width}
                  slideHeight={slideDimensions.height}
                  isSelected={selectedKeys.has(elementRefKey(ref))}
                  isPrimary={isSameElementRef(primaryElement, ref)}
                  isLocked={Boolean(layer.element.locked)}
                  selectedCount={selectedElements.length}
                  groupDragDelta={groupDragDelta}
                  zOrder={box.zIndex + 10}
                  onSelect={handleElementSelect}
                  onUpdateBounds={onUpdateBounds}
                  onGroupDragDelta={handleGroupDragDelta}
                  onCommitGroupMove={onMoveSelection}
                  onContextOpen={
                    onElementContextMenu ? (cx, cy) => onElementContextMenu(ref, cx, cy) : undefined
                  }
                >
                  <View style={[styles.mediaOverlay, styles.audioOverlay, { opacity: layer.element.opacity ?? 1 }]}>
                    <Text numberOfLines={1} style={styles.mediaOverlayTitle}>
                      ♪ Audio
                    </Text>
                    {layer.element.url ? (
                      <Text numberOfLines={1} style={styles.mediaOverlaySub}>
                        {layer.element.url}
                      </Text>
                    ) : null}
                  </View>
                </InteractiveElement>
              );
            }

            const ref: CanvasElementRef = { kind: 'text', id: layer.element.id };
            const box = getCanvasElementBox(slide, ref, aspectRatio);
            if (!box) return null;
            const textStyle = templateTextStyle(
              layer.element,
              { fontSize: 16, color: colors.white, fontWeight: '400' },
              scale,
            );
            const isInlineEditing = editingTextId === layer.element.id;
            return (
              <InteractiveElement
                key={`text:${layer.element.id}`}
                elementRef={ref}
                label={`Text #${layer.index + 1}`}
                box={box}
                rotation={layer.element.rotation}
                scale={scale}
                slideWidth={slideDimensions.width}
                slideHeight={slideDimensions.height}
                isSelected={selectedKeys.has(elementRefKey(ref))}
                isPrimary={isSameElementRef(primaryElement, ref)}
                isLocked={Boolean(layer.element.locked)}
                selectedCount={selectedElements.length}
                isInlineEditing={isInlineEditing}
                groupDragDelta={groupDragDelta}
                zOrder={box.zIndex + 10}
                onSelect={handleElementSelect}
                onUpdateBounds={onUpdateBounds}
                onGroupDragDelta={handleGroupDragDelta}
                onCommitGroupMove={onMoveSelection}
                onDoubleActivate={() => onStartInlineEdit?.(layer.element.id)}
                onContextOpen={
                  onElementContextMenu ? (cx, cy) => onElementContextMenu(ref, cx, cy) : undefined
                }
              >
                {isInlineEditing ? (
                  <InlineWysiwygText
                    overlayId={layer.element.id}
                    content={layer.element.content}
                    color={textStyle.color}
                    fontSize={textStyle.fontSize}
                    fontWeight={textStyle.fontWeight}
                    fontStyle={textStyle.fontStyle}
                    textAlign={textStyle.textAlign}
                    verticalAlign={layer.element.verticalAlign}
                    fontFamily={textStyle.fontFamily}
                    lineHeight={Math.max(8, textStyle.fontSize * SLIDE_OVERLAY_TEXT_LINE_HEIGHT_RATIO)}
                    opacity={layer.element.opacity ?? 1}
                    editorHandleRef={wysiwygHandleRef}
                    onChangeContent={(value) => onChangeInlineText?.(layer.element.id, value)}
                    onEndEdit={() => onEndInlineEdit?.()}
                    onSelectionStateChange={onWysiwygSelectionChange}
                  />
                ) : layer.element.content?.trim() ? (
                  <View
                    pointerEvents="none"
                    style={[
                      styles.innerTextClip,
                      { justifyContent: templateVerticalJustify(layer.element.verticalAlign) },
                    ]}
                  >
                    <SlideHtmlText
                      html={nativeHtml(layer.element.content)}
                      contentWidth={Math.max(20, box.width * scale)}
                      color={textStyle.color}
                      fontSize={textStyle.fontSize}
                      fontWeight={textStyle.fontWeight}
                      fontStyle={textStyle.fontStyle}
                      textAlign={textStyle.textAlign}
                      fontFamily={textStyle.fontFamily}
                      lineHeight={Math.max(8, textStyle.fontSize * SLIDE_OVERLAY_TEXT_LINE_HEIGHT_RATIO)}
                      opacity={layer.element.opacity ?? 1}
                    />
                  </View>
                ) : (
                  <View style={styles.emptyOverlay}>
                    <Text numberOfLines={1} style={styles.emptyOverlayText}>
                      Text
                    </Text>
                  </View>
                )}
              </InteractiveElement>
            );
          })}

          {showSongOverlay
            ? SONG_STYLE_ITEMS.map(({ key, label }) => {
                const ref: CanvasElementRef = { kind: 'songStyle', key };
                const box = getCanvasElementBox(slide, ref, aspectRatio);
                if (!box) return null;
                const resolved = resolveSongStyleForKey(slide, key, aspectRatio);
                const scaledStyle = templateTextStyle(
                  resolved,
                  { fontSize: 24, color: colors.white, fontWeight: '400' },
                  scale,
                );
                return (
                  <InteractiveElement
                    key={key}
                    elementRef={ref}
                    label={label}
                    box={box}
                    scale={scale}
                    slideWidth={slideDimensions.width}
                    slideHeight={slideDimensions.height}
                    isSelected={selectedKeys.has(elementRefKey(ref))}
                    isPrimary={isSameElementRef(primaryElement, ref)}
                    isLocked={Boolean(resolved.locked)}
                    selectedCount={selectedElements.length}
                    groupDragDelta={groupDragDelta}
                    zOrder={box.zIndex + 10}
                    onSelect={handleElementSelect}
                    onUpdateBounds={onUpdateBounds}
                    onGroupDragDelta={handleGroupDragDelta}
                    onCommitGroupMove={onMoveSelection}
                    onContextOpen={
                      onElementContextMenu ? (cx, cy) => onElementContextMenu(ref, cx, cy) : undefined
                    }
                  >
                    <View
                      pointerEvents="none"
                      style={[
                        styles.innerTextClip,
                        { justifyContent: templateVerticalJustify(resolved.verticalAlign) },
                      ]}
                    >
                      {key === 'songTitleStyle' ? (
                        <Text
                          numberOfLines={1}
                          style={[scaledStyle, { lineHeight: Math.max(10, scaledStyle.fontSize * 1.1) }]}
                        >
                          {SAMPLE_SONG_TITLE}
                        </Text>
                      ) : null}
                      {key === 'songLyricsStyle' ? (
                        <SlideHtmlText
                          html={buildSlideLyricsHtml({
                            title: SAMPLE_SONG_TITLE,
                            lyrics: SAMPLE_SONG_LYRICS,
                            fallbackText: SAMPLE_SONG_LYRICS,
                          })}
                          contentWidth={Math.max(20, box.width * scale)}
                          color={scaledStyle.color}
                          fontSize={scaledStyle.fontSize}
                          fontWeight={scaledStyle.fontWeight}
                          fontStyle={scaledStyle.fontStyle}
                          textAlign={scaledStyle.textAlign}
                          fontFamily={scaledStyle.fontFamily}
                          lineHeight={Math.max(8, scaledStyle.fontSize * 1.15)}
                        />
                      ) : null}
                      {key === 'songTranslationStyle' ? (
                        <SlideHtmlText
                          html={nativeHtml(SAMPLE_SONG_MEANING)}
                          contentWidth={Math.max(20, box.width * scale)}
                          color={scaledStyle.color}
                          fontSize={scaledStyle.fontSize}
                          fontWeight={scaledStyle.fontWeight}
                          fontStyle={scaledStyle.fontStyle}
                          textAlign={scaledStyle.textAlign}
                          fontFamily={scaledStyle.fontFamily}
                          lineHeight={Math.max(8, scaledStyle.fontSize * 1.15)}
                        />
                      ) : null}
                      {key === 'bottomLeftTextStyle' ? (
                        <Text numberOfLines={1} style={scaledStyle}>
                          Bhajan
                        </Text>
                      ) : null}
                      {key === 'bottomRightTextStyle' ? (
                        <Text numberOfLines={1} style={scaledStyle}>
                          Pitch: C
                        </Text>
                      ) : null}
                    </View>
                  </InteractiveElement>
                );
              })
            : null}

          {debugMode ? (
            <View
              {...debugResponder.panHandlers}
              style={[StyleSheet.absoluteFill, styles.debugOverlay, webDebugStyle]}
            >
              {debugRect ? (
                <View
                  pointerEvents="none"
                  style={[
                    styles.debugRectBox,
                    {
                      left: debugRect.x * scale,
                      top: debugRect.y * scale,
                      width: Math.max(2, debugRect.width * scale),
                      height: Math.max(2, debugRect.height * scale),
                    },
                  ]}
                >
                  <Text style={styles.debugLabel}>
                    x:{debugRect.x} y:{debugRect.y} w:{debugRect.width} h:{debugRect.height}
                  </Text>
                </View>
              ) : null}
              {debugPoint && !debugRect ? (
                <View
                  pointerEvents="none"
                  style={[
                    styles.debugPointChip,
                    {
                      left: clamp(debugPoint.x * scale + 6, 4, Math.max(4, canvasDimensions.width - 110)),
                      top: clamp(debugPoint.y * scale + 6, 4, Math.max(4, canvasDimensions.height - 24)),
                    },
                  ]}
                >
                  <Text style={styles.debugLabel}>
                    {debugPoint.x}, {debugPoint.y}
                  </Text>
                </View>
              ) : null}
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
});

const RESIZE_HIT_SIZE = 18;
const RESIZE_DIRECTIONS: ResizeDirection[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
const RESIZE_CURSORS: Record<ResizeDirection, string> = {
  nw: 'nwse-resize',
  n: 'ns-resize',
  ne: 'nesw-resize',
  e: 'ew-resize',
  se: 'nwse-resize',
  s: 'ns-resize',
  sw: 'nesw-resize',
  w: 'ew-resize',
};

const webDragStyle: ViewStyle = Platform.OS === 'web'
  ? ({ cursor: 'move', touchAction: 'none', userSelect: 'none' } as unknown as ViewStyle)
  : {};

const webLockedCursorStyle: ViewStyle = Platform.OS === 'web'
  ? ({ cursor: 'default', userSelect: 'none' } as unknown as ViewStyle)
  : {};

const webResizeStyles: Record<ResizeDirection, ViewStyle> = Object.fromEntries(
  RESIZE_DIRECTIONS.map((dir) => [
    dir,
    Platform.OS === 'web'
      ? ({ cursor: RESIZE_CURSORS[dir], touchAction: 'none', userSelect: 'none' } as unknown as ViewStyle)
      : {},
  ]),
) as Record<ResizeDirection, ViewStyle>;

const webDebugStyle: ViewStyle = Platform.OS === 'web'
  ? ({ cursor: 'crosshair', touchAction: 'none', userSelect: 'none' } as unknown as ViewStyle)
  : {};

const webCanvasNoSelectStyle: ViewStyle = Platform.OS === 'web'
  ? ({ userSelect: 'none' } as unknown as ViewStyle)
  : {};

const webImageNoDragStyle: ImageStyle = Platform.OS === 'web'
  ? ({ userSelect: 'none', WebkitUserDrag: 'none' } as unknown as ImageStyle)
  : {};

const styles = themed(StyleSheet.create({
  frame: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  canvas: {
    borderRadius: 10,
    overflow: 'hidden',
    position: 'relative',
    borderWidth: 1,
    borderColor: 'rgba(13, 31, 27, 0.22)',
  },
  fill: {
    ...StyleSheet.absoluteFill,
  },
  videoBgBadge: {
    position: 'absolute',
    top: 8,
    right: 8,
    borderRadius: 6,
    backgroundColor: 'rgba(88, 28, 135, 0.85)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    zIndex: 2,
  },
  videoBgBadgeText: {
    color: colors.white,
    fontSize: 10,
    fontWeight: '700',
  },
  elementWrapper: {
    position: 'absolute',
  },
  elementSurface: {
    overflow: 'hidden',
  },
  elementIdle: {
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(255, 255, 255, 0.24)',
  },
  elementSelected: {
    borderWidth: 2,
    borderColor: '#38BDF8',
    backgroundColor: 'rgba(56, 189, 248, 0.08)',
  },
  elementSelectedLocked: {
    borderWidth: 2,
    borderColor: '#F59E0B',
    backgroundColor: 'rgba(245, 158, 11, 0.08)',
  },
  lockBadge: {
    position: 'absolute',
    top: 3,
    right: 3,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: 'rgba(15, 23, 42, 0.82)',
    borderWidth: 1,
    borderColor: 'rgba(251, 191, 36, 0.7)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 20,
  },
  innerTextClip: {
    flex: 1,
    overflow: 'hidden',
  },
  inlineTextInput: {
    flex: 1,
    padding: 2,
    backgroundColor: 'rgba(13, 31, 27, 0.72)',
    textAlignVertical: 'top',
  },
  emptyOverlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
  },
  emptyOverlayText: {
    color: 'rgba(255, 255, 255, 0.72)',
    fontSize: 10,
    fontWeight: '600',
  },
  mediaOverlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 4,
    gap: 2,
  },
  videoOverlay: {
    backgroundColor: 'rgba(88, 28, 135, 0.7)',
  },
  audioOverlay: {
    backgroundColor: 'rgba(30, 64, 175, 0.7)',
  },
  mediaOverlayTitle: {
    color: colors.white,
    fontSize: 11,
    fontWeight: '700',
  },
  mediaOverlaySub: {
    color: 'rgba(255, 255, 255, 0.8)',
    fontSize: 9,
  },
  selectionBadge: {
    position: 'absolute',
    left: 0,
    backgroundColor: '#0284C7',
    borderRadius: 4,
    paddingHorizontal: 5,
    paddingVertical: 1,
    maxWidth: 120,
  },
  selectionBadgeLocked: {
    backgroundColor: '#B45309',
  },
  selectionBadgeText: {
    color: colors.white,
    fontSize: 9,
    fontWeight: '700',
  },
  resizeHandleHit: {
    position: 'absolute',
    width: RESIZE_HIT_SIZE,
    height: RESIZE_HIT_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 999,
  },
  resizeHandleDot: {
    width: 10,
    height: 10,
    borderRadius: 2,
    backgroundColor: '#38BDF8',
    borderWidth: 2,
    borderColor: colors.white,
  },
  debugOverlay: {
    zIndex: 900,
    backgroundColor: 'rgba(0, 0, 0, 0.08)',
  },
  debugRectBox: {
    position: 'absolute',
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: '#22D3EE',
    backgroundColor: 'rgba(34, 211, 238, 0.14)',
  },
  debugPointChip: {
    position: 'absolute',
    backgroundColor: 'rgba(15, 23, 42, 0.88)',
    borderRadius: 4,
    borderWidth: 1,
    borderColor: '#F59E0B',
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  debugLabel: {
    color: '#22D3EE',
    fontSize: 10,
    fontWeight: '700',
  },
}));
