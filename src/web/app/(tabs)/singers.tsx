import { useEffect, useMemo, useRef, useState } from 'react';
import { Redirect, router } from 'expo-router';
import { ActivityIndicator, FlatList, Platform, Pressable, RefreshControl, StyleSheet, useWindowDimensions, View } from 'react-native';
import { CheckSquare, GitMerge, Pencil, Square, Trash2, UsersRound } from 'lucide-react-native';
import { AlphabetIndex, alphabetIndexStyles, compareNames, useAlphabetJump } from '@saicommons/drawer';
import { confirmAction, showAlert } from '../../lib/alerts';
import { tabScreenStyles } from '../../lib/tabScreenStyles';
import { colors } from '../../lib/theme';
import { formatCount } from '../../lib/count';
import { singerNameColor } from '../../lib/singerColors';
import { canSelectSingerForMerge } from '../../lib/singerMerge';
import { useAuth } from '../../contexts/AuthContext';
import { useTranslation } from '../../i18n';
import {
  createSingerProfile,
  deleteSingerProfile,
  fetchAccountCenters,
  fetchEditableCenters,
  fetchSingers,
  fetchSingerSongPitches,
  getCachedAccountCentersSync,
  getCachedSingerSongPitchesSync,
  getCachedSingersSync,
  mergeSingers,
  type Singer,
  type SingerSongPitch,
  type AccountCenter,
  type SingerInput,
  updateSingerProfile,
} from '../../lib/singers';
import { AddFab } from '../../components/AddFab';
import { CenterBadge } from '../../components/CenterBadge';
import { SingerEditorModal } from '../../components/SingerEditorModal';
import { SingerMergeModal } from '../../components/SingerMergeModal';
import { SearchBar } from '../../components/SearchBar';
import { Text } from '../../components/AppText';

