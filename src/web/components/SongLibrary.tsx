import { memo, useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { ArrowRight, AudioLines, Check, ChevronDown, Heart, Pencil, Play, Search, Share2, SlidersHorizontal, Sparkles, Trash2, WifiOff } from 'lucide-react-native';
import { useAuth } from '../contexts/AuthContext';
import { useSongs } from '../contexts/SongsContext';
import { useLiveSession } from '../contexts/LiveSessionContext';
import { useTranslation, type TranslateFn } from '../i18n';
import { confirmAction, showAlert } from '../lib/alerts';
import { appCache, CACHE_KEYS, getActiveCacheScope } from '../lib/cache';
import { AlphabetIndex, alphabetIndexStyles, useAlphabetJump } from './AlphabetIndex';
import { AddFab } from './AddFab';
import { formatCount } from '../lib/count';
import { formatReferencePitch } from '../lib/pitch';
import { countAccessiblePitchesBySong } from '../lib/pitchFilters';
import {
  createEmptySongFilters,
  formatTagLabel,
  getActiveSongFilterCount,
  getAvailableFilterCategories,
  indexSongsForFilter,
  matchesSongFilters,
  toggleSongFilterValue,
  type SongFilterCategory,
  type SongFilters,
} from '../lib/songFilters';
import { shareSong } from '../lib/shareSong';
import {
  fetchSingers,
  fetchSingerSongPitches,
  getCachedSingerSongPitchesSync,
  getCachedSingersSync,
  type Singer,
  type SingerSongPitch,
} from '../lib/singers';
import { colors } from '../lib/theme';
import { keepProgressVisible } from '../lib/progress';
import { createSong, deleteSong, fetchSong, updateSong, type Song, type SongInput } from '../lib/songs';
import { SongEditorModal } from './SongEditorModal';
import { categoryLabelKey, SongFilterModal } from './SongFilterModal';

interface SongLibraryProps {
  savedOnly?: boolean;
}

const EMPTY_SONG_IDS = new Set<string>();

function getSongName(song: Song) {
  return song.name;
}

function formatLabel(value: string) {
  return formatTagLabel(value);
}

const ROW_HEIGHT = 70;
const ROW_SEPARATOR = 1;
const ROW_STRIDE = ROW_HEIGHT + ROW_SEPARATOR;

interface SongRowProps {
  item: Song;
  index: number;
  isInLiveSession: boolean;
  canManageSongs: boolean;
  canDeleteSong: boolean;
  isDeleting: boolean;
  showPitchesAction: boolean;
  hasLoadedPitches: boolean;
  pitchCount: number;
  addSong: (
    song: Pick<Song, 'id' | 'name' | 'language' | 'deity'>,
    details?: { singerId?: string; singerName?: string; pitch?: string },
  ) => Promise<void>;
  removeSong: (songId: string) => Promise<void>;
  isLiveLoading: boolean;
  onEditSong: (song: Song) => void;
  onDeleteSong: (song: Song) => void;
  t: TranslateFn;
}

const SongRow = memo(function SongRow({
  item,
  index,
  isInLiveSession,
  canManageSongs,
  canDeleteSong,
  isDeleting,
  showPitchesAction,
  hasLoadedPitches,
  pitchCount,
  addSong,
  removeSong,
  isLiveLoading,
  onEditSong,
  onDeleteSong,
  t,
}: SongRowProps) {
  const [isLivePending, setIsLivePending] = useState(false);
  const subtitle = [item.deity, item.language, item.raga, item.tempo]
    .filter(Boolean)
    .map((value) => formatLabel(value as string))
    .join(' · ');

  async function toggleLive() {
    setIsLivePending(true);
    try {
      await keepProgressVisible(isInLiveSession ? removeSong(item.id) : addSong(item));
    } catch (cause) {
      showAlert(t('errors.updateLiveFailed'), cause instanceof Error ? cause.message : t('common.pleaseTryAgain'));
    } finally {
      setIsLivePending(false);
    }
  }

  return (
    <View style={styles.songRow}>
      <View style={styles.songMain}>
        <View style={styles.songCopy}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('songs.openNamed', { name: item.name })}
            onPress={() => router.push({ pathname: '/song/[id]', params: { id: item.id } })}
            style={({ pressed }) => [pressed && styles.pressed]}
          >
            <Text numberOfLines={1} style={styles.songTitle}>{item.name}</Text>
            <Text numberOfLines={1} style={styles.songSubtitle}>{subtitle || t('common.saiBhajan')}</Text>
          </Pressable>
          <View style={styles.songPitchRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('songs.openNamed', { name: item.name })}
              onPress={() => router.push({ pathname: '/song/[id]', params: { id: item.id } })}
              style={styles.pitchLineWrap}
            >
              <Text numberOfLines={1} style={styles.pitchLine}>
                <Text style={styles.gentsLabel}>{t('common.gents')}: </Text>
                {item.refGents ? formatReferencePitch(item.refGents) : 'NA'}
                {' • '}
                <Text style={styles.ladiesLabel}>{t('common.ladies')}: </Text>
                {item.refLadies ? formatReferencePitch(item.refLadies) : 'NA'}
              </Text>
            </Pressable>
            {showPitchesAction ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('songs.viewPitchesNamed', { name: item.name })}
                  onPress={() => router.push({ pathname: '/(tabs)/pitches', params: { songId: item.id } })}
                  hitSlop={6}
                  style={({ pressed }) => [
                    styles.pitchesChip,
                    hasLoadedPitches && pitchCount === 0 && styles.pitchesChipEmpty,
                    pressed && styles.pressed,
                  ]}
                >
                  <AudioLines
                    color={hasLoadedPitches && pitchCount === 0 ? colors.error : colors.forest}
                    size={11}
                    strokeWidth={2}
                  />
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.pitchesChipText,
                      hasLoadedPitches && pitchCount === 0 && styles.pitchesChipEmptyText,
                    ]}
                  >
                    {pitchCount > 0 ? t('songs.pitchesCount', { count: pitchCount }) : t('tabs.pitches')}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          </View>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('songs.presentNamed', { name: item.name })}
        onPress={() => router.push({ pathname: '/presentation/[id]', params: { id: 'song', songId: item.id } })}
        hitSlop={10}
        style={styles.saveButton}
      >
        <Play color={colors.forest} size={18} strokeWidth={1.8} />
        <Text style={styles.actionHint}>{t('common.present')}</Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('songs.shareNamed', { name: item.name })}
        onPress={() => void shareSong(item, t)}
        hitSlop={10}
        style={styles.saveButton}
      >
        <Share2 color={colors.forest} size={18} strokeWidth={1.8} />
        <Text style={styles.actionHint}>{t('common.share')}</Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={isInLiveSession ? t('songs.removeNamedFromLive', { name: item.name }) : t('songs.addNamedToLive', { name: item.name })}
        accessibilityState={{ selected: isInLiveSession, disabled: isLivePending || isLiveLoading }}
        disabled={isLivePending || isLiveLoading}
        onPress={() => void toggleLive()}
        hitSlop={8}
        style={[styles.liveButton, isInLiveSession && styles.liveButtonSelected]}
      >
        {isLivePending
          ? <ActivityIndicator color={isInLiveSession ? colors.white : colors.forest} size="small" />
          : isInLiveSession
          ? <Check color={colors.white} size={18} strokeWidth={2.2} />
          : <ArrowRight color={colors.forest} size={19} strokeWidth={1.9} />}
        <Text style={[styles.actionHint, isInLiveSession && styles.selectedActionHint]}>
          {isInLiveSession ? t('common.live') : t('songs.addToLive')}
        </Text>
      </Pressable>
      {canManageSongs ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('songs.editNamed', { name: item.name })}
          onPress={() => onEditSong(item)}
          hitSlop={8}
          style={styles.manageButton}
        >
          <Pencil color={colors.forest} size={16} />
          <Text style={styles.actionHint}>{t('common.edit')}</Text>
        </Pressable>
      ) : null}
      {canDeleteSong ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('songs.deleteNamed', { name: item.name })}
          accessibilityState={{ disabled: isDeleting }}
          disabled={isDeleting}
          onPress={() => onDeleteSong(item)}
          hitSlop={8}
          style={styles.manageButton}
        >
          {isDeleting ? <ActivityIndicator color={colors.rose} size="small" /> : <Trash2 color={colors.rose} size={17} />}
          <Text style={styles.deleteHint}>{t('common.delete')}</Text>
        </Pressable>
      ) : null}
    </View>
  );
});

