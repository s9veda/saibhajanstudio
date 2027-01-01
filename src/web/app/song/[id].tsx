import { useCallback, useEffect, useMemo, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { useAudioPlayer, useAudioPlayerStatus, setAudioModeAsync } from 'expo-audio';
import { StatusBar } from 'expo-status-bar';
import RenderHtml from '@native-html/render';
import { ArrowLeft, ArrowRight, AudioLines, Check, Flag, Heart, Headphones, Pause, Pencil, Play } from 'lucide-react-native';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLiveSession } from '../../contexts/LiveSessionContext';
import { useAuth } from '../../contexts/AuthContext';
import { useFavoriteSongs, useSongs } from '../../contexts/SongsContext';
import { SongEditorModal } from '../../components/SongEditorModal';
import { useTranslation } from '../../i18n';
import { keepProgressVisible } from '../../lib/progress';
import { navigateBackOrReplace } from '../../lib/navigation';
import { closePreview } from '../../lib/openPreview';
import { reportContent } from '../../lib/report';
import { SHARE_BASE_URL } from '../../lib/shareSong';
import { fetchSong, getCachedSongSync, updateSong, type Song, type SongInput } from '../../lib/songs';
import { formatReferencePitch } from '../../lib/pitch';
import { countAccessiblePitchesBySong } from '../../lib/pitchFilters';
import {
  fetchSingers,
  fetchSingerSongPitches,
  getCachedSingerSongPitchesSync,
  getCachedSingersSync,
  type Singer,
  type SingerSongPitch,
} from '../../lib/singers';
import { buildSlideLyricsHtml, nativeHtml, SLIDE_HTML_TAGS_STYLES } from '../../lib/presentationHtml';
import { colors } from '../../lib/theme';
import { useWebEscape } from '../../lib/webKeyboard';
import { Text } from '../../components/AppText';
import { fg, themed } from '@saicommons/drawer';
import { useLatestRef } from '../../hooks/useLatestRef';

function formatTime(seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = Math.floor(seconds % 60).toString().padStart(2, '0');
  return `${minutes}:${remainingSeconds}`;
}

