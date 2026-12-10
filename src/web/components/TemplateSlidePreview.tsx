import { useState } from 'react';
import RenderHtml from '@native-html/render';
import { Image, StyleSheet, Text, View } from 'react-native';
import type {
  PresentationAudioOverlay,
  PresentationImageOverlay,
  PresentationTemplateSlide,
  PresentationTextOverlay,
  PresentationVideoOverlay,
} from '../lib/presentation';
import {
  buildSlideLyricsHtml,
  nativeHtml,
  SLIDE_HTML_TAGS_STYLES,
} from '../lib/presentationHtml';
import {
  getSlideDimensions,
  positionedElementStyle,
  rgbaFromHex,
  templateContentBox,
  templateTextStyle,
  type AspectRatio,
} from '../lib/templateLayout';
import { colors } from '../lib/theme';

interface TemplateSlidePreviewProps {
  slide: PresentationTemplateSlide;
  aspectRatio?: AspectRatio;
  showSongOverlay?: boolean;
  hideAudioPlaceholders?: boolean;
  maxWidth?: number;
  maxHeight?: number;
}

const SAMPLE_SONG_TITLE = 'Om Sai Ram';
const SAMPLE_SONG_LYRICS = 'Anandadayi Sai Ram\nParameshwara Partheeshwara';
const SAMPLE_SONG_MEANING = 'Lord Sai grants bliss to all.';

