import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Crop,
  Maximize2,
  Minimize2,
  X,
} from 'lucide-react-native';
import { StatusBar } from 'expo-status-bar';
import {
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import type { ActiveAudioPlaybackState } from '../hooks/usePresentationAudio';
import { useTranslation } from '../i18n';
import {
  computeSlideCanvasScale,
  getSlideDimensions,
  type NormalizedTemplateDraft,
} from '../lib/templateLayout';
import { confirmAction } from '../lib/alerts';
import { colors } from '../lib/theme';
import { useWebKeyEvents } from '../lib/webKeyboard';
import { SlideAudioPlayerBar } from './SlideAudioPlayerBar';
import { TemplateSlidePreview } from './TemplateSlidePreview';
import { Text } from './AppText';
import { fg, themed } from '@saicommons/drawer';
import { useLatestRef } from '../hooks/useLatestRef';

interface TemplatePreviewModalProps {
  visible: boolean;
  name: string;
  draft: NormalizedTemplateDraft | null;
  slideIndex: number;
  onSlideChange: (nextIndex: number) => void;
  onClose: () => void;
  isMuted: boolean;
  onToggleMute: () => void;
  activeAudioTrack?: ActiveAudioPlaybackState | null;
  onTogglePlayPauseAudio?: () => void;
  onSeekAudioTo?: (seconds: number) => void;
  onSeekAudioBy?: (deltaSeconds: number) => void;
}

const OVERLAY_HIDE_DELAY_MS = 2500;

/** Full-screen slideshow preview matching the presentation player chrome across Web, iOS, and Android. */
export function TemplatePreviewModal({
  visible,
  name,
  draft,
  slideIndex,
  onSlideChange,
  onClose,
  isMuted,
  onToggleMute,
  activeAudioTrack,
  onTogglePlayPauseAudio,
  onSeekAudioTo,
  onSeekAudioBy,
}: TemplatePreviewModalProps) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const isWide = windowWidth >= 720;
  const isCompact = windowWidth < 480;
  const [stageSize, setStageSize] = useState<{ width: number; height: number }>({
    width: windowWidth,
    height: Math.max(240, windowHeight - 160),
  });
  const [isChromeHidden, setIsChromeHidden] = useState(false);
  const [isWebFullscreen, setIsWebFullscreen] = useState(false);
  const [showOverlay, setShowOverlay] = useState(true);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isFullscreen = isChromeHidden || isWebFullscreen;
  const slides = draft?.slides || [];
  const slideCount = Math.max(1, slides.length);
  const safeSlideIndex = Math.min(Math.max(0, slideIndex), slideCount - 1);
  const currentSlide = slides[safeSlideIndex];
  const refIndex = Math.min(Math.max(draft?.referenceSlideIndex ?? 0, 0), slideCount - 1);
  const isReference = safeSlideIndex === refIndex;
  const activeAspectRatio = draft?.aspectRatio === '4:3' ? '4:3' : '16:9';
  const slideDims = getSlideDimensions(activeAspectRatio);
  const canvasScale = computeSlideCanvasScale(
    stageSize.width,
    stageSize.height,
    slideDims,
  );
  const canvasDimensions = {
    width: Math.round(slideDims.width * canvasScale),
    height: Math.round(slideDims.height * canvasScale),
  };

  const startOverlayHideTimer = useCallback(() => {
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    hideTimerRef.current = setTimeout(() => {
      hideTimerRef.current = null;
      setShowOverlay(false);
    }, OVERLAY_HIDE_DELAY_MS);
  }, []);

  const scheduleOverlayHide = useCallback(() => {
    setShowOverlay(true);
    startOverlayHideTimer();
  }, [startOverlayHideTimer]);

  // Show the overlay again on open, close, and slide change (adjusted during render).
  const [overlayKey, setOverlayKey] = useState({ visible, safeSlideIndex });
  if (overlayKey.visible !== visible || overlayKey.safeSlideIndex !== safeSlideIndex) {
    setOverlayKey({ visible, safeSlideIndex });
    setShowOverlay(true);
    if (!visible) {
      setIsChromeHidden(false);
      setIsWebFullscreen(false);
    }
  }

  useEffect(() => {
    if (!visible) {
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
      return;
    }
    startOverlayHideTimer();
    return () => {
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    };
  }, [visible, safeSlideIndex, startOverlayHideTimer]);

  // Moving the cursor brings the faded controls back.
  useEffect(() => {
    if (!visible || Platform.OS !== 'web' || typeof window === 'undefined') return;
    window.addEventListener('mousemove', scheduleOverlayHide);
    return () => window.removeEventListener('mousemove', scheduleOverlayHide);
  }, [visible, scheduleOverlayHide]);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const handleFsChange = () => {
      const nextFs = Boolean(document.fullscreenElement);
      setIsWebFullscreen(nextFs);
      if (!nextFs) {
        setIsChromeHidden(false);
      }
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, []);

  const handleClose = useCallback(() => {
    if (Platform.OS === 'web' && typeof document !== 'undefined' && document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    }
    setIsChromeHidden(false);
    setIsWebFullscreen(false);
    onClose();
  }, [onClose]);

  const requestClose = useCallback(() => {
    confirmAction({
      title: t('templates.confirmExitTitle'),
      message: t('templates.confirmExitMessage'),
      confirmLabel: t('common.close'),
      cancelLabel: t('presentations.confirmExitStay'),
      onConfirm: handleClose,
    });
  }, [handleClose, t]);

  const exitFullscreenOrChrome = useCallback(() => {
    if (Platform.OS === 'web' && typeof document !== 'undefined' && document.fullscreenElement) {
      void document.exitFullscreen?.().catch(() => {});
    }
    setIsChromeHidden(false);
    setIsWebFullscreen(false);
    scheduleOverlayHide();
  }, [scheduleOverlayHide]);

  const toggleFullscreen = useCallback(() => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      if (document.fullscreenElement) {
        void document.exitFullscreen?.().catch(() => {});
        setIsChromeHidden(false);
      } else if (document.documentElement?.requestFullscreen) {
        void document.documentElement.requestFullscreen().catch(() => {
          setIsChromeHidden(true);
        });
      } else {
        setIsChromeHidden((prev) => !prev);
      }
    } else {
      setIsChromeHidden((prev) => !prev);
    }
    scheduleOverlayHide();
  }, [scheduleOverlayHide]);

  const canGoBack = safeSlideIndex > 0;
  const canGoForward = safeSlideIndex < slideCount - 1;

  const goPrevious = useCallback(() => {
    scheduleOverlayHide();
    if (safeSlideIndex > 0) onSlideChange(safeSlideIndex - 1);
  }, [safeSlideIndex, onSlideChange, scheduleOverlayHide]);

  const goNext = useCallback(() => {
    scheduleOverlayHide();
    if (safeSlideIndex < slideCount - 1) onSlideChange(safeSlideIndex + 1);
  }, [safeSlideIndex, slideCount, onSlideChange, scheduleOverlayHide]);

  useWebKeyEvents(
    (event) => {
      // Another dialog (such as the close confirmation) is on top of the preview.
      if (typeof document !== 'undefined' && document.querySelector('[aria-modal="true"] [role="alert"]')) return false;
      if (event.key === 'Escape') {
        if (isFullscreen) {
          exitFullscreenOrChrome();
        } else {
          requestClose();
        }
        return true;
      }
      if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
        goPrevious();
        return true;
      }
      if (event.key === 'ArrowRight' || event.key === 'ArrowDown' || event.key === ' ') {
        goNext();
        return true;
      }
      if (event.key.toLowerCase() === 'f') {
        toggleFullscreen();
        return true;
      }
      return false;
    },
    visible,
  );

  const navStateRef = useLatestRef({ goPrevious, goNext, scheduleOverlayHide });

  const swipeResponder = useMemo(
    () =>
      // Gesture callbacks read refs only while a gesture is running, never during render.
      // eslint-disable-next-line react-hooks/refs
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: (_event, gesture) =>
          Math.abs(gesture.dx) > 18 && Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.2,
        onPanResponderRelease: (_event, gesture) => {
          if (gesture.dx < -40) {
            navStateRef.current.goNext();
          } else if (gesture.dx > 40) {
            navStateRef.current.goPrevious();
          } else {
            navStateRef.current.scheduleOverlayHide();
          }
        },
      }),
    [navStateRef],
  );

  const resolvedTitle = name || draft?.name || t('templates.untitled');
  const slideRoleLabel = isReference
    ? t('templates.referenceBadge')
    : safeSlideIndex < refIndex
      ? t('templates.introBadge')
      : t('templates.outroBadge');
  const detailsHeading = slides.length > 1 ? slideRoleLabel : resolvedTitle;
  const detailsParts = [
    slides.length > 1 ? resolvedTitle : undefined,
    draft?.description?.trim() || undefined,
    t('presentations.slideLabel', { current: safeSlideIndex + 1, total: slideCount }),
  ].filter((part): part is string => Boolean(part));

  if (!visible || !draft || !currentSlide) return null;

  return (
    <Modal
      visible
      animationType="fade"
      presentationStyle="fullScreen"
      onRequestClose={Platform.OS === 'web' ? undefined : (isFullscreen ? exitFullscreenOrChrome : requestClose)}
    >
      <SafeAreaView
        edges={isFullscreen ? [] : undefined}
        style={[styles.screen, isFullscreen && styles.screenFullscreen]}
      >
        <StatusBar hidden={isFullscreen} style={isFullscreen ? 'light' : 'dark'} animated />

        {!isFullscreen ? (
          <View style={[styles.topBar, isCompact && styles.topBarCompact]}>
            <View style={styles.headerTitleBlock}>
              <Text numberOfLines={1} style={styles.headerTitle}>
                {t('presentations.headingTemplate', { name: resolvedTitle })}
              </Text>
              {Platform.OS === 'web' ? (
                <Text numberOfLines={1} style={styles.headerEscHint}>
                  {t('presentations.pressEscToClose')}
                </Text>
              ) : null}
            </View>

            <View style={styles.headerActions}>
              {isWide ? (
                <>
                  <View style={styles.aspectPill}>
                    <Text style={styles.aspectPillText}>{activeAspectRatio}</Text>
                  </View>
                  {canvasDimensions.width > 0 ? (
                    <View style={styles.sizePill}>
                      <Text style={styles.sizePillText}>
                        {slideDims.width}×{slideDims.height} → {canvasDimensions.width}×{canvasDimensions.height}
                      </Text>
                    </View>
                  ) : null}
                </>
              ) : null}

              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('presentations.hideChrome')}
                onPress={() => {
                  setIsChromeHidden(true);
                  scheduleOverlayHide();
                }}
                style={styles.headerIconButton}
              >
                <Crop color={fg(colors.ink)} size={17} strokeWidth={1.8} />
              </Pressable>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('presentations.enterFullscreen')}
                onPress={toggleFullscreen}
                style={styles.headerIconButton}
              >
                <Maximize2 color={fg(colors.ink)} size={17} strokeWidth={1.8} />
              </Pressable>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('common.close')}
                onPress={requestClose}
                style={styles.headerIconButton}
              >
                <X color={fg(colors.ink)} size={19} strokeWidth={1.8} />
              </Pressable>
            </View>
          </View>
        ) : null}

        <View
          {...swipeResponder.panHandlers}
          onLayout={(event) => {
            const { width, height } = event.nativeEvent.layout;
            if (width > 0 && height > 0) {
              setStageSize({ width, height });
            }
          }}
          style={styles.stageArea}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('templates.preview')}
            onPress={scheduleOverlayHide}
            style={styles.stageTapSurface}
          >
            <TemplateSlidePreview
              aspectRatio={activeAspectRatio}
              borderless
              useExactBounds
              hideAudioPlaceholders
              playVideos={visible}
              slideKey={safeSlideIndex}
              maxWidth={stageSize.width}
              maxHeight={stageSize.height}
              showSongOverlay={isReference}
              slide={currentSlide}
            />
          </Pressable>

          {!isFullscreen && Platform.OS !== 'web' && canGoBack ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('presentations.previousSlide')}
              onPress={goPrevious}
              style={[styles.slideNavButtonLeft, { opacity: showOverlay ? 1 : 0 }]}
            >
              <ChevronLeft color={fg(colors.white)} size={16} strokeWidth={2} />
            </Pressable>
          ) : null}
          {!isFullscreen && Platform.OS !== 'web' && canGoForward ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('presentations.nextSlide')}
              onPress={goNext}
              style={[styles.slideNavButtonRight, { opacity: showOverlay ? 1 : 0 }]}
            >
              <ChevronRight color={fg(colors.white)} size={16} strokeWidth={2} />
            </Pressable>
          ) : null}
        </View>

        {!isFullscreen ? (
          <View style={styles.footerChrome}>
            {activeAudioTrack && onTogglePlayPauseAudio && onSeekAudioTo && onSeekAudioBy ? (
              <SlideAudioPlayerBar
                track={activeAudioTrack}
                isMuted={isMuted}
                onTogglePlayPause={onTogglePlayPauseAudio}
                onSeekTo={onSeekAudioTo}
                onSeekBy={onSeekAudioBy}
                onToggleMute={onToggleMute}
                variant="light"
                compact={isCompact}
              />
            ) : null}
            <View style={[styles.navRow, isCompact && styles.navRowCompact]}>
              <View style={styles.navCenterGroup}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('presentations.previousSlide')}
                  disabled={!canGoBack}
                  onPress={goPrevious}
                  style={[styles.navArrowButton, !canGoBack && styles.disabledControl]}
                >
                  <ChevronLeft color={fg(colors.ink)} size={18} strokeWidth={2} />
                </Pressable>

                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.slideDotsRow}
                  style={styles.slideDotsScroll}
                >
                  {slides.map((_, idx) => {
                    const isActive = idx === safeSlideIndex;
                    const isRefDot = idx === refIndex;
                    return (
                      <Pressable
                        key={`preview-dot-${idx}`}
                        accessibilityRole="button"
                        accessibilityLabel={t('templates.slideNumber', { number: idx + 1 })}
                        accessibilityState={{ selected: isActive }}
                        onPress={() => {
                          scheduleOverlayHide();
                          onSlideChange(idx);
                        }}
                        style={styles.slideDotHitArea}
                      >
                        <View
                          style={[
                            styles.slideDot,
                            isRefDot && styles.slideDotReference,
                            isActive && styles.slideDotActive,
                          ]}
                        />
                      </Pressable>
                    );
                  })}
                </ScrollView>

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('presentations.nextSlide')}
                  disabled={!canGoForward}
                  onPress={goNext}
                  style={[styles.navArrowButton, !canGoForward && styles.disabledControl]}
                >
                  <ChevronRight color={fg(colors.ink)} size={18} strokeWidth={2} />
                </Pressable>

                <Text numberOfLines={1} style={styles.slideLabelText}>
                  {t('presentations.slideLabel', { current: safeSlideIndex + 1, total: slideCount })}
                </Text>
              </View>
            </View>

            <View style={[styles.detailsRow, isCompact && styles.detailsRowCompact]}>
              <View style={styles.detailsCopy}>
                <Text numberOfLines={1} style={styles.detailsHeading}>
                  {detailsHeading}
                </Text>
                <Text numberOfLines={2} style={styles.detailsMeta}>
                  {detailsParts.join(' • ')}
                </Text>
              </View>
              <View style={styles.detailsRightGroup}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('common.close')}
                  onPress={requestClose}
                  style={styles.closeFooterButton}
                >
                  <Text style={styles.closeFooterButtonText}>{t('common.close')}</Text>
                </Pressable>
              </View>
            </View>
          </View>
        ) : (
          <View pointerEvents="box-none" style={styles.fullscreenOverlay}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                isWebFullscreen ? t('presentations.exitFullscreen') : t('presentations.showChrome')
              }
              onPress={exitFullscreenOrChrome}
              style={[
                styles.fullscreenExit,
                { top: Math.max(12, insets.top + 10), right: Math.max(12, insets.right + 10) },
              ]}
            >
              <Minimize2 color={fg(colors.white)} size={20} strokeWidth={1.8} />
            </Pressable>

            {activeAudioTrack && onTogglePlayPauseAudio && onSeekAudioTo && onSeekAudioBy ? (
              <View
                pointerEvents={showOverlay ? 'auto' : 'none'}
                style={[
                  styles.fullscreenAudioBarWrap,
                  {
                    bottom: Math.max(12, insets.bottom + 10) + 74,
                    opacity: showOverlay ? 1 : 0,
                  },
                ]}
              >
                <SlideAudioPlayerBar
                  track={activeAudioTrack}
                  isMuted={isMuted}
                  onTogglePlayPause={onTogglePlayPauseAudio}
                  onSeekTo={onSeekAudioTo}
                  onSeekBy={onSeekAudioBy}
                  onToggleMute={onToggleMute}
                  onInteraction={scheduleOverlayHide}
                  variant="floating"
                  compact={isCompact}
                />
              </View>
            ) : null}

            <View
              pointerEvents={showOverlay ? 'auto' : 'none'}
              style={[
                styles.controls,
                styles.fullscreenControls,
                { bottom: Math.max(12, insets.bottom + 10), opacity: showOverlay ? 1 : 0 },
              ]}
            >
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('presentations.previousSlide')}
                disabled={!canGoBack}
                onPress={goPrevious}
                style={[styles.controlButton, !canGoBack && styles.disabledControl]}
              >
                <ArrowLeft color={fg(colors.white)} size={20} />
                <Text style={styles.controlLabel}>{t('presentations.previous')}</Text>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('presentations.nextSlide')}
                disabled={!canGoForward}
                onPress={goNext}
                style={[styles.controlButton, styles.nextButton, !canGoForward && styles.disabledControl]}
              >
                <Text style={styles.controlLabel}>
                  {canGoForward ? t('presentations.next') : t('presentations.end')}
                </Text>
                <ArrowRight color={fg(colors.white)} size={20} />
              </Pressable>
            </View>
          </View>
        )}
      </SafeAreaView>
    </Modal>
  );
}

const styles = themed(StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#111827' },
  screenFullscreen: { backgroundColor: '#111827' },
  topBar: {
    minHeight: 54,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 6,
    gap: 10,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  topBarCompact: { paddingHorizontal: 10, gap: 6 },
  headerTitleBlock: { flex: 1, minWidth: 80, justifyContent: 'center' },
  headerTitle: { color: colors.ink, fontSize: 16, fontWeight: '700' },
  headerEscHint: { color: colors.muted, fontSize: 11, marginTop: 1 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 0 },
  aspectPill: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, backgroundColor: '#F3E8FF' },
  aspectPillText: { color: '#6B21A8', fontSize: 11, fontWeight: '700' },
  sizePill: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, backgroundColor: '#F3F4F6' },
  sizePillText: { color: colors.muted, fontSize: 11, fontVariant: ['tabular-nums'] },
  headerIconButton: {
    width: 34,
    height: 34,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stageArea: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    backgroundColor: '#111827',
    position: 'relative',
  },
  stageTapSurface: {
    flex: 1,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  slideNavButtonLeft: {
    position: 'absolute',
    left: 8,
    top: '50%',
    marginTop: -12,
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.35)',
    zIndex: 25,
  },
  slideNavButtonRight: {
    position: 'absolute',
    right: 8,
    top: '50%',
    marginTop: -12,
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.35)',
    zIndex: 25,
  },
  footerChrome: {
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  navRow: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 6,
    gap: 10,
  },
  navRowCompact: { paddingHorizontal: 10, gap: 6 },
  navCenterGroup: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minWidth: 0,
  },
  navArrowButton: {
    width: 32,
    height: 32,
    borderRadius: 7,
    backgroundColor: '#F3F4F6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  slideDotsScroll: { maxWidth: 220, flexGrow: 0 },
  slideDotsRow: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 2 },
  slideDotHitArea: { paddingHorizontal: 3, paddingVertical: 6 },
  slideDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#D1D5DB' },
  slideDotReference: { backgroundColor: '#EAB308' },
  slideDotActive: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#2563EB' },
  slideLabelText: {
    color: colors.ink,
    fontSize: 12,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
  },
  detailsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  detailsRowCompact: { paddingHorizontal: 10, gap: 8 },
  detailsCopy: { flex: 1, minWidth: 0 },
  detailsHeading: { color: colors.ink, fontSize: 12, fontWeight: '700' },
  detailsMeta: { color: colors.muted, fontSize: 11, marginTop: 1 },
  detailsRightGroup: { flexDirection: 'row', alignItems: 'center', gap: 10, flexShrink: 0 },
  closeFooterButton: {
    minHeight: 34,
    paddingHorizontal: 16,
    borderRadius: 7,
    backgroundColor: '#2563EB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeFooterButtonText: { color: colors.white, fontSize: 13, fontWeight: '600' },
  fullscreenOverlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 50 },
  fullscreenExit: {
    position: 'absolute',
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(16, 29, 23, 0.72)',
    zIndex: 51,
  },
  fullscreenAudioBarWrap: { position: 'absolute', left: 14, right: 14, zIndex: 51 },
  controls: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    borderTopWidth: 1,
    borderTopColor: '#426756',
  },
  fullscreenControls: {
    position: 'absolute',
    left: 0,
    right: 0,
    borderTopWidth: 0,
    backgroundColor: 'rgba(16, 29, 23, 0.46)',
  },
  controlButton: {
    flexShrink: 1,
    minHeight: 48,
    minWidth: 92,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: 8,
    paddingHorizontal: 4,
  },
  nextButton: { backgroundColor: '#426756' },
  controlLabel: { color: colors.white, fontSize: 13, fontWeight: '600' },
  disabledControl: { opacity: 0.38 },
}));