export default function SongDetailScreen() {
  const { id, newTab } = useLocalSearchParams<{ id: string; newTab?: string }>();
  const { width: windowWidth } = useWindowDimensions();
  const { savedSongIds, toggleSavedSong } = useFavoriteSongs();
  const { user } = useAuth();
  const { refreshSongs } = useSongs();
  const { t } = useTranslation();
  const tRef = useLatestRef(t);
  const canEdit = user?.role === 'editor' || user?.role === 'admin';
  const [isEditing, setIsEditing] = useState(false);
  const [song, setSong] = useState<Song | null>(() => (id ? getCachedSongSync(id) : null));
  const songRef = useLatestRef<Song | null>(song);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [isFavoritePending, setIsFavoritePending] = useState(false);
  const { items: liveItems, isLoading: isLiveLoading, addSong, removeSong } = useLiveSession();
  const [isLivePending, setIsLivePending] = useState(false);
  const isInLive = liveItems.some((item) => item.songId === id);
  const player = useAudioPlayer(null, { updateInterval: 500 });
  const playback = useAudioPlayerStatus(player);
  const [audioError, setAudioError] = useState<string | null>(null);
  const isSaved = song ? savedSongIds.includes(song.id) : false;
  const [pitches, setPitches] = useState<SingerSongPitch[]>(() => (user?.id ? (getCachedSingerSongPitchesSync() ?? []) : []));
  const [singers, setSingers] = useState<Singer[]>(() => (user?.id ? (getCachedSingersSync() ?? []) : []));
  const [hasLoadedPitches, setHasLoadedPitches] = useState<boolean>(() => Boolean(user?.id && getCachedSingerSongPitchesSync()));

  // Reset during render when the account or bhajan changes, so stale data is never painted.
  const [pitchAccountId, setPitchAccountId] = useState(user?.id);
  if (pitchAccountId !== user?.id) {
    setPitchAccountId(user?.id);
    if (user?.id) {
      setHasLoadedPitches(Boolean(getCachedSingerSongPitchesSync()));
    } else {
      setPitches([]);
      setSingers([]);
      setHasLoadedPitches(false);
    }
  }
  const [shownId, setShownId] = useState(id);
  if (shownId !== id) {
    setShownId(id);
    const cached = id ? getCachedSongSync(id) : null;
    if (cached) setSong(cached);
  }

  useEffect(() => {
    if (!user?.id) return;
    let isActive = true;
    void Promise.all([
      fetchSingerSongPitches().catch(() => null),
      fetchSingers().catch(() => null),
    ]).then(([loadedPitches, loadedSingers]) => {
      if (!isActive) return;
      if (loadedPitches) {
        setPitches(loadedPitches);
        setHasLoadedPitches(true);
      }
      if (loadedSingers) setSingers(loadedSingers);
    });
    return () => {
      isActive = false;
    };
  }, [user?.id]);

  const songPitchCount = useMemo(
    () => (song ? countAccessiblePitchesBySong(pitches, singers, user).get(song.id) || 0 : 0),
    [pitches, singers, user, song],
  );

  const goBackToSongs = useCallback(() => {
    closePreview(newTab, () => navigateBackOrReplace('/'));
  }, [newTab]);

  useWebEscape(goBackToSongs, !isEditing);

  async function toggleFavorite() {
    if (!song) return;
    setIsFavoritePending(true);
    try {
      await toggleSavedSong(song.id);
    } catch (cause) {
      setDetailError(cause instanceof Error ? cause.message : t('songs.unableToUpdateFavorite'));
    } finally {
      setIsFavoritePending(false);
    }
  }

  async function saveSong(input: SongInput) {
    if (!song) return;
    const updated = await updateSong(song.id, input);
    setIsEditing(false);
    setSong(updated);
    void refreshSongs();
  }

  async function toggleLive() {
    if (!song) return;
    setIsLivePending(true);
    try {
      await keepProgressVisible(isInLive ? removeSong(song.id) : addSong(song));
    } catch (cause) {
      setDetailError(cause instanceof Error ? cause.message : t('errors.updateLiveFailed'));
    } finally {
      setIsLivePending(false);
    }
  }

  useEffect(() => {
    let isActive = true;
    const cachedSnapshot = id ? getCachedSongSync(id) : null;
    void fetchSong(id)
      .then((loadedSong) => {
        if (isActive) {
          setSong(loadedSong);
          setDetailError(null);
        }
      })
      .catch((cause: unknown) => {
        if (isActive && !songRef.current && !cachedSnapshot) {
          setDetailError(cause instanceof Error ? cause.message : tRef.current('songs.unableToOpenBody'));
        }
      });
    return () => {
      isActive = false;
    };
  }, [id, songRef, tRef]);

  useEffect(() => {
    player.replace(song?.audioLink?.trim() || null);
    return () => {
      player.pause();
      player.clearLockScreenControls();
    };
  }, [player, song?.audioLink]);

  async function togglePlayback() {
    if (!song?.audioLink) return;
    setAudioError(null);
    if (playback.playing) {
      player.pause();
      return;
    }
    try {
      await setAudioModeAsync({
        playsInSilentMode: true,
        shouldPlayInBackground: true,
        interruptionMode: 'doNotMix',
      });
      player.setActiveForLockScreen(true, { title: song.name, artist: t('app.title') });
      player.play();
    } catch {
      setAudioError(t('songs.audioStartError'));
    }
  }

  if (song?.id !== id) {
    return (
      <SafeAreaView edges={['bottom']} style={styles.loadingScreen}>
        {detailError ? null : <ActivityIndicator color={fg(colors.forest)} />}
        <Text style={styles.notFoundTitle}>{detailError ? t('songs.unableToOpenTitle') : t('songs.openingSongbook')}</Text>
        {detailError ? <Text style={styles.loadingText}>{detailError}</Text> : null}
        <Pressable accessibilityRole="button" onPress={goBackToSongs} style={styles.backTextButton}>
          <Text style={styles.backText}>{detailError ? t('songs.returnToSongbook') : t('common.goBack')}</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  if (!song) return null;

  const metadata = [song.deity, song.language, song.raga, song.tempo].filter(Boolean);

  return (
    <SafeAreaView edges={['bottom']} style={styles.screen}>
      <StatusBar style="dark" />
      <View style={styles.topBar}>
        <Pressable accessibilityRole="button" accessibilityLabel={t('common.goBack')} onPress={goBackToSongs} style={styles.iconButton}>
          <ArrowLeft color={fg(colors.ink)} size={21} strokeWidth={1.8} />
        </Pressable>
        <View style={styles.topActions}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('report.action')}
            onPress={() => reportContent(t, { kind: 'bhajan', name: song.name, id: song.id, url: `${SHARE_BASE_URL}/song/${song.id}` }, user?.email)}
            style={styles.iconButton}
          >
            <Flag color={fg(colors.ink)} size={17} strokeWidth={1.8} />
          </Pressable>
          {canEdit ? (
            <Pressable accessibilityRole="button" accessibilityLabel={t('songs.editSong')} onPress={() => setIsEditing(true)} style={styles.iconButton}>
              <Pencil color={fg(colors.ink)} size={18} strokeWidth={1.8} />
            </Pressable>
          ) : null}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={isSaved ? t('songs.removeFromFavorites') : t('songs.favoriteSong')}
            accessibilityState={{ disabled: isFavoritePending }}
            disabled={isFavoritePending}
            onPress={() => void toggleFavorite()}
            style={styles.iconButton}
          >
            {isFavoritePending
              ? <ActivityIndicator color={fg(colors.rose)} size="small" />
              : <Heart color={fg(isSaved ? colors.rose : colors.ink)} fill={isSaved ? colors.rose : 'transparent'} size={20} strokeWidth={1.8} />}
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={isInLive ? t('songs.removeFromLive') : t('songs.addToLive')}
            accessibilityState={{ selected: isInLive, disabled: isLivePending || isLiveLoading }}
            disabled={isLivePending || isLiveLoading}
            onPress={() => void toggleLive()}
            style={[styles.liveButton, isInLive && styles.liveButtonSelected]}
          >
            {isLivePending
              ? <ActivityIndicator color={fg(isInLive ? colors.white : colors.forest)} size="small" />
              : isInLive ? <Check color={fg(colors.white)} size={17} strokeWidth={2.2} /> : <ArrowRight color={fg(colors.forest)} size={18} strokeWidth={1.9} />}
            <Text style={[styles.liveLabel, isInLive && styles.liveLabelSelected]}>{t('common.live')}</Text>
          </Pressable>
        </View>
      </View>

      <ScrollView
        style={styles.detailScroll}
        contentContainerStyle={styles.detailContent}
        showsVerticalScrollIndicator
        nestedScrollEnabled
      >
        <View style={styles.songIntro}>
          {song.language ? <Text style={styles.songEyebrow}>{song.language.toLocaleUpperCase()}</Text> : null}
          <Text style={styles.songTitle}>{song.name}</Text>
          {song.deity ? <Text style={styles.deityName}>{t('songs.songForDeity', { deity: song.deity })}</Text> : null}
          {metadata.length > 0 ? (
            <View style={styles.metadataRow}>
              {metadata.map((value, index) => (
                <Text key={`${value}-${index}`} style={styles.metadataText}>{value}</Text>
              ))}
            </View>
          ) : null}
          {song.refGents || song.refLadies ? (
            <Text style={styles.pitchLine}>
              {song.refGents ? (
                <>
                  <Text style={styles.gentsLabel}>{t('common.gents')}: </Text>
                  {formatReferencePitch(song.refGents)}
                </>
              ) : null}
              {song.refGents && song.refLadies ? ' • ' : null}
              {song.refLadies ? (
                <>
                  <Text style={styles.ladiesLabel}>{t('common.ladies')}: </Text>
                  {formatReferencePitch(song.refLadies)}
                </>
              ) : null}
            </Text>
          ) : null}
          {user ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('songs.viewPitchesNamed', { name: song.name })}
              onPress={() => router.push({ pathname: '/(tabs)/pitches', params: { songId: song.id } })}
              style={({ pressed }) => [
                styles.pitchesButton,
                hasLoadedPitches && songPitchCount === 0 && styles.pitchesButtonEmpty,
                pressed && styles.playButtonPressed,
              ]}
            >
              <AudioLines
                color={fg(hasLoadedPitches && songPitchCount === 0 ? colors.error : colors.forestDeep)}
                size={15}
                strokeWidth={2}
              />
              <Text style={[styles.pitchesButtonText, hasLoadedPitches && songPitchCount === 0 && styles.pitchesButtonEmptyText]}>
                {songPitchCount > 0 ? t('songs.pitchesCount', { count: songPitchCount }) : t('tabs.pitches')}
              </Text>
            </Pressable>
          ) : null}
        </View>

        {song.audioLink ? (
          <View style={styles.playerCard}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={playback.playing ? t('songs.pauseBhajan') : t('songs.playBhajan')}
              onPress={() => void togglePlayback()}
              style={({ pressed }) => [styles.playButton, pressed && styles.playButtonPressed]}
            >
              {playback.isBuffering ? (
                <ActivityIndicator color={fg(colors.white)} />
              ) : playback.playing ? (
                <Pause color={fg(colors.white)} fill={colors.white} size={20} />
              ) : (
                <Play color={fg(colors.white)} fill={colors.white} size={20} />
              )}
            </Pressable>
            <View style={styles.playerInfo}>
              <Text style={styles.playerTitle}>{playback.playing ? t('songs.nowPlaying') : t('songs.listenToBhajan')}</Text>
              <View style={styles.trackMeta}>
                <Headphones color={fg(colors.muted)} size={13} />
                <Text style={styles.trackTime}>{formatTime(playback.currentTime)} / {formatTime(playback.duration)}</Text>
              </View>
              <View style={styles.progressTrack}>
                <View style={[styles.progressFill, { width: `${playback.duration ? Math.min(100, (playback.currentTime / playback.duration) * 100) : 0}%` }]} />
              </View>
              {audioError || playback.error ? <Text style={styles.audioError}>{audioError || playback.error}</Text> : null}
            </View>
          </View>
        ) : null}

        <View style={styles.lyricsHeader}>
          <Text style={styles.lyricsLabel}>{t('songs.lyricsSection')}</Text>
          <View style={styles.lyricsRule} />
        </View>
        {song.lyrics?.trim() ? (
          <View style={styles.lyricsCard}>
            <RenderHtml
              contentWidth={Math.max(200, windowWidth - 88)}
              defaultTextProps={{ selectable: true }}
              baseStyle={styles.lyricsText}
              source={{ html: buildSlideLyricsHtml({ title: song.name, lyrics: song.lyrics, fallbackText: '' }) }}
              tagsStyles={SLIDE_HTML_TAGS_STYLES}
            />
          </View>
        ) : (
          <Text style={styles.noLyrics}>{t('songs.noLyricsYet')}</Text>
        )}
        {song.meaning?.trim() ? (
          <View style={styles.meaningBlock}>
            <Text style={styles.lyricsLabel}>{t('songs.meaningSection')}</Text>
            <View style={styles.meaningBody}>
              <RenderHtml
                contentWidth={Math.max(200, windowWidth - 48)}
                defaultTextProps={{ selectable: true }}
                baseStyle={styles.meaningText}
                source={{ html: nativeHtml(song.meaning.trim()) }}
                tagsStyles={SLIDE_HTML_TAGS_STYLES}
              />
            </View>
          </View>
        ) : null}
      </ScrollView>
      {canEdit && isEditing ? (
        <SongEditorModal visible song={song} onClose={() => setIsEditing(false)} onSubmit={saveSong} />
      ) : null}
    </SafeAreaView>
  );
}

