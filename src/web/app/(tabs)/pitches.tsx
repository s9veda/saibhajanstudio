import { memo, useCallback, useEffect, useMemo, useRef, useState, type Ref } from 'react';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, useWindowDimensions, View, type GestureResponderEvent } from 'react-native';
import { ArrowRight, AudioLines, Check, ChevronDown, ChevronUp, Download, Pencil, Share2, Trash2, X } from 'lucide-react-native';
import { AlphabetIndex, alphabetIndexStyles, compareNames, useAlphabetJump, fg, themed } from '@saicommons/drawer';
import { confirmAction, showAlert } from '../../lib/alerts';
import { useAuth } from '../../contexts/AuthContext';
import { useLiveSession } from '../../contexts/LiveSessionContext';
import { useSongCatalog } from '../../contexts/SongsContext';
import { useTranslation, type TranslateFn } from '../../i18n';
import { PageHeading } from '../../lib/pageHeading';
import { tabScreenStyles } from '../../lib/tabScreenStyles';
import { colors } from '../../lib/theme';
import { keepProgressVisible } from '../../lib/progress';
import { exportPitchCsvToFile, sharePitchCsv } from '../../lib/pitchExport';
import { formatReferencePitch } from '../../lib/pitch';
import { getAccessibleSingerIds, resolveInitialPitchFilters } from '../../lib/pitchFilters';
import { singerNameColor } from '../../lib/singerColors';
import {
  createSingerSongPitch,
  deleteSingerSongPitch,
  fetchAccountCenters,
  fetchSingers,
  fetchSingerSongPitches,
  getCachedAccountCentersSync,
  getCachedSingerSongPitchesSync,
  getCachedSingersSync,
  type AccountCenter,
  type SingerSongPitch,
  type Singer,
  updateSingerSongPitch,
} from '../../lib/singers';
import { AddFab } from '../../components/AddFab';
import { BulkCollapseButtons } from '../../components/BulkCollapseButtons';
import { CenterBadge } from '../../components/CenterBadge';
import { formatCount } from '../../lib/count';
import { PitchEditorModal } from '../../components/PitchEditorModal';
import { SearchBar } from '../../components/SearchBar';
import { PlayIcon } from '../../components/PlayIcon';
import { Text } from '../../components/AppText';
import { openPreview } from '../../lib/openPreview';

const EMPTY_CENTER_IDS: number[] = [];
const EMPTY_CENTERS: AccountCenter[] = [];

type PitchListItem =
  | { kind: 'header'; key: string; group: PitchGroup }
  | { kind: 'row'; key: string; group: PitchGroup; item: SingerSongPitch; showDivider: boolean; isLast: boolean };

type PitchGroup =
  | {
      kind: 'song';
      key: string;
      songId: string;
      rawTitle: string;
      title: string;
      refGents?: string | null;
      refLadies?: string | null;
      items: SingerSongPitch[];
    }
  | {
      kind: 'singer';
      key: string;
      singerId: string;
      rawTitle: string;
      title: string;
      gender?: string;
      centers: AccountCenter[];
      items: SingerSongPitch[];
    };

interface PitchAssignmentRowProps {
  item: SingerSongPitch;
  groupKind: 'song' | 'singer';
  singerGender?: string;
  singerCenters: AccountCenter[];
  refGents?: string | null;
  refLadies?: string | null;
  isInLiveSession: boolean;
  isLiveLoading: boolean;
  showManagementActions: boolean;
  isMutating: boolean;
  showDivider: boolean;
  addSong: (song: { id: string; name: string }, details: { singerId: string; singerName?: string; singerGender?: string; pitch: string }) => Promise<void>;
  removeSong: (songId: string, singerId?: string) => Promise<void>;
  onEdit: (item: SingerSongPitch) => void;
  onDelete: (item: SingerSongPitch) => void;
  t: TranslateFn;
}

