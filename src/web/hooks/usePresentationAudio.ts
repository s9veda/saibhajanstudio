import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { Platform } from 'react-native';
import { resolveMediaUrl } from '../lib/mediaUpload';
import {
  clampSeekTime,
  extractAudioTrackLabel,
  pickPrimaryActiveAudioTrack,
  resolveSlideAudioTracks,
  type ResolveSlideAudioOptions,
} from '../lib/slideAudio';

export interface UsePresentationAudioOptions extends ResolveSlideAudioOptions {
  enabled: boolean;
}

export interface ActiveAudioPlaybackState {
  trackKey: string;
  label: string;
  isPlaying: boolean;
  isLoaded: boolean;
  currentTime: number;
  duration: number;
}

function readPlayerSnapshot(
  player: AudioPlayer | undefined,
  trackKey: string,
  url: string,
): ActiveAudioPlaybackState {
  const currentTime =
    player && typeof player.currentTime === 'number' && Number.isFinite(player.currentTime)
      ? Math.max(0, player.currentTime)
      : 0;
  const duration =
    player && typeof player.duration === 'number' && Number.isFinite(player.duration)
      ? Math.max(0, player.duration)
      : 0;
  return {
    trackKey,
    label: extractAudioTrackLabel(url),
    isPlaying: Boolean(player && player.playing && !player.paused),
    isLoaded: Boolean(player?.isLoaded),
    currentTime,
    duration,
  };
}

