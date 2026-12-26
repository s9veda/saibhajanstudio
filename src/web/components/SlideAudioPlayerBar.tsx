import { createElement, useMemo, useRef, useState } from 'react';
import { Pause, Play, RotateCcw, RotateCw, Volume2, VolumeX } from 'lucide-react-native';
import {
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import type { ActiveAudioPlaybackState } from '../hooks/usePresentationAudio';
import { useTranslation } from '../i18n';
import { clampSeekTime, formatAudioTime } from '../lib/slideAudio';
import { colors } from '../lib/theme';
import { Text } from './AppText';
import { themed } from '@saicommons/drawer';
import { useLatestRef } from '../hooks/useLatestRef';

export interface SlideAudioPlayerBarProps {
  track: ActiveAudioPlaybackState;
  isMuted: boolean;
  onTogglePlayPause: () => void;
  onSeekTo: (seconds: number) => void;
  onSeekBy: (deltaSeconds: number) => void;
  onToggleMute: () => void;
  onInteraction?: () => void;
  variant?: 'light' | 'dark' | 'floating';
  compact?: boolean;
}

/**
 * Compact audio playback bar with play/pause, ±10s skip, mute, and a scrub slider
 * synced to the active slide track in `usePresentationAudio`.
 */
export function SlideAudioPlayerBar({
  track,
  isMuted,
  onTogglePlayPause,
  onSeekTo,
  onSeekBy,
  onToggleMute,
  onInteraction,
  variant = 'light',
  compact = false,
}: SlideAudioPlayerBarProps) {
  const { t } = useTranslation();
  const [scrubValue, setScrubValue] = useState<number | null>(null);
  const [trackWidth, setTrackWidth] = useState(0);

  const isLight = variant === 'light';
  const iconColor = isLight ? colors.ink : colors.white;
  const mutedTextColor = isLight ? colors.muted : '#D1D5DB';

  const duration = Number.isFinite(track.duration) && track.duration > 0 ? track.duration : 0;
  const currentTime =
    Number.isFinite(track.currentTime) && track.currentTime >= 0 ? track.currentTime : 0;
  const canSeek = duration > 0;
  const displayTime = scrubValue !== null ? clampSeekTime(scrubValue, duration) : currentTime;
  const sliderMax = duration > 0 ? duration : 1;
  const progressRatio = duration > 0 ? Math.min(1, Math.max(0, displayTime / duration)) : 0;

  const scrubberStateRef = useLatestRef({
    canSeek,
    duration,
    trackWidth,
    onSeekTo,
    onInteraction,
  });
  const touchStartXRef = useRef(0);

  const nativeScrubResponder = useMemo(
    () =>
      // Gesture callbacks read refs only while a gesture is running, never during render.
      // eslint-disable-next-line react-hooks/refs
      PanResponder.create({
        onStartShouldSetPanResponder: () => scrubberStateRef.current.canSeek,
        onStartShouldSetPanResponderCapture: () => scrubberStateRef.current.canSeek,
        onMoveShouldSetPanResponder: () => scrubberStateRef.current.canSeek,
        onMoveShouldSetPanResponderCapture: () => scrubberStateRef.current.canSeek,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (event) => {
          const state = scrubberStateRef.current;
          if (!state.canSeek || state.trackWidth <= 0) return;
          state.onInteraction?.();
          const locX = Math.min(state.trackWidth, Math.max(0, event.nativeEvent.locationX ?? 0));
          touchStartXRef.current = locX;
          setScrubValue((locX / state.trackWidth) * state.duration);
        },
        onPanResponderMove: (_event, gesture) => {
          const state = scrubberStateRef.current;
          if (!state.canSeek || state.trackWidth <= 0) return;
          const nextX = Math.min(state.trackWidth, Math.max(0, touchStartXRef.current + gesture.dx));
          setScrubValue((nextX / state.trackWidth) * state.duration);
        },
        onPanResponderRelease: (_event, gesture) => {
          const state = scrubberStateRef.current;
          if (!state.canSeek || state.trackWidth <= 0) {
            setScrubValue(null);
            return;
          }
          const finalX = Math.min(state.trackWidth, Math.max(0, touchStartXRef.current + gesture.dx));
          const targetSeconds = clampSeekTime((finalX / state.trackWidth) * state.duration, state.duration);
          setScrubValue(null);
          state.onSeekTo(targetSeconds);
        },
        onPanResponderTerminate: () => {
          setScrubValue(null);
        },
      }),
    [scrubberStateRef],
  );

  const containerVariantStyle =
    variant === 'floating'
      ? styles.containerFloating
      : variant === 'dark'
        ? styles.containerDark
        : styles.containerLight;

  const buttonVariantStyle =
    variant === 'floating'
      ? styles.iconBtnFloating
      : variant === 'dark'
        ? styles.iconBtnDark
        : styles.iconBtnLight;

  return (
    <View
      style={[styles.container, containerVariantStyle, compact && styles.containerCompact]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={track.isPlaying ? t('templates.pauseAudio') : t('templates.playAudio')}
        onPress={() => {
          onInteraction?.();
          onTogglePlayPause();
        }}
        style={[styles.playButton, buttonVariantStyle]}
      >
        {track.isPlaying ? (
          <Pause color={iconColor} size={15} strokeWidth={2.2} />
        ) : (
          <Play color={iconColor} size={15} strokeWidth={2.2} />
        )}
      </Pressable>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('templates.rewindAudio10s')}
        disabled={!canSeek}
        onPress={() => {
          onInteraction?.();
          onSeekBy(-10);
        }}
        style={[styles.skipButton, buttonVariantStyle, !canSeek && styles.disabled]}
      >
        <RotateCcw color={iconColor} size={12} strokeWidth={2.1} />
        <Text style={[styles.skipText, { color: iconColor }]}>10</Text>
      </Pressable>

      <Text style={[styles.timeText, { color: mutedTextColor }]}>
        {formatAudioTime(displayTime)}
      </Text>

      <View style={styles.sliderWrap}>
        {Platform.OS === 'web' ? (
          createElement('input', {
            type: 'range',
            min: 0,
            max: sliderMax,
            step: 0.1,
            value: displayTime,
            disabled: !canSeek,
            'aria-label': t('templates.seekAudio'),
            onPointerDown: (e: { stopPropagation?: () => void }) => {
              e.stopPropagation?.();
              onInteraction?.();
            },
            onMouseDown: (e: { stopPropagation?: () => void }) => {
              e.stopPropagation?.();
              onInteraction?.();
            },
            onTouchStart: (e: { stopPropagation?: () => void }) => {
              e.stopPropagation?.();
              onInteraction?.();
            },
            onClick: (e: { stopPropagation?: () => void }) => e.stopPropagation?.(),
            onChange: (e: { target?: { value?: string } }) => {
              const next = Number(e.target?.value);
              if (Number.isFinite(next)) {
                onInteraction?.();
                setScrubValue(next);
                onSeekTo(next);
              }
            },
            onPointerUp: () => setScrubValue(null),
            onMouseUp: () => setScrubValue(null),
            onTouchEnd: () => setScrubValue(null),
            onBlur: () => setScrubValue(null),
            style: {
              width: '100%',
              margin: 0,
              cursor: canSeek ? 'pointer' : 'default',
              accentColor: isLight ? '#2563EB' : '#60A5FA',
            },
          })
        ) : (
          <View
            accessibilityLabel={t('templates.seekAudio')}
            onLayout={(event) => {
              const width = event.nativeEvent.layout.width;
              if (width > 0) setTrackWidth(width);
            }}
            style={styles.nativeSliderHit}
            {...nativeScrubResponder.panHandlers}
          >
            <View style={[styles.nativeTrack, isLight ? styles.nativeTrackLight : styles.nativeTrackDark]}>
              <View
                style={[
                  styles.nativeFill,
                  isLight ? styles.nativeFillLight : styles.nativeFillDark,
                  { width: `${Math.round(progressRatio * 1000) / 10}%` },
                ]}
              />
            </View>
            {canSeek ? (
              <View
                pointerEvents="none"
                style={[
                  styles.nativeThumb,
                  isLight ? styles.nativeThumbLight : styles.nativeThumbDark,
                  { left: `${Math.round(progressRatio * 1000) / 10}%` },
                ]}
              />
            ) : null}
          </View>
        )}
      </View>

      <Text style={[styles.timeText, { color: mutedTextColor }]}>
        {canSeek ? formatAudioTime(duration) : '--:--'}
      </Text>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('templates.forwardAudio10s')}
        disabled={!canSeek}
        onPress={() => {
          onInteraction?.();
          onSeekBy(10);
        }}
        style={[styles.skipButton, buttonVariantStyle, !canSeek && styles.disabled]}
      >
        <RotateCw color={iconColor} size={12} strokeWidth={2.1} />
        <Text style={[styles.skipText, { color: iconColor }]}>10</Text>
      </Pressable>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={isMuted ? t('templates.unmuteAudio') : t('templates.muteAudio')}
        onPress={() => {
          onInteraction?.();
          onToggleMute();
        }}
        style={[styles.playButton, buttonVariantStyle]}
      >
        {isMuted ? (
          <VolumeX color="#EF4444" size={15} strokeWidth={2.1} />
        ) : (
          <Volume2 color={iconColor} size={15} strokeWidth={2.1} />
        )}
      </Pressable>
    </View>
  );
}

