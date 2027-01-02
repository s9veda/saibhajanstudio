import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocalSearchParams } from 'expo-router';

import { ArrowLeft, ArrowRight, ChevronDown, ChevronLeft, ChevronRight, Crop, Download, Flag, Layers3, Maximize2, Minimize2, X, ZoomIn, ZoomOut } from 'lucide-react-native';
import { NavigationBar } from 'expo-navigation-bar';
import RenderHtml from '@native-html/render';
import { StatusBar } from 'expo-status-bar';
import {
  ActivityIndicator,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
  type ViewStyle,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../contexts/AuthContext';
import { SlideAudioPlayerBar } from '../../components/SlideAudioPlayerBar';
import { SlideTemplateLayers } from '../../components/SlideTemplateLayers';
import { liveSessionItemKey, useLiveSession } from '../../contexts/LiveSessionContext';
import { usePresentationAudio } from '../../hooks/usePresentationAudio';
import { useTranslation } from '../../i18n';
import {
  fetchPresentationSession,
  fetchPresentationTemplates,
  filterTemplatesForUser,
  getCachedPresentationSessionSync,
  getCachedPresentationTemplatesSync,
  resolveSessionTemplate,
  type PresentationSession,
  type PresentationTemplate,
  type PresentationTemplateSlide,
} from '../../lib/presentation';
import { confirmAction } from '../../lib/alerts';
import { navigateBackOrReplace } from '../../lib/navigation';
import { closePreview } from '../../lib/openPreview';
import { reportContent } from '../../lib/report';
import { SHARE_BASE_URL } from '../../lib/shareSong';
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
  resolveZoomedSlideBoxes,
  shouldCaptureHorizontalSwipe,
} from '../../lib/presentationNavigation';
import { formatSongSlidePitchDisplay } from '../../lib/pitch';
import { resolveTemplateForOffline } from '../../lib/offlinePresentations';
import { exportPresentationToPptx } from '../../lib/pptxIo';
import { fetchSong, getCachedSongSync, type Song } from '../../lib/songs';
import {
  computeSlideCanvasScale,
  rgbaFromHex,
  scaleCanvasValue,
  scaledBottomTagPadding,
  SLIDE_LYRICS_LINE_HEIGHT_RATIO,
  SLIDE_MEANING_LINE_HEIGHT_RATIO,
  SLIDE_TITLE_LINE_HEIGHT_RATIO,
  templateContentBox,
  templateTextStyle,
  templateVerticalJustify,
  type SlideDimensions,
} from '../../lib/templateLayout';
import { colors } from '../../lib/theme';
import { singerNameColor } from '../../lib/singerColors';
import { withSingerDetails } from '../../lib/sessionSingers';
import { fetchSingers, getCachedSingersSync, type Singer } from '../../lib/singers';
import { hasOpenModalDialog, useWebKeyEvents } from '../../lib/webKeyboard';
import { Text } from '../../components/AppText';
import { fg, themed } from '@saicommons/drawer';
import { useLatestRef } from '../../hooks/useLatestRef';

// Disable iOS system back gesture (swipe from left edge) to allow custom swipe navigation
export const unstable_settings = {
  ios: {
    gestureEnabled: false,
  },
};

type PresentationDeckSlide =
  | { kind: 'song'; songIndex: number }
  | { kind: 'static'; templateSlide: PresentationTemplateSlide };

/**
 * Computes a dull contrasting color from a background color.
 * Desaturates and adjusts lightness for subtle contrast.
 */
function dullContrastingColor(bgColor: string): string {
  // Parse hex or rgba
  let r = 0, g = 0, b = 0;
  const hexMatch = bgColor.match(/^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i);
  const rgbaMatch = bgColor.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/i);
  if (hexMatch) {
    r = parseInt(hexMatch[1], 16);
    g = parseInt(hexMatch[2], 16);
    b = parseInt(hexMatch[3], 16);
  } else if (rgbaMatch) {
    r = parseInt(rgbaMatch[1], 10);
    g = parseInt(rgbaMatch[2], 10);
    b = parseInt(rgbaMatch[3], 10);
  } else {
    return 'rgba(200, 200, 200, 0.5)'; // fallback
  }
  // Calculate luminance
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  // Desaturate towards gray
  const gray = (r + g + b) / 3;
  const desatR = r * 0.4 + gray * 0.6;
  const desatG = g * 0.4 + gray * 0.6;
  const desatB = b * 0.4 + gray * 0.6;
  // Adjust lightness for contrast: if bg is dark, lighten; if light, darken
  let outR: number, outG: number, outB: number;
  if (luminance < 0.5) {
    // Dark bg -> dull light version
    outR = desatR + (255 - desatR) * 0.45;
    outG = desatG + (255 - desatG) * 0.45;
    outB = desatB + (255 - desatB) * 0.45;
  } else {
    // Light bg -> dull dark version
    outR = desatR * 0.45;
    outG = desatG * 0.45;
    outB = desatB * 0.45;
  }
  return `rgba(${Math.round(outR)}, ${Math.round(outG)}, ${Math.round(outB)}, 0.55)`;
}