function SegmentedToggle<T extends string>({ options, value, onChange }: { options: { value: T; label: string }[]; value: T; onChange: (value: T) => void }) {
  return (
    <View accessibilityRole="radiogroup" style={styles.segment}>
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            key={option.value}
            onPress={() => onChange(option.value)}
            style={[styles.segmentOption, selected && styles.segmentOptionSelected]}
          >
            <Text style={[styles.filterLabel, selected && styles.filterLabelSelected]}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const PitchAssignmentRow = memo(function PitchAssignmentRow({
  item,
  groupKind,
  singerGender,
  singerCenters,
  refGents,
  refLadies,
  isInLiveSession,
  isLiveLoading,
  showManagementActions,
  isMutating,
  showDivider,
  addSong,
  removeSong,
  onEdit,
  onDelete,
  t,
}: PitchAssignmentRowProps) {
  const { width: windowWidth } = useWindowDimensions();
  const isWideLayout = windowWidth >= 720;
  const [isLivePending, setIsLivePending] = useState(false);

  async function toggleLive() {
    setIsLivePending(true);
    try {
      await keepProgressVisible(isInLiveSession
        ? removeSong(item.songId, item.singerId)
        : addSong({ id: item.songId, name: item.songName || t('common.untitledBhajan') }, { singerId: item.singerId, singerName: item.singerName, singerGender, pitch: item.pitch }));
    } catch (cause) {
      showAlert(t('errors.updateLiveFailed'), cause instanceof Error ? cause.message : t('common.pleaseTryAgain'));
    } finally {
      setIsLivePending(false);
    }
  }

  const songLabel = item.songName || t('singers.songFallback');
  const singerLabel = item.singerName || t('singers.singerFallback');
  const openPresentation = (event?: GestureResponderEvent) => openPreview(event, {
    pathname: '/presentation/[id]',
    params: {
      id: 'song',
      songId: item.songId,
      singerName: singerLabel,
      singerGender: singerGender || '',
      pitch: item.pitch,
      returnTo: '/pitches',
      skipExitConfirm: '1',
    },
  });

  return (
    <View style={[styles.pitchRow, showDivider && styles.pitchRowDivider, isWideLayout && styles.pitchRowWide]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('songs.presentNamed', { name: songLabel })}
        onPress={openPresentation}
        style={({ pressed }) => [styles.pitchCopyCol, isWideLayout && styles.pitchCopyColWide, pressed && styles.rowPressed]}
      >
      <View style={styles.pitchTitleWrap}>
        {groupKind === 'song' ? (
          <View style={styles.subRowTitleRow}>
            <Text style={[styles.subRowTitle, { color: singerNameColor(singerGender) }]}>
              {item.singerName || t('singers.singerFallback')}
            </Text>
            {singerCenters.map((center) => (
              <CenterBadge key={center.id} name={center.name} color={center.badgeTextColor} />
            ))}
            <View style={styles.pitchBadgeInline}>
              <Text style={styles.pitchBadgeInlineText}>{formatReferencePitch(item.pitch) || item.pitch}</Text>
            </View>
          </View>
        ) : (
          <Text style={styles.subRowTitle}>{item.songName || t('common.untitledBhajan')} <PlayIcon /></Text>
        )}
      </View>
      {groupKind === 'song' ? null : (
        <View style={styles.pitchBody}>
          <View style={styles.pitchCopy}>
            <View style={styles.refPitchRow}>
              <Text style={styles.refLine}>
                <Text style={styles.gentsLabel}>{t('common.gents')}: </Text>
                {formatReferencePitch(refGents) || t('common.missing')}
                {' · '}
                <Text style={styles.ladiesLabel}>{t('common.ladies')}: </Text>
                {formatReferencePitch(refLadies) || t('common.missing')}
              </Text>
              <Text style={styles.refLine}>·</Text>
              <View style={styles.pitchBadgeInline}>
                <Text style={styles.pitchBadgeInlineText}>{formatReferencePitch(item.pitch) || item.pitch}</Text>
              </View>
            </View>
          </View>
        </View>
      )}
      </Pressable>
      <View style={[styles.pitchActions, isWideLayout ? styles.pitchActionsRight : styles.pitchActionsBelow]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={isInLiveSession
          ? t('pitches.removeForSingerFromLive', { bhajan: songLabel, singer: singerLabel })
          : t('pitches.addForSingerToLive', { bhajan: songLabel, singer: singerLabel })}
        accessibilityState={{ selected: isInLiveSession, disabled: isLivePending || isLiveLoading }}
        disabled={isLivePending || isLiveLoading}
        onPress={() => void toggleLive()}
        style={[styles.liveButton, !isWideLayout && styles.iconButtonMobile, isInLiveSession && styles.liveButtonSelected]}
      >
        {isLivePending
          ? <ActivityIndicator color={fg(isInLiveSession ? colors.white : colors.forest)} size="small" />
          : isInLiveSession ? <Check color={fg(colors.white)} size={17} strokeWidth={1.6} /> : <ArrowRight color={fg(isWideLayout ? colors.forest : colors.muted)} size={18} strokeWidth={1.3} />}
        {isWideLayout ? (
          <Text style={[tabScreenStyles.actionHintMuted, isInLiveSession && styles.selectedActionHint]}>{isInLiveSession ? t('common.live') : t('pitches.addToLive')}</Text>
        ) : null}
      </Pressable>
      {showManagementActions ? (
        <>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('pitches.editPitchFor', { bhajan: songLabel })}
            disabled={!item.id || isMutating}
            onPress={() => onEdit(item)}
            style={[styles.managementButton, !isWideLayout && styles.iconButtonMobile, (!item.id || isMutating) && styles.disabledAction]}
          >
            <Pencil color={fg(isWideLayout ? colors.forest : colors.muted)} size={16} strokeWidth={1.3} />
            {isWideLayout ? <Text style={tabScreenStyles.actionHintMuted}>{t('common.edit')}</Text> : null}
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('pitches.deletePitchFor', { bhajan: songLabel })}
            disabled={!item.id || isMutating}
            onPress={() => onDelete(item)}
            style={[styles.managementButton, !isWideLayout && styles.iconButtonMobile, (!item.id || isMutating) && styles.disabledAction]}
          >
            {isMutating ? <ActivityIndicator color={fg(colors.rose)} size="small" /> : <Trash2 color={fg(colors.rose)} size={17} strokeWidth={1.3} />}
            {isWideLayout ? <Text style={tabScreenStyles.deleteHint}>{t('common.delete')}</Text> : null}
          </Pressable>
        </>
      ) : null}
      </View>
    </View>
  );
});

export default function PitchesScreen() {
  const { songId: routeSongId, singerId: routeSingerId } = useLocalSearchParams<{ songId?: string; singerId?: string }>();
  const initialFilter = resolveInitialPitchFilters(
    typeof routeSongId === 'string' ? routeSongId : undefined,
    typeof routeSingerId === 'string' ? routeSingerId : undefined,
  );
  const { user, isLoading: isAuthLoading } = useAuth();
  const { t } = useTranslation();
  const { width: windowWidth } = useWindowDimensions();
  const isWideLayout = windowWidth >= 720;
  const tRef = useRef(t);
  tRef.current = t;
  const { items: liveItems, isLoading: isLiveLoading, addSong, removeSong } = useLiveSession();
  const { songs } = useSongCatalog();
  const initialPitches = getCachedSingerSongPitchesSync();
  const initialSingers = getCachedSingersSync();
  const initialCenters = getCachedAccountCentersSync();
  const [pitches, setPitches] = useState<SingerSongPitch[]>(() => initialPitches ?? []);
  const [singers, setSingers] = useState<Singer[]>(() => initialSingers ?? []);
  const [centers, setCenters] = useState<AccountCenter[]>(() => initialCenters ?? []);
  const [query, setQuery] = useState('');
  const [selectedSongId, setSelectedSongId] = useState<string>(initialFilter.songId);
  const [selectedSingerId, setSelectedSingerId] = useState<string>(initialFilter.singerId);
  const [pitchScope, setPitchScope] = useState<'mine' | 'all'>(initialFilter.scope);
  const [sortBy, setSortBy] = useState<'song' | 'singer'>(initialFilter.sortBy);
  const [loadedForUser, setLoadedForUser] = useState<string | null>(() =>
    user?.id && initialPitches ? user.id : null,
  );
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPitchFormVisible, setIsPitchFormVisible] = useState(false);
  const [editingPitch, setEditingPitch] = useState<SingerSongPitch | null>(null);
  const [mutatingPitchId, setMutatingPitchId] = useState<string | null>(null);
  const [isExportingPitches, setIsExportingPitches] = useState(false);
  const [collapsedGroupKeys, setCollapsedGroupKeys] = useState<Set<string>>(() => new Set());
  const nextRouteSongId = typeof routeSongId === 'string' ? routeSongId.trim() : '';
  const nextRouteSingerId = typeof routeSingerId === 'string' ? routeSingerId.trim() : '';
  const [syncedRouteParams, setSyncedRouteParams] = useState(() => ({
    songId: nextRouteSongId,
    singerId: nextRouteSingerId,
  }));
  if (nextRouteSongId !== syncedRouteParams.songId || nextRouteSingerId !== syncedRouteParams.singerId) {
    setSyncedRouteParams({ songId: nextRouteSongId, singerId: nextRouteSingerId });
    if (nextRouteSongId) {
      setSelectedSongId(nextRouteSongId);
      setSelectedSingerId('');
      setPitchScope('all');
      setSortBy('song');
    } else if (nextRouteSingerId) {
      setSelectedSingerId(nextRouteSingerId);
      setSelectedSongId('');
      setPitchScope('all');
      setSortBy('singer');
    }
  }

  function toggleGroupCollapsed(groupKey: string) {
    setCollapsedGroupKeys((prev) => {
      const next = new Set(prev);
      if (next.has(groupKey)) {
        next.delete(groupKey);
      } else {
        next.add(groupKey);
      }
      return next;
    });
  }

  function openAddPitch() {
    setEditingPitch(null);
    setIsPitchFormVisible(true);
  }

  const openEditPitch = useCallback((item: SingerSongPitch) => {
    setEditingPitch(item);
    setIsPitchFormVisible(true);
  }, []);

  async function savePitch(input: { songId: string; singerId: string; pitch: string }, existingPitchId?: string) {
    const pitchId = existingPitchId || editingPitch?.id;
    if (pitchId) {
      await updateSingerSongPitch(pitchId, input.pitch);
    } else {
      await createSingerSongPitch(input);
    }
    setIsPitchFormVisible(false);
    await loadPitches();
  }

  const confirmDeletePitch = useCallback((item: SingerSongPitch) => {
    if (!item.id) return;
    confirmAction({
      title: t('pitches.deleteConfirmTitle'),
      message: t('pitches.deleteConfirmBody', {
        bhajan: item.songName || t('pitches.thisSong'),
        singer: item.singerName || t('pitches.thisSinger'),
      }),
      cancelLabel: t('common.cancel'),
      confirmLabel: t('common.delete'),
      destructive: true,
      onConfirm: () => {
        setMutatingPitchId(item.id || null);
        void deleteSingerSongPitch(item.id as string)
          .then(() => {
            setPitches((current) => current.filter((pitch) => pitch.id !== item.id));
            setError(null);
          })
          .catch((cause: unknown) => {
            const message = cause instanceof Error ? cause.message : t('pitches.unableToDelete');
            setError(message);
            showAlert(t('pitches.unableToDelete'), message);
          })
          .finally(() => setMutatingPitchId(null));
      },
    });
  }, [t]);

  const isAdmin = user?.role === 'admin';
  const canManageAllPitches = isAdmin || user?.role === 'editor';

  async function loadPitches() {
    setIsRefreshing(true);
    setError(null);
    try {
      const [loadedPitches, loadedSingers, loadedCenters] = await Promise.all([
        fetchSingerSongPitches({ forceRefresh: true }),
        canManageAllPitches ? fetchSingers({ forceRefresh: true }) : fetchSingers({ forceRefresh: true }).catch(() => []),
        fetchAccountCenters({ forceRefresh: true }).catch(() => []),
      ]);
      setPitches(loadedPitches);
      setSingers(loadedSingers);
      setCenters(loadedCenters);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : t('pitches.unableToLoad');
      if (message.toLocaleLowerCase().includes('authentication')) {
        setError(t('pitches.sessionExpired'));
      } else {
        setError(message);
      }
    } finally {
      setIsRefreshing(false);
    }
  }

  const userId = user?.id;

  useEffect(() => {
    if (!userId) return;
    let isActive = true;
    void Promise.all([
      fetchSingerSongPitches(),
      canManageAllPitches ? fetchSingers() : fetchSingers().catch(() => []),
      fetchAccountCenters().catch(() => []),
    ])
      .then(([loadedPitches, loadedSingers, loadedCenters]) => {
        if (isActive) {
          setPitches(loadedPitches);
          setSingers(loadedSingers);
          setCenters(loadedCenters);
          setError(null);
        }
      })
      .catch((cause: unknown) => {
        if (isActive) setError(cause instanceof Error ? cause.message : tRef.current('pitches.unableToLoad'));
      })
      .finally(() => {
        if (isActive) setLoadedForUser(userId);
      });
    return () => {
      isActive = false;
    };
  }, [userId, canManageAllPitches]);

  const accessibleCenterIds = useMemo(
    () => user?.role === 'editor' ? user.editorFor : user?.centerIds || EMPTY_CENTER_IDS,
    [user],
  );
  const allPitchSingerIds = useMemo(() => getAccessibleSingerIds(singers, user), [singers, user]);
  const singersById = useMemo(() => new Map(singers.map((singer) => [singer.id, singer])), [singers]);
  const songsById = useMemo(() => new Map(songs.map((song) => [song.id, song])), [songs]);
  const centersById = useMemo(() => new Map(centers.map((center) => [center.id, center])), [centers]);
  const resolveSingerCenters = useCallback((singerId: string) => {
    const centerIds = singersById.get(singerId)?.centerIds
      ?? (singerId === user?.id ? user?.centerIds : undefined)
      ?? EMPTY_CENTER_IDS;
    return centerIds
      .map((centerId) => centersById.get(centerId))
      .filter((center): center is AccountCenter => Boolean(center));
  }, [singersById, user?.id, user?.centerIds, centersById]);
  const resolvedPitches = useMemo(() => pitches.map((item) => {
    const songName = item.songName || songsById.get(item.songId)?.name;
    const singerName = item.singerName || singersById.get(item.singerId)?.name || (item.singerId === user?.id ? user.name : undefined);
    if (songName === item.songName && singerName === item.singerName) return item;
    return { ...item, songName, singerName };
  }), [pitches, songsById, singersById, user?.id, user?.name]);
  const scopedPitches = useMemo(() => pitchScope === 'mine'
    ? resolvedPitches.filter((item) => item.singerId === user?.id)
    : isAdmin
      ? resolvedPitches
      : resolvedPitches.filter((item) => allPitchSingerIds.has(item.singerId)),
  [pitchScope, resolvedPitches, user?.id, isAdmin, allPitchSingerIds]);
  function clearEntityFilter() {
    setSelectedSongId('');
    setSelectedSingerId('');
    router.setParams({ songId: '', singerId: '' });
  }

  const normalizedQuery = query.trim().toLocaleLowerCase();
  const visiblePitches = useMemo(() => scopedPitches.filter((item) =>
    (!selectedSongId || item.songId === selectedSongId)
    && (!selectedSingerId || item.singerId === selectedSingerId)
    && [item.songName, item.singerName, item.pitch]
      .filter(Boolean)
      .join(' ')
      .toLocaleLowerCase()
      .includes(normalizedQuery),
  ).sort((first, second) => sortBy === 'singer'
    ? compareNames(first.singerName || '', second.singerName || '') || compareNames(first.songName || '', second.songName || '')
    : compareNames(first.songName || '', second.songName || '') || compareNames(first.singerName || '', second.singerName || '')),
  [scopedPitches, selectedSongId, selectedSingerId, normalizedQuery, sortBy]);
  const groupedPitches = useMemo<PitchGroup[]>(() => {
    const groups = new Map<string, PitchGroup>();
    for (const item of visiblePitches) {
      if (sortBy === 'singer') {
        let group = groups.get(item.singerId);
        if (!group) {
          group = {
            kind: 'singer',
            key: `singer:${item.singerId}`,
            singerId: item.singerId,
            rawTitle: item.singerName || '',
            title: item.singerName || t('singers.singerFallback'),
            gender: singersById.get(item.singerId)?.gender,
            centers: resolveSingerCenters(item.singerId),
            items: [],
          };
          groups.set(item.singerId, group);
        }
        group.items.push(item);
      } else {
        let group = groups.get(item.songId);
        if (!group) {
          const song = songsById.get(item.songId);
          group = {
            kind: 'song',
            key: `song:${item.songId}`,
            songId: item.songId,
            rawTitle: item.songName || '',
            title: item.songName || t('common.untitledBhajan'),
            refGents: song?.refGents,
            refLadies: song?.refLadies,
            items: [],
          };
          groups.set(item.songId, group);
        }
        group.items.push(item);
      }
    }
    return [...groups.values()];
  }, [visiblePitches, sortBy, singersById, songsById, resolveSingerCenters, t]);
  const collapseAllGroups = useCallback(() => {
    setCollapsedGroupKeys(new Set(groupedPitches.map((group) => group.key)));
  }, [groupedPitches]);
  const expandAllGroups = useCallback(() => {
    setCollapsedGroupKeys(new Set());
  }, []);
  const { listRef, windowedItems, availableLetters, scrollToLetter, loadEarlier, loadLater, hasMore, showIndex } = useAlphabetJump(
    groupedPitches,
    getGroupName,
  );
  const livePitchKeys = useMemo(() => new Set(liveItems.map((item) => `${item.songId}|${item.singerId || ''}`)), [liveItems]);
  const showManagementActions = pitchScope === 'mine' || canManageAllPitches;
  const flatPitches = useMemo<PitchListItem[]>(() => {
    const list: PitchListItem[] = [];
    for (const group of windowedItems) {
      list.push({ kind: 'header', key: `header:${group.key}`, group });
      if (collapsedGroupKeys.has(group.key)) continue;
      group.items.forEach((item, idx) => {
        list.push({
          kind: 'row',
          key: `row:${group.key}:${item.id || `${item.songId}-${item.singerId}`}`,
          group,
          item,
          showDivider: idx > 0,
          isLast: idx === group.items.length - 1,
        });
      });
    }
    return list;
  }, [windowedItems, collapsedGroupKeys]);
  const stickyHeaderIndices = useMemo(
    () => flatPitches.reduce<number[]>((indices, entry, index) => {
      if (entry.kind === 'header') indices.push(index);
      return indices;
    }, []),
    [flatPitches],
  );
  const renderGroupHeader = useCallback((group: PitchGroup, isCollapsed: boolean) => {
    const toggle = (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={isCollapsed
          ? t('pitches.expandNamed', { name: group.title })
          : t('pitches.collapseNamed', { name: group.title })}
        accessibilityState={{ expanded: !isCollapsed }}
        onPress={() => toggleGroupCollapsed(group.key)}
        hitSlop={8}
        style={styles.groupExpandButton}
      >
        {isCollapsed
          ? <ChevronDown color={fg(colors.muted)} size={18} strokeWidth={1.6} />
          : <ChevronUp color={fg(colors.muted)} size={18} strokeWidth={1.6} />}
      </Pressable>
    );
    return (
    <View style={[styles.groupHeaderCard, isCollapsed && styles.groupHeaderCollapsed]}>
      {group.kind === 'song' ? (
        <View style={[styles.groupHeaderWide, isWideLayout && styles.groupHeaderRowWide, isCollapsed && styles.groupHeaderInnerCollapsed]}>
          <View style={[styles.groupHeaderCol, isWideLayout && styles.groupHeaderColWide]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('songs.presentNamed', { name: group.title })}
            onPress={(event) => openPreview(event, {
              pathname: '/presentation/[id]',
              params: { id: 'song', songId: group.songId, returnTo: '/pitches', skipExitConfirm: '1' },
            })}
            style={({ pressed }) => [styles.groupTitleWrap, pressed && styles.rowPressed]}
          >
            <Text style={styles.groupSongTitle}>{group.title} <PlayIcon /></Text>
          </Pressable>
            <Pressable
              accessible={false}
              onPress={(event) => openPreview(event, {
                pathname: '/presentation/[id]',
                params: { id: 'song', songId: group.songId, returnTo: '/pitches', skipExitConfirm: '1' },
              })}
              style={({ pressed }) => [styles.groupHeaderMain, pressed && styles.rowPressed]}
            >
              <Text style={styles.groupMeta}>
                <Text style={styles.gentsLabel}>{t('common.gents')}: </Text>
                {formatReferencePitch(group.refGents) || t('common.missing')}
                {'  •  '}
                <Text style={styles.ladiesLabel}>{t('common.ladies')}: </Text>
                {formatReferencePitch(group.refLadies) || t('common.missing')}
              </Text>
            </Pressable>
          </View>
          {toggle}
        </View>
      ) : (
        <View style={[styles.groupHeader, isCollapsed && styles.groupHeaderInnerCollapsed]}>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push({ pathname: '/(tabs)/pitches', params: { singerId: group.singerId } })}
            style={({ pressed }) => [styles.groupHeaderText, pressed && styles.rowPressed]}
          >
          <View style={styles.subRowTitleRow}>
            <Text style={[styles.groupSingerTitle, { color: singerNameColor(group.gender) }]}>{group.title}</Text>
            {group.centers.map((center) => (
              <CenterBadge key={center.id} name={center.name} color={center.badgeTextColor} />
            ))}
          </View>
          <View style={styles.groupMetaRow}>
            <Text numberOfLines={1} style={styles.groupMetaInline}>
              {t(group.items.length === 1 ? 'common.songCountOne' : 'common.songCountMany', { count: group.items.length })}
            </Text>
          </View>
          </Pressable>
          {toggle}
        </View>
      )}
    </View>
    );
  }, [isWideLayout, t]);
  const renderEntry = useCallback(({ item: entry }: { item: PitchListItem }) => {
    if (entry.kind === 'header') return renderGroupHeader(entry.group, collapsedGroupKeys.has(entry.group.key));
    const { group, item } = entry;
    return (
      <View style={[styles.pitchRowCard, entry.isLast && styles.pitchRowCardLast]}>
        <PitchAssignmentRow
          item={item}
          groupKind={group.kind}
          singerGender={singersById.get(item.singerId)?.gender}
          singerCenters={group.kind === 'song' ? resolveSingerCenters(item.singerId) : EMPTY_CENTERS}
          refGents={songsById.get(item.songId)?.refGents}
          refLadies={songsById.get(item.songId)?.refLadies}
          isInLiveSession={livePitchKeys.has(`${item.songId}|${item.singerId}`)}
          isLiveLoading={isLiveLoading}
          showManagementActions={showManagementActions}
          isMutating={mutatingPitchId === item.id}
          showDivider={entry.showDivider}
          addSong={addSong}
          removeSong={removeSong}
          onEdit={openEditPitch}
          onDelete={confirmDeletePitch}
          t={t}
        />
      </View>
    );
  }, [livePitchKeys, isLiveLoading, showManagementActions, mutatingPitchId, addSong, removeSong, openEditPitch, confirmDeletePitch, singersById, songsById, resolveSingerCenters, renderGroupHeader, collapsedGroupKeys, t]);

  if (isAuthLoading || (user && loadedForUser !== user.id)) {
    return (
      <View style={styles.screen}>
        <View style={styles.loadingState}>
          <ActivityIndicator color={fg(colors.forest)} />
          <Text style={styles.loadingLabel}>{t('pitches.openingPitchBook')}</Text>
        </View>
      </View>
    );
  }

  if (!user) return <Redirect href="/(tabs)" />;

  const selectedSongName = selectedSongId
    ? (songsById.get(selectedSongId)?.name || resolvedPitches.find((item) => item.songId === selectedSongId)?.songName || t('pitches.thisSong'))
    : '';
  const selectedSingerName = selectedSingerId
    ? (singersById.get(selectedSingerId)?.name || resolvedPitches.find((item) => item.singerId === selectedSingerId)?.singerName || t('pitches.thisSinger'))
    : '';
  const pitchCountText = formatCount(visiblePitches.length, scopedPitches.length);

  async function handleExportPitches() {
    if (isExportingPitches || visiblePitches.length === 0) return;
    setIsExportingPitches(true);
    try {
      await exportPitchCsvToFile(visiblePitches, t('pitches.exportPitches'));
    } catch (cause) {
      showAlert(t('pitches.unableToExportPitches'), cause instanceof Error ? cause.message : t('common.pleaseTryAgain'));
    } finally {
      setIsExportingPitches(false);
    }
  }

  async function handleSharePitches() {
    if (visiblePitches.length === 0) return;
    try {
      await sharePitchCsv(visiblePitches, t);
    } catch (cause) {
      showAlert(t('pitches.unableToExportPitches'), cause instanceof Error ? cause.message : t('common.pleaseTryAgain'));
    }
  }

  return (
    <View style={styles.screen}>
      <View>
        <PageHeading
          path="/pitches"
          title={t('pitches.heading')}
          detail={pitchScope === 'mine'
            ? user?.name
              ? t('pitches.introMineForUser', { count: pitchCountText, name: user.name })
              : t('pitches.introMine', { count: pitchCountText })
            : isAdmin
              ? t('pitches.introAllCenters', { count: pitchCountText })
              : t('pitches.introAuthorizedCenters', { count: pitchCountText })}
          count={t('header.pitchCount', { count: pitchCountText })}
        />
        <SearchBar label={t('search.pitchesPlaceholder')} value={query} onChangeText={setQuery}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('pitches.exportPitches')}
            accessibilityState={{ disabled: isExportingPitches || visiblePitches.length === 0 }}
            disabled={isExportingPitches || visiblePitches.length === 0}
            onPress={() => void handleExportPitches()}
            style={({ pressed }) => [styles.fab, (isExportingPitches || visiblePitches.length === 0) && styles.disabledAction, pressed && styles.rowPressed]}
          >
            {isExportingPitches ? <ActivityIndicator color="#FFFFFF" size="small" /> : <Download color="#FFFFFF" size={18} strokeWidth={2} />}
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('pitches.sharePitches')}
            accessibilityState={{ disabled: visiblePitches.length === 0 }}
            disabled={visiblePitches.length === 0}
            onPress={() => void handleSharePitches()}
            style={({ pressed }) => [styles.fab, visiblePitches.length === 0 && styles.disabledAction, pressed && styles.rowPressed]}
          >
            <Share2 color="#FFFFFF" size={18} strokeWidth={2} />
          </Pressable>
          {pitchScope === 'mine' || canManageAllPitches ? <AddFab label={t('pitches.addPitch')} onPress={openAddPitch} /> : null}
        </SearchBar>
        <View style={styles.filterBar}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterScroll} contentContainerStyle={styles.filterRow}>
          <Text style={styles.groupLabel}>{t('pitches.filterGroupLabel')}</Text>
          <SegmentedToggle
            options={[{ value: 'mine', label: t('pitches.scopeMine') }, { value: 'all', label: t('pitches.scopeAll') }]}
            value={pitchScope}
            onChange={setPitchScope}
          />
          <Text style={[styles.groupLabel, styles.groupLabelSpaced]}>{t('pitches.sortGroupLabel')}</Text>
          <SegmentedToggle
            options={[{ value: 'song', label: t('pitches.sortSongSinger') }, { value: 'singer', label: t('pitches.sortSingerSong') }]}
            value={sortBy}
            onChange={setSortBy}
          />
        </ScrollView>
        {groupedPitches.length > 0 ? (
          <BulkCollapseButtons onCollapseAll={collapseAllGroups} onExpandAll={expandAllGroups} />
        ) : null}
        </View>
        {selectedSongId || selectedSingerId ? (
          <View style={styles.songFilterBar}>
            <View style={styles.songFilterPill}>
              <AudioLines color={fg(colors.muted)} size={13} strokeWidth={2} />
              <Text numberOfLines={1} style={styles.songFilterText}>
                {selectedSongId
                  ? t('pitches.filteredBySong', { name: selectedSongName })
                  : t('pitches.filteredBySinger', { name: selectedSingerName })}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={selectedSongId ? t('pitches.clearSongFilter') : t('pitches.clearSingerFilter')}
                hitSlop={8}
                onPress={clearEntityFilter}
                style={({ pressed }) => [styles.clearFilterButton, pressed && styles.rowPressed]}
              >
                <X color={fg(colors.muted)} size={14} strokeWidth={2.2} />
              </Pressable>
            </View>
          </View>
        ) : null}
      </View>
      <View style={alphabetIndexStyles.listArea}>
      <FlatList
        ref={listRef as unknown as Ref<FlatList<PitchListItem>>}
        style={styles.pitchList}
        data={flatPitches}
        stickyHeaderIndices={stickyHeaderIndices}
        onStartReached={loadEarlier}
        onStartReachedThreshold={0.5}
        onEndReached={loadLater}
        onEndReachedThreshold={2}
        maintainVisibleContentPosition={{ minIndexForVisible: 0 }}
        keyExtractor={(entry) => entry.key}
        renderItem={renderEntry}
        initialNumToRender={12}
        maxToRenderPerBatch={8}
        windowSize={5}
        updateCellsBatchingPeriod={30}
        ListEmptyComponent={
          <View style={styles.emptyState}>
            {isRefreshing ? <ActivityIndicator color={fg(colors.forest)} /> : <AudioLines color={fg(colors.saffron)} size={23} />}
            <Text style={styles.emptyTitle}>
              {error || (isRefreshing
                ? t('pitches.loadingPitches')
                : selectedSongId
                  ? t('pitches.noPitchesForSong', { name: selectedSongName })
                  : selectedSingerId
                    ? t('pitches.noPitchesForSinger', { name: selectedSingerName })
                    : t('pitches.noPitchesFound'))}
            </Text>
          </View>
        }
        ListFooterComponent={hasMore ? <ActivityIndicator color={fg(colors.forest)} style={styles.loadingMore} /> : undefined}
        contentContainerStyle={[styles.listContent, groupedPitches.length === 0 && styles.emptyListContent, showIndex && styles.listContentWithIndex]}
        refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={() => void loadPitches()} tintColor={fg(colors.forest)} />}
        showsVerticalScrollIndicator={false}
      />
      {showIndex ? <AlphabetIndex available={availableLetters} onSelect={scrollToLetter} accessibilityLabel={t('app.alphabetIndex')} /> : null}
      </View>
      {user && isPitchFormVisible ? (
        <PitchEditorModal
          visible
          pitch={editingPitch}
          defaultSongId={selectedSongId || undefined}
          defaultSingerId={selectedSingerId || undefined}
          scope={pitchScope}
          user={user}
          songs={songs}
          singers={pitchScope === 'all' && !isAdmin ? singers.filter((singer) => singer.centerIds.some((centerId) => accessibleCenterIds.includes(centerId))) : singers}
          existingPitches={pitches}
          onClose={() => setIsPitchFormVisible(false)}
          onSubmit={savePitch}
        />
      ) : null}
    </View>
  );
}