export function TemplateSlidePreview({
  slide,
  aspectRatio = '16:9',
  showSongOverlay = false,
  hideAudioPlaceholders = false,
  maxWidth = 360,
  maxHeight = 220,
}: TemplateSlidePreviewProps) {
  const [measuredWidth, setMeasuredWidth] = useState(maxWidth);
  const slideDimensions = getSlideDimensions(aspectRatio);
  const availableWidth = Math.min(measuredWidth, maxWidth);
  const scale = availableWidth > 0
    ? Math.min(availableWidth / slideDimensions.width, maxHeight / slideDimensions.height)
    : 0;
  const canvasDimensions = {
    width: slideDimensions.width * scale,
    height: slideDimensions.height * scale,
  };

  const bg = slide.background;
  const stageColor = bg?.type === 'color'
    ? rgbaFromHex(bg.value, bg.opacity ?? 1)
    : bg?.type === 'video'
      ? '#000000'
      : colors.forestDeep;

  const layers = [
    ...(slide.images || []).map((element: PresentationImageOverlay) => ({
      type: 'image' as const,
      element,
      zIndex: element.zIndex ?? 0,
    })),
    ...(slide.videos || []).map((element: PresentationVideoOverlay) => ({
      type: 'video' as const,
      element,
      zIndex: element.zIndex ?? 0,
    })),
    ...(slide.audios || []).map((element: PresentationAudioOverlay) => ({
      type: 'audio' as const,
      element,
      zIndex: element.zIndex ?? 0,
    })),
    ...(slide.text || []).map((element: PresentationTextOverlay) => ({
      type: 'text' as const,
      element,
      zIndex: element.zIndex ?? 0,
    })),
  ].sort((first, second) => first.zIndex - second.zIndex);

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
    false,
  );
  const lyricsBox = templateContentBox(
    slide.songLyricsStyle,
    { x: 40, y: 216, width: slideDimensions.width - 80, height: 500, zIndex: 21 },
    slideDimensions,
    canvasDimensions,
  );
  const meaningBox = templateContentBox(
    slide.songTranslationStyle,
    { x: 40, y: 810, width: slideDimensions.width - 80, height: 200, zIndex: 22 },
    slideDimensions,
    canvasDimensions,
  );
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
          ]}
        >
          {bg?.type === 'image' && bg.value ? (
            <Image
              source={{ uri: bg.value }}
              resizeMode="cover"
              style={[styles.fill, { opacity: bg.opacity ?? 1 }]}
            />
          ) : null}
          {layers.map((layer) => {
            if (layer.type === 'image') {
              const image = layer.element;
              const dims = {
                ...image,
                width: image.width ?? (image.height !== undefined ? slideDimensions.width : undefined),
                height: image.height ?? (image.width !== undefined ? slideDimensions.height : undefined),
              };
              return image.url ? (
                <Image
                  key={image.id}
                  source={{ uri: image.url }}
                  resizeMode="stretch"
                  style={[
                    positionedElementStyle(dims, slideDimensions, canvasDimensions, null, null, image.position || 'top-right'),
                    { zIndex: layer.zIndex + 1 },
                  ]}
                />
              ) : null;
            }
            if (layer.type === 'video') {
              const video = layer.element;
              const videoBox = positionedElementStyle(
                { ...video, width: video.width ?? 320, height: video.height ?? 180 },
                slideDimensions,
                canvasDimensions,
                null,
                null,
                video.position || 'top-left',
              );
              return (
                <View key={video.id} style={[styles.mediaPlaceholder, styles.videoPlaceholder, videoBox, { zIndex: layer.zIndex + 1 }]}>
                  <Text numberOfLines={1} style={styles.mediaBadgeText}>▶ Video</Text>
                </View>
              );
            }
            if (layer.type === 'audio') {
              const audio = layer.element;
              if (hideAudioPlaceholders || audio.visualHidden) return null;
              const audioBox = positionedElementStyle(
                { ...audio, width: audio.width ?? 160, height: audio.height ?? 80 },
                slideDimensions,
                canvasDimensions,
                null,
                null,
                audio.position || 'top-left',
              );
              return (
                <View key={audio.id} style={[styles.mediaPlaceholder, styles.audioPlaceholder, audioBox, { zIndex: layer.zIndex + 1 }]}>
                  <Text numberOfLines={1} style={styles.mediaBadgeText}>♪ Audio</Text>
                </View>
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
            const textStyle = templateTextStyle(text, { fontSize: 16, color: colors.white, fontWeight: '400' }, scale);
            return (
              <View key={text.id} style={[styles.overlayBox, textBox, { zIndex: layer.zIndex + 1 }]}>
                <RenderHtml
                  contentWidth={Number(textBox.width) || canvasDimensions.width}
                  baseStyle={{ ...textStyle, lineHeight: Math.max(8, textStyle.fontSize * 1.15) }}
                  source={{ html: nativeHtml(text.content || '') }}
                  tagsStyles={SLIDE_HTML_TAGS_STYLES}
                />
              </View>
            );
          })}
          {showSongOverlay ? (
            <>
              <View style={[styles.overlayBox, titleBox]}>
                <Text
                  numberOfLines={1}
                  style={[titleTextStyle, { lineHeight: Math.max(10, titleTextStyle.fontSize * 1.1) }]}
                >
                  {SAMPLE_SONG_TITLE}
                </Text>
              </View>
              <View style={[styles.overlayBox, lyricsBox, { overflow: 'hidden' }]}>
                <RenderHtml
                  contentWidth={Number(lyricsBox.width) || canvasDimensions.width}
                  baseStyle={{ ...lyricsTextStyle, lineHeight: Math.max(10, lyricsTextStyle.fontSize * 1.2) }}
                  source={{
                    html: buildSlideLyricsHtml({
                      title: SAMPLE_SONG_TITLE,
                      lyrics: SAMPLE_SONG_LYRICS,
                      fallbackText: SAMPLE_SONG_LYRICS,
                    }),
                  }}
                  tagsStyles={SLIDE_HTML_TAGS_STYLES}
                />
              </View>
              <View style={[styles.overlayBox, meaningBox, { overflow: 'hidden' }]}>
                <RenderHtml
                  contentWidth={Number(meaningBox.width) || canvasDimensions.width}
                  baseStyle={{ ...meaningTextStyle, lineHeight: Math.max(8, meaningTextStyle.fontSize * 1.2) }}
                  source={{ html: nativeHtml(SAMPLE_SONG_MEANING) }}
                  tagsStyles={SLIDE_HTML_TAGS_STYLES}
                />
              </View>
              <View style={[styles.overlayBox, bottomLeftBox, styles.bottomTag]}>
                <Text numberOfLines={1} style={bottomLeftTextStyle}>Current: Singer - C4</Text>
              </View>
              <View style={[styles.overlayBox, bottomRightBox, styles.bottomTag]}>
                <Text
                  numberOfLines={1}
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
}

const styles = StyleSheet.create({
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
  fill: {
    ...StyleSheet.absoluteFill,
  },
  overlayBox: {
    position: 'absolute',
  },
  bottomTag: {
    backgroundColor: 'rgba(16, 29, 23, 0.5)',
    paddingHorizontal: 4,
    paddingVertical: 1,
  },
  mediaPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 4,
    borderWidth: 1,
  },
  videoPlaceholder: {
    backgroundColor: 'rgba(88, 28, 135, 0.72)',
    borderColor: 'rgba(216, 180, 254, 0.8)',
  },
  audioPlaceholder: {
    backgroundColor: 'rgba(30, 64, 175, 0.72)',
    borderColor: 'rgba(147, 197, 253, 0.8)',
  },
  mediaBadgeText: {
    color: colors.white,
    fontSize: 9,
    fontWeight: '700',
  },
});