export default function SessionPresentationScreen() {
  const { id, songId, singerName, singerGender, pitch, returnTo, skipExitConfirm, newTab } = useLocalSearchParams<{
    id: string;
    songId?: string;
    singerName?: string;
    singerGender?: string;
    pitch?: string;
    returnTo?: string;
    skipExitConfirm?: string;
    newTab?: string;
  }>();
  const isSingleSong = id === 'song';
  const insets = useSafeAreaInsets();
  const { items: liveItems, isLoading: isLiveSessionLoading } = useLiveSession();
  const { user } = useAuth();
  const { t } = useTranslation();
  const tRef = useLatestRef(t);
  const initialTemplates = getCachedPresentationTemplatesSync();
  const [rawTemplates, setRawTemplates] = useState<PresentationTemplate[]>(() => initialTemplates ?? []);
  const templates = useMemo(() => filterTemplatesForUser(rawTemplates, user), [rawTemplates, user]);
  const initialSession = !isSingleSong && id && id !== 'live' ? getCachedPresentationSessionSync(id) : null;
  const initialSong = isSingleSong && songId ? getCachedSongSync(songId) : null;
  const [session, setSession] = useState<PresentationSession | null>(initialSession);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(() => {
    const initialAccessible = initialTemplates ? filterTemplatesForUser(initialTemplates, user) : [];
    return resolveSessionTemplate(initialSession?.templateId, initialAccessible)?.id || null;
  });
  // True once the user picks a template in the player; that choice then overrides the presentation's default for this view.
  const userPickedTemplateRef = useRef(false);
  const [isLoadingTemplates, setIsLoadingTemplates] = useState(() => !initialTemplates);
  const [showTemplatePicker, setShowTemplatePicker] = useState(false);
  const [loadedSong, setLoadedSong] = useState<{ id: string; song: Song } | null>(
    () => (songId && initialSong ? { id: songId, song: initialSong } : null),
  );
  const [loadedNextSong, setLoadedNextSong] = useState<Song | null>(null);
  const [singers, setSingers] = useState<Singer[]>(() => getCachedSingersSync() ?? []);
  const userId = user?.id;
  useEffect(() => {
    if (!userId || id === 'live' || isSingleSong) return;
    let isActive = true;
    void fetchSingers()
      .then((loaded) => {
        if (isActive) setSingers(loaded);
      })
      .catch(() => {});
    return () => {
      isActive = false;
    };
  }, [userId, id, isSingleSong]);
  const namedSession = useMemo(
    () => (session && userId ? withSingerDetails(session, singers) : session),
    [session, singers, userId],
  );
  const [index, setIndex] = useState(0);
  const [lyricsZoom, setLyricsZoom] = useState(1);
  const [meaningZoom, setMeaningZoom] = useState(1);
  const [dividerY, setDividerY] = useState<number | null>(null);
  const [dividerStartY, setDividerStartY] = useState<number | null>(null);
  const [isDraggingDivider, setIsDraggingDivider] = useState(false);
  const [isDividerVisible, setIsDividerVisible] = useState(false);
  const dividerVisibilityTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isDraggingDividerRef = useRef(false);
  const [slideNavVisible, setSlideNavVisible] = useState(true);
  const slideNavTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mouseStartYRef = useRef<number | null>(null);

  const showDividerTemporarily = useCallback(() => {
    setIsDividerVisible(true);
    if (dividerVisibilityTimeoutRef.current) {
      clearTimeout(dividerVisibilityTimeoutRef.current);
    }
    dividerVisibilityTimeoutRef.current = setTimeout(() => {
      if (!isDraggingDividerRef.current) {
        setIsDividerVisible(false);
      }
    }, 2000);
  }, []);

  const showSlideNavTemporarily = useCallback(() => {
    setSlideNavVisible(true);
    if (slideNavTimeoutRef.current) {
      clearTimeout(slideNavTimeoutRef.current);
    }
    slideNavTimeoutRef.current = setTimeout(() => {
      setSlideNavVisible(false);
    }, 3000);
  }, []);

  useEffect(() => () => {
    if (dividerVisibilityTimeoutRef.current) {
      clearTimeout(dividerVisibilityTimeoutRef.current);
    }
    if (slideNavTimeoutRef.current) {
      clearTimeout(slideNavTimeoutRef.current);
    }
  }, []);
  const [isChromeHidden, setIsChromeHidden] = useState(false);
  const [isWebFullscreen, setIsWebFullscreen] = useState(false);
  const [isExportingPptx, setIsExportingPptx] = useState(false);
  const [stageSize, setStageSize] = useState({ width: 0, height: 0 });
  const { width: windowWidth } = useWindowDimensions();
  const isWide = windowWidth >= 720;
  const isCompact = windowWidth < 480;
  const isFullscreen = isChromeHidden || isWebFullscreen;
  // Entering or leaving full screen shows the controls again (adjusted during render).
  const [controlsFullscreen, setControlsFullscreen] = useState(isFullscreen);
  if (controlsFullscreen !== isFullscreen) {
    setControlsFullscreen(isFullscreen);
    setSlideNavVisible(true);
  }
  // In full screen the controls fade after a few seconds; moving the cursor brings them back.
  useEffect(() => {
    if (!isFullscreen) return;
    slideNavTimeoutRef.current = setTimeout(() => setSlideNavVisible(false), 3000);
    const hasWindow = Platform.OS === 'web' && typeof window !== 'undefined';
    if (hasWindow) window.addEventListener('mousemove', showSlideNavTemporarily);
    return () => {
      if (slideNavTimeoutRef.current) clearTimeout(slideNavTimeoutRef.current);
      if (hasWindow) window.removeEventListener('mousemove', showSlideNavTemporarily);
    };
  }, [isFullscreen, showSlideNavTemporarily]);
  const [isLoadingSession, setIsLoadingSession] = useState(
    () => !(id === 'live' || (isSingleSong ? Boolean(initialSong) : Boolean(initialSession))),
  );
  const [loadError, setError] = useState<string | null>(null);
  const isMissingSongId = isSingleSong && !songId;
  const error = isMissingSongId ? t('presentations.unableToLoadLyrics') : loadError;
  const rawSelectedTemplate = templates.find((template) => template.id === selectedTemplateId) || null;
  const [resolvedSelectedTemplate, setResolvedSelectedTemplate] = useState<PresentationTemplate | null>(rawSelectedTemplate);
  useEffect(() => {
    let isActive = true;
    if (!rawSelectedTemplate) return undefined;
    void resolveTemplateForOffline(rawSelectedTemplate)
      .then((resolved) => {
        if (isActive) setResolvedSelectedTemplate(resolved);
      })
      .catch(() => {
        if (isActive) setResolvedSelectedTemplate(rawSelectedTemplate);
      });
    return () => {
      isActive = false;
    };
  }, [rawSelectedTemplate]);
  const selectedTemplate = resolvedSelectedTemplate && resolvedSelectedTemplate.id === rawSelectedTemplate?.id
    ? resolvedSelectedTemplate
    : rawSelectedTemplate;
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
  const activeSession = id === 'live' ? liveSession : isSingleSong ? singleSongSession : namedSession;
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
  // Show the cached copy of a bhajan while its latest version loads.
  const song = !currentSongId
    ? null
    : loadedSong?.id === currentSongId ? loadedSong.song : isSingleSong ? null : getCachedSongSync(currentSongId);
  const nextSongId = nextItem?.songId;
  const nextSong = !nextSongId
    ? null
    : loadedNextSong?.id === nextSongId ? loadedNextSong : getCachedSongSync(nextSongId);
  const templateSlide = deckSlide?.kind === 'static' ? deckSlide.templateSlide : referenceSlide;
  const templateBackground = templateSlide?.background || selectedTemplate?.background;
  const stageColor = templateBackground?.type === 'color'
    ? rgbaFromHex(templateBackground.value, templateBackground.opacity ?? 1)
    : templateBackground?.type === 'video'
      ? '#000000'
      : colors.forestDeep;
  const templateImages = templateSlide ? templateSlide.images || [] : selectedTemplate?.images || [];
  const templateVideos = templateSlide ? templateSlide.videos || [] : selectedTemplate?.videos || [];
  const templateText = templateSlide ? templateSlide.text || [] : selectedTemplate?.text || [];
  const canvasScale = computeSlideCanvasScale(stageSize.width, stageSize.height, slideDimensions);
  const canvasDimensions = {
    width: slideDimensions.width * canvasScale,
    height: slideDimensions.height * canvasScale,
  };
  const bottomTagPadding = scaledBottomTagPadding(canvasScale);
  const titleStyle = templateSlide?.songTitleStyle || selectedTemplate?.songTitleStyle;
  const lyricsStyle = templateSlide?.songLyricsStyle || selectedTemplate?.songLyricsStyle;
  const translationStyle = templateSlide?.songTranslationStyle || selectedTemplate?.songTranslationStyle;
  const titleTextStyle = templateTextStyle(titleStyle, { fontSize: 48, color: colors.white, fontWeight: '700' }, canvasScale);
  const lyricsTextStyle = templateTextStyle(lyricsStyle, { fontSize: 36, color: '#F7F4EC', fontWeight: '700' }, canvasScale);
  const meaningTextStyle = templateTextStyle(translationStyle, { fontSize: 24, color: colors.white, fontWeight: '400' }, canvasScale);
  const scaledLyricsTextStyle = { ...lyricsTextStyle, fontSize: lyricsTextStyle.fontSize * lyricsZoom };
  const scaledMeaningTextStyle = { ...meaningTextStyle, fontSize: meaningTextStyle.fontSize * meaningZoom };
  // Memoized RenderHtml props to prevent TRenderEngineProvider warnings
  const renderHtmlDefaultTextProps = useMemo(() => ({ selectable: false }), []);
  const renderHtmlIgnoredStyles = useMemo(() => ['fontSize'] as 'fontSize'[], []);
  const lyricsBaseStyle = { ...scaledLyricsTextStyle, lineHeight: scaledLyricsTextStyle.fontSize * SLIDE_LYRICS_LINE_HEIGHT_RATIO };
  const meaningBaseStyle = { ...scaledMeaningTextStyle, lineHeight: scaledMeaningTextStyle.fontSize * SLIDE_MEANING_LINE_HEIGHT_RATIO };
  const lyricsTitle = song?.name || currentItem?.songName || '';
  const lyricsText = song?.lyrics || '';
  const noLyricsText = t('songs.noLyricsYet');
  const lyricsHtml = buildSlideLyricsHtml({ title: lyricsTitle, lyrics: lyricsText, fallbackText: noLyricsText });
  const lyricsSource = useMemo(() => ({ html: lyricsHtml }), [lyricsHtml]);
  const meaningSource = useMemo(
    () => ({ html: nativeHtml(song?.meaning?.trim() || '') }),
    [song?.meaning],
  );
  const titleBox = templateContentBox(
    titleStyle,
    { x: 40, y: 54, width: slideDimensions.width - 80, zIndex: 20 },
    slideDimensions,
    canvasDimensions,
    Boolean(titleStyle?.verticalAlign && titleStyle.verticalAlign !== 'top'),
  );
  const hasMeaning = Boolean(song?.meaning?.trim());
  const zoomedBoxes = resolveZoomedSlideBoxes({
    lyricsZoom: lyricsZoom,
    meaningZoom: meaningZoom,
    slideHeight: slideDimensions.height,
    hasMeaning,
    titleY: scaleCanvasValue(titleStyle?.y, slideDimensions.height, slideDimensions.height) ?? 54,
    titleFontSize: templateTextStyle(titleStyle, { fontSize: 48, color: colors.white, fontWeight: '700' }, 1).fontSize,
    lyrics: {
      x: scaleCanvasValue(lyricsStyle?.x, slideDimensions.width, slideDimensions.width) ?? 40,
      y: scaleCanvasValue(lyricsStyle?.y, slideDimensions.height, slideDimensions.height) ?? 216,
      width: scaleCanvasValue(lyricsStyle?.width, slideDimensions.width, slideDimensions.width) ?? slideDimensions.width - 80,
      height: scaleCanvasValue(lyricsStyle?.height, slideDimensions.height, slideDimensions.height) ?? 500,
      zIndex: lyricsStyle?.zIndex ?? 21,
    },
    lyricsFontSize: templateTextStyle(lyricsStyle, { fontSize: 36, color: '#F7F4EC', fontWeight: '700' }, 1).fontSize,
    meaning: {
      x: scaleCanvasValue(translationStyle?.x, slideDimensions.width, slideDimensions.width) ?? 40,
      y: scaleCanvasValue(translationStyle?.y, slideDimensions.height, slideDimensions.height) ?? 810,
      width: scaleCanvasValue(translationStyle?.width, slideDimensions.width, slideDimensions.width) ?? slideDimensions.width - 80,
      height: scaleCanvasValue(translationStyle?.height, slideDimensions.height, slideDimensions.height) ?? 200,
      zIndex: translationStyle?.zIndex ?? 22,
    },
    meaningFontSize: templateTextStyle(translationStyle, { fontSize: 24, color: colors.white, fontWeight: '400' }, 1).fontSize,
  });
  const lyricsBox = templateContentBox(zoomedBoxes.lyrics, zoomedBoxes.lyrics, slideDimensions, canvasDimensions);
  const meaningBox = templateContentBox(zoomedBoxes.meaning, zoomedBoxes.meaning, slideDimensions, canvasDimensions);

  // Divider between lyrics and translation: when the user drags it, override
  // the auto-computed box heights so both sections fit based on their font sizes.
  const dividerGap = 12;
  const defaultDividerY = hasMeaning
    ? lyricsBox.top + (lyricsBox.height ?? 0) + dividerGap / 2
    : null;
  const effectiveDividerY = dividerY ?? defaultDividerY;
  const adjustedLyricsBox = hasMeaning && dividerY !== null
    ? { ...lyricsBox, height: Math.max(0, effectiveDividerY! - lyricsBox.top - dividerGap / 2) }
    : lyricsBox;
  const adjustedMeaningBox = hasMeaning && dividerY !== null
    ? { ...meaningBox, top: effectiveDividerY! + dividerGap / 2, height: Math.max(0, (meaningBox.top + (meaningBox.height ?? 0)) - effectiveDividerY! - dividerGap / 2) }
    : meaningBox;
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
      if (!songId) return;
      const cachedSong = getCachedSongSync(songId);
      let isActive = true;
      void fetchSong(songId)
        .then((loaded) => {
          if (isActive) setLoadedSong({ id: songId, song: loaded });
        })
        .catch((cause: unknown) => {
          if (isActive && !cachedSong) {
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
  }, [id, isSingleSong, songId, tRef]);

  useEffect(() => {
    let isActive = true;
    void fetchPresentationTemplates()
      .then((loadedTemplates) => {
        if (!isActive) return;
        setRawTemplates(loadedTemplates);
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
  }, [tRef]);

  const sessionTemplateId = !isSingleSong && id !== 'live' ? session?.templateId : undefined;
  useEffect(() => {
    setSelectedTemplateId((currentId) => {
      if (userPickedTemplateRef.current && currentId && templates.some((template) => template.id === currentId)) {
        return currentId;
      }
      return resolveSessionTemplate(sessionTemplateId, templates)?.id || null;
    });
  }, [templates, sessionTemplateId]);

  useEffect(() => {
    if (!currentSongId || isSingleSong) return;
    let isActive = true;
    const cachedSnapshot = getCachedSongSync(currentSongId);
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
  }, [currentSongId, isSingleSong, tRef]);

  useEffect(() => {
    if (!nextSongId || isSingleSong) return;
    let isActive = true;
    void fetchSong(nextSongId)
      .then((loaded) => {
        // Re-render so the next-bhajan tag picks up the name and reference pitches.
        if (isActive) setLoadedNextSong(loaded);
      })
      .catch(() => {
        // Silently fail for next song
      });
    return () => {
      isActive = false;
    };
  }, [nextSongId, isSingleSong]);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const onFullscreenChange = () => {
      setIsWebFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFullscreenChange);
    };
  }, []);

  const toggleFullscreen = useCallback(() => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      if (document.fullscreenElement) {
        void document.exitFullscreen?.().catch(() => setIsWebFullscreen(false));
        setIsChromeHidden(false);
        return;
      }
      const rootElement = document.documentElement;
      if (typeof rootElement?.requestFullscreen === 'function') {
        void rootElement.requestFullscreen().catch(() => {
          setIsChromeHidden((current) => !current);
        });
        return;
      }
    }
    setIsChromeHidden((current) => !current);
  }, []);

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
  const dividerHasMeaningRef = useRef(false);
  const dividerLyricsBoxRef = useRef<{ top: number; height?: number }>({ top: 0 });
  const dividerMeaningBoxRef = useRef<{ top: number; height?: number }>({ top: 0 });
  const dividerCanvasScaleRef = useRef(0);
  const dividerYRef = useRef<number | null>(null);
  const dividerStartYRef = useRef<number | null>(null);
  useEffect(() => {
    deckLength.current = deck.length;
    showTemplatePickerRef.current = showTemplatePicker;
    isSongSlideRef.current = deckSlide?.kind === 'song';
    dividerHasMeaningRef.current = hasMeaning;
    dividerLyricsBoxRef.current = lyricsBox;
    dividerMeaningBoxRef.current = meaningBox;
    dividerCanvasScaleRef.current = canvasScale;
    dividerYRef.current = dividerY;
    dividerStartYRef.current = dividerStartY;
    isDraggingDividerRef.current = isDraggingDivider;
  });

  const exitPresentation = useCallback(() => {
    if (Platform.OS === 'web' && typeof document !== 'undefined' && document.fullscreenElement) {
      void document.exitFullscreen?.().catch(() => {});
    }
    const singleSongFallback = returnTo === '/pitches' || returnTo === '/live' || returnTo === '/presentation' ? returnTo : '/';
    closePreview(newTab, () => navigateBackOrReplace(id === 'live' ? '/live' : isSingleSong ? singleSongFallback : '/presentation'));
  }, [id, isSingleSong, newTab, returnTo]);

  const requestExitPresentation = useCallback(() => {
    confirmAction({
      title: tRef.current(id === 'live' ? 'live.confirmExitTitle' : 'presentations.confirmExitTitle'),
      message: tRef.current(id === 'live' ? 'live.confirmExitMessage' : 'presentations.confirmExitMessage'),
      confirmLabel: tRef.current('common.close'),
      cancelLabel: tRef.current('presentations.confirmExitStay'),
      onConfirm: exitPresentation,
    });
  }, [exitPresentation, id, tRef]);

  useWebKeyEvents((event) => {
    if (!showTemplatePickerRef.current && hasOpenModalDialog()) return false;
    const isShift = event.shiftKey === true;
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

    // Shift modifier targets the translation/meaning zoom instead of lyrics
    const setZoom = isShift ? setMeaningZoom : setLyricsZoom;

    switch (action) {
      case 'closeTemplatePicker':
        setShowTemplatePicker(false);
        break;
      case 'exitPresentation':
        if (skipExitConfirm === '1') {
          exitPresentation();
        } else {
          requestExitPresentation();
        }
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
        toggleFullscreen();
        break;
      case 'zoomIn':
        setZoom((current) => adjustLyricsZoom(current, 0.1));
        break;
      case 'zoomOut':
        setZoom((current) => adjustLyricsZoom(current, -0.1));
        break;
      case 'zoomReset':
        setZoom(1);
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

  // Gesture callbacks read refs only while a gesture is running, never during render.
  // eslint-disable-next-line react-hooks/refs
  const [swipeResponder] = useState(() => PanResponder.create({
    onStartShouldSetPanResponder: () => false,
    onStartShouldSetPanResponderCapture: (_, gesture) => shouldCaptureHorizontalSwipe(gesture.dx, gesture.dy),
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

  // Gesture callbacks read refs only while a gesture is running, never during render.
  // eslint-disable-next-line react-hooks/refs
  const [dividerResponder] = useState(() => PanResponder.create({
    onStartShouldSetPanResponder: () => dividerHasMeaningRef.current && !isDraggingDividerRef.current,
    onMoveShouldSetPanResponderCapture: (_, gesture) => dividerHasMeaningRef.current && Math.abs(gesture.dy) > Math.abs(gesture.dx) * 2,
    onMoveShouldSetPanResponder: (_, gesture) => dividerHasMeaningRef.current && Math.abs(gesture.dy) > Math.abs(gesture.dx) * 2,
    onPanResponderGrant: () => {
      setIsDraggingDivider(true);
      isDraggingDividerRef.current = true;
      if (dividerVisibilityTimeoutRef.current) {
        clearTimeout(dividerVisibilityTimeoutRef.current);
      }
      setIsDividerVisible(true);
      const startY = dividerYRef.current ?? (dividerLyricsBoxRef.current.top + (dividerLyricsBoxRef.current.height ?? 0) + 6);
      setDividerStartY(startY);
      dividerStartYRef.current = startY;
    },
    onPanResponderMove: (_, gesture) => {
      const startY = dividerStartYRef.current;
      const scale = dividerCanvasScaleRef.current;
      if (startY === null || scale <= 0) return;
      const canvasDeltaY = gesture.dy / scale;
      const lyricsBoxCurrent = dividerLyricsBoxRef.current;
      const meaningBoxCurrent = dividerMeaningBoxRef.current;
      const minY = lyricsBoxCurrent.top + 6;
      const maxY = (meaningBoxCurrent.top + (meaningBoxCurrent.height ?? 0)) - 6;
      const newY = Math.max(minY, Math.min(maxY, startY + canvasDeltaY));
      setDividerY(newY);
      dividerYRef.current = newY;
    },
    onPanResponderRelease: () => {
      setIsDraggingDivider(false);
      isDraggingDividerRef.current = false;
      setDividerStartY(null);
      dividerStartYRef.current = null;
      showDividerTemporarily();
    },
    onPanResponderTerminate: () => {
      setIsDraggingDivider(false);
      isDraggingDividerRef.current = false;
      setDividerStartY(null);
      dividerStartYRef.current = null;
      showDividerTemporarily();
    },
  }));

  // Web mouse drag support for the divider (PanResponder is touch-focused).
  const handleDividerMouseMoveRef = useRef<(e: MouseEvent) => void>((e) => {});
  const handleDividerMouseUpRef = useRef<() => void>(() => {});

  useEffect(() => {
    handleDividerMouseMoveRef.current = (e: MouseEvent) => {
      const startY = dividerStartYRef.current;
      const scale = dividerCanvasScaleRef.current;
      if (mouseStartYRef.current === null || startY === null || scale <= 0) return;
      const deltaY = (e.clientY - mouseStartYRef.current) / scale;
      const lyricsBoxCurrent = dividerLyricsBoxRef.current;
      const meaningBoxCurrent = dividerMeaningBoxRef.current;
      const minLyricsBottom = lyricsBoxCurrent.top + 80;
      const maxDividerTop = (meaningBoxCurrent.top + (meaningBoxCurrent.height ?? 0)) - 80;
      const newY = Math.max(minLyricsBottom + 6, Math.min(maxDividerTop - 6, startY + deltaY));
      setDividerY(newY);
      dividerYRef.current = newY;
    };
    handleDividerMouseUpRef.current = () => {
      mouseStartYRef.current = null;
      setIsDraggingDivider(false);
      isDraggingDividerRef.current = false;
      setDividerStartY(null);
      dividerStartYRef.current = null;
      window.removeEventListener('mousemove', handleDividerMouseMoveRef.current);
      window.removeEventListener('mouseup', handleDividerMouseUpRef.current);
      window.removeEventListener('mouseleave', handleDividerMouseUpRef.current);
      showDividerTemporarily();
    };
  }, [showDividerTemporarily]);

  const handleDividerMouseDown = (e: MouseEvent) => {
    e.preventDefault();
    setIsDraggingDivider(true);
    isDraggingDividerRef.current = true;
    if (dividerVisibilityTimeoutRef.current) {
      clearTimeout(dividerVisibilityTimeoutRef.current);
    }
    setIsDividerVisible(true);
    mouseStartYRef.current = e.clientY;
    const startY = dividerYRef.current ?? (dividerLyricsBoxRef.current.top + (dividerLyricsBoxRef.current.height ?? 0) + 6);
    setDividerStartY(startY);
    dividerStartYRef.current = startY;
    window.addEventListener('mousemove', handleDividerMouseMoveRef.current);
    window.addEventListener('mouseup', handleDividerMouseUpRef.current);
    window.addEventListener('mouseleave', handleDividerMouseUpRef.current);
  };

  const webSwipeStyle: ViewStyle | undefined = Platform.OS === 'web'
    ? ({ touchAction: 'pan-y', userSelect: 'none' } as unknown as ViewStyle)
    : undefined;

  const isPresentationLoading = id === 'live'
    ? isLiveSessionLoading
    : isSingleSong
      ? !isMissingSongId && (isLoadingSession || loadedSong?.id !== songId)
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
        {error ? <Text style={styles.errorTitle}>{t('presentations.unableToPresentTitle')}</Text> : <ActivityIndicator color={fg(colors.saffronLight)} />}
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
  const activeAspectRatio = selectedTemplate?.aspectRatio === '4:3' ? '4:3' : '16:9';
  const headerTitle = isSingleSong
    ? t('presentations.headingBhajan', { name: currentItem?.songName || song?.name || activeSession.name })
    : t('presentations.headingPresentation', { name: activeSession.name });
  const currentPitchDisplay = currentItem
    ? formatSongSlidePitchDisplay({
        singerName: currentItem.singerName,
        pitch: currentItem.pitch,
        refGents: song?.refGents,
        refLadies: song?.refLadies,
        gentsLabel: t('common.gents'),
        ladiesLabel: t('common.ladies'),
      })
    : {};
  const nextPitchDisplay = nextItem
    ? formatSongSlidePitchDisplay({
        singerName: nextItem.singerName,
        pitch: nextItem.pitch,
        refGents: nextSong?.refGents,
        refLadies: nextSong?.refLadies,
        gentsLabel: t('common.gents'),
        ladiesLabel: t('common.ladies'),
      })
    : {};
  const detailsParts = deckSlide?.kind === 'song' && currentItem
    ? [
        song?.name || currentItem.songName,
        currentPitchDisplay.singerLabel,
        currentPitchDisplay.pitchLabel ? t('presentations.pitchPrefix', { pitch: currentPitchDisplay.pitchLabel }) : undefined,
        t('presentations.slideLabel', { current: index + 1, total }),
      ].filter((part): part is string => Boolean(part))
    : [activeSession.name, t('presentations.slideLabel', { current: index + 1, total })];
  const lyricZoomControls = deckSlide?.kind === 'song' ? (
    <View style={[styles.zoomControls, isFullscreen && styles.fullscreenZoomControls]}>
      <View style={styles.zoomGroup}>
        <Text style={styles.zoomLabel}>{t('presentations.lyricsZoomLabel')}</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('presentations.zoomOut')}
          accessibilityState={{ disabled: lyricsZoom <= 0.5 }}
          disabled={lyricsZoom <= 0.5}
          onPress={() => setLyricsZoom((current) => adjustLyricsZoom(current, -0.1))}
          style={[styles.zoomButton, lyricsZoom <= 0.5 && styles.disabledControl]}>
          <ZoomOut color={fg(isFullscreen ? colors.white : colors.ink)} size={16} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('presentations.zoomReset')}
          onPress={() => setLyricsZoom(1)}
          style={styles.zoomResetButton}>
          <Text style={[styles.zoomValue, isFullscreen && styles.fullscreenZoomValue]}>{Math.round(lyricsZoom * 100)}%</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('presentations.zoomIn')}
          accessibilityState={{ disabled: lyricsZoom >= 1.5 }}
          disabled={lyricsZoom >= 1.5}
          onPress={() => setLyricsZoom((current) => adjustLyricsZoom(current, 0.1))}
          style={[styles.zoomButton, lyricsZoom >= 1.5 && styles.disabledControl]}>
          <ZoomIn color={fg(isFullscreen ? colors.white : colors.ink)} size={16} />
        </Pressable>
      </View>
      {hasMeaning && (
        <View style={styles.zoomGroup}>
          <Text style={styles.zoomLabel}>{t('presentations.translationZoomLabel')}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('presentations.zoomOut')}
            accessibilityState={{ disabled: meaningZoom <= 0.5 }}
            disabled={meaningZoom <= 0.5}
            onPress={() => setMeaningZoom((current) => adjustLyricsZoom(current, -0.1))}
            style={[styles.zoomButton, meaningZoom <= 0.5 && styles.disabledControl]}>
            <ZoomOut color={fg(isFullscreen ? colors.white : colors.ink)} size={16} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('presentations.zoomReset')}
            onPress={() => setMeaningZoom(1)}
            style={styles.zoomResetButton}>
            <Text style={[styles.zoomValue, isFullscreen && styles.fullscreenZoomValue]}>{Math.round(meaningZoom * 100)}%</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('presentations.zoomIn')}
            accessibilityState={{ disabled: meaningZoom >= 1.5 }}
            disabled={meaningZoom >= 1.5}
            onPress={() => setMeaningZoom((current) => adjustLyricsZoom(current, 0.1))}
            style={[styles.zoomButton, meaningZoom >= 1.5 && styles.disabledControl]}>
            <ZoomIn color={fg(isFullscreen ? colors.white : colors.ink)} size={16} />
          </Pressable>
        </View>
      )}
    </View>
  ) : null

  return (
    <SafeAreaView edges={isFullscreen ? [] : undefined} style={[styles.screen, isFullscreen && { backgroundColor: stageColor }]}>
      <StatusBar hidden={isFullscreen} style={isFullscreen ? 'light' : 'dark'} animated />
      {!isFullscreen ? (
        <View style={[styles.topBar, isCompact && styles.topBarCompact]}>
          <View style={styles.headerTitleBlock}>
            <Text numberOfLines={1} style={styles.headerTitle}>{headerTitle}</Text>
            {Platform.OS === 'web' ? (
              <Text numberOfLines={1} style={styles.headerEscHint}>{t('presentations.pressEscToClose')}</Text>
            ) : null}
          </View>
          <View style={[styles.headerActions, isCompact && styles.headerActionsCompact]}>
            {isWide ? (
              <>
                <View style={styles.aspectPill}>
                  <Text style={styles.aspectPillText}>{activeAspectRatio}</Text>
                </View>
                {canvasDimensions.width > 0 ? (
                  <View style={styles.sizePill}>
                    <Text style={styles.sizePillText}>
                      {slideDimensions.width}×{slideDimensions.height} → {Math.round(canvasDimensions.width)}×{Math.round(canvasDimensions.height)}
                    </Text>
                  </View>
                ) : null}
              </>
            ) : null}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('presentations.chooseTemplateLabel', {
                name: selectedTemplate?.name || (isLoadingTemplates ? t('common.loadingShort') : t('presentations.defaultTemplate')),
              })}
              onPress={() => setShowTemplatePicker(true)}
              style={[styles.templateButton, isCompact && styles.templateButtonCompact]}
            >
              <Layers3 color={fg(colors.white)} size={14} strokeWidth={1.9} />
              <View style={styles.templateTextGroup}>
                <Text numberOfLines={1} style={styles.templateButtonKicker}>{t('presentations.playerTemplateLabel')}</Text>
                <Text numberOfLines={1} style={styles.templateButtonText}>
                  {selectedTemplate?.name || (isLoadingTemplates ? t('common.loadingShort') : t('presentations.defaultTemplate'))}
                </Text>
              </View>
              <ChevronDown color={fg(colors.white)} size={14} strokeWidth={1.9} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('presentations.exportPptxNamed', { name: activeSession.name })}
              disabled={isExportingPptx}
              onPress={() => {
                if (isExportingPptx) return;
                setIsExportingPptx(true);
                void exportPresentationToPptx(activeSession, {
                  template: selectedTemplate,
                  labels: {
                    currentPrefix: t('presentations.currentPrefix'),
                    nextPrefix: t('presentations.nextPrefix'),
                    gentsLabel: t('common.gents'),
                    ladiesLabel: t('common.ladies'),
                    dialogTitle: t('presentations.exportPptxNamed', { name: activeSession.name }),
                  },
                }).finally(() => setIsExportingPptx(false));
              }}
              style={[styles.headerIconButton, isCompact && styles.headerIconButtonCompact]}
            >
              {isExportingPptx
                ? <ActivityIndicator color={fg(colors.ink)} size="small" />
                : <Download color={fg(colors.ink)} size={17} strokeWidth={1.8} />}
            </Pressable>
            {id !== 'live' ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('report.action')}
                onPress={() => reportContent(t, isSingleSong
                  ? { kind: 'bhajan', name: activeSession.name, id: songId ?? '', url: `${SHARE_BASE_URL}/song/${songId}` }
                  : { kind: 'presentation', name: activeSession.name, id: activeSession.id, url: `${SHARE_BASE_URL}/s/${activeSession.id}` }, user?.email)}
                style={[styles.headerIconButton, isCompact && styles.headerIconButtonCompact]}
              >
                <Flag color={fg(colors.ink)} size={16} strokeWidth={1.8} />
              </Pressable>
            ) : null}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('presentations.hideChrome')}
              onPress={() => setIsChromeHidden(true)}
              style={[styles.headerIconButton, isCompact && styles.headerIconButtonCompact]}
            >
              <Crop color={fg(colors.ink)} size={17} strokeWidth={1.8} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('presentations.enterFullscreen')}
              onPress={toggleFullscreen}
              style={[styles.headerIconButton, isCompact && styles.headerIconButtonCompact]}
            >
              <Maximize2 color={fg(colors.ink)} size={17} strokeWidth={1.8} />
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={t('presentations.exitPresentation')} onPress={exitPresentation} style={[styles.headerIconButton, isCompact && styles.headerIconButtonCompact]}>
              <X color={fg(colors.ink)} size={19} strokeWidth={1.8} />
            </Pressable>
          </View>
        </View>
      ) : null}
      <View
        {...swipeResponder.panHandlers}
        style={[styles.stageArea, webSwipeStyle]}
        onLayout={(event) => setStageSize({
          width: event.nativeEvent.layout.width,
          height: event.nativeEvent.layout.height,
        })}
        {...(Platform.OS === 'web' && hasMeaning ? ({ onMouseMove: showDividerTemporarily } as object) : {})}
        onTouchStart={showSlideNavTemporarily}
      >
        {deckSlide && canvasScale > 0 ? (
          <View style={[styles.slideCanvas, { width: canvasDimensions.width, height: canvasDimensions.height, backgroundColor: stageColor }]}>
            {/* Navigation buttons on slide edges (mobile) */}
            {!isFullscreen && Platform.OS !== 'web' && canGoBack && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('presentations.previousSlide')}
                onPress={() => setIndex((current) => Math.max(0, current - 1))}
                style={[styles.slideNavButtonLeft, { opacity: slideNavVisible ? 1 : 0 }]}
              >
                <ChevronLeft color={fg(colors.white)} size={16} strokeWidth={2} />
              </Pressable>
            )}
            {!isFullscreen && Platform.OS !== 'web' && canGoForward && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('presentations.nextSlide')}
                onPress={() => setIndex((current) => Math.min(total - 1, current + 1))}
                style={[styles.slideNavButtonRight, { opacity: slideNavVisible ? 1 : 0 }]}
              >
                <ChevronRight color={fg(colors.white)} size={16} strokeWidth={2} />
              </Pressable>
            )}
            <SlideTemplateLayers
              background={templateBackground}
              images={templateImages}
              videos={templateVideos}
              text={templateText}
              slideDimensions={slideDimensions}
              canvasDimensions={canvasDimensions}
              scale={canvasScale}
              playVideos
              hideAudioPlaceholders
              slideKey={index}
            />
            {deckSlide.kind === 'song' ? (
              <>
                <View
                  style={[
                    styles.templateTextBox,
                    titleBox,
                    { justifyContent: templateVerticalJustify(titleStyle?.verticalAlign) },
                  ]}
                >
                  <Text style={[styles.songTitle, titleTextStyle, { lineHeight: titleTextStyle.fontSize * SLIDE_TITLE_LINE_HEIGHT_RATIO }]}>
                    {song?.name || currentItem?.songName || t('presentations.loadingSong')}
                  </Text>
                </View>
                <ScrollView
                  nestedScrollEnabled
                  contentContainerStyle={{
                    flexGrow: 1,
                    justifyContent: templateVerticalJustify(lyricsStyle?.verticalAlign),
                  }}
                  style={[styles.songContentBox, adjustedLyricsBox, webSwipeStyle]}
                  showsVerticalScrollIndicator
                >
                  {song ? (
                    <RenderHtml
                      contentWidth={Number(adjustedLyricsBox.width) || canvasDimensions.width}
                      defaultTextProps={renderHtmlDefaultTextProps}
                      emSize={scaledLyricsTextStyle.fontSize}
                      baseStyle={lyricsBaseStyle}
                      source={lyricsSource}
                      tagsStyles={SLIDE_HTML_TAGS_STYLES}
                    />
                  ) : error ? (
                    <Text style={styles.slideError}>{error}</Text>
                  ) : (
                    <ActivityIndicator color={fg(colors.saffronLight)} />
                  )}
                </ScrollView>
                {hasMeaning && (
                  <View
                    {...dividerResponder.panHandlers}
                    {...(Platform.OS === 'web' ? ({ onMouseDown: handleDividerMouseDown, onMouseEnter: showDividerTemporarily } as object) : {})}
                    style={[
                      styles.dividerContainer,
                      {
                        top: effectiveDividerY! - dividerHitHeight / 2,
                        left: adjustedLyricsBox.left,
                        width: adjustedLyricsBox.width,
                        opacity: Platform.OS === 'web'
                          ? (isDividerVisible || isDraggingDivider ? 1 : 0)
                          : slideNavVisible ? 1 : 0,
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.dividerHandle,
                        isDraggingDivider && styles.dividerHandleActive,
                        { backgroundColor: dullContrastingColor(stageColor) },
                      ]}
                    />
                  </View>
                )}
                {song?.meaning?.trim() ? (
                  <ScrollView
                    nestedScrollEnabled
                    contentContainerStyle={[
                      styles.meaningScrollContent,
                      {
                        flexGrow: 1,
                        justifyContent: templateVerticalJustify(translationStyle?.verticalAlign),
                      },
                    ]}
                    style={[styles.songContentBox, adjustedMeaningBox, webSwipeStyle]}
                    showsVerticalScrollIndicator
                  >
                    <RenderHtml
                      contentWidth={Number(adjustedMeaningBox.width) || canvasDimensions.width}
                      defaultTextProps={renderHtmlDefaultTextProps}
                      emSize={scaledMeaningTextStyle.fontSize}
                      ignoredStyles={renderHtmlIgnoredStyles}
                      baseStyle={meaningBaseStyle}
                      source={meaningSource}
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
                    <View
                      style={[
                        styles.templateTextBox,
                        bottomLeftBox,
                        styles.bottomText,
                        bottomTagPadding,
                        {
                          zIndex: (bottomLeftConfig?.zIndex ?? 23) + 1,
                          justifyContent: templateVerticalJustify(bottomLeftConfig?.verticalAlign),
                        },
                      ]}
                    >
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
              </>
            ) : null}
            {/* Who sings next: on bhajan slides, and on the slide just before the first bhajan. */}
            {nextItem && (deckSlide.kind === 'song' || index === referenceIndex - 1) ? (
              <View
                style={[
                  styles.templateTextBox,
                  bottomRightBox,
                  styles.bottomText,
                  bottomTagPadding,
                  {
                    zIndex: (bottomRightConfig?.zIndex ?? 24) + 1,
                    justifyContent: templateVerticalJustify(bottomRightConfig?.verticalAlign),
                  },
                ]}
              >
                <Text style={[bottomRightTextStyle, { textAlign: bottomRightConfig?.textAlign || 'right' }]}>
                  {t('presentations.nextPrefix')} {nextSong?.name || nextItem.songName}
                  {nextPitchDisplay.singerLabel ? (
                    <Text style={nextItem.singerName ? { color: singerNameColor(nextItem.singerGender) } : undefined}>
                      {' '}- {nextPitchDisplay.singerLabel}
                    </Text>
                  ) : null}
                  {nextPitchDisplay.pitchLabel ? ` - ${nextPitchDisplay.pitchLabel}` : ''}
                </Text>
              </View>
            ) : null}
          </View>
        ) : null}
      </View>
      {!isFullscreen ? (
        <View style={styles.footerChrome}>
          {presentationAudio.activeTrack ? (
            <SlideAudioPlayerBar
              track={presentationAudio.activeTrack}
              isMuted={presentationAudio.isMuted}
              onTogglePlayPause={presentationAudio.togglePlayPause}
              onSeekTo={presentationAudio.seekTo}
              onSeekBy={presentationAudio.seekBy}
              onToggleMute={presentationAudio.toggleMute}
              variant="light"
              compact={isCompact}
            />
          ) : null}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.navScroll}
            contentContainerStyle={[styles.navRow, isCompact && styles.navRowCompact]}
          >
            <View style={styles.navCenterGroup}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('presentations.previousSlide')}
                disabled={!canGoBack}
                onPress={() => setIndex((current) => Math.max(0, current - 1))}
                style={[styles.navArrowButton, !canGoBack && styles.disabledControl]}
              >
                <ChevronLeft color={fg(colors.ink)} size={18} strokeWidth={2} />
              </Pressable>
              {total > 0 ? (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.slideDotsRow}
                  style={[styles.slideDotsScroll, isCompact && styles.slideDotsScrollCompact]}
                >
                  {deck.map((_, slideIdx) => {
                    const isActive = slideIdx === index;
                    return (
                      <Pressable
                        key={`slide-dot-${slideIdx}`}
                        accessibilityRole="button"
                        accessibilityLabel={t('presentations.jumpToSlide', { index: slideIdx + 1 })}
                        accessibilityState={{ selected: isActive }}
                        onPress={() => setIndex(slideIdx)}
                        style={styles.slideDotHitArea}
                      >
                        <View style={[styles.slideDot, isActive && styles.slideDotActive]} />
                      </Pressable>
                    );
                  })}
                </ScrollView>
              ) : null}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('presentations.nextSlide')}
                disabled={!canGoForward}
                onPress={() => setIndex((current) => Math.min(total - 1, current + 1))}
                style={[styles.navArrowButton, !canGoForward && styles.disabledControl]}
              >
                <ChevronRight color={fg(colors.ink)} size={18} strokeWidth={2} />
              </Pressable>
              <Text numberOfLines={1} style={styles.slideLabelText}>
                {t('presentations.slideLabel', { current: index + 1, total })}
              </Text>
            </View>
            {lyricZoomControls}
          </ScrollView>
          <View style={[styles.detailsRow, isCompact && styles.detailsRowCompact]}>
            <View style={styles.detailsCopy}>
              <Text style={styles.detailsHeading}>{t('presentations.songDetails')}</Text>
              <Text numberOfLines={2} style={styles.detailsMeta}>{detailsParts.join(' • ')}</Text>
            </View>
            <View style={styles.detailsRightGroup}>
              {Platform.OS === 'web' && isWide && deckSlide?.kind === 'song' ? (
                <Text style={styles.zoomHintText}>{t('presentations.zoomShortcutHint')}</Text>
              ) : null}
              <Pressable accessibilityRole="button" accessibilityLabel={t('common.close')} onPress={exitPresentation} style={styles.closeFooterButton}>
                <Text style={styles.closeFooterButtonText}>{t('common.close')}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      ) : (
        <View pointerEvents="box-none" style={styles.fullscreenOverlay} onTouchStart={showSlideNavTemporarily}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={isWebFullscreen ? t('presentations.exitFullscreen') : t('presentations.showChrome')}
            onPress={() => {
              if (Platform.OS === 'web' && typeof document !== 'undefined' && document.fullscreenElement) {
                void document.exitFullscreen?.().catch(() => {});
              }
              setIsChromeHidden(false);
            }}
            style={[styles.fullscreenExit, { top: Math.max(12, insets.top + 10), right: Math.max(12, insets.right + 10) }]}
          >
            <Minimize2 color={fg(colors.white)} size={20} strokeWidth={1.8} />
          </Pressable>
          {presentationAudio.activeTrack ? (
            <View
              pointerEvents={slideNavVisible ? 'auto' : 'none'}
              style={[
                styles.fullscreenAudioBarWrap,
                { bottom: Math.max(12, insets.bottom + 10) + 74, opacity: slideNavVisible ? 1 : 0 },
              ]}
            >
              <SlideAudioPlayerBar
                track={presentationAudio.activeTrack}
                isMuted={presentationAudio.isMuted}
                onTogglePlayPause={presentationAudio.togglePlayPause}
                onSeekTo={presentationAudio.seekTo}
                onSeekBy={presentationAudio.seekBy}
                onToggleMute={presentationAudio.toggleMute}
                onInteraction={showSlideNavTemporarily}
                variant="floating"
                compact={isCompact}
              />
            </View>
          ) : null}
          <View
            pointerEvents={slideNavVisible ? 'auto' : 'none'}
            style={[styles.controls, styles.fullscreenControls, { bottom: Math.max(12, insets.bottom + 10), opacity: slideNavVisible ? 1 : 0 }]}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('presentations.previousSlide')}
              disabled={!canGoBack}
              onPress={() => setIndex((current) => Math.max(0, current - 1))}
              style={[styles.controlButton, !canGoBack && styles.disabledControl]}
            >
              <ArrowLeft color={fg(colors.white)} size={20} />
              <Text style={styles.controlLabel}>{t('presentations.previous')}</Text>
            </Pressable>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.fullscreenZoomScroll}>
              {lyricZoomControls}
            </ScrollView>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('presentations.nextSlide')}
              disabled={!canGoForward}
              onPress={() => setIndex((current) => Math.min(total - 1, current + 1))}
              style={[styles.controlButton, styles.nextButton, !canGoForward && styles.disabledControl]}
            >
              <Text style={styles.controlLabel}>{canGoForward ? t('presentations.next') : t('presentations.end')}</Text>
              <ArrowRight color={fg(colors.white)} size={20} />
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
                  <X color={fg(colors.ink)} size={19} strokeWidth={1.8} />
                </Pressable>
              </View>
              <ScrollView contentContainerStyle={styles.templateList} showsVerticalScrollIndicator={false}>
                {isLoadingTemplates ? (
                  <ActivityIndicator color={fg(colors.forest)} style={styles.templateLoader} />
                ) : templates.length ? templates.map((template) => {
                  const selected = template.id === selectedTemplateId;
                  const slideCount = template.slides?.length || 1;
                  return (
                    <Pressable
                      key={template.id}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      onPress={() => {
                        userPickedTemplateRef.current = true;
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
                      {selected ? <Layers3 color={fg(colors.forest)} size={18} /> : null}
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

const dividerHitHeight = 44;

const styles = themed(StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#111827' },
  stageArea: { flex: 1, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', backgroundColor: '#111827' },
  slideCanvas: { position: 'relative', overflow: 'hidden' },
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
  templateTextBox: { position: 'absolute' },
  songContentBox: { position: 'absolute' },
  meaningScrollContent: { flexGrow: 1, justifyContent: 'flex-end' },
  bottomText: { backgroundColor: 'rgba(16, 29, 23, 0.5)' },
  dividerContainer: {
    position: 'absolute',
    zIndex: 30,
    pointerEvents: 'auto',
    height: dividerHitHeight,
    justifyContent: 'center',
    alignItems: 'center',
    ...(Platform.OS === 'web' ? ({ touchAction: 'none', userSelect: 'none' } as object) : {}),
  },
  dividerHandle: {
    height: 6,
    width: '80%',
    alignSelf: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.5)',
    borderRadius: 3,
    ...(Platform.OS === 'web' ? ({ cursor: 'ns-resize' } as object) : {}),
  },
  dividerHandleActive: {
    backgroundColor: '#E6C08B',
    height: 7,
    ...(Platform.OS === 'web' ? ({ cursor: 'ns-resize' } as object) : {}),
  },
  loadingScreen: { flex: 1, backgroundColor: colors.forestDeep, alignItems: 'center', justifyContent: 'center', padding: 28 },
  loadingText: { color: '#D0DDD3', fontSize: 13, marginTop: 12 },
  errorTitle: { color: colors.white, fontSize: 22, textAlign: 'center' },
  errorText: { color: '#F0C4B8', fontSize: 13, lineHeight: 20, textAlign: 'center', marginTop: 10 },
  exitLoading: { padding: 14, marginTop: 16 },
  exitLoadingLabel: { color: colors.saffronLight, fontSize: 14, fontWeight: '600' },
  topBar: { minHeight: 54, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingVertical: 6, gap: 10, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.line },
  topBarCompact: { paddingHorizontal: 10, gap: 6 },
  headerTitleBlock: { flex: 1, minWidth: 80, justifyContent: 'center' },
  headerTitle: { color: colors.ink, fontSize: 16, fontWeight: '700' },
  headerEscHint: { color: colors.muted, fontSize: 11, marginTop: 1 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 0 },
  aspectPill: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, backgroundColor: '#F3E8FF' },
  aspectPillText: { color: '#6B21A8', fontSize: 11, fontWeight: '700' },
  sizePill: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, backgroundColor: '#F3F4F6' },
  sizePillText: { color: colors.muted, fontSize: 11, fontVariant: ['tabular-nums'] },
  templateButton: { minHeight: 36, maxWidth: 185, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 5, borderRadius: 8, backgroundColor: '#EA580C' },
  templateButtonCompact: { maxWidth: 108, paddingHorizontal: 8, gap: 4 },
  templateTextGroup: { flexShrink: 1 },
  templateButtonKicker: { color: 'rgba(255,255,255,0.86)', fontSize: 8, fontWeight: '800', letterSpacing: 0.7 },
  templateButtonText: { color: colors.white, fontSize: 12, fontWeight: '700', flexShrink: 1 },
  headerIconButton: { width: 34, height: 34, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
  // Five buttons and the template picker have to fit a narrow phone, down to the close button.
  headerActionsCompact: { gap: 2 },
  headerIconButtonCompact: { width: 29 },
  footerChrome: { backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.line },
  // The row scrolls sideways when the zoom controls do not fit beside the slide navigation.
  navScroll: { flexGrow: 0 },
  navRow: { flexGrow: 1, minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingVertical: 6, gap: 10 },
  navRowCompact: { paddingHorizontal: 10, gap: 6 },
  navCenterGroup: { flexGrow: 1, flexShrink: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  navArrowButton: { width: 32, height: 32, borderRadius: 7, backgroundColor: '#F3F4F6', alignItems: 'center', justifyContent: 'center' },
  slideDotsScroll: { maxWidth: 220, flexGrow: 0 },
  // Leaves the start of the zoom controls in view, so the row is seen to scroll.
  slideDotsScrollCompact: { maxWidth: 96 },
  slideDotsRow: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 2 },
  slideDotHitArea: { paddingHorizontal: 3, paddingVertical: 6 },
  slideDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#D1D5DB' },
  slideDotActive: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#008B8B' },
  slideLabelText: { color: colors.ink, fontSize: 12, fontWeight: '600', fontVariant: ['tabular-nums'], flexShrink: 1 },
  slideLabelSong: { color: colors.muted, fontWeight: '400' },
  detailsRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingHorizontal: 14, paddingVertical: 8, borderTopWidth: 1, borderTopColor: colors.line },
  detailsRowCompact: { paddingHorizontal: 10, gap: 8 },
  detailsCopy: { flex: 1, minWidth: 0 },
  detailsHeading: { color: colors.ink, fontSize: 12, fontWeight: '700' },
  detailsMeta: { color: colors.muted, fontSize: 11, marginTop: 1 },
  detailsRightGroup: { flexDirection: 'row', alignItems: 'center', gap: 10, flexShrink: 0 },
  zoomHintText: { color: colors.muted, fontSize: 11 },
  closeFooterButton: { minHeight: 34, paddingHorizontal: 16, borderRadius: 7, backgroundColor: '#008B8B', alignItems: 'center', justifyContent: 'center' },
  closeFooterButtonText: { color: colors.white, fontSize: 13, fontWeight: '600' },
  songTitle: { color: colors.white, fontSize: 28, lineHeight: 35, textAlign: 'center' },
  slideError: { color: '#F0C4B8', fontSize: 14, lineHeight: 21, textAlign: 'center' },
  controls: { minHeight: 64, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, borderTopWidth: 1, borderTopColor: '#006D6D' },
  controlButton: { flexShrink: 0, minHeight: 48, minWidth: 92, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: 8, paddingHorizontal: 4 },
  fullscreenOverlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 50 },
  fullscreenExit: { position: 'absolute', width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(16, 29, 23, 0.72)', zIndex: 51 },
  fullscreenControls: { position: 'absolute', left: 0, right: 0, borderTopWidth: 0, backgroundColor: 'rgba(16, 29, 23, 0.46)' },
  // Only the zoom controls scroll, so Previous and Next stay on screen.
  fullscreenZoomScroll: { flexGrow: 0, flexShrink: 1, minWidth: 0, marginHorizontal: 8 },
  fullscreenAudioBarWrap: { position: 'absolute', left: 14, right: 14, zIndex: 51 },
  nextButton: { backgroundColor: '#006D6D' },
  zoomControls: { flexShrink: 0, minHeight: 34, flexDirection: 'row', alignItems: 'center', gap: 1, paddingHorizontal: 3, borderRadius: 7, backgroundColor: '#F3F4F6' },
  zoomGroup: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 6 },
  zoomLabel: { color: colors.muted, fontSize: 10, fontWeight: '600', minWidth: 70 },
  fullscreenZoomControls: { minHeight: 48, borderRadius: 8, backgroundColor: 'rgba(66, 103, 86, 0.82)' },
  zoomButton: { width: 28, height: 32, alignItems: 'center', justifyContent: 'center' },
  zoomResetButton: { minWidth: 34, height: 32, alignItems: 'center', justifyContent: 'center' },
  zoomValue: { color: colors.ink, fontSize: 11, fontWeight: '600', fontVariant: ['tabular-nums'], textAlign: 'center' },
  fullscreenZoomValue: { color: colors.white, fontSize: 10 },
  disabledControl: { opacity: 0.38 },
  controlLabel: { color: colors.white, fontSize: 13, fontWeight: '600' },
  pickerSafeArea: { flex: 1 },
  pickerBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(16, 29, 23, 0.48)' },
  pickerScrim: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  pickerSheet: { maxHeight: '78%', backgroundColor: colors.paper, borderTopLeftRadius: 18, borderTopRightRadius: 18, overflow: 'hidden' },
  pickerHeader: { minHeight: 82, paddingHorizontal: 22, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1, borderBottomColor: colors.line },
  pickerTitle: { color: colors.ink, fontSize: 21 },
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
}));