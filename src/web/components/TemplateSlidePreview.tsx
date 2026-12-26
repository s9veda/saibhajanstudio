import { memo, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { PresentationTemplateSlide } from '../lib/presentation';
import {
  buildSlideLyricsHtml,
  nativeHtml,
} from '../lib/presentationHtml';
import { resolveZoomedSlideBoxes } from '../lib/presentationNavigation';
import {
  computeSlideCanvasScale,
  getSlideDimensions,
  rgbaFromHex,
  scaleCanvasValue,
  scaledBottomTagPadding,
  SLIDE_LYRICS_LINE_HEIGHT_RATIO,
  SLIDE_MEANING_LINE_HEIGHT_RATIO,
  SLIDE_TITLE_LINE_HEIGHT_RATIO,
  templateContentBox,
  templateTextStyle,
  templateVerticalJustify,
  type AspectRatio,
} from '../lib/templateLayout';
import { colors } from '../lib/theme';
import { SlideHtmlText } from './SlideHtmlText';
import { SlideTemplateLayers } from './SlideTemplateLayers';
import { Text } from './AppText';
import { themed } from '@saicommons/drawer';

interface TemplateSlidePreviewProps {
  slide: PresentationTemplateSlide;
  aspectRatio?: AspectRatio;
  showSongOverlay?: boolean;
  hideAudioPlaceholders?: boolean;
  playVideos?: boolean;
  slideKey?: string | number;
  borderless?: boolean;
  useExactBounds?: boolean;
  maxWidth?: number;
  maxHeight?: number;
}

const SAMPLE_SONG_TITLE = 'Om Sai Ram';
const SAMPLE_SONG_LYRICS = 'Anandadayi Sai Ram\nParameshwara Partheeshwara';
const SAMPLE_SONG_MEANING = 'Lord Sai grants bliss to all.';

const SAMPLE_LYRICS_HTML = buildSlideLyricsHtml({
  title: SAMPLE_SONG_TITLE,
  lyrics: SAMPLE_SONG_LYRICS,
  fallbackText: SAMPLE_SONG_LYRICS,
});
const SAMPLE_MEANING_HTML = nativeHtml(SAMPLE_SONG_MEANING);

export const TemplateSlidePreview = memo(function TemplateSlidePreview({
  slide,
  aspectRatio = '16:9',
  showSongOverlay = false,
  hideAudioPlaceholders = false,
  playVideos = false,
  slideKey,
  borderless = false,
  useExactBounds = false,
  maxWidth = 360,
  maxHeight = 220,
}: TemplateSlidePreviewProps) {
  const [measuredWidth, setMeasuredWidth] = useState(maxWidth);
  const slideDimensions = getSlideDimensions(aspectRatio);
  const availableWidth = useExactBounds ? maxWidth : Math.min(measuredWidth, maxWidth);
  const scale = computeSlideCanvasScale(availableWidth, maxHeight, slideDimensions);
  const canvasDimensions = useMemo(
    () => ({
      width: slideDimensions.width * scale,
      height: slideDimensions.height * scale,
    }),
    [slideDimensions.width, slideDimensions.height, scale],
  );

  const bg = slide.background;
  const stageColor = bg?.type === 'color'
    ? rgbaFromHex(bg.value, bg.opacity ?? 1)
    : bg?.type === 'video'
      ? '#000000'
      : colors.forestDeep;

  const titleTextStyle = templateTextStyle(
    slide.songTitleStyle,
    { fontSize: 48, color: colors.white, fontWeight: '700' },
    scale,
  );
  const lyricsTextStyle = templateTextStyle(
    slide.songLyricsStyle,
    { fontSize: 36, color: '#F7F4EC', fontWeight: '700' },
    scale,
  );
  const meaningTextStyle = templateTextStyle(
    slide.songTranslationStyle,
    { fontSize: 24, color: colors.white, fontWeight: '400' },
    scale,
  );
  const bottomLeftTextStyle = templateTextStyle(
    slide.bottomLeftTextStyle,
    { fontSize: 20, color: colors.white, fontWeight: '400' },
    scale,
  );
  const bottomRightTextStyle = templateTextStyle(
    slide.bottomRightTextStyle,
    { fontSize: 20, color: colors.white, fontWeight: '400' },
    scale,
  );

  const titleBox = templateContentBox(
    slide.songTitleStyle,
    { x: 40, y: 54, width: slideDimensions.width - 80, zIndex: 20 },
    slideDimensions,
    canvasDimensions,
    Boolean(slide.songTitleStyle?.verticalAlign && slide.songTitleStyle.verticalAlign !== 'top'),
  );
  const zoomedBoxes = resolveZoomedSlideBoxes({
    lyricsZoom: 1,
    meaningZoom: 1,
    slideHeight: slideDimensions.height,
    hasMeaning: true,
    titleY: scaleCanvasValue(slide.songTitleStyle?.y, slideDimensions.height, slideDimensions.height) ?? 54,
    titleFontSize: templateTextStyle(slide.songTitleStyle, { fontSize: 48, color: colors.white, fontWeight: '700' }, 1).fontSize,
    lyrics: {
      x: scaleCanvasValue(slide.songLyricsStyle?.x, slideDimensions.width, slideDimensions.width) ?? 40,
      y: scaleCanvasValue(slide.songLyricsStyle?.y, slideDimensions.height, slideDimensions.height) ?? 216,
      width: scaleCanvasValue(slide.songLyricsStyle?.width, slideDimensions.width, slideDimensions.width) ?? slideDimensions.width - 80,
      height: scaleCanvasValue(slide.songLyricsStyle?.height, slideDimensions.height, slideDimensions.height) ?? 500,
      zIndex: slide.songLyricsStyle?.zIndex ?? 21,
    },
    lyricsFontSize: templateTextStyle(slide.songLyricsStyle, { fontSize: 36, color: '#F7F4EC', fontWeight: '700' }, 1).fontSize,
    meaning: {
      x: scaleCanvasValue(slide.songTranslationStyle?.x, slideDimensions.width, slideDimensions.width) ?? 40,
      y: scaleCanvasValue(slide.songTranslationStyle?.y, slideDimensions.height, slideDimensions.height) ?? 810,
      width: scaleCanvasValue(slide.songTranslationStyle?.width, slideDimensions.width, slideDimensions.width) ?? slideDimensions.width - 80,
      height: scaleCanvasValue(slide.songTranslationStyle?.height, slideDimensions.height, slideDimensions.height) ?? 200,
      zIndex: slide.songTranslationStyle?.zIndex ?? 22,
    },
    meaningFontSize: templateTextStyle(slide.songTranslationStyle, { fontSize: 24, color: colors.white, fontWeight: '400' }, 1).fontSize,
  });
  const lyricsBox = templateContentBox(zoomedBoxes.lyrics, zoomedBoxes.lyrics, slideDimensions, canvasDimensions);
  const meaningBox = templateContentBox(zoomedBoxes.meaning, zoomedBoxes.meaning, slideDimensions, canvasDimensions);
  const bottomTextWidth = (slideDimensions.width - 120) / 2;
  const bottomLeftBox = templateContentBox(
    slide.bottomLeftTextStyle,
    { x: 40, y: slideDimensions.height * 0.92, width: bottomTextWidth, zIndex: 23 },
    slideDimensions,
    canvasDimensions,
  );
  const bottomRightBox = templateContentBox(
    slide.bottomRightTextStyle,
    { x: slideDimensions.width / 2, y: slideDimensions.height * 0.92, width: bottomTextWidth, zIndex: 24 },
    slideDimensions,
    canvasDimensions,
  );
  const bottomPadding = scaledBottomTagPadding(scale);

  return (
    <View
      onLayout={useExactBounds
        ? undefined
        : (event) => {
            const nextWidth = event.nativeEvent.layout.width;
            if (nextWidth > 0 && nextWidth !== measuredWidth) {
              setMeasuredWidth(nextWidth);
            }
          }}
      style={styles.frame}
    >
      {scale > 0 ? (
        <View
          style={[
            styles.canvas,
            borderless && styles.canvasBorderless,
            {
              width: canvasDimensions.width,
              height: canvasDimensions.height,
              backgroundColor: stageColor,
            },
          ]}
        >
          <SlideTemplateLayers
            background={slide.background}
            images={slide.images}
            videos={slide.videos}
            audios={slide.audios}
            text={slide.text}
            slideDimensions={slideDimensions}
            canvasDimensions={canvasDimensions}
            scale={scale}
            playVideos={playVideos}
            hideAudioPlaceholders={hideAudioPlaceholders}
            slideKey={slideKey}
          />
          {showSongOverlay ? (
            <>
              <View
                style={[
                  styles.overlayBox,
                  titleBox,
                  { justifyContent: templateVerticalJustify(slide.songTitleStyle?.verticalAlign) },
                ]}
              >
                <Text
                  numberOfLines={1}
                  allowFontScaling={false}
                  style={[titleTextStyle, { lineHeight: Math.max(10, titleTextStyle.fontSize * SLIDE_TITLE_LINE_HEIGHT_RATIO) }]}
                >
                  {SAMPLE_SONG_TITLE}
                </Text>
              </View>
              <View
                style={[
                  styles.overlayBox,
                  lyricsBox,
                  {
                    overflow: 'hidden',
                    justifyContent: templateVerticalJustify(slide.songLyricsStyle?.verticalAlign),
                  },
                ]}
              >
                <SlideHtmlText
                  html={SAMPLE_LYRICS_HTML}
                  contentWidth={Number(lyricsBox.width) || canvasDimensions.width}
                  color={lyricsTextStyle.color}
                  fontSize={lyricsTextStyle.fontSize}
                  fontWeight={lyricsTextStyle.fontWeight}
                  fontStyle={lyricsTextStyle.fontStyle}
                  textAlign={lyricsTextStyle.textAlign}
                  fontFamily={lyricsTextStyle.fontFamily}
                  lineHeight={Math.max(10, lyricsTextStyle.fontSize * SLIDE_LYRICS_LINE_HEIGHT_RATIO)}
                />
              </View>
              <View
                style={[
                  styles.overlayBox,
                  meaningBox,
                  {
                    overflow: 'hidden',
                    justifyContent: templateVerticalJustify(slide.songTranslationStyle?.verticalAlign),
                  },
                ]}
              >
                <SlideHtmlText
                  html={SAMPLE_MEANING_HTML}
                  contentWidth={Number(meaningBox.width) || canvasDimensions.width}
                  color={meaningTextStyle.color}
                  fontSize={meaningTextStyle.fontSize}
                  fontWeight={meaningTextStyle.fontWeight}
                  fontStyle={meaningTextStyle.fontStyle}
                  textAlign={meaningTextStyle.textAlign}
                  fontFamily={meaningTextStyle.fontFamily}
                  lineHeight={Math.max(8, meaningTextStyle.fontSize * SLIDE_MEANING_LINE_HEIGHT_RATIO)}
                />
              </View>
              <View
                style={[
                  styles.overlayBox,
                  bottomLeftBox,
                  styles.bottomTag,
                  bottomPadding,
                  { justifyContent: templateVerticalJustify(slide.bottomLeftTextStyle?.verticalAlign) },
                ]}
              >
                <Text numberOfLines={1} allowFontScaling={false} style={bottomLeftTextStyle}>Current: Singer - C4</Text>
              </View>
              <View
                style={[
                  styles.overlayBox,
                  bottomRightBox,
                  styles.bottomTag,
                  bottomPadding,
                  { justifyContent: templateVerticalJustify(slide.bottomRightTextStyle?.verticalAlign) },
                ]}
              >
                <Text
                  numberOfLines={1}
                  allowFontScaling={false}
                  style={[bottomRightTextStyle, { textAlign: slide.bottomRightTextStyle?.textAlign || 'right' }]}
                >
                  Next: Bhajan
                </Text>
              </View>
            </>
          ) : null}
        </View>
      ) : null}
    </View>
  );
});

const styles = themed(StyleSheet.create({
  frame: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  canvas: {
    position: 'relative',
    overflow: 'hidden',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.line,
  },
  canvasBorderless: {
    borderRadius: 0,
    borderWidth: 0,
  },
  overlayBox: {
    position: 'absolute',
  },
  bottomTag: {
    backgroundColor: 'rgba(16, 29, 23, 0.5)',
  },
}));
