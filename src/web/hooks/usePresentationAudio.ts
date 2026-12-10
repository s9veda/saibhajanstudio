import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { Platform } from 'react-native';
import { resolveSlideAudioTracks, type ResolveSlideAudioOptions } from '../lib/slideAudio';

export interface UsePresentationAudioOptions extends ResolveSlideAudioOptions {
  enabled: boolean;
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
  const playersRef = useRef<Map<string, { player: AudioPlayer; url: string }>>(new Map());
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

    const activeKeys = new Set(tracks.map((track) => track.key));

    // Dispose players removed from the template or whose URL changed
    for (const [key, entry] of playersRef.current.entries()) {
      const nextTrack = tracks.find((track) => track.key === key);
      if (!activeKeys.has(key) || !nextTrack || nextTrack.url !== entry.url) {
        try {
          entry.player.pause();
          entry.player.remove();
        } catch {
          // Ignore teardown errors
        }
        playersRef.current.delete(key);
      }
    }

    // Create/update active players and apply range-based playback without resetting ongoing tracks
    for (const track of tracks) {
      let entry = playersRef.current.get(track.key);
      if (!entry) {
        try {
          const player = createAudioPlayer(track.url);
          entry = { player, url: track.url };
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

        if (track.shouldPlay && !isMuted) {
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

  useEffect(() => () => releaseAllPlayers(), [releaseAllPlayers]);

  const playActiveTracks = useCallback(() => {
    if (!enabled) return;
    setIsMuted(false);
    for (const track of tracks) {
      if (!track.inRange) continue;
      const entry = playersRef.current.get(track.key);
      if (!entry) continue;
      try {
        entry.player.muted = false;
        entry.player.volume = track.volume;
        entry.player.loop = track.loop;
        if (!entry.player.playing) {
          entry.player.play();
        }
      } catch {
        // Ignore playback errors
      }
    }
  }, [enabled, tracks]);

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const nextMuted = !prev;
      for (const track of tracks) {
        const entry = playersRef.current.get(track.key);
        if (!entry) continue;
        try {
          entry.player.muted = nextMuted;
          if (!nextMuted && track.inRange && !entry.player.playing) {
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
    isMuted,
    toggleMute,
    playActiveTracks,
  };
}
