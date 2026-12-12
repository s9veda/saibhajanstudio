import { useEffect, useMemo, useRef, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { ArrowLeft, ArrowRight, Check, Music2 } from 'lucide-react-native';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLiveSession } from '../../contexts/LiveSessionContext';
import { useSongCatalog } from '../../contexts/SongsContext';
import { useTranslation } from '../../i18n';
import { colors } from '../../lib/theme';
import { singerNameColor } from '../../lib/singerColors';
import { keepProgressVisible } from '../../lib/progress';
import { formatReferencePitch } from '../../lib/pitch';
import { type Song } from '../../lib/songs';
import {
  fetchSingers,
  fetchSingerSongPitches,
  getCachedSingerSongPitchesSync,
  getCachedSingersSync,
  type Singer,
  type SingerSongPitch,
} from '../../lib/singers';

export default function SingerDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { items: liveItems, isLoading: isLiveLoading, addSong, removeSong } = useLiveSession();
  const { songs: catalogSongs } = useSongCatalog();
  const { t } = useTranslation();
  const tRef = useRef(t);
  tRef.current = t;
  const cachedSingers = getCachedSingersSync();
  const cachedPitches = getCachedSingerSongPitchesSync();
  const initialSinger = cachedSingers?.find((item) => item.id === id) ?? null;
  const [singer, setSinger] = useState<Singer | null>(initialSinger);
  const [songs, setSongs] = useState<SingerSongPitch[]>(() =>
    cachedPitches ? cachedPitches.filter((item) => item.singerId === id) : [],
  );
  const songsById = useMemo<Record<string, Song>>(
    () => Object.fromEntries(catalogSongs.map((song) => [song.id, song])),
    [catalogSongs],
  );
  const [isLoading, setIsLoading] = useState(() => !initialSinger);
  const [error, setError] = useState<string | null>(null);
  const [pendingLiveKey, setPendingLiveKey] = useState<string | null>(null);
  const liveSongKeys = useMemo(() => new Set(liveItems.map((item) => `${item.songId}|${item.singerId || ''}`)), [liveItems]);

  async function toggleLive(item: SingerSongPitch, itemKey: string, isInLiveSession: boolean) {
    setPendingLiveKey(itemKey);
    const resolvedSongName = item.songName || songsById[item.songId]?.name;
    try {
      await keepProgressVisible(isInLiveSession
        ? removeSong(item.songId, item.singerId)
        : addSong({ id: item.songId, name: resolvedSongName || t('common.untitledBhajan') }, { singerId: item.singerId, singerName: singer?.name || item.singerName, singerGender: singer?.gender || item.singerGender, pitch: item.pitch }));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('errors.updateLiveFailed'));
    } finally {
      setPendingLiveKey(null);
    }
  }

  useEffect(() => {
    let isActive = true;
    void Promise.all([fetchSingers(), fetchSingerSongPitches()])
      .then(([singers, associations]) => {
        if (!isActive) return;
        const foundSinger = singers.find((item) => item.id === id);
        if (!foundSinger) {
          setError(tRef.current('singers.unavailableInCenter'));
          return;
        }
        setSinger(foundSinger);
        setSongs(associations.filter((item) => item.singerId === id));
      })
      .catch((cause: unknown) => {
        if (isActive && !initialSinger) {
          setError(cause instanceof Error ? cause.message : tRef.current('singers.unableToLoadSinger'));
        }
      })
      .finally(() => {
        if (isActive) setIsLoading(false);
      });
    return () => {
      isActive = false;
    };
  }, [id, initialSinger]);

  const genderKey = singer?.gender ? `gender.${singer.gender}` : '';
  const localizedGender = singer?.gender ? (t(genderKey) !== genderKey ? t(genderKey) : singer.gender) : null;

  return (
    <SafeAreaView edges={['bottom']} style={styles.screen}>
      <View style={styles.topBar}>
        <Pressable accessibilityRole="button" accessibilityLabel={t('singers.backToSingers')} onPress={() => router.back()} style={styles.backButton}>
          <ArrowLeft color={colors.ink} size={20} strokeWidth={1.8} />
        </Pressable>
        <Text style={styles.topBarLabel}>{t('singers.singerSongsHeader')}</Text>
        <View style={styles.backButton} />
      </View>
      <View style={styles.profileHeader}>
        {isLoading ? (
          <ActivityIndicator color={colors.white} />
        ) : singer ? (
          <>
            <View style={styles.avatar}>
              <Text style={styles.avatarInitial}>{singer.name.trim().charAt(0).toLocaleUpperCase()}</Text>
            </View>
            <Text style={[styles.singerName, { color: singerNameColor(singer.gender) }]}>{singer.name}</Text>
            <Text style={styles.singerMeta}>
              {t(songs.length === 1 ? 'common.songCountOne' : 'common.songCountMany', { count: songs.length })}{localizedGender ? `  ·  ${localizedGender}` : ''}
            </Text>
          </>
        ) : null}
      </View>
      <FlatList
        data={songs}
        keyExtractor={(item) => item.id || `${item.songId}-${item.singerId}`}
        renderItem={({ item, index }) => {
          const itemKey = item.id || `${item.songId}|${item.singerId || ''}`;
          const isInLiveSession = liveSongKeys.has(`${item.songId}|${item.singerId || ''}`);
          const isLivePending = pendingLiveKey === itemKey;
          const songName = item.songName || songsById[item.songId]?.name;
          const songLabel = songName || t('singers.songFallback');
          return (
            <View style={styles.songRow}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('singers.openSongPitch', { song: songLabel, pitch: item.pitch })}
                onPress={() => router.push({ pathname: '/song/[id]', params: { id: item.songId } })}
                style={({ pressed }) => [styles.songMain, pressed && styles.pressed]}
              >
                <View style={styles.songCopy}>
                  <Text numberOfLines={2} style={styles.songName}>{songName || t('common.untitledBhajan')}</Text>
                  <Text style={styles.songMeta}>
                    <Text style={styles.gentsLabel}>{t('common.gents')}: </Text>
                    {formatReferencePitch(songsById[item.songId]?.refGents) || t('common.missing')}
                    {'  •  '}
                    <Text style={styles.ladiesLabel}>{t('common.ladies')}: </Text>
                    {formatReferencePitch(songsById[item.songId]?.refLadies) || t('common.missing')}
                    {'\n'}
                    <Text style={{ color: singerNameColor(singer?.gender || item.singerGender) }}>{singer?.name || item.singerName || t('singers.singerFallback')}: </Text>
                    {item.pitch}
                  </Text>
                </View>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={isInLiveSession
                  ? t('songs.removeNamedFromLive', { name: songLabel })
                  : t('songs.addNamedToLive', { name: songLabel })}
                accessibilityState={{ selected: isInLiveSession, disabled: pendingLiveKey !== null || isLiveLoading }}
                disabled={pendingLiveKey !== null || isLiveLoading}
                onPress={() => void toggleLive(item, itemKey, isInLiveSession)}
                style={[styles.liveButton, isInLiveSession && styles.liveButtonSelected]}
              >
                {isLivePending
                  ? <ActivityIndicator color={isInLiveSession ? colors.white : colors.forest} size="small" />
                  : isInLiveSession ? <Check color={colors.white} size={17} /> : <ArrowRight color={colors.forest} size={18} />}
                <Text style={[styles.actionHint, isInLiveSession && styles.selectedActionHint]}>{t('common.live')}</Text>
              </Pressable>
            </View>
          );
        }}
        ListEmptyComponent={
          <View style={styles.emptyState}>
            {!isLoading ? (
              <>
              <Music2 color={colors.saffron} size={22} />
              <Text style={styles.emptyTitle}>{error || t('singers.noAssociations')}</Text>
              {error?.toLowerCase().includes('sign in') ? (
                <Pressable accessibilityRole="button" onPress={() => router.replace('/(tabs)/singers')} style={styles.returnButton}>
                  <Text style={styles.returnLabel}>{t('singers.signInToView')}</Text>
                </Pressable>
              ) : null}
              </>
            ) : null}
          </View>
        }
        style={styles.songList}
        contentContainerStyle={styles.listContent}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        showsVerticalScrollIndicator={false}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  songList: { flex: 1 },
  topBar: { height: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14 },
  backButton: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  topBarLabel: { color: colors.forest, fontSize: 10, fontWeight: '700', letterSpacing: 1.5 },
  listContent: { flexGrow: 1, paddingBottom: 30 },
  profileHeader: { backgroundColor: colors.forest, alignItems: 'center', paddingTop: 16, paddingBottom: 27, paddingHorizontal: 24 },
  avatar: { width: 62, height: 62, borderRadius: 31, backgroundColor: colors.saffronLight, alignItems: 'center', justifyContent: 'center', marginBottom: 14 },
  avatarInitial: { color: colors.forest, fontFamily: 'Georgia', fontSize: 28 },
  singerName: { color: colors.white, fontFamily: 'Georgia', fontSize: 27, lineHeight: 33, textAlign: 'center', marginTop: 7 },
  singerMeta: { color: '#C3D2C8', fontSize: 12, marginTop: 6 },
  songRow: { minHeight: 78, marginHorizontal: 16, paddingRight: 4, flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 8, overflow: 'hidden' },
  songMain: { flex: 1, minHeight: 76, paddingLeft: 12, paddingRight: 8, flexDirection: 'row', alignItems: 'center' },
  liveButton: { width: 40, height: 52, alignItems: 'center', justifyContent: 'center', gap: 2 },
  liveButtonSelected: { backgroundColor: colors.forest },
  actionHint: { color: colors.forest, fontSize: 8, lineHeight: 10, fontWeight: '600', textAlign: 'center' },
  selectedActionHint: { color: colors.white },
  pressed: { opacity: 0.72 },
  songCopy: { flex: 1 },
  songName: { color: colors.ink, fontSize: 14, fontWeight: '600', lineHeight: 19 },
  gentsLabel: { color: '#2563EB' },
  ladiesLabel: { color: '#DB2777' },
  songMeta: { color: colors.muted, fontSize: 11, marginTop: 4 },
  separator: { height: 6 },
  emptyState: { alignItems: 'center', padding: 30 },
  emptyTitle: { color: colors.ink, fontSize: 14, textAlign: 'center', marginTop: 12 },
  returnButton: { padding: 12, marginTop: 6 },
  returnLabel: { color: colors.forest, fontWeight: '600', fontSize: 13 },
});