function getGroupName(group: PitchGroup) {
  return group.rawTitle;
}

const styles = themed(StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.white },
  pitchList: { flex: 1 },
  loadingState: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  loadingLabel: { color: colors.muted, fontSize: 13, marginTop: 12 },
  fab: { width: 38, height: 38, borderRadius: 19, backgroundColor: '#006D6D', alignItems: 'center', justifyContent: 'center' },
  filterBar: { flexDirection: 'row', alignItems: 'center', paddingRight: 16 },
  filterScroll: { flex: 1 },
  filterRow: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 16, paddingTop: 8, paddingBottom: 10, gap: 6 },
  segment: { flexDirection: 'row', backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line, borderRadius: 16, padding: 2 },
  segmentOption: { minHeight: 27, paddingHorizontal: 7, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  segmentOptionSelected: { backgroundColor: '#ECECEC' },
  groupLabel: { color: colors.muted, fontSize: 12, fontWeight: '400' },
  groupLabelSpaced: { marginLeft: 8 },
  filterLabel: { color: colors.muted, fontSize: 12, fontWeight: '400' },
  filterLabelSelected: { color: colors.ink },
  songFilterBar: { paddingHorizontal: 16, paddingBottom: 10, alignItems: 'center' },
  songFilterPill: { maxWidth: '100%', flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line, borderRadius: 14, paddingLeft: 10, paddingRight: 6, paddingVertical: 5 },
  songFilterText: { flexShrink: 1, color: colors.muted, fontSize: 12, fontWeight: '400' },
  clearFilterButton: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  listContent: { backgroundColor: colors.white, paddingHorizontal: 16, paddingBottom: 16 },
  listContentWithIndex: { paddingRight: 48 },
  emptyListContent: { flexGrow: 1, justifyContent: 'center' },
  groupHeaderCard: { backgroundColor: '#F4F5F5', borderTopWidth: 2, marginHorizontal: 8, borderLeftWidth: 2, borderRightWidth: 2, borderColor: colors.line },
  groupHeaderCollapsed: { marginBottom: 22, borderBottomWidth: 2, borderColor: colors.line },
  groupHeaderInnerCollapsed: { borderBottomWidth: 0 },
  groupHeaderText: { flex: 1, minWidth: 0 },
  groupExpandButton: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  pitchRowCard: { backgroundColor: colors.white, marginHorizontal: 8, borderLeftWidth: 2, borderRightWidth: 2, borderColor: colors.line },
  pitchRowCardLast: { borderBottomWidth: 2, borderColor: colors.line, marginBottom: 22 },
  groupHeader: { flexDirection: 'row', alignItems: 'center', paddingLeft: 12, paddingRight: 8, paddingVertical: 6, backgroundColor: '#F4F5F5', borderBottomWidth: 1, borderBottomColor: colors.line },
  groupTitleWrap: { paddingHorizontal: 12, paddingTop: 10, paddingBottom: 0, backgroundColor: '#F4F5F5' },
  groupHeaderWide: { flexDirection: 'row', alignItems: 'flex-start', backgroundColor: '#F4F5F5', borderBottomWidth: 1, borderBottomColor: colors.line, paddingRight: 8 },
  groupHeaderRowWide: { flexDirection: 'row', alignItems: 'flex-start' },
  groupHeaderCol: { flex: 1, minWidth: 0 },
  groupHeaderColWide: { flex: 1, minWidth: 0 },
  groupHeaderMain: { flex: 1, minWidth: 0, paddingHorizontal: 12, paddingTop: 0, paddingBottom: 8 },
  groupSongTitle: { color: colors.ink, fontSize: 13, fontWeight: '700', lineHeight: 17 },
  groupSingerTitle: { fontSize: 14, fontWeight: '700', lineHeight: 18 },
  groupMeta: { color: colors.muted, fontSize: 10, lineHeight: 14, marginTop: 0 },
  groupMetaRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginTop: 0 },
  groupMetaInline: { color: colors.muted, fontSize: 10, lineHeight: 14 },
  pitchRow: { paddingLeft: 12, paddingRight: 4, paddingVertical: 6 },
  pitchRowDivider: { borderTopWidth: 1, borderTopColor: colors.line },
  pitchRowWide: { flexDirection: 'row', alignItems: 'center' },
  pitchCopyCol: { justifyContent: 'center' },
  pitchCopyColWide: { flex: 1, minWidth: 0 },
  pitchTitleWrap: { paddingRight: 8, paddingBottom: 0 },
  pitchBody: { flexDirection: 'row', alignItems: 'center' },
  pitchActions: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  pitchActionsRight: { flexShrink: 0, marginLeft: 8 },
  pitchActionsBelow: { marginTop: 2, gap: 0 },
  iconButtonMobile: { width: 'auto', height: 30, gap: 0, paddingLeft: 0, paddingRight: 10, alignItems: 'flex-start' },
  liveButton: { width: 40, height: 42, alignItems: 'center', justifyContent: 'center', gap: 2 },
  liveButtonSelected: { backgroundColor: colors.forest },
  managementButton: { width: 40, height: 42, alignItems: 'center', justifyContent: 'center', gap: 2 },
  selectedActionHint: { color: colors.white },
  disabledAction: { opacity: 0.35 },
  rowPressed: { opacity: 0.72 },
  pitchCopy: { flex: 1, minWidth: 0, paddingRight: 6 },
  subRowTitleRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  subRowTitle: { color: colors.ink, fontSize: 12, fontWeight: '400', lineHeight: 16 },
  refPitchRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginTop: 0 },
  refLine: { color: colors.muted, fontSize: 10, lineHeight: 14, flexShrink: 1 },
  pitchBadge: { minWidth: 36, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, backgroundColor: '#4B5563', alignItems: 'center', justifyContent: 'center' },
  pitchBadgeText: { color: '#FFFFFF', fontSize: 12, fontWeight: '400' },
  pitchBadgeInline: { paddingHorizontal: 6, paddingVertical: 1, borderRadius: 5, backgroundColor: '#4B5563', alignItems: 'center', justifyContent: 'center' },
  pitchBadgeInlineText: { color: '#FFFFFF', fontSize: 10, fontWeight: '400', lineHeight: 14 },
  gentsLabel: { color: '#008B8B' },
  ladiesLabel: { color: '#DB2777' },
  loadingMore: { paddingVertical: 14 },
  emptyState: { alignItems: 'center', paddingHorizontal: 24, paddingVertical: 40 },
  emptyTitle: { color: colors.ink, fontSize: 14, textAlign: 'center', marginTop: 12 },
}));