export function SongLibrary({ savedOnly = false }: SongLibraryProps) {
  const { user } = useAuth();
  const { t } = useTranslation();
  const { songs, savedSongIds, isLoading, error, refreshSongs } = useSongs();
  const { items: liveItems, isLoading: isLiveLoading, addSong, removeSong } = useLiveSession();
  const favoriteSongIds = useMemo(() => new Set(savedSongIds), [savedSongIds]);
  const liveSongIds = useMemo(() => new Set(liveItems.map((item) => item.songId)), [liveItems]);
  const [query, setQuery] = useState('');
  const [filters, setFilters] = useState<SongFilters>(createEmptySongFilters);
  const deferredFilters = useDeferredValue(filters);
  const [isFilterModalVisible, setIsFilterModalVisible] = useState(false);
  const [filterModalCategory, setFilterModalCategory] = useState<SongFilterCategory>('language');
  const [isEditorVisible, setIsEditorVisible] = useState(false);
  const [editingSong, setEditingSong] = useState<Song | null>(null);
  const [deletingSongId, setDeletingSongId] = useState<string | null>(null);
  const [pitches, setPitches] = useState<SingerSongPitch[]>(() => (user?.id ? (getCachedSingerSongPitchesSync() ?? []) : []));
  const [singers, setSingers] = useState<Singer[]>(() => (user?.id ? (getCachedSingersSync() ?? []) : []));
  const [hasLoadedPitches, setHasLoadedPitches] = useState<boolean>(() => Boolean(user?.id && getCachedSingerSongPitchesSync()));
  const canManageSongs = user?.role === 'editor' || user?.role === 'admin';
  const userId = user?.id;

  useEffect(() => {
    if (!userId) {
      setPitches([]);
      setSingers([]);
      setHasLoadedPitches(false);
      return;
    }
    let isActive = true;
    const scope = getActiveCacheScope();
    const cachedPitches = getCachedSingerSongPitchesSync();
    setPitches(cachedPitches ?? []);
    setHasLoadedPitches(Boolean(cachedPitches));
    setSingers(getCachedSingersSync() ?? []);
    const unsubPitches = appCache.subscribe<SingerSongPitch[]>(CACHE_KEYS.pitchesAll(scope), (entry) => {
      if (isActive && entry?.value) {
        setPitches(entry.value);
        setHasLoadedPitches(true);
      }
    });
    const unsubSingers = appCache.subscribe<Singer[]>(CACHE_KEYS.singersAll(scope), (entry) => {
      if (isActive && entry?.value) setSingers(entry.value);
    });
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
      unsubPitches();
      unsubSingers();
    };
  }, [userId]);

  const pitchCountsBySongId = useMemo(
    () => countAccessiblePitchesBySong(pitches, singers, user),
    [pitches, singers, user],
  );
  const favoriteIdsForFilter = savedOnly ? favoriteSongIds : EMPTY_SONG_IDS;
  const savedSongs = useMemo(
    () => savedOnly ? songs.filter((song) => favoriteIdsForFilter.has(song.id)) : songs,
    [songs, savedOnly, favoriteIdsForFilter],
  );
  const indexedSongs = useMemo(() => indexSongsForFilter(savedSongs), [savedSongs]);
  const availableCategories = useMemo(() => getAvailableFilterCategories(indexedSongs), [indexedSongs]);
  const hasGoldenVoice = useMemo(() => indexedSongs.some((entry) => Boolean(entry.song.goldenVoice)), [indexedSongs]);
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const activeFilterCount = getActiveSongFilterCount(filters);
  const isFilteringTags = filters !== deferredFilters;
  const visibleSongs = useMemo(() => indexedSongs
    .filter((entry) => matchesSongFilters(entry, deferredFilters, normalizedQuery))
    .map(({ song }) => song)
    .sort((first, second) => first.name.localeCompare(second.name, undefined, { sensitivity: 'base' })),
  [indexedSongs, deferredFilters, normalizedQuery]);

  function openFilterModal(category?: SongFilterCategory) {
    if (category) {
      setFilterModalCategory(category);
    } else if (availableCategories.length > 0 && !availableCategories.includes(filterModalCategory)) {
      setFilterModalCategory(availableCategories[0]);
    }
    setIsFilterModalVisible(true);
  }

  function handleToggleFilterValue(category: SongFilterCategory, value: string) {
    setFilters((current) => toggleSongFilterValue(current, category, value));
  }

  function handleToggleGoldenVoice() {
    setFilters((current) => ({ ...current, goldenVoiceOnly: !current.goldenVoiceOnly }));
  }

  function handleClearCategory(category: SongFilterCategory) {
    setFilters((current) => ({ ...current, [category]: [] }));
  }

  function handleClearAllFilters() {
    setFilters(createEmptySongFilters());
  }
  const {
    listRef, windowedItems: windowedSongs, availableLetters, scrollToLetter, loadEarlier, loadLater, showIndex,
  } = useAlphabetJump(visibleSongs, getSongName);

  const openSongEditor = useCallback(async (song: Song | null) => {
    if (!song) {
      setEditingSong(null);
      setIsEditorVisible(true);
      return;
    }
    // The list endpoint omits lyrics, meaning and video link, so load the full record first.
    try {
      setEditingSong(await fetchSong(song.id));
      setIsEditorVisible(true);
    } catch (cause) {
      showAlert(t('songs.unableToOpenTitle'), cause instanceof Error ? cause.message : t('common.pleaseTryAgain'));
    }
  }, [t]);

  async function saveSong(input: SongInput) {
    if (editingSong) await updateSong(editingSong.id, input);
    else await createSong(input);
    setIsEditorVisible(false);
    await refreshSongs();
  }

  const confirmDeleteSong = useCallback((song: Song) => {
    confirmAction({
      title: t('songs.deleteConfirmTitle'),
      message: t('songs.deleteConfirmBody', { name: song.name }),
      cancelLabel: t('common.cancel'),
      confirmLabel: t('common.delete'),
      destructive: true,
      onConfirm: () => {
        setDeletingSongId(song.id);
        void deleteSong(song.id)
          .then(() => refreshSongs())
          .catch((cause: unknown) => showAlert(t('songs.unableToDeleteTitle'), cause instanceof Error ? cause.message : t('common.pleaseTryAgain')))
          .finally(() => setDeletingSongId(null));
      },
    });
  }, [refreshSongs, t]);

  const renderSong = useCallback(({ item, index }: { item: Song; index: number }) => (
    <SongRow
      item={item}
      index={index}
      isInLiveSession={liveSongIds.has(item.id)}
      canManageSongs={canManageSongs}
      canDeleteSong={user?.role === 'admin' || (user?.role === 'editor' && item.createdBy === user.email)}
      isDeleting={deletingSongId === item.id}
      showPitchesAction={Boolean(user)}
      hasLoadedPitches={hasLoadedPitches}
      pitchCount={pitchCountsBySongId.get(item.id) || 0}
      addSong={addSong}
      removeSong={removeSong}
      isLiveLoading={isLiveLoading}
      onEditSong={openSongEditor}
      onDeleteSong={confirmDeleteSong}
      t={t}
    />
  ), [liveSongIds, isLiveLoading, canManageSongs, user, deletingSongId, hasLoadedPitches, pitchCountsBySongId, addSong, removeSong, openSongEditor, confirmDeleteSong, t]);

  function renderEmptyState() {
    if (isLoading) {
      return (
        <View style={styles.emptyState}>
          <ActivityIndicator color={colors.forest} size="small" />
          <Text style={styles.emptyTitle}>{t('songs.findingBhajans')}</Text>
        </View>
      );
    }

    if (error) {
      return (
        <View style={styles.emptyState}>
          <WifiOff color={colors.rose} size={24} strokeWidth={1.7} />
          <Text style={styles.emptyTitle}>{t('songs.libraryUnavailable')}</Text>
          <Text style={styles.emptyBody}>{error}</Text>
          <Pressable accessibilityRole="button" onPress={() => void refreshSongs()} style={styles.retryButton}>
            <Text style={styles.retryLabel}>{t('common.tryAgain')}</Text>
          </Pressable>
        </View>
      );
    }

    if (savedOnly && savedSongs.length === 0) {
      return (
        <View style={styles.emptyState}>
          <Heart color={colors.saffron} size={25} strokeWidth={1.7} />
          <Text style={styles.emptyTitle}>{t('songs.favoritesEmptyTitle')}</Text>
          <Text style={styles.emptyBody}>{t('songs.favoritesEmptyBody')}</Text>
        </View>
      );
    }

    return (
      <View style={styles.emptyState}>
        <Search color={colors.muted} size={24} strokeWidth={1.7} />
        <Text style={styles.emptyTitle}>{t('songs.noBhajansFound')}</Text>
        <Text style={styles.emptyBody}>{t('songs.noBhajansBody')}</Text>
        {activeFilterCount > 0 ? (
          <Pressable accessibilityRole="button" onPress={handleClearAllFilters} style={styles.retryButton}>
            <Text style={styles.retryLabel}>{t('songs.clearFilters')}</Text>
          </Pressable>
        ) : null}
      </View>
    );
  }

  return (
    <View style={styles.library}>
      {canManageSongs && !savedOnly ? <AddFab label={t('songs.addBhajan')} onPress={() => openSongEditor(null)} /> : null}
      <View>
        <View style={styles.masthead}>
          <Text style={styles.heading}>{savedOnly ? t('songs.favoritesHeading') : t('songs.heading')}</Text>
          <Text style={styles.intro}>
            {savedOnly
              ? t(savedSongs.length === 1 ? 'songs.favoritesIntroOne' : 'songs.favoritesIntroMany', {
                count: formatCount(visibleSongs.length, savedSongs.length),
              })
              : songs.length
                ? t('songs.introCount', { count: formatCount(visibleSongs.length, songs.length) })
                : t('songs.introEmpty')}
          </Text>
      </View>
        <View style={styles.searchWrap}>
          <Search color={colors.muted} size={19} strokeWidth={1.8} />
          <TextInput
            accessibilityLabel={t('search.bhajansLabel')}
            placeholder={t('search.bhajansPlaceholder')}
            placeholderTextColor={colors.muted}
            value={query}
            onChangeText={setQuery}
            returnKeyType="search"
            style={styles.searchInput}
          />
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
          {availableCategories.length > 0 || hasGoldenVoice ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => openFilterModal()}
              style={[styles.filterChip, styles.filterChipRow, activeFilterCount > 0 && styles.filterChipSelected]}
            >
              <SlidersHorizontal color={activeFilterCount > 0 ? colors.forestDeep : colors.muted} size={13} strokeWidth={2} />
              <Text style={[styles.filterLabel, activeFilterCount > 0 && styles.filterLabelSelected]}>
                {activeFilterCount > 0 ? t('songs.filtersCount', { count: activeFilterCount }) : t('songs.filters')}
              </Text>
              {isFilteringTags ? <ActivityIndicator color={colors.forest} size="small" /> : null}
            </Pressable>
          ) : null}
          {activeFilterCount > 0 ? (
            <Pressable
              accessibilityRole="button"
              onPress={handleClearAllFilters}
              style={[styles.filterChip, styles.filterChipRow, styles.clearChip]}
            >
              <Text style={styles.clearChipLabel}>{t('songs.clearFilters')}</Text>
            </Pressable>
          ) : null}
          {availableCategories.map((category) => {
            const selectedValues = filters[category];
            const selected = selectedValues.length > 0;
            const selectedSummary = selected
              ? selectedValues.map(formatTagLabel).join(', ')
              : '';
            return (
              <Pressable
                key={category}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                onPress={() => openFilterModal(category)}
                style={[styles.filterChip, styles.filterChipStack, selected && styles.filterChipSelected]}
              >
                <View style={styles.filterChipHeader}>
                  <Text style={[styles.filterLabel, selected && styles.filterLabelSelected]}>
                    {t(categoryLabelKey(category))}
                  </Text>
                  <ChevronDown color={selected ? colors.forestDeep : colors.muted} size={13} strokeWidth={2} />
                </View>
                {selected ? (
                  <Text numberOfLines={1} style={styles.filterValueText}>
                    {selectedSummary}
                  </Text>
                ) : null}
              </Pressable>
            );
          })}
          {hasGoldenVoice ? (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: filters.goldenVoiceOnly }}
              onPress={handleToggleGoldenVoice}
              style={[styles.filterChip, styles.filterChipRow, filters.goldenVoiceOnly && styles.filterChipSelected]}
            >
              <Sparkles color={filters.goldenVoiceOnly ? colors.forestDeep : colors.saffron} size={12} strokeWidth={2} />
              <Text style={[styles.filterLabel, filters.goldenVoiceOnly && styles.filterLabelSelected]}>{t('songs.goldenVoice')}</Text>
            </Pressable>
          ) : null}
        </ScrollView>
      </View>
      <View style={[styles.listArea, alphabetIndexStyles.listArea]}>
        <FlatList
          ref={listRef}
          style={styles.songList}
          data={windowedSongs}
          onStartReached={loadEarlier}
          onEndReached={loadLater}
          onEndReachedThreshold={2}
          onStartReachedThreshold={0.5}
          maintainVisibleContentPosition={{ minIndexForVisible: 0 }}
          keyExtractor={(song) => song.id}
          renderItem={renderSong}
          getItemLayout={(_, position) => ({ length: ROW_STRIDE, offset: ROW_STRIDE * position, index: position })}
          initialNumToRender={12}
          maxToRenderPerBatch={8}
          windowSize={3}
          updateCellsBatchingPeriod={30}
          removeClippedSubviews
          ListEmptyComponent={renderEmptyState}
          contentContainerStyle={[styles.listContent, showIndex && alphabetIndexStyles.listContentWithIndex]}
          ItemSeparatorComponent={() => <View style={styles.rowGap} />}
          refreshControl={
            <RefreshControl refreshing={isLoading && songs.length > 0} onRefresh={() => void refreshSongs()} tintColor={colors.forest} />
          }
          showsVerticalScrollIndicator={false}
        />
        {showIndex ? <AlphabetIndex available={availableLetters} onSelect={scrollToLetter} /> : null}
      </View>
      {canManageSongs && isEditorVisible ? (
        <SongEditorModal
          visible
          song={editingSong}
          onClose={() => setIsEditorVisible(false)}
          onSubmit={saveSong}
        />
      ) : null}
      {isFilterModalVisible ? (
        <SongFilterModal
          visible
          initialCategory={filterModalCategory}
          categories={availableCategories}
          entries={indexedSongs}
          filters={filters}
          normalizedQuery={normalizedQuery}
          matchingCount={visibleSongs.length}
          hasGoldenVoice={hasGoldenVoice}
          onToggleValue={handleToggleFilterValue}
          onToggleGoldenVoice={handleToggleGoldenVoice}
          onClearCategory={handleClearCategory}
          onClearAll={handleClearAllFilters}
          onClose={() => setIsFilterModalVisible(false)}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  library: { flex: 1, backgroundColor: colors.paper },
  listArea: { flex: 1 },
  songList: { flex: 1 },
  listContent: { backgroundColor: colors.paper, paddingHorizontal: 16, paddingBottom: 18 },
  masthead: { backgroundColor: colors.forest, paddingHorizontal: 20, paddingTop: 2, paddingBottom: 23 },
  heading: { color: '#E6C08B', fontSize: 25, lineHeight: 30, fontWeight: '700', textAlign: 'center', marginTop: -8 },
  intro: { color: '#C3D2C8', fontSize: 12, lineHeight: 16, marginTop: 3, textAlign: 'center' },
  searchWrap: { minHeight: 44, backgroundColor: colors.surface, borderColor: colors.line, borderWidth: 1, borderRadius: 7, marginHorizontal: 16, marginTop: -10, paddingHorizontal: 11, flexDirection: 'row', alignItems: 'center' },
  searchInput: { flex: 1, minHeight: 42, color: colors.ink, fontSize: 13, marginLeft: 8, paddingVertical: 0 },
  filterRow: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 10, gap: 6, alignItems: 'center' },
  filterChip: { minHeight: 34, borderRadius: 16, borderWidth: 1, borderColor: colors.line, paddingHorizontal: 10, paddingVertical: 4, justifyContent: 'center', backgroundColor: colors.surface },
  filterChipRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  filterChipStack: { maxWidth: 150 },
  filterChipHeader: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  filterChipSelected: { backgroundColor: colors.saffronLight, borderColor: colors.saffronLight },
  clearChip: { borderColor: colors.rose, backgroundColor: colors.surface },
  clearChipLabel: { color: colors.rose, fontSize: 12, fontWeight: '600' },
  filterLabel: { color: colors.muted, fontSize: 12, lineHeight: 14, fontWeight: '600' },
  filterLabelSelected: { color: colors.forestDeep },
  filterValueText: { color: colors.forestDeep, fontSize: 9, lineHeight: 11, fontWeight: '500', marginTop: 1 },
  songRow: { flexDirection: 'row', alignItems: 'center', height: 70 },
  songMain: { flex: 1, flexDirection: 'row', alignItems: 'center', minHeight: 68, paddingLeft: 2, paddingRight: 6 },
  pressed: { opacity: 0.72 },
  songCopy: { flex: 1, marginRight: 6 },
  songTitle: { color: colors.ink, fontSize: 13, fontWeight: '600', marginBottom: 2 },
  songPitchRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 3 },
  pitchLineWrap: { flexShrink: 1, minWidth: 0 },
  pitchLine: { color: colors.ink, fontSize: 10, lineHeight: 13 },
  pitchesChip: { flexShrink: 0, flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: colors.sage, borderRadius: 10, paddingHorizontal: 7, paddingVertical: 2 },
  pitchesChipEmpty: { backgroundColor: '#A6423718' },
  pitchesChipText: { color: colors.forestDeep, fontSize: 10, fontWeight: '700', lineHeight: 13 },
  pitchesChipEmptyText: { color: colors.error },
  gentsLabel: { color: '#2563EB' },
  ladiesLabel: { color: '#DB2777' },
  songSubtitle: { color: colors.muted, fontSize: 10, lineHeight: 13 },
  saveButton: { width: 40, height: 52, alignItems: 'center', justifyContent: 'center', gap: 2 },
  liveButton: { width: 40, height: 52, alignItems: 'center', justifyContent: 'center', gap: 2 },
  liveButtonSelected: { backgroundColor: colors.forest },
  manageButton: { width: 40, height: 52, alignItems: 'center', justifyContent: 'center', gap: 2 },
  actionHint: { color: colors.muted, fontSize: 8, lineHeight: 10, fontWeight: '600', textAlign: 'center' },
  selectedActionHint: { color: colors.white },
  deleteHint: { color: colors.rose, fontSize: 8, lineHeight: 10, fontWeight: '600', textAlign: 'center' },
  rowGap: { height: 1, backgroundColor: colors.line },
  emptyState: { alignItems: 'center', paddingHorizontal: 30, paddingTop: 40, paddingBottom: 56 },
  emptyTitle: { color: colors.ink, fontFamily: 'Georgia', fontSize: 18, textAlign: 'center', marginTop: 14 },
  emptyBody: { color: colors.muted, fontSize: 13, lineHeight: 19, textAlign: 'center', marginTop: 7, maxWidth: 270 },
  retryButton: { backgroundColor: colors.forest, borderRadius: 6, paddingHorizontal: 18, paddingVertical: 10, marginTop: 17 },
  retryLabel: { color: colors.white, fontSize: 13, fontWeight: '600' },
});