export default function SingersScreen() {
  const { width: windowWidth } = useWindowDimensions();
  const isWideLayout = windowWidth >= 720;
  const { user, isLoading: isAuthLoading } = useAuth();
  const { t } = useTranslation();
  const tRef = useRef(t);
  tRef.current = t;
  const initialSingers = getCachedSingersSync();
  const initialPitches = getCachedSingerSongPitchesSync();
  const initialCenters = getCachedAccountCentersSync();
  const [singers, setSingers] = useState<Singer[]>(() => initialSingers ?? []);
  const [pitches, setPitches] = useState<SingerSongPitch[]>(() => initialPitches ?? []);
  const [managementCenters, setManagementCenters] = useState<AccountCenter[]>(() => initialCenters ?? []);
  const [query, setQuery] = useState('');
  const [loadedForUser, setLoadedForUser] = useState<string | null>(() =>
    user?.id && initialSingers && initialPitches ? user.id : null,
  );
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSingerFormVisible, setIsSingerFormVisible] = useState(false);
  const [editingSinger, setEditingSinger] = useState<Singer | null>(null);
  const [mutatingSingerId, setMutatingSingerId] = useState<string | null>(null);
  const [mergeMode, setMergeMode] = useState(false);
  const [selectedSingerIds, setSelectedSingerIds] = useState<Set<string>>(() => new Set());
  const [isMergeModalVisible, setIsMergeModalVisible] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const canManageSingers = user?.role === 'admin' || user?.role === 'editor';
  const isAdmin = user?.role === 'admin';

  function exitMergeMode() {
    setMergeMode(false);
    setSelectedSingerIds(new Set());
    setIsMergeModalVisible(false);
  }

  function toggleSingerSelection(singerId: string) {
    setSelectedSingerIds((current) => {
      const next = new Set(current);
      if (next.has(singerId)) next.delete(singerId);
      else next.add(singerId);
      return next;
    });
  }

  useEffect(() => {
    if (Platform.OS !== 'web' || !mergeMode || isMergeModalVisible) return;
    if (typeof window === 'undefined') return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        exitMergeMode();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mergeMode, isMergeModalVisible]);

  useEffect(() => {
    if (!statusMessage) return;
    const timer = setTimeout(() => setStatusMessage(null), 5000);
    return () => clearTimeout(timer);
  }, [statusMessage]);

  async function loadDirectory() {
    setIsRefreshing(true);
    setError(null);
    try {
      const [loadedSingers, loadedPitches, centers] = await Promise.all([
        fetchSingers({ forceRefresh: true }),
        fetchSingerSongPitches({ forceRefresh: true }),
        user?.role === 'editor'
          ? fetchEditableCenters(user.editorFor, { forceRefresh: true })
          : fetchAccountCenters({ forceRefresh: true }),
      ]);
      setSingers(loadedSingers);
      setPitches(loadedPitches);
      setManagementCenters(centers);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('singers.unableToLoadBody'));
    } finally {
      setIsRefreshing(false);
    }
  }

  function openCreateSinger() {
    setEditingSinger(null);
    setIsSingerFormVisible(true);
  }

  function openEditSinger(singer: Singer) {
    setEditingSinger(singer);
    setIsSingerFormVisible(true);
  }

  async function saveSinger(input: SingerInput) {
    if (editingSinger) {
      await updateSingerProfile(editingSinger.id, input);
    } else {
      await createSingerProfile(input);
    }
    setIsSingerFormVisible(false);
    await loadDirectory();
  }

  function confirmDeleteSinger(singer: Singer) {
    confirmAction({
      title: t('singers.deleteConfirmTitle'),
      message: t('singers.deleteConfirmBody', { name: singer.name }),
      cancelLabel: t('common.cancel'),
      confirmLabel: t('common.delete'),
      destructive: true,
      onConfirm: () => {
        setMutatingSingerId(singer.id);
        void deleteSingerProfile(singer.id)
          .then(() => {
            setSingers((current) => current.filter((item) => item.id !== singer.id));
            setError(null);
          })
          .catch((cause: unknown) => {
            const message = cause instanceof Error ? cause.message : t('singers.unableToDelete');
            setError(message);
            showAlert(t('singers.unableToDelete'), message);
          })
          .finally(() => setMutatingSingerId(null));
      },
    });
  }

  const userId = user?.id;

  useEffect(() => {
    if (!userId) return;
    let isActive = true;
    const centersRequest = user?.role === 'editor' ? fetchEditableCenters(user.editorFor) : fetchAccountCenters();
    void Promise.all([fetchSingers(), fetchSingerSongPitches(), centersRequest])
      .then(([loadedSingers, loadedPitches, centers]) => {
        if (!isActive) return;
        setSingers(loadedSingers);
        setPitches(loadedPitches);
        setManagementCenters(centers);
        setError(null);
      })
      .catch((cause: unknown) => {
        if (isActive) setError(cause instanceof Error ? cause.message : tRef.current('singers.unableToLoadBody'));
      })
      .finally(() => {
        if (isActive) setLoadedForUser(userId);
      });
    return () => {
      isActive = false;
    };
  }, [userId, user?.role, user?.editorFor]);

  const normalizedQuery = query.trim().toLocaleLowerCase();
  const visibleSingers = useMemo(() => {
    const allowedCenterIds = user?.role === 'editor' ? user.editorFor : user?.centerIds || [];
    return singers
      .filter((singer) => (isAdmin || singer.centerIds.some((centerId) => allowedCenterIds.includes(centerId)))
        && singer.name.toLocaleLowerCase().includes(normalizedQuery))
      .sort((first, second) => compareNames(first.name, second.name));
  }, [singers, user, isAdmin, normalizedQuery]);
  const { listRef, windowedItems, availableLetters, scrollToLetter, loadEarlier, loadLater, showIndex } = useAlphabetJump(visibleSingers, getSingerName);

  if (isAuthLoading || (user && loadedForUser !== user.id)) {
    return (
      <View style={styles.screen}>
        <View style={styles.loadingState}>
          <ActivityIndicator color={colors.forest} />
          <Text style={styles.loadingLabel}>{t('singers.openingDirectory')}</Text>
        </View>
      </View>
    );
  }

  if (!user) return <Redirect href="/(tabs)" />;

  const pitchCounts = new Map<string, number>();
  for (const association of pitches) {
    pitchCounts.set(association.singerId, (pitchCounts.get(association.singerId) || 0) + 1);
  }

  const selectedSingersForMerge = singers.filter((singer) => selectedSingerIds.has(singer.id));

  return (
    <View style={styles.screen}>
      {canManageSingers ? (
        <>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={mergeMode ? t('singers.mergeCancelSelection') : t('singers.mergeSingers')}
            onPress={() => (mergeMode ? exitMergeMode() : setMergeMode(true))}
            style={({ pressed }) => [
              styles.mergeFab,
              mergeMode && styles.mergeFabActive,
              pressed && styles.rowPressed,
            ]}
          >
            <GitMerge color="#FFFFFF" size={18} strokeWidth={2} />
          </Pressable>
          <AddFab label={t('singers.addSinger')} onPress={openCreateSinger} />
        </>
      ) : null}
      <View style={styles.listScreen}>
        <View>
          <View style={tabScreenStyles.header}>
            <Text style={tabScreenStyles.heading}>{t('singers.heading')}</Text>
            <Text style={tabScreenStyles.intro}>{t('singers.intro', { count: formatCount(visibleSingers.length, singers.length) })}</Text>
          </View>
          <SearchBar label={t('search.singers')} value={query} onChangeText={setQuery} />
          {mergeMode ? (
            <View style={styles.mergeToolbar}>
              <Text style={styles.mergeCount}>
                {t('singers.mergeSelectedCount', { count: selectedSingerIds.size })}
              </Text>
              <View style={styles.mergeToolbarActions}>
                {selectedSingerIds.size > 0 ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('singers.mergeClear')}
                    onPress={() => setSelectedSingerIds(new Set())}
                    style={styles.mergeSecondaryBtn}
                  >
                    <Text style={styles.mergeSecondaryText}>{t('singers.mergeClear')}</Text>
                  </Pressable>
                ) : null}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('singers.mergeAction')}
                  disabled={selectedSingerIds.size < 2}
                  onPress={() => setIsMergeModalVisible(true)}
                  style={[styles.mergePrimaryBtn, selectedSingerIds.size < 2 && styles.mergeDisabled]}
                >
                  <GitMerge color={colors.white} size={13} strokeWidth={2.2} />
                  <Text style={styles.mergePrimaryText}>{t('singers.mergeAction')}</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('common.cancel')}
                  onPress={exitMergeMode}
                  style={styles.mergeSecondaryBtn}
                >
                  <Text style={styles.mergeSecondaryText}>{t('common.cancel')}</Text>
                </Pressable>
              </View>
            </View>
          ) : null}
          {statusMessage ? (
            <View accessibilityRole="alert" style={styles.statusBanner}>
              <Text style={styles.statusText}>{statusMessage}</Text>
            </View>
          ) : null}
        </View>
        <View style={alphabetIndexStyles.listArea}>
        <FlatList
          ref={listRef}
          data={windowedItems}
          onStartReached={loadEarlier}
          onStartReachedThreshold={0.5}
          onEndReached={loadLater}
          onEndReachedThreshold={2}
          maintainVisibleContentPosition={{ minIndexForVisible: 0 }}
          keyExtractor={(singer) => singer.id}
          renderItem={({ item }) => {
            const songCount = pitchCounts.get(item.id) || 0;
            const singerCenters = item.centerIds
              .map((centerId) => managementCenters.find((center) => center.id === centerId))
              .filter((center): center is AccountCenter => Boolean(center));
            const canManageSinger = isAdmin || (user?.role === 'editor' && item.centerIds.some((centerId) => user.editorFor.includes(centerId)));
            const canSelectForMerge = canSelectSingerForMerge(item, user);
            const isSelected = selectedSingerIds.has(item.id);
            const genderKey = item.gender ? `gender.${item.gender}` : '';
            const localizedGender = item.gender ? (t(genderKey) !== genderKey ? t(genderKey) : item.gender) : null;
            const handlePressSinger = () => {
              if (mergeMode) {
                toggleSingerSelection(item.id);
              } else {
                router.push({ pathname: '/(tabs)/pitches', params: { singerId: item.id } });
              }
            };
            return (
              <View style={[styles.singerRow, mergeMode && isSelected && styles.singerRowSelected]}>
                {mergeMode ? (
                  <View style={styles.mergeCheck}>
                    {isSelected
                      ? <CheckSquare color={colors.forest} size={20} strokeWidth={2} />
                      : <Square color={colors.muted} size={20} strokeWidth={1.8} />}
                  </View>
                ) : null}
                <View style={[styles.singerMain, isWideLayout && styles.singerMainWide, mergeMode && !canSelectForMerge && styles.mergeDisabled]}>
                  <View style={[styles.singerCopy, isWideLayout && styles.singerCopyWide]}>
                    <Pressable
                      accessibilityRole={mergeMode ? 'checkbox' : 'button'}
                      accessibilityState={mergeMode ? { checked: isSelected, disabled: !canSelectForMerge } : undefined}
                      accessibilityLabel={mergeMode ? item.name : t('singers.viewSongsFor', { name: item.name })}
                      disabled={mergeMode && !canSelectForMerge}
                      onPress={handlePressSinger}
                      style={({ pressed }) => [pressed && styles.rowPressed]}
                    >
                      <View style={styles.singerNameRow}>
                        <Text style={[styles.singerName, { color: singerNameColor(item.gender) }]}>{item.name}</Text>
                        {singerCenters.map((center) => (
                          <CenterBadge key={center.id} name={center.name} color={center.badgeTextColor} />
                        ))}
                      </View>
                    </Pressable>
                    <Pressable
                      accessible={false}
                      disabled={mergeMode && !canSelectForMerge}
                      onPress={handlePressSinger}
                      style={({ pressed }) => [pressed && styles.rowPressed]}
                    >
                      <View style={styles.singerMetaRow}>
                        <Text numberOfLines={1} style={styles.singerMeta}>
                          {[t(songCount === 1 ? 'common.songCountOne' : 'common.songCountMany', { count: songCount }), localizedGender].filter(Boolean).join('  ·  ')}
                        </Text>
                      </View>
                    </Pressable>
                  </View>
                  {!mergeMode && canManageSinger ? (
                    <View style={[styles.rowActions, isWideLayout ? styles.rowActionsRight : styles.rowActionsBelow]}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={t('songs.editNamed', { name: item.name })}
                        onPress={() => openEditSinger(item)}
                        style={[styles.rowAction, !isWideLayout && styles.rowActionMobile]}
                      >
                        <Pencil color={isWideLayout ? colors.forest : colors.muted} size={16} strokeWidth={1.3} />
                        {isWideLayout ? <Text style={tabScreenStyles.actionHint}>{t('common.edit')}</Text> : null}
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={t('songs.deleteNamed', { name: item.name })}
                        onPress={() => confirmDeleteSinger(item)}
                        disabled={mutatingSingerId === item.id}
                        style={[styles.rowAction, !isWideLayout && styles.rowActionMobile]}
                      >
                        {mutatingSingerId === item.id ? <ActivityIndicator color={colors.rose} size="small" /> : <Trash2 color={colors.rose} size={17} strokeWidth={1.3} />}
                        {isWideLayout ? <Text style={tabScreenStyles.deleteHint}>{t('common.delete')}</Text> : null}
                      </Pressable>
                    </View>
                  ) : null}
                </View>
              </View>
            );
          }}
          ListEmptyComponent={
            <View style={styles.emptyState}>
              {isRefreshing ? <ActivityIndicator color={colors.forest} /> : <UsersRound color={colors.saffron} size={24} />}
              <Text style={styles.emptyTitle}>{error ? t('singers.unableToLoad') : isRefreshing ? t('singers.loadingSingers') : t('singers.noSingersFound')}</Text>
              {error ? <Text style={styles.errorText}>{error}</Text> : null}
            </View>
          }
          contentContainerStyle={[styles.listContent, showIndex && alphabetIndexStyles.listContentWithIndex]}
          ItemSeparatorComponent={() => <View style={tabScreenStyles.separator} />}
          refreshControl={
            <RefreshControl refreshing={isRefreshing} onRefresh={() => void loadDirectory()} tintColor={colors.forest} />
          }
          showsVerticalScrollIndicator={false}
        />
        {showIndex ? <AlphabetIndex available={availableLetters} onSelect={scrollToLetter} accessibilityLabel={t('app.alphabetIndex')} /> : null}
        </View>
        {user && isSingerFormVisible ? (
          <SingerEditorModal
            singer={editingSinger}
            user={user}
            centers={managementCenters}
            onClose={() => setIsSingerFormVisible(false)}
            onSubmit={saveSinger}
          />
        ) : null}
        {user && isMergeModalVisible && selectedSingersForMerge.length >= 2 ? (
          <SingerMergeModal
            selectedSingers={selectedSingersForMerge}
            pitches={pitches}
            centers={managementCenters}
            user={user}
            onClose={() => setIsMergeModalVisible(false)}
            onConfirm={async (targetSingerId, singerIdsToMerge) => {
              const result = await mergeSingers(targetSingerId, singerIdsToMerge);
              exitMergeMode();
              setStatusMessage(
                t('singers.mergeSuccess', {
                  count: result.mergedCount,
                  transferred: result.transferredPitches,
                  duplicates: result.deletedDuplicatePitches,
                }),
              );
              await loadDirectory();
            }}
          />
        ) : null}
      </View>
    </View>
  );
}