const styles = themed(StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  detailScroll: { flex: 1 },
  loadingScreen: { flex: 1, backgroundColor: colors.paper, alignItems: 'center', justifyContent: 'center' },
  loadingText: { color: colors.muted, marginTop: 12, fontSize: 13 },
  notFoundTitle: { color: colors.ink, fontSize: 23 },
  backTextButton: { marginTop: 16, padding: 10 },
  backText: { color: colors.forest, fontSize: 14, fontWeight: '600' },
  topBar: { height: 54, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  iconButton: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  liveButton: { minWidth: 46, height: 40, marginLeft: 2, alignItems: 'center', justifyContent: 'center', borderRadius: 8 },
  liveButtonSelected: { backgroundColor: colors.forest },
  liveLabel: { color: colors.forest, fontSize: 9, fontWeight: '700' },
  liveLabelSelected: { color: colors.white },
  topActions: { flexDirection: 'row', alignItems: 'center' },
  detailContent: { paddingHorizontal: 24, paddingBottom: 42 },
  songIntro: { alignItems: 'center', paddingTop: 16, paddingBottom: 27 },
  songEyebrow: { color: colors.saffron, fontSize: 10, fontWeight: '700', letterSpacing: 1.8 },
  songTitle: { color: colors.ink, fontSize: 29, lineHeight: 36, textAlign: 'center', marginTop: 8 },
  deityName: { color: colors.muted, fontSize: 13, marginTop: 6 },
  metadataRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginTop: 16 },
  pitchLine: { color: colors.ink, fontSize: 12, textAlign: 'center', marginTop: 12 },
  pitchesButton: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.sage, borderRadius: 16, paddingHorizontal: 13, paddingVertical: 7, marginTop: 12 },
  pitchesButtonEmpty: { backgroundColor: '#A6423718' },
  pitchesButtonText: { color: colors.forestDeep, fontSize: 12, fontWeight: '700' },
  pitchesButtonEmptyText: { color: colors.error },
  gentsLabel: { color: '#008B8B' },
  ladiesLabel: { color: '#DB2777' },
  metadataText: { color: colors.forest, backgroundColor: colors.sage, borderRadius: 14, paddingHorizontal: 11, paddingVertical: 6, fontSize: 11, overflow: 'hidden' },
  playerCard: { minHeight: 88, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 8, padding: 14, flexDirection: 'row', alignItems: 'center', marginBottom: 28 },
  playButton: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.forest, alignItems: 'center', justifyContent: 'center', marginRight: 13 },
  playButtonPressed: { opacity: 0.75 },
  playerInfo: { flex: 1 },
  playerTitle: { color: colors.ink, fontSize: 13, fontWeight: '600' },
  trackMeta: { flexDirection: 'row', alignItems: 'center', marginTop: 5, gap: 5 },
  trackTime: { color: colors.muted, fontSize: 11, fontVariant: ['tabular-nums'] },
  progressTrack: { height: 3, backgroundColor: colors.line, borderRadius: 2, marginTop: 8, overflow: 'hidden' },
  progressFill: { height: 3, backgroundColor: colors.saffron },
  audioError: { color: colors.error, fontSize: 11, marginTop: 6 },
  lyricsHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 19 },
  lyricsLabel: { color: colors.saffron, fontSize: 10, fontWeight: '700', letterSpacing: 1.6 },
  lyricsRule: { flex: 1, height: 1, backgroundColor: colors.line },
  lyricsCard: { backgroundColor: colors.surface, borderColor: colors.line, borderWidth: 1, borderRadius: 8, paddingHorizontal: 19, paddingVertical: 22 },
  lyricsText: { color: colors.ink, fontSize: 19, lineHeight: 34, textAlign: 'center' },
  noLyrics: { color: colors.muted, backgroundColor: colors.surface, borderColor: colors.line, borderWidth: 1, borderRadius: 8, fontSize: 14, textAlign: 'center', paddingHorizontal: 20, paddingVertical: 28 },
  meaningBlock: { marginTop: 34, paddingTop: 18, borderTopWidth: 1, borderTopColor: colors.line },
  meaningBody: { marginTop: 12 },
  meaningText: { color: colors.muted, fontSize: 15, lineHeight: 24 },
}));