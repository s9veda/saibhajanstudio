import { createElement, useEffect, useRef } from 'react';
import { createAudioPlayer, setAudioModeAsync } from 'expo-audio';
import { Play } from 'lucide-react-native';
import {
  Image,
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { resolveMediaUrl } from '../lib/mediaUpload';
import { buildYouTubeEmbedUrl, getYouTubeThumbnailUrl } from '../lib/slideVideo';
import { colors } from '../lib/theme';
import { Text } from './AppText';
import { fg, themed } from '@saicommons/drawer';

export interface SlideVideoPlayerProps {
  url: string;
  autoPlay?: boolean;
  loop?: boolean;
  muted?: boolean;
  hideVideo?: boolean;
  hideAudio?: boolean;
  isBackground?: boolean;
  opacity?: number;
  style?: StyleProp<ViewStyle>;
  title?: string;
}

/**
 * Renders slide-embedded or background videos (YouTube embeds and direct media files).
 * Autoplays inline on Web and falls back to inline audio or tappable cards on native mobile.
 */
export function SlideVideoPlayer({
  url,
  autoPlay = true,
  loop = false,
  muted = false,
  hideVideo = false,
  hideAudio = false,
  isBackground = false,
  opacity = 1,
  style,
  title = 'Slide video',
}: SlideVideoPlayerProps) {
  const resolvedUrl = resolveMediaUrl(url);
  const thumbnailUrl = getYouTubeThumbnailUrl(resolvedUrl);
  const isYouTube = thumbnailUrl !== null;

  const effectiveAutoPlay = isBackground ? true : autoPlay;
  const effectiveLoop = isBackground ? true : loop;
  const effectiveMuted = isBackground ? true : muted;

  const mediaRef = useRef<HTMLVideoElement | HTMLAudioElement | null>(null);

  // Ensure direct HTML5 video/audio elements honor autoPlay/muted/loop on slide mount.
  useEffect(() => {
    if (Platform.OS !== 'web' || isYouTube || !resolvedUrl) return;
    const el = mediaRef.current;
    if (!el) return;

    el.loop = effectiveLoop;
    el.muted = effectiveMuted;

    if (effectiveAutoPlay) {
      const attemptPlay = el.play?.();
      if (attemptPlay && typeof attemptPlay.catch === 'function') {
        attemptPlay.catch(() => {
          // If browser blocks unmuted autoplay, fall back to muted autoplay.
          if (!el.muted) {
            el.muted = true;
            void el.play?.().catch(() => {});
          }
        });
      }
    } else if (!el.paused) {
      el.pause?.();
    }
  }, [resolvedUrl, isYouTube, effectiveAutoPlay, effectiveLoop, effectiveMuted]);

  // On native mobile, play audio-only / hidden-video direct media files inline with expo-audio.
  useEffect(() => {
    if (Platform.OS === 'web' || isYouTube || !resolvedUrl) return;
    if (!hideVideo && !hideAudio) return;

    let released = false;
    void setAudioModeAsync({ playsInSilentMode: true }).catch(() => {});
    const player = createAudioPlayer(resolvedUrl);
    try {
      player.loop = effectiveLoop;
      player.muted = effectiveMuted;
      if (effectiveAutoPlay) {
        player.play();
      }
    } catch {
      // Ignore playback startup failures on native platforms.
    }

    return () => {
      if (released) return;
      released = true;
      try {
        player.pause();
        player.remove();
      } catch {
        // Ignore teardown failures.
      }
    };
  }, [resolvedUrl, isYouTube, hideVideo, hideAudio, effectiveAutoPlay, effectiveLoop, effectiveMuted]);

  if (!resolvedUrl) return null;

  if (Platform.OS === 'web') {
    const isHiddenAudioOnly = hideAudio || (isBackground && hideVideo);

    if (isYouTube) {
      const isHiddenYouTube = hideAudio || hideVideo;
      const embedUrl = buildYouTubeEmbedUrl(resolvedUrl, {
        autoPlay: effectiveAutoPlay,
        loop: effectiveLoop,
        muted: effectiveMuted,
        controls: !isBackground && !isHiddenYouTube,
      });

      return (
        <View
          pointerEvents={isBackground || isHiddenYouTube ? 'none' : 'auto'}
          style={[
            isHiddenYouTube ? styles.hiddenAudioBox : styles.container,
            !isHiddenYouTube && style,
            !isHiddenYouTube && { opacity },
          ]}
        >
          {createElement('iframe', {
            src: embedUrl,
            title,
            allow: 'autoplay; encrypted-media; picture-in-picture; fullscreen',
            allowFullScreen: true,
            style: {
              width: '100%',
              height: '100%',
              border: 'none',
              display: 'block',
              pointerEvents: isBackground || isHiddenYouTube ? 'none' : 'auto',
            },
          })}
        </View>
      );
    }

    if (hideVideo && !isBackground && !hideAudio) {
      return (
        <View style={[styles.container, styles.audioBarWrap, style, { opacity }]}>
          {createElement('audio', {
            ref: (node: HTMLAudioElement | null) => {
              mediaRef.current = node;
            },
            src: resolvedUrl,
            autoPlay: effectiveAutoPlay,
            loop: effectiveLoop,
            muted: effectiveMuted,
            controls: true,
            onClick: (event: { stopPropagation?: () => void }) => event.stopPropagation?.(),
            style: {
              width: '100%',
              maxWidth: '100%',
            },
          })}
        </View>
      );
    }

    return (
      <View
        pointerEvents={isBackground || isHiddenAudioOnly ? 'none' : 'auto'}
        style={[
          isHiddenAudioOnly ? styles.hiddenAudioBox : styles.container,
          !isHiddenAudioOnly && style,
          !isHiddenAudioOnly && { opacity },
        ]}
      >
        {createElement('video', {
          ref: (node: HTMLVideoElement | null) => {
            mediaRef.current = node;
          },
          src: resolvedUrl,
          autoPlay: effectiveAutoPlay,
          loop: effectiveLoop,
          muted: effectiveMuted,
          playsInline: true,
          controls: !isBackground && !isHiddenAudioOnly,
          onClick: (event: { stopPropagation?: () => void }) => {
            if (!isBackground && !isHiddenAudioOnly) {
              event.stopPropagation?.();
            }
          },
          style: {
            width: '100%',
            height: '100%',
            objectFit: isBackground ? 'cover' : 'contain',
            display: 'block',
            backgroundColor: isBackground ? 'transparent' : '#000000',
          },
        })}
      </View>
    );
  }

  // Native iOS / Android fallback
  if (isBackground || hideVideo || hideAudio) {
    return null;
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={() => void Linking.openURL(resolvedUrl).catch(() => {})}
      style={({ pressed }) => [styles.nativeCard, style, { opacity: pressed ? opacity * 0.85 : opacity }]}
    >
      {thumbnailUrl ? (
        <Image
          source={{ uri: thumbnailUrl }}
          resizeMode="cover"
          style={styles.nativeThumb}
        />
      ) : null}
      <View style={styles.nativePlayBadge}>
        <Play color={fg(colors.white)} fill={colors.white} size={20} strokeWidth={1.8} />
        <Text style={styles.nativePlayLabel}>Video</Text>
      </View>
    </Pressable>
  );
}

const styles = themed(StyleSheet.create({
  container: {
    overflow: 'hidden',
    backgroundColor: 'transparent',
  },
  hiddenAudioBox: {
    position: 'absolute',
    width: 1,
    height: 1,
    opacity: 0.01,
    overflow: 'hidden',
    top: 0,
    left: 0,
    zIndex: 0,
  },
  audioBarWrap: {
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 6,
  },
  nativeCard: {
    overflow: 'hidden',
    backgroundColor: '#0B1318',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 6,
  },
  nativeThumb: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  nativePlayBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  nativePlayLabel: {
    color: colors.white,
    fontSize: 13,
    fontWeight: '700',
  },
}));