const styles = themed(StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
  },
  containerCompact: {
    paddingHorizontal: 8,
    gap: 6,
  },
  containerLight: {
    backgroundColor: '#F8FAFC',
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
    borderRadius: 0,
  },
  containerDark: {
    backgroundColor: '#1F2937',
    borderWidth: 1,
    borderColor: '#374151',
    borderRadius: 8,
  },
  containerFloating: {
    backgroundColor: 'rgba(16, 29, 23, 0.84)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.18)',
    borderRadius: 10,
  },
  playButton: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  skipButton: {
    height: 28,
    paddingHorizontal: 7,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    flexShrink: 0,
  },
  iconBtnLight: {
    backgroundColor: '#E2E8F0',
  },
  iconBtnDark: {
    backgroundColor: '#374151',
  },
  iconBtnFloating: {
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
  skipText: {
    fontSize: 10,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  timeText: {
    fontSize: 11,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    minWidth: 34,
    textAlign: 'center',
    flexShrink: 0,
  },
  sliderWrap: {
    flex: 1,
    minWidth: 80,
    justifyContent: 'center',
  },
  nativeSliderHit: {
    height: 28,
    justifyContent: 'center',
    position: 'relative',
  },
  nativeTrack: {
    height: 4,
    borderRadius: 2,
    overflow: 'hidden',
    width: '100%',
  },
  nativeTrackLight: {
    backgroundColor: '#CBD5E1',
  },
  nativeTrackDark: {
    backgroundColor: 'rgba(255, 255, 255, 0.25)',
  },
  nativeFill: {
    height: '100%',
    borderRadius: 2,
  },
  nativeFillLight: {
    backgroundColor: '#2563EB',
  },
  nativeFillDark: {
    backgroundColor: '#60A5FA',
  },
  nativeThumb: {
    position: 'absolute',
    width: 14,
    height: 14,
    borderRadius: 7,
    marginLeft: -7,
    top: 7,
  },
  nativeThumbLight: {
    backgroundColor: '#2563EB',
  },
  nativeThumbDark: {
    backgroundColor: '#93C5FD',
  },
  disabled: {
    opacity: 0.38,
  },
}));