export function usePresentationAudio({
  enabled,
  slides,
  currentSlideIndex,
  backgroundAudio,
  totalDeckSlides,
  referenceSlideIndex,
  songCount,
}: UsePresentationAudioOptions) {
  const [isMuted, setIsMuted] = useState(false);
  const [activeTrack, setActiveTrack] = useState<ActiveAudioPlaybackState | null>(null);
  const playersRef = useRef<Map<string, { player: AudioPlayer; url: string }>>(new Map());
  const manuallyPausedKeysRef = useRef<Set<string>>(new Set());
  const audioModeConfiguredRef = useRef(false);

  const tracks = useMemo(
    () =>
      enabled
        ? resolveSlideAudioTracks({
            slides,
            currentSlideIndex,
            backgroundAudio,
            totalDeckSlides,
            referenceSlideIndex,
            songCount,
          })
        : [],
    [
      enabled,
      slides,
      currentSlideIndex,
      backgroundAudio,
      totalDeckSlides,
      referenceSlideIndex,
      songCount,
    ],
  );

  const primaryActiveTrack = useMemo(
    () => (enabled ? pickPrimaryActiveAudioTrack(tracks) : null),
    [enabled, tracks],
  );

  const releaseAllPlayers = useCallback(() => {
    for (const entry of playersRef.current.values()) {
      try {
        entry.player.pause();
        entry.player.remove();
      } catch {
        // Ignore teardown failures on unmounted platform players.
      }
    }
    playersRef.current.clear();
    manuallyPausedKeysRef.current.clear();
  }, []);

  useEffect(() => {
    if (!enabled || tracks.length === 0) {
      if (!enabled) releaseAllPlayers();
      return;
    }

    if (Platform.OS !== 'web' && !audioModeConfiguredRef.current) {
      audioModeConfiguredRef.current = true;
      void setAudioModeAsync({ playsInSilentMode: true }).catch(() => {});
    }

    const loadableTracks = tracks.filter((track) => track.shouldLoad);
    const loadableByKey = new Map(loadableTracks.map((track) => [track.key, track]));

    // Dispose players that are no longer needed for the current/adjacent slides or whose URL changed
    for (const [key, entry] of playersRef.current.entries()) {
      const nextTrack = loadableByKey.get(key);
      const nextResolvedUrl = nextTrack ? resolveMediaUrl(nextTrack.url) : '';
      if (!nextTrack || nextResolvedUrl !== entry.url) {
        try {
          entry.player.pause();
          entry.player.remove();
        } catch {
          // Ignore teardown errors
        }
        playersRef.current.delete(key);
        manuallyPausedKeysRef.current.delete(key);
      }
    }

    // Create/update only active & adjacent-slide players and apply range-based playback
    for (const track of loadableTracks) {
      if (!track.inRange) {
        manuallyPausedKeysRef.current.delete(track.key);
      }
      const resolvedUrl = resolveMediaUrl(track.url);
      if (!resolvedUrl) continue;
      let entry = playersRef.current.get(track.key);
      if (!entry) {
        try {
          const player = createAudioPlayer(resolvedUrl, { updateInterval: 250 });
          entry = { player, url: resolvedUrl };
          playersRef.current.set(track.key, entry);
        } catch {
          continue;
        }
      }

      const { player } = entry;
      try {
        player.loop = track.loop;
        player.volume = track.volume;
        player.muted = isMuted;

        if (track.shouldPlay && !isMuted && !manuallyPausedKeysRef.current.has(track.key)) {
          if (!player.playing) {
            player.play();
          }
        } else if (!track.inRange && player.playing) {
          player.pause();
          void player.seekTo(0).catch(() => {});
        } else if (isMuted && player.playing) {
          player.pause();
        }
      } catch {
        // Ignore transient browser autoplay rejections or disposed player state.
      }
    }
  }, [enabled, tracks, isMuted, releaseAllPlayers]);

  useEffect(() => {
    if (!enabled || !primaryActiveTrack) return;

    const syncFromPlayer = () => {
      const player = playersRef.current.get(primaryActiveTrack.key)?.player;
      setActiveTrack(readPlayerSnapshot(player, primaryActiveTrack.key, primaryActiveTrack.url));
    };

    syncFromPlayer();

    const player = playersRef.current.get(primaryActiveTrack.key)?.player;
    const subscription =
      player && typeof player.addListener === 'function'
        ? player.addListener('playbackStatusUpdate', syncFromPlayer)
        : null;
    const pollTimer = setInterval(syncFromPlayer, 300);

    return () => {
      clearInterval(pollTimer);
      try {
        subscription?.remove?.();
      } catch {
        // Ignore listener removal errors
      }
    };
  }, [enabled, primaryActiveTrack]);

  useEffect(() => () => releaseAllPlayers(), [releaseAllPlayers]);

  const ensurePlayerForTrack = useCallback(
    (track: { key: string; url: string; loop: boolean; volume: number }) => {
      let entry = playersRef.current.get(track.key);
      if (entry) return entry.player;
      const resolvedUrl = resolveMediaUrl(track.url);
      if (!resolvedUrl) return null;
      try {
        const player = createAudioPlayer(resolvedUrl, { updateInterval: 250 });
        player.loop = track.loop;
        player.volume = track.volume;
        player.muted = isMuted;
        entry = { player, url: resolvedUrl };
        playersRef.current.set(track.key, entry);
        return player;
      } catch {
        return null;
      }
    },
    [isMuted],
  );

  const playActiveTracks = useCallback(() => {
    if (!enabled) return;
    setIsMuted(false);
    for (const track of tracks) {
      if (!track.inRange) continue;
      manuallyPausedKeysRef.current.delete(track.key);
      const player = ensurePlayerForTrack(track);
      if (!player) continue;
      try {
        player.muted = false;
        player.volume = track.volume;
        player.loop = track.loop;
        if (!player.playing || player.paused) {
          player.play();
        }
      } catch {
        // Ignore playback errors
      }
    }
    if (primaryActiveTrack) {
      const primaryPlayer = playersRef.current.get(primaryActiveTrack.key)?.player;
      setActiveTrack(
        readPlayerSnapshot(primaryPlayer, primaryActiveTrack.key, primaryActiveTrack.url),
      );
    }
  }, [enabled, tracks, ensurePlayerForTrack, primaryActiveTrack]);

  const togglePlayPause = useCallback(() => {
    if (!enabled || !primaryActiveTrack) return;
    const player = ensurePlayerForTrack(primaryActiveTrack);
    if (!player) return;

    const currentlyPlaying = Boolean(player.playing && !player.paused);
    try {
      if (currentlyPlaying) {
        manuallyPausedKeysRef.current.add(primaryActiveTrack.key);
        player.pause();
        setActiveTrack((curr) => (curr ? { ...curr, isPlaying: false } : null));
      } else {
        manuallyPausedKeysRef.current.delete(primaryActiveTrack.key);
        if (isMuted) {
          setIsMuted(false);
        }
        player.muted = false;
        player.volume = primaryActiveTrack.volume;
        player.loop = primaryActiveTrack.loop;
        player.play();
        setActiveTrack((curr) =>
          curr
            ? { ...curr, isPlaying: true }
            : readPlayerSnapshot(player, primaryActiveTrack.key, primaryActiveTrack.url),
        );
      }
    } catch {
      // Ignore transient playback toggle failures
    }
  }, [enabled, primaryActiveTrack, ensurePlayerForTrack, isMuted]);

  const seekTo = useCallback(
    (seconds: number) => {
      if (!enabled || !primaryActiveTrack) return;
      const player = ensurePlayerForTrack(primaryActiveTrack);
      if (!player) return;
      const clamped = clampSeekTime(seconds, player.duration);
      try {
        void player.seekTo(clamped).catch(() => {});
        setActiveTrack((curr) =>
          curr
            ? { ...curr, currentTime: clamped }
            : {
                ...readPlayerSnapshot(player, primaryActiveTrack.key, primaryActiveTrack.url),
                currentTime: clamped,
              },
        );
      } catch {
        // Ignore seek failures while unbuffered
      }
    },
    [enabled, primaryActiveTrack, ensurePlayerForTrack],
  );

  const seekBy = useCallback(
    (deltaSeconds: number) => {
      if (!enabled || !primaryActiveTrack) return;
      const player = playersRef.current.get(primaryActiveTrack.key)?.player;
      const baseTime =
        player && typeof player.currentTime === 'number' && Number.isFinite(player.currentTime)
          ? player.currentTime
          : activeTrack?.currentTime ?? 0;
      seekTo(baseTime + deltaSeconds);
    },
    [enabled, primaryActiveTrack, activeTrack?.currentTime, seekTo],
  );

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const nextMuted = !prev;
      for (const track of tracks) {
        const entry = playersRef.current.get(track.key);
        if (!entry) continue;
        try {
          entry.player.muted = nextMuted;
          if (
            !nextMuted &&
            track.inRange &&
            !manuallyPausedKeysRef.current.has(track.key) &&
            !entry.player.playing
          ) {
            entry.player.play();
          } else if (nextMuted && entry.player.playing) {
            entry.player.pause();
          }
        } catch {
          // Ignore playback errors
        }
      }
      return nextMuted;
    });
  }, [tracks]);

  const activeAudioCount = tracks.filter((track) => track.inRange).length;
  const hasAudioTracks = tracks.length > 0;

  return {
    hasAudioTracks,
    activeAudioCount,
    // Never report a snapshot left over from a track that is no longer the active one.
    activeTrack:
      enabled && primaryActiveTrack && activeTrack?.trackKey === primaryActiveTrack.key ? activeTrack : null,
    isMuted,
    toggleMute,
    playActiveTracks,
    togglePlayPause,
    seekTo,
    seekBy,
  };
}
