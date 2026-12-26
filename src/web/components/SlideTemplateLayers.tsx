import { memo } from 'react';
import { Image, StyleSheet, View, type ImageStyle } from 'react-native';
import { resolveMediaUrl } from '../lib/mediaUpload';
import type {
  PresentationAudioOverlay,
  PresentationBackground,
  PresentationImageOverlay,
  PresentationTextOverlay,
  PresentationVideoOverlay,
} from '../lib/presentation';
import { nativeHtml } from '../lib/presentationHtml';
import {
  positionedElementStyle,
  SLIDE_OVERLAY_TEXT_LINE_HEIGHT_RATIO,
  templateTextStyle,
  templateVerticalJustify,
  type SlideDimensions,
} from '../lib/templateLayout';
import { colors } from '../lib/theme';
import { SlideHtmlText } from './SlideHtmlText';
import { SlideVideoPlayer } from './SlideVideoPlayer';
import { Text } from './AppText';
import { themed } from '@saicommons/drawer';

export interface SlideTemplateLayersProps {
  background?: PresentationBackground;
  images?: PresentationImageOverlay[];
  videos?: PresentationVideoOverlay[];
  audios?: PresentationAudioOverlay[];
  text?: PresentationTextOverlay[];
  slideDimensions: SlideDimensions;
  canvasDimensions: SlideDimensions;
  scale: number;
  playVideos?: boolean;
  hideAudioPlaceholders?: boolean;
  slideKey?: string | number;
}

const IMAGE_FILL_STYLE: ImageStyle = {
  position: 'absolute',
  top: 0,
  left: 0,
  right: 0,
  bottom: 0,
};

/**
 * Shared slide layer renderer used by both Template Preview and Live Presentation
 * so background media, images, videos, and text overlays match identically.
 */
export const SlideTemplateLayers = memo(function SlideTemplateLayers({
  background,
  images = [],
  videos = [],
  audios = [],
  text = [],
  slideDimensions,
  canvasDimensions,
  scale,
  playVideos = false,
  hideAudioPlaceholders = true,
  slideKey = 'slide',
}: SlideTemplateLayersProps) {

  const layers = [
    ...images.map((element) => ({ type: 'image' as const, element, zIndex: element.zIndex ?? 0 })),
    ...videos.map((element) => ({ type: 'video' as const, element, zIndex: element.zIndex ?? 0 })),
    ...audios.map((element) => ({ type: 'audio' as const, element, zIndex: element.zIndex ?? 0 })),
    ...text.map((element) => ({ type: 'text' as const, element, zIndex: element.zIndex ?? 0 })),
  ].sort((first, second) => first.zIndex - second.zIndex);

  return (
    <>
      {background?.type === 'image' && background.value ? (
        <Image
          source={{ uri: resolveMediaUrl(background.value) }}
          resizeMode="cover"
          pointerEvents="none"
          style={[IMAGE_FILL_STYLE, { opacity: background.opacity ?? 1 }]}
        />
      ) : playVideos && background?.type === 'video' && background.value ? (
        <SlideVideoPlayer
          key={`bg-video:${slideKey}:${background.value}`}
          url={background.value}
          isBackground
          opacity={background.opacity ?? 1}
          style={styles.fill}
          title="Background video"
        />
      ) : null}

      {layers.map((layer) => {
        if (layer.type === 'image') {
          const image = layer.element;
          if (!image.url) return null;
          const dims = {
            ...image,
            width: image.width ?? (image.height !== undefined ? slideDimensions.width : undefined),
            height: image.height ?? (image.width !== undefined ? slideDimensions.height : undefined),
          };
          const imageBox: ImageStyle = positionedElementStyle(
            dims,
            slideDimensions,
            canvasDimensions,
            null,
            null,
            image.position || 'top-right',
          );
          return (
            <Image
              key={image.id}
              source={{ uri: resolveMediaUrl(image.url) }}
              resizeMode="stretch"
              pointerEvents="none"
              style={[imageBox, { zIndex: layer.zIndex + 1 }]}
            />
          );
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
          if (playVideos && video.url) {
            return (
              <SlideVideoPlayer
                key={`slide-${slideKey}:video:${video.id}`}
                url={video.url}
                autoPlay={video.autoPlay ?? true}
                loop={video.loop ?? false}
                muted={video.muted ?? false}
                hideVideo={video.hideVideo ?? false}
                hideAudio={video.hideAudio ?? false}
                opacity={video.opacity ?? 1}
                style={[videoBox, { zIndex: layer.zIndex + 1 }]}
                title={`Slide video ${video.id}`}
              />
            );
          }
          return (
            <View
              key={video.id}
              style={[styles.mediaPlaceholder, styles.videoPlaceholder, videoBox, { zIndex: layer.zIndex + 1 }]}
            >
              <Text numberOfLines={1} allowFontScaling={false} style={styles.mediaBadgeText}>▶ Video</Text>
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
            <View
              key={audio.id}
              style={[styles.mediaPlaceholder, styles.audioPlaceholder, audioBox, { zIndex: layer.zIndex + 1 }]}
            >
              <Text numberOfLines={1} allowFontScaling={false} style={styles.mediaBadgeText}>♪ Audio</Text>
            </View>
          );
        }

        const textOverlay = layer.element;
        const textBox = positionedElementStyle(
          {
            ...textOverlay,
            width: textOverlay.width ?? textOverlay.maxWidth,
            height: textOverlay.verticalAlign && textOverlay.verticalAlign !== 'top' ? textOverlay.height : undefined,
          },
          slideDimensions,
          canvasDimensions,
          null,
          null,
          textOverlay.position || 'top-left',
        );
        const textStyle = templateTextStyle(
          textOverlay,
          { fontSize: 16, color: colors.white, fontWeight: '400' },
          scale,
        );
        return (
          <View
            key={textOverlay.id}
            style={[
              styles.overlayBox,
              textBox,
              {
                zIndex: layer.zIndex + 1,
                justifyContent: templateVerticalJustify(textOverlay.verticalAlign),
              },
            ]}
          >
            <SlideHtmlText
              html={nativeHtml(textOverlay.content || '')}
              contentWidth={Number(textBox.width) || canvasDimensions.width}
              color={textStyle.color}
              fontSize={textStyle.fontSize}
              fontWeight={textStyle.fontWeight}
              fontStyle={textStyle.fontStyle}
              textAlign={textStyle.textAlign}
              fontFamily={textStyle.fontFamily}
              lineHeight={Math.max(8, textStyle.fontSize * SLIDE_OVERLAY_TEXT_LINE_HEIGHT_RATIO)}
            />
          </View>
        );
      })}
    </>
  );
});

const styles = themed(StyleSheet.create({
  fill: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  overlayBox: {
    position: 'absolute',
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
}));