function getSingerName(singer: Singer) {
  return singer.name;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.white },
  listScreen: { flex: 1 },
  loadingState: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  loadingLabel: { color: colors.muted, fontSize: 13, marginTop: 12 },
  mergeFab: {
    position: 'absolute',
    top: 4,
    right: 64,
    zIndex: 5,
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#426756',
    alignItems: 'center',
    justifyContent: 'center',
  },
  mergeFabActive: { backgroundColor: colors.saffron },
  mergeToolbar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginHorizontal: 16,
    marginTop: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.forest,
    backgroundColor: colors.sage,
  },
  mergeCount: { color: colors.forestDeep, fontSize: 12, fontWeight: '700' },
  mergeToolbarActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  mergePrimaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    backgroundColor: colors.forest,
  },
  mergePrimaryText: { color: colors.white, fontSize: 12, fontWeight: '700' },
  mergeSecondaryBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
  mergeSecondaryText: { color: colors.ink, fontSize: 12, fontWeight: '600' },
  mergeDisabled: { opacity: 0.45 },
  mergeCheck: { paddingRight: 10, alignItems: 'center', justifyContent: 'center' },
  statusBanner: { marginHorizontal: 16, marginTop: 8, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8, backgroundColor: colors.sage },
  statusText: { color: colors.forestDeep, fontSize: 12, fontWeight: '600' },
  listContent: { flexGrow: 1, backgroundColor: colors.white, paddingHorizontal: 16, paddingBottom: 16 },
  singerRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 6 },
  singerRowSelected: { backgroundColor: colors.sage, borderRadius: 6, paddingHorizontal: 6, marginHorizontal: -6 },
  singerMain: { flex: 1, minWidth: 0, paddingLeft: 0, paddingRight: 0 },
  singerMainWide: { flexDirection: 'row', alignItems: 'center' },
  singerCopy: { minWidth: 0 },
  singerCopyWide: { flex: 1, marginRight: 4 },
  rowActions: { flexDirection: 'row', alignItems: 'flex-start' },
  rowActionsRight: { gap: 6, marginLeft: 8, flexShrink: 0 },
  rowActionsBelow: { gap: 0, marginTop: 2 },
  rowAction: { width: 40, height: 42, alignItems: 'center', justifyContent: 'center', gap: 2 },
  rowActionMobile: { width: 'auto', height: 30, gap: 0, paddingLeft: 0, paddingRight: 10, alignItems: 'flex-start' },
  rowPressed: { opacity: 0.72 },
  singerName: { color: colors.ink, fontSize: 13, lineHeight: 16, fontWeight: '600' },
  singerNameRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  singerMeta: { color: colors.muted, fontSize: 10 },
  singerMetaRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 5, marginTop: 1 },
  emptyState: { alignItems: 'center', paddingHorizontal: 24, paddingVertical: 40 },
  emptyTitle: { color: colors.ink, fontSize: 18, textAlign: 'center', marginTop: 12 },
  errorText: { color: colors.error, fontSize: 12, lineHeight: 18, textAlign: 'center', marginTop: 12 },
});