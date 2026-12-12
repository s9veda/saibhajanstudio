import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { ArrowLeft, ArrowRight, ChevronDown, Layers3, Maximize2, Minimize2, Volume2, VolumeX, X, ZoomIn, ZoomOut } from 'lucide-react-native';
import { NavigationBar } from 'expo-navigation-bar';
import RenderHtml from '@native-html/render';
import { StatusBar } from 'expo-status-bar';
import {
  ActivityIndicator,
  Image,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type ViewStyle,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { liveSessionItemKey, useLiveSession } from '../../contexts/LiveSessionContext';
import { usePresentationAudio } from '../../hooks/usePresentationAudio';
import { useTranslation } from '../../i18n';
import {
  fetchPresentationSession,
  fetchPresentationTemplates,
  getCachedPresentationSessionSync,
  getCachedPresentationTemplatesSync,
  type PresentationImageOverlay,
  type PresentationSession,
  type PresentationTemplate,
  type PresentationTemplateSlide,
  type PresentationTextOverlay,
  type PresentationTextStyle,
} from '../../lib/presentation';
import { navigateBackOrReplace } from '../../lib/navigation';
import {
  buildSlideLyricsHtml,
  nativeHtml,
  SLIDE_HTML_TAGS_STYLES,
} from '../../lib/presentationHtml';
import {
  adjustLyricsZoom,
  clampSlideIndex,
  isEditableEventTarget,
  nextSlideIndex,
  previousSlideIndex,
  resolveSwipeDirection,
  resolveWebPresentationKeyAction,
  shouldCaptureHorizontalSwipe,
} from '../../lib/presentationNavigation';
import { formatSongSlidePitchDisplay } from '../../lib/pitch';
import { fetchSong, getCachedSongSync, type Song } from '../../lib/songs';
import {
  positionedElementStyle,
  rgbaFromHex,
  templateContentBox,
  templateTextStyle,
  type SlideDimensions,
} from '../../lib/templateLayout';
import { colors } from '../../lib/theme';
import { singerNameColor } from '../../lib/singerColors';
import { hasOpenModalDialog, useWebKeyEvents } from '../../lib/webKeyboard';

type PresentationDeckSlide =
  | { kind: 'song'; songIndex: number }
  | { kind: 'static'; templateSlide: PresentationTemplateSlide };

export default function SessionPresentationScreen() {
  const { id, songId, singerName, singerGender, pitch, returnTo } = useLocalSearchParams<{
    id: string;
    songId?: string;
    singerName?: string;
    singerGender?: string;
    pitch?: string;
    returnTo?: string;
  }>();
  const isSingleSong = id === 'song';
  const insets = useSafeAreaInsets();
  const { items: liveItems, isLoading: isLiveSessionLoading } = useLiveSession();
  const { t } = useTranslation();
  const tRef = useRef(t);
  tRef.current = t;
  const initialTemplates = getCachedPresentationTemplatesSync();
  const initialSession = !isSingleSong && id && id !== 'live' ? getCachedPresentationSessionSync(id) : null;
  const initialSong = isSingleSong && songId ? getCachedSongSync(songId) : null;
  const [session, setSession] = useState<PresentationSession | null>(initialSession);
  const [templates, setTemplates] = useState<PresentationTemplate[]>(() => initialTemplates ?? []);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(
    () => initialTemplates?.find((template) => template.isDefault)?.id || initialTemplates?.[0]?.id || null,
  );
  const [isLoadingTemplates, setIsLoadingTemplates] = useState(() => !initialTemplates);
  const [showTemplatePicker, setShowTemplatePicker] = useState(false);
  const [loadedSong, setLoadedSong] = useState<{ id: string; song: Song } | null>(
    () => (songId && initialSong ? { id: songId, song: initialSong } : null),
  );
  const [index, setIndex] = useState(0);
  const [lyricsZoom, setLyricsZoom] = useState(1);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [stageSize, setStageSize] = useState({ width: 0, height: 0 });
  const [isLoadingSession, setIsLoadingSession] = useState(
    () => !(id === 'live' || (isSingleSong ? Boolean(initialSong) : Boolean(initialSession))),
  );
  const [error, setError] = useState<string | null>(null);
  const selectedTemplate = templates.find((template) => template.id === selectedTemplateId) || null;
  const slideDimensions: SlideDimensions = selectedTemplate?.aspectRatio === '4:3'
    ? { width: 1600, height: 1200 }
    : { width: 1920, height: 1080 };
  const referenceIndex = Math.min(
    Math.max(selectedTemplate?.referenceSlideIndex ?? 0, 0),
    Math.max((selectedTemplate?.slides?.length || 1) - 1, 0),
  );
  const referenceSlide = selectedTemplate?.slides?.[referenceIndex];
  const liveSession: PresentationSession | null = isLiveSessionLoading ? null : {
    id: 'live',
    name: t('presentations.liveSessionName'),
    items: liveItems.map((item, sequenceOrder) => ({
        id: liveSessionItemKey(item),
      songId: item.songId,
      songName: item.songName,
        singerName: item.singerName,
      singerGender: item.singerGender,
        pitch: item.pitch,
      sequenceOrder,
    })),
  };
  const singleSongSession: PresentationSession | null =
    isSingleSong && songId && loadedSong?.id === songId
      ? {
          id: `song:${songId}`,
          name: loadedSong.song.name,
          items: [
            {
              id: loadedSong.song.id,
              songId: loadedSong.song.id,
              songName: loadedSong.song.name,
              singerName: singerName || undefined,
              singerGender: singerGender || undefined,
              pitch: pitch || undefined,
              language: loadedSong.song.language,
              deity: loadedSong.song.deity,
              sequenceOrder: 0,
            },
          ],
        }
      : null;
  const activeSession = id === 'live' ? liveSession : isSingleSong ? singleSongSession : session;
  const deck: PresentationDeckSlide[] = (() => {
    if (!activeSession?.items.length) return [];
    if (isSingleSong) {
      return [{ kind: 'song', songIndex: 0 }];
    }
    const slides = selectedTemplate?.slides || [];
    const deckSlides: PresentationDeckSlide[] = [];
    if (slides.length) {
      for (let slideIndex = 0; slideIndex < referenceIndex; slideIndex += 1) {
        deckSlides.push({ kind: 'static', templateSlide: slides[slideIndex] });
      }
    }
    activeSession.items.forEach((_, songIndex) => deckSlides.push({ kind: 'song', songIndex }));
    if (slides.length) {
      for (let slideIndex = referenceIndex + 1; slideIndex < slides.length; slideIndex += 1) {
        deckSlides.push({ kind: 'static', templateSlide: slides[slideIndex] });
      }
    }
    return deckSlides;
  })();
  const deckSlide = deck[index];
  const currentSongIndex = deckSlide?.kind === 'song' ? deckSlide.songIndex : undefined;
  const currentItem = currentSongIndex === undefined ? undefined : activeSession?.items[currentSongIndex];
  const nextItem = currentSongIndex === undefined
    ? index < referenceIndex ? activeSession?.items[0] : undefined
    : activeSession?.items[currentSongIndex + 1];
  const currentSongId = currentItem?.songId;
  const song = currentSongId && loadedSong?.id === currentSongId ? loadedSong.song : null;
  const templateSlide = deckSlide?.kind === 'static' ? deckSlide.templateSlide : referenceSlide;
  const templateBackground = templateSlide?.background || selectedTemplate?.background;
  const stageColor = templateBackground?.type === 'color'
    ? rgbaFromHex(templateBackground.value, templateBackground.opacity ?? 1)
    : templateBackground?.type === 'video'
      ? '#000000'
      : colors.forestDeep;
  const templateImages = templateSlide ? templateSlide.images || [] : selectedTemplate?.images || [];
  const templateText = templateSlide ? templateSlide.text || [] : selectedTemplate?.text || [];
  const templateLayers = [
    ...templateImages.map((element: PresentationImageOverlay) => ({ type: 'image' as const, element, zIndex: element.zIndex ?? 0 })),
    ...templateText.map((element: PresentationTextOverlay) => ({ type: 'text' as const, element, zIndex: element.zIndex ?? 0 })),
  ].sort((first, second) => first.zIndex - second.zIndex);
  const canvasScale = stageSize.width > 0 && stageSize.height > 0
    ? Math.min(1, stageSize.width / slideDimensions.width, stageSize.height / slideDimensions.height)
    : 0;
  const canvasDimensions = {
    width: slideDimensions.width * canvasScale,
    height: slideDimensions.height * canvasScale,
  };
  const titleStyle = templateSlide?.songTitleStyle || selectedTemplate?.songTitleStyle;
  const lyricsStyle = templateSlide?.songLyricsStyle || selectedTemplate?.songLyricsStyle;
  const translationStyle = templateSlide?.songTranslationStyle || selectedTemplate?.songTranslationStyle;
  const titleTextStyle = templateTextStyle(titleStyle, { fontSize: 48, color: colors.white, fontWeight: '700' }, canvasScale);
  const lyricsTextStyle = templateTextStyle(lyricsStyle, { fontSize: 36, color: '#F7F4EC', fontWeight: '700' }, canvasScale);
  const scaledLyricsTextStyle = { ...lyricsTextStyle, fontSize: lyricsTextStyle.fontSize * lyricsZoom };
  const meaningTextStyle = templateTextStyle(translationStyle, { fontSize: 24, color: colors.white, fontWeight: '400' }, canvasScale);
  const titleBox = templateContentBox(titleStyle, { x: 40, y: 54, width: slideDimensions.width - 80, zIndex: 20 }, slideDimensions, canvasDimensions, false);
  const lyricsBox = templateContentBox(lyricsStyle, { x: 40, y: 216, width: slideDimensions.width - 80, height: 500, zIndex: 21 }, slideDimensions, canvasDimensions);
  const meaningBox = templateContentBox(translationStyle, { x: 40, y: 810, width: slideDimensions.width - 80, height: 200, zIndex: 22 }, slideDimensions, canvasDimensions);
  const bottomLeftConfig = referenceSlide?.bottomLeftTextStyle || selectedTemplate?.bottomLeftTextStyle;
  const bottomRightConfig = referenceSlide?.bottomRightTextStyle || selectedTemplate?.bottomRightTextStyle;
  const bottomLeftTextStyle = templateTextStyle(bottomLeftConfig, { fontSize: 20, color: colors.white, fontWeight: '400' }, canvasScale);
  const bottomRightTextStyle = templateTextStyle(bottomRightConfig, { fontSize: 20, color: colors.white, fontWeight: '400' }, canvasScale);
  const bottomTextWidth = (slideDimensions.width - 120) / 2;
  const bottomLeftBox = templateContentBox(bottomLeftConfig, { x: 40, y: slideDimensions.height * 0.92, width: bottomTextWidth, zIndex: 23 }, slideDimensions, canvasDimensions);
  const bottomRightBox = templateContentBox(bottomRightConfig, { x: slideDimensions.width / 2, y: slideDimensions.height * 0.92, width: bottomTextWidth, zIndex: 24 }, slideDimensions, canvasDimensions);

  useEffect(() => {
    if (id === 'live') return;
    if (isSingleSong) {
      if (!songId) {
        setIsLoadingSession(false);
        setError(tRef.current('presentations.unableToLoadLyrics'));
        return;
      }
      if (!initialSong) {
        setIsLoadingSession(true);
      }
      let isActive = true;
      void fetchSong(songId)
        .then((loaded) => {
          if (isActive) setLoadedSong({ id: songId, song: loaded });
        })
        .catch((cause: unknown) => {
          if (isActive && !initialSong) {
            setError(cause instanceof Error ? cause.message : tRef.current('presentations.unableToLoadLyrics'));
          }
        })
        .finally(() => {
          if (isActive) setIsLoadingSession(false);
        });
      return () => {
        isActive = false;
      };
    }
    let isActive = true;
    void fetchPresentationSession(id)
      .then((loadedSession) => {
        if (isActive) setSession(loadedSession);
      })
      .catch((cause: unknown) => {
        if (isActive) setError(cause instanceof Error ? cause.message : tRef.current('presentations.unableToOpenSession'));
      })
      .finally(() => {
        if (isActive) setIsLoadingSession(false);
      });
    return () => {
      isActive = false;
    };
  }, [id, isSingleSong, songId]);

  useEffect(() => {
    let isActive = true;
    void fetchPresentationTemplates()
      .then((loadedTemplates) => {
        if (!isActive) return;
        setTemplates(loadedTemplates);
        setSelectedTemplateId((currentId) =>
          currentId && loadedTemplates.some((template) => template.id === currentId)
            ? currentId
            : loadedTemplates.find((template) => template.isDefault)?.id || loadedTemplates[0]?.id || null,
        );
      })
      .catch((cause: unknown) => {
        if (isActive) setError(cause instanceof Error ? cause.message : tRef.current('presentations.unableToLoadTemplates'));
      })
      .finally(() => {
        if (isActive) setIsLoadingTemplates(false);
      });
    return () => {
      isActive = false;
    };
  }, []);

  useEffect(() => {
    if (!currentSongId || isSingleSong) return;
    let isActive = true;
    const cachedSnapshot = getCachedSongSync(currentSongId);
    if (cachedSnapshot) {
      setLoadedSong({ id: currentSongId, song: cachedSnapshot });
    }
    void fetchSong(currentSongId)
      .then((loaded) => {
        if (isActive) setLoadedSong({ id: currentSongId, song: loaded });
      })
      .catch((cause: unknown) => {
        if (isActive && !cachedSnapshot) {
          setError(cause instanceof Error ? cause.message : tRef.current('presentations.unableToLoadLyrics'));
        }
      });
    return () => {
      isActive = false;
    };
  }, [currentSongId, isSingleSong]);

  useEffect(() => {
    if (Platform.OS === 'android') NavigationBar.setHidden(isFullscreen);
  }, [isFullscreen]);

  useEffect(() => () => {
    if (Platform.OS === 'android') NavigationBar.setHidden(false);
  }, []);

  const deckLength = useRef(0);
  const showTemplatePickerRef = useRef(showTemplatePicker);
  const isSongSlideRef = useRef(deckSlide?.kind === 'song');
  const swipeHandledRef = useRef(false);
  useEffect(() => {
    deckLength.current = deck.length;
    showTemplatePickerRef.current = showTemplatePicker;
    isSongSlideRef.current = deckSlide?.kind === 'song';
  });

  const exitPresentation = useCallback(() => {
    if (Platform.OS === 'web' && typeof document !== 'undefined' && document.fullscreenElement) {
      void document.exitFullscreen?.().catch(() => {});
    }
    const singleSongFallback = returnTo === '/pitches' ? '/pitches' : '/';
    navigateBackOrReplace(id === 'live' ? '/live' : isSingleSong ? singleSongFallback : '/presentation');
  }, [id, isSingleSong, returnTo]);

  useWebKeyEvents((event) => {
    if (!showTemplatePickerRef.current && hasOpenModalDialog()) return false;
    const action = resolveWebPresentationKeyAction({
      key: event.key,
      code: event.code,
      keyCode: event.keyCode,
      metaKey: event.metaKey,
      ctrlKey: event.ctrlKey,
      altKey: event.altKey,
      isEditableTarget: isEditableEventTarget(event.target),
      showTemplatePicker: showTemplatePickerRef.current,
      isSongSlide: isSongSlideRef.current,
    });
    if (!action) return false;

    switch (action) {
      case 'closeTemplatePicker':
        setShowTemplatePicker(false);
        break;
      case 'exitPresentation':
        exitPresentation();
        break;
      case 'next':
        setIndex((current) => nextSlideIndex(current, deckLength.current));
        break;
      case 'previous':
        setIndex((current) => previousSlideIndex(current, deckLength.current));
        break;
      case 'first':
        setIndex(0);
        break;
      case 'last':
        setIndex(clampSlideIndex(deckLength.current - 1, deckLength.current));
        break;
      case 'toggleFullscreen':
        setIsFullscreen((current) => !current);
        break;
      case 'zoomIn':
        setLyricsZoom((current) => adjustLyricsZoom(current, 0.1));
        break;
      case 'zoomOut':
        setLyricsZoom((current) => adjustLyricsZoom(current, -0.1));
        break;
      case 'zoomReset':
        setLyricsZoom(1);
        break;
    }
    return true;
  });

  const handleSwipeEnd = useCallback((dx: number, dy: number, vx: number) => {
    if (swipeHandledRef.current) return;
    const direction = resolveSwipeDirection(dx, dy, vx);
    if (!direction) return;
    swipeHandledRef.current = true;
    setIndex((current) => (
      direction === 'next'
        ? nextSlideIndex(current, deckLength.current)
        : previousSlideIndex(current, deckLength.current)
    ));
  }, []);

  const [swipeResponder] = useState(() => PanResponder.create({
    onStartShouldSetPanResponder: () => false,
    onMoveShouldSetPanResponderCapture: (_, gesture) => shouldCaptureHorizontalSwipe(gesture.dx, gesture.dy),
    onMoveShouldSetPanResponder: (_, gesture) => shouldCaptureHorizontalSwipe(gesture.dx, gesture.dy),
    onPanResponderGrant: () => {
      swipeHandledRef.current = false;
    },
    onPanResponderTerminationRequest: () => false,
    onShouldBlockNativeResponder: () => true,
    onPanResponderRelease: (_, gesture) => handleSwipeEnd(gesture.dx, gesture.dy, gesture.vx),
    onPanResponderTerminate: (_, gesture) => handleSwipeEnd(gesture.dx, gesture.dy, gesture.vx),
  }));

  const webSwipeStyle: ViewStyle | undefined = Platform.OS === 'web'
    ? ({ touchAction: 'pan-y', userSelect: 'none' } as unknown as ViewStyle)
    : undefined;

  const isPresentationLoading = id === 'live'
    ? isLiveSessionLoading
    : isSingleSong
      ? isLoadingSession || loadedSong?.id !== songId
      : isLoadingSession || session?.id !== id;
  const presentationAudio = usePresentationAudio({
    enabled: !isPresentationLoading && Boolean(activeSession) && deck.length > 0,
    slides: isSingleSong
      ? (referenceSlide ? [referenceSlide] : [])
      : selectedTemplate?.slides || (templateSlide ? [templateSlide] : []),
    currentSlideIndex: index,
    backgroundAudio: selectedTemplate?.backgroundAudio,
    totalDeckSlides: deck.length,
    referenceSlideIndex: isSingleSong ? 0 : referenceIndex,
    songCount: activeSession?.items.length ?? 0,
  });

  if (isPresentationLoading || !activeSession) {
    return (
      <SafeAreaView style={styles.loadingScreen}>
        {error ? <Text style={styles.errorTitle}>{t('presentations.unableToPresentTitle')}</Text> : <ActivityIndicator color={colors.saffronLight} />}
        {error ? <Text style={styles.errorText}>{error}</Text> : <Text style={styles.loadingText}>{t('presentations.preparing')}</Text>}
        <Pressable accessibilityRole="button" onPress={exitPresentation} style={styles.exitLoading}>
          <Text style={styles.exitLoadingLabel}>{t('presentations.backToSessions')}</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  const total = deck.length;
  const canGoBack = index > 0;
  const canGoForward = index < total - 1;
  const lyricZoomControls = deckSlide?.kind === 'song' ? (
    <View style={styles.zoomControls}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('presentations.zoomOut')}
        accessibilityState={{ disabled: lyricsZoom <= 0.5 }}
        disabled={lyricsZoom <= 0.5}
        onPress={() => setLyricsZoom((current) => Math.max(0.5, Math.round((current - 0.1) * 10) / 10))}
        style={[styles.zoomButton, lyricsZoom <= 0.5 && styles.disabledControl]}
      >
        <ZoomOut color={colors.white} size={18} />
      </Pressable>
      <Text style={styles.zoomValue}>{Math.round(lyricsZoom * 100)}%</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('presentations.zoomIn')}
        accessibilityState={{ disabled: lyricsZoom >= 1.5 }}
        disabled={lyricsZoom >= 1.5}
        onPress={() => setLyricsZoom((current) => Math.min(1.5, Math.round((current + 0.1) * 10) / 10))}
        style={[styles.zoomButton, lyricsZoom >= 1.5 && styles.disabledControl]}
      >
        <ZoomIn color={colors.white} size={18} />
      </Pressable>
    </View>
  ) : null;

  return (
    <SafeAreaView edges={isFullscreen ? [] : undefined} style={[styles.screen, { backgroundColor: stageColor }]}>
      <StatusBar hidden={isFullscreen} style="light" animated />
      {!isFullscreen ? <>
      <View style={styles.topBar}>
        <Pressable accessibilityRole="button" accessibilityLabel={t('presentations.exitPresentation')} onPress={exitPresentation} style={styles.topButton}>
          <X color={colors.white} size={21} strokeWidth={1.8} />
        </Pressable>
        <Text numberOfLines={1} style={styles.sessionTitle}>{activeSession.name}</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('presentations.chooseTemplateLabel', {
            name: selectedTemplate?.name || (isLoadingTemplates ? t('common.loadingShort') : t('presentations.defaultTemplate')),
          })}
          onPress={() => setShowTemplatePicker(true)}
          style={styles.templateButton}
        >
          <Layers3 color={colors.white} size={14} strokeWidth={1.8} />
          <Text numberOfLines={1} style={styles.templateButtonText}>{selectedTemplate?.name || (isLoadingTemplates ? t('common.loadingShort') : t('presentations.templateButton'))}</Text>
          <ChevronDown color={colors.white} size={14} strokeWidth={1.8} />
        </Pressable>
        {presentationAudio.hasAudioTracks ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={presentationAudio.isMuted ? t('templates.unmuteAudio') : t('templates.muteAudio')}
            onPress={presentationAudio.toggleMute}
            style={styles.fullscreenToggle}
          >
            {presentationAudio.isMuted ? (
              <VolumeX color={colors.white} size={17} strokeWidth={1.8} />
            ) : (
              <Volume2 color={colors.white} size={17} strokeWidth={1.8} />
            )}
          </Pressable>
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('presentations.enterFullscreen')}
          onPress={() => setIsFullscreen(true)}
          style={styles.fullscreenToggle}
        >
          <Maximize2 color={colors.white} size={17} strokeWidth={1.8} />
        </Pressable>
        <Text style={styles.counter}>{index + 1} / {total}</Text>
      </View>
      <View style={styles.progressTrack}>
        <View style={[styles.progressFill, { width: `${total ? ((index + 1) / total) * 100 : 0}%` }]} />
      </View>
      </> : null}
      <View
        {...swipeResponder.panHandlers}
        style={[styles.stageArea, webSwipeStyle]}
        onLayout={(event) => setStageSize({
          width: event.nativeEvent.layout.width,
          height: event.nativeEvent.layout.height,
        })}
      >
        {deckSlide && canvasScale > 0 ? (
          <View style={[styles.slideCanvas, { width: canvasDimensions.width, height: canvasDimensions.height, backgroundColor: stageColor }]}>
            {templateBackground?.type === 'image' ? (
              <Image
                source={{ uri: templateBackground.value }}
                resizeMode="cover"
                pointerEvents="none"
                style={[styles.canvasBackground, { opacity: templateBackground.opacity ?? 1 }]}
              />
            ) : null}
            {templateLayers.map((layer) => {
              if (layer.type === 'image') {
                const image = layer.element;
                const imageDimensions = {
                  ...image,
                  width: image.width ?? (image.height !== undefined ? slideDimensions.width : undefined),
                  height: image.height ?? (image.width !== undefined ? slideDimensions.height : undefined),
                };
                return (
                  <Image
                    key={image.id}
                    source={{ uri: image.url }}
                    resizeMode="stretch"
                    pointerEvents="none"
                    style={[
                      positionedElementStyle(imageDimensions, slideDimensions, canvasDimensions, null, null, image.position || 'top-right'),
                      styles.canvasImage,
                      { zIndex: layer.zIndex + 1 },
                    ]}
                  />
                );
              }
              const text = layer.element;
              const textBox = positionedElementStyle(
                { ...text, width: text.width ?? text.maxWidth, height: undefined },
                slideDimensions,
                canvasDimensions,
                null,
                null,
                text.position || 'top-left',
              );
              const textStyle = templateTextStyle(text, { fontSize: 16, color: colors.white, fontWeight: '400' }, canvasScale);
              return (
                <View key={text.id} style={[styles.templateTextBox, textBox, { zIndex: layer.zIndex + 1 }]}>
                  <RenderHtml
                    contentWidth={Number(textBox.width) || canvasDimensions.width}
                    baseStyle={{ ...textStyle, lineHeight: textStyle.fontSize }}
                    source={{ html: nativeHtml(text.content) }}
                    tagsStyles={SLIDE_HTML_TAGS_STYLES}
                  />
                </View>
              );
            })}
            {deckSlide.kind === 'song' ? (
              <>
                <View style={[styles.templateTextBox, titleBox]}>
                  <Text style={[styles.songTitle, titleTextStyle, { lineHeight: titleTextStyle.fontSize * 1.1 }]}>
                    {song?.name || currentItem?.songName || t('presentations.loadingSong')}
                  </Text>
                </View>
                <ScrollView
                  nestedScrollEnabled
                  style={[styles.songContentBox, lyricsBox, webSwipeStyle]}
                  showsVerticalScrollIndicator={false}
                >
                  {song ? (
                    <RenderHtml
                      contentWidth={Number(lyricsBox.width) || canvasDimensions.width}
                      defaultTextProps={{ selectable: false }}
                      baseStyle={{ ...scaledLyricsTextStyle, lineHeight: scaledLyricsTextStyle.fontSize * 1.25 }}
                      source={{
                        html: buildSlideLyricsHtml({
                          title: song.name || currentItem?.songName,
                          lyrics: song.lyrics,
                          fallbackText: t('songs.noLyricsYet'),
                        }),
                      }}
                      tagsStyles={SLIDE_HTML_TAGS_STYLES}
                    />
                  ) : error ? (
                    <Text style={styles.slideError}>{error}</Text>
                  ) : (
                    <ActivityIndicator color={colors.saffronLight} />
                  )}
                </ScrollView>
                {song?.meaning?.trim() ? (
                  <ScrollView
                    nestedScrollEnabled
                    style={[styles.songContentBox, meaningBox, webSwipeStyle]}
                    showsVerticalScrollIndicator={false}
                  >
                    <RenderHtml
                      contentWidth={Number(meaningBox.width) || canvasDimensions.width}
                      defaultTextProps={{ selectable: false }}
                      baseStyle={{ ...meaningTextStyle, lineHeight: meaningTextStyle.fontSize * 1.25 }}
                      source={{ html: nativeHtml(song.meaning.trim()) }}
                      tagsStyles={SLIDE_HTML_TAGS_STYLES}
                    />
                  </ScrollView>
                ) : null}
                {(() => {
                  const pitchDisplay = currentItem
                    ? formatSongSlidePitchDisplay({
                        singerName: currentItem.singerName,
                        pitch: currentItem.pitch,
                        refGents: song?.refGents,
                        refLadies: song?.refLadies,
                        gentsLabel: t('common.gents'),
                        ladiesLabel: t('common.ladies'),
                      })
                    : {};
                  if (!pitchDisplay.singerLabel && !pitchDisplay.pitchLabel) return null;
                  return (
                    <View style={[styles.templateTextBox, bottomLeftBox, styles.bottomText, { zIndex: (bottomLeftConfig?.zIndex ?? 23) + 1 }]}>
                      <Text style={bottomLeftTextStyle}>
                        {t('presentations.currentPrefix')}{' '}
                        {pitchDisplay.singerLabel ? (
                          <Text style={currentItem?.singerName ? { color: singerNameColor(currentItem.singerGender) } : undefined}>
                            {pitchDisplay.singerLabel}
                          </Text>
                        ) : null}
                        {pitchDisplay.singerLabel && pitchDisplay.pitchLabel ? ' - ' : ''}
                        {pitchDisplay.pitchLabel}
                      </Text>
                    </View>
                  );
                })()}
                {nextItem ? (
                  <View style={[styles.templateTextBox, bottomRightBox, styles.bottomText, { zIndex: (bottomRightConfig?.zIndex ?? 24) + 1 }]}>
                    <Text style={[bottomRightTextStyle, { textAlign: bottomRightConfig?.textAlign || 'right' }]}>
                      {t('presentations.nextPrefix')} {nextItem.songName}
                      {nextItem.singerName ? <Text style={{ color: singerNameColor(nextItem.singerGender) }}> - {nextItem.singerName}</Text> : null}
                      {nextItem.pitch ? ` - ${nextItem.pitch}` : ''}
                    </Text>
                  </View>
                ) : null}
              </>
            ) : null}
          </View>
        ) : null}
      </View>
      {!isFullscreen ? <View style={styles.controls}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('presentations.previousSong')}
          disabled={!canGoBack}
          onPress={() => setIndex((current) => Math.max(0, current - 1))}
          style={[styles.controlButton, !canGoBack && styles.disabledControl]}
        >
          <ArrowLeft color={colors.white} size={20} />
          <Text style={styles.controlLabel}>{t('presentations.previous')}</Text>
        </Pressable>
        {lyricZoomControls}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('presentations.nextSong')}
          disabled={!canGoForward}
          onPress={() => setIndex((current) => Math.min(total - 1, current + 1))}
          style={[styles.controlButton, styles.nextButton, !canGoForward && styles.disabledControl]}
        >
          <Text style={styles.controlLabel}>{canGoForward ? t('presentations.next') : t('presentations.end')}</Text>
          <ArrowRight color={colors.white} size={20} />
        </Pressable>
      </View> : (
        <View pointerEvents="box-none" style={styles.fullscreenOverlay}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('presentations.exitFullscreen')}
            onPress={() => setIsFullscreen(false)}
            style={[styles.fullscreenExit, { top: Math.max(12, insets.top + 10), right: Math.max(12, insets.right + 10) }]}
          >
            <Minimize2 color={colors.white} size={20} strokeWidth={1.8} />
          </Pressable>
          <View style={[styles.controls, styles.fullscreenControls, { bottom: Math.max(12, insets.bottom + 10) }]}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('presentations.previousSlide')}
              disabled={!canGoBack}
              onPress={() => setIndex((current) => Math.max(0, current - 1))}
              style={[styles.controlButton, !canGoBack && styles.disabledControl]}
            >
              <ArrowLeft color={colors.white} size={20} />
              <Text style={styles.controlLabel}>{t('presentations.previous')}</Text>
            </Pressable>
            {lyricZoomControls}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('presentations.nextSlide')}
              disabled={!canGoForward}
              onPress={() => setIndex((current) => Math.min(total - 1, current + 1))}
              style={[styles.controlButton, styles.nextButton, !canGoForward && styles.disabledControl]}
            >
              <Text style={styles.controlLabel}>{canGoForward ? t('presentations.next') : t('presentations.end')}</Text>
              <ArrowRight color={colors.white} size={20} />
            </Pressable>
          </View>
        </View>
      )}
      <Modal
        animationType="slide"
        onRequestClose={() => setShowTemplatePicker(false)}
        presentationStyle="overFullScreen"
        transparent
        visible={showTemplatePicker}
      >
        <SafeAreaProvider style={styles.pickerSafeArea}>
          <View style={styles.pickerBackdrop}>
            <Pressable accessibilityRole="button" accessibilityLabel={t('presentations.closeTemplatePicker')} onPress={() => setShowTemplatePicker(false)} style={styles.pickerScrim} />
            <View style={styles.pickerSheet}>
              <View style={styles.pickerHeader}>
                <View>
                  <Text style={styles.pickerTitle}>{t('presentations.chooseTemplateTitle')}</Text>
                </View>
                <Pressable accessibilityRole="button" accessibilityLabel={t('presentations.closeTemplatePicker')} onPress={() => setShowTemplatePicker(false)} style={styles.pickerClose}>
                  <X color={colors.ink} size={19} strokeWidth={1.8} />
                </Pressable>
              </View>
              <ScrollView contentContainerStyle={styles.templateList} showsVerticalScrollIndicator={false}>
                {isLoadingTemplates ? (
                  <ActivityIndicator color={colors.forest} style={styles.templateLoader} />
                ) : templates.length ? templates.map((template) => {
                  const selected = template.id === selectedTemplateId;
                  const slideCount = template.slides?.length || 1;
                  return (
                    <Pressable
                      key={template.id}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      onPress={() => {
                        setSelectedTemplateId(template.id);
                        setIndex(0);
                        setShowTemplatePicker(false);
                      }}
                      style={[styles.templateOption, selected && styles.templateOptionSelected]}
                    >
                      <View style={styles.templateOptionCopy}>
                        <View style={styles.templateNameRow}>
                          <Text numberOfLines={1} style={styles.templateName}>{template.name}</Text>
                          {template.isDefault ? <Text style={styles.defaultBadge}>{t('presentations.defaultBadge')}</Text> : null}
                        </View>
                        {template.description ? <Text numberOfLines={2} style={styles.templateDescription}>{template.description}</Text> : null}
                        <Text style={styles.templateMeta}>
                          {template.aspectRatio || '16:9'}  ·  {t(slideCount === 1 ? 'presentations.slideCountOne' : 'presentations.slideCountMany', { count: slideCount })}
                        </Text>
                      </View>
                      {selected ? <Layers3 color={colors.forest} size={18} /> : null}
                    </Pressable>
                  );
                }) : (
                  <Text style={styles.emptyTemplates}>{t('presentations.noTemplatesAvailable')}</Text>
                )}
              </ScrollView>
            </View>
          </View>
        </SafeAreaProvider>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.forestDeep },
  stageArea: { flex: 1, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  slideCanvas: { position: 'relative', overflow: 'hidden' },
  canvasBackground: { ...StyleSheet.absoluteFill },
  canvasImage: { position: 'absolute' },
  templateTextBox: { position: 'absolute' },
  songContentBox: { position: 'absolute' },
  bottomText: { backgroundColor: 'rgba(16, 29, 23, 0.5)', paddingHorizontal: 8, paddingVertical: 4 },
  loadingScreen: { flex: 1, backgroundColor: colors.forestDeep, alignItems: 'center', justifyContent: 'center', padding: 28 },
  loadingText: { color: '#D0DDD3', fontSize: 13, marginTop: 12 },
  errorTitle: { color: colors.white, fontFamily: 'Georgia', fontSize: 22, textAlign: 'center' },
  errorText: { color: '#F0C4B8', fontSize: 13, lineHeight: 20, textAlign: 'center', marginTop: 10 },
  exitLoading: { padding: 14, marginTop: 16 },
  exitLoadingLabel: { color: colors.saffronLight, fontSize: 14, fontWeight: '600' },
  topBar: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 10, gap: 5 },
  topButton: { width: 36, height: 40, alignItems: 'center', justifyContent: 'center' },
  sessionTitle: { flex: 1, color: '#D0DDD3', fontSize: 11, textAlign: 'center', marginHorizontal: 3 },
  counter: { color: '#D0DDD3', fontSize: 11, fontVariant: ['tabular-nums'], minWidth: 42, textAlign: 'right' },
  progressTrack: { height: 2, backgroundColor: '#426756' },
  progressFill: { height: 2, backgroundColor: colors.saffronLight },
  templateButton: { minHeight: 34, maxWidth: 112, flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 8, borderRadius: 7, backgroundColor: '#426756' },
  templateButtonText: { color: colors.white, fontSize: 10, fontWeight: '600', flexShrink: 1 },
  fullscreenToggle: { width: 34, height: 38, alignItems: 'center', justifyContent: 'center' },
  songTitle: { color: colors.white, fontFamily: 'Georgia', fontSize: 28, lineHeight: 35, textAlign: 'center' },
  slideError: { color: '#F0C4B8', fontSize: 14, lineHeight: 21, textAlign: 'center' },
  controls: { minHeight: 64, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, borderTopWidth: 1, borderTopColor: '#426756' },
  controlButton: { flexShrink: 1, minHeight: 48, minWidth: 92, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: 8, paddingHorizontal: 4 },
  fullscreenOverlay: { ...StyleSheet.absoluteFill, zIndex: 50 },
  fullscreenExit: { position: 'absolute', width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(16, 29, 23, 0.72)', zIndex: 51 },
  fullscreenControls: { position: 'absolute', left: 0, right: 0, borderTopWidth: 0, backgroundColor: 'rgba(16, 29, 23, 0.46)' },
  nextButton: { backgroundColor: '#426756' },
  zoomControls: { flexShrink: 1, minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 1, paddingHorizontal: 2, borderRadius: 8, backgroundColor: 'rgba(66, 103, 86, 0.82)' },
  zoomButton: { width: 32, height: 42, alignItems: 'center', justifyContent: 'center' },
  zoomValue: { minWidth: 32, color: colors.white, fontSize: 10, fontVariant: ['tabular-nums'], textAlign: 'center' },
  disabledControl: { opacity: 0.38 },
  controlLabel: { color: colors.white, fontSize: 13, fontWeight: '600' },
  pickerSafeArea: { flex: 1 },
  pickerBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(16, 29, 23, 0.48)' },
  pickerScrim: { ...StyleSheet.absoluteFill },
  pickerSheet: { maxHeight: '78%', backgroundColor: colors.paper, borderTopLeftRadius: 18, borderTopRightRadius: 18, overflow: 'hidden' },
  pickerHeader: { minHeight: 82, paddingHorizontal: 22, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1, borderBottomColor: colors.line },
  pickerTitle: { color: colors.ink, fontSize: 21, fontFamily: 'Georgia' },
  pickerClose: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  templateList: { paddingHorizontal: 16, paddingVertical: 12 },
  templateLoader: { paddingVertical: 24 },
  templateOption: { minHeight: 76, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingVertical: 12, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 8, marginBottom: 8 },
  templateOptionSelected: { borderColor: colors.forest, backgroundColor: '#EFF4ED' },
  templateOptionCopy: { flex: 1, marginRight: 12 },
  templateNameRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  templateName: { color: colors.ink, fontSize: 14, fontWeight: '600', flexShrink: 1 },
  defaultBadge: { color: colors.forest, backgroundColor: colors.sage, borderRadius: 9, paddingHorizontal: 7, paddingVertical: 3, fontSize: 8, fontWeight: '700' },
  templateDescription: { color: colors.muted, fontSize: 11, lineHeight: 16, marginTop: 4 },
  templateMeta: { color: colors.saffron, fontSize: 10, fontWeight: '600', marginTop: 5 },
  emptyTemplates: { color: colors.muted, fontSize: 13, textAlign: 'center', paddingVertical: 26 },
});