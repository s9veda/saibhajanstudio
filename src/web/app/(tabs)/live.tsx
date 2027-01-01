import { MultiSelectDropdown, type MultiSelectOption, fg, themed } from '@saicommons/drawer';
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowDownToLine, ArrowUp, ArrowUpToLine, Download, FolderOpen, Play, Save, Share2, Trash2 } from 'lucide-react-native';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { BottomSheetModal } from '../../components/BottomSheetModal';
import { CenterBadge } from '../../components/CenterBadge';
import { SearchBar } from '../../components/SearchBar';
import { SessionTemplatePicker } from '../../components/SessionTemplatePicker';
import { useAuth } from '../../contexts/AuthContext';
import { liveSessionItemKey, useLiveSession } from '../../contexts/LiveSessionContext';
import { useSongCatalog } from '../../contexts/SongsContext';
import { useTranslation } from '../../i18n';
import { confirmAction, showAlert } from '../../lib/alerts';
import { parseLiveSessionFile, resolveLoadedLiveItems } from '../../lib/liveSessionFile';
import { exportLiveSessionToFile, pickAndReadLiveSessionFile } from '../../lib/liveSessionIo';
import {
  fetchPresentationTemplates,
  filterTemplatesForUser,
  getCachedPresentationTemplatesSync,
  resolveDefaultSessionCenterIds,
  savePresentationSession,
  type PresentationTemplate,
} from '../../lib/presentation';
import {
  fetchAccountCenters,
  fetchSingers,
  getCachedAccountCentersSync,
  getCachedSingersSync,
  type AccountCenter,
  type Singer,
} from '../../lib/singers';
import { PageHeading } from '../../lib/pageHeading';
import { tabScreenStyles } from '../../lib/tabScreenStyles';
import { colors } from '../../lib/theme';
import { buildLiveShareMessage } from '../../lib/liveShare';
import { shareContent } from '../../lib/shareSong';
import { formatCount } from '../../lib/count';
import { formatReferencePitch } from '../../lib/pitch';
import { formatTagLabel } from '../../lib/songFilters';
import { singerNameColor } from '../../lib/singerColors';
import { PlayIcon } from '../../components/PlayIcon';
import { Text } from '../../components/AppText';
import { openPreview } from '../../lib/openPreview';

export default function LiveScreen() {
  const { user } = useAuth();
  const { t } = useTranslation();
  const { width: windowWidth } = useWindowDimensions();
  const isWideLayout = windowWidth >= 720;
  const { items, isLoading, moveSong, moveSongTo, removeItem, replaceItems, clearSession } = useLiveSession();
  const { songs } = useSongCatalog();
  const [showSaveModal, setShowSaveModal] = useState(false);
  const [sessionName, setSessionName] = useState('');
  const [centers, setCenters] = useState<AccountCenter[]>(() => getCachedAccountCentersSync() ?? []);
  const [templates, setTemplates] = useState<PresentationTemplate[]>(() => getCachedPresentationTemplatesSync() ?? []);
  const [selectedCenterIds, setSelectedCenterIds] = useState<number[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isSavingFile, setIsSavingFile] = useState(false);
  const [isLoadingFile, setIsLoadingFile] = useState(false);
  const [pendingItemAction, setPendingItemAction] = useState<string | null>(null);
  const [isClearing, setIsClearing] = useState(false);
  const [query, setQuery] = useState('');
  const [singers, setSingers] = useState<Singer[]>(() => getCachedSingersSync() ?? []);
  const userId = user?.id;
  useEffect(() => {
    if (!userId) return;
    let isActive = true;
    void fetchSingers()
      .then((loaded) => {
        if (isActive) setSingers(loaded);
      })
      .catch(() => {});
    void fetchAccountCenters()
      .then((loaded) => {
        if (isActive) setCenters(loaded);
      })
      .catch(() => {});
    return () => {
      isActive = false;
    };
  }, [userId]);
  const singersById = useMemo(() => new Map(singers.map((singer) => [singer.id, singer])), [singers]);
  const centersById = useMemo(() => new Map(centers.map((center) => [center.id, center])), [centers]);
  const songsById = useMemo(() => new Map(songs.map((song) => [song.id, song])), [songs]);
  const visibleItems = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return items;
    return items.filter((item) => [item.songName, item.singerName, item.pitch, item.deity, item.language].some((value) => value?.toLowerCase().includes(needle)));
  }, [items, query]);
  const canSaveSession = user?.role === 'editor' || user?.role === 'admin';
  const isAdmin = user?.role === 'admin';
  const editableCenterIds = useMemo(() => user?.editorFor || [], [user?.editorFor]);
  const selectableCenters = useMemo(
    () => (isAdmin ? centers : centers.filter((center) => editableCenterIds.includes(center.id))),
    [isAdmin, centers, editableCenterIds],
  );
  const centerOptions = useMemo<MultiSelectOption<number>[]>(
    () =>
      selectableCenters.map((center) => ({
        id: center.id,
        label: center.name,
        color: center.badgeTextColor || colors.forest,
      })),
    [selectableCenters],
  );
  const selectedCenterSet = useMemo(() => new Set(selectedCenterIds), [selectedCenterIds]);
  const accessibleTemplates = useMemo(
    () => filterTemplatesForUser(templates, user),
    [templates, user],
  );

  function openSaveModal() {
    setSaveError(null);
    const defaultCenters = resolveDefaultSessionCenterIds(user);
    const initialCenters = isAdmin
      ? defaultCenters
      : defaultCenters.filter((id) => editableCenterIds.includes(id));
    setSelectedCenterIds(initialCenters);
    setSelectedTemplateId(null);
    setShowSaveModal(true);
    if (canSaveSession) {
      void fetchAccountCenters()
        .then((loaded) => {
          if (loaded.length > 0) setCenters(loaded);
        })
        .catch(() => {});
      void fetchPresentationTemplates()
        .then((loaded) => setTemplates(loaded))
        .catch(() => {});
    }
  }

  async function runItemAction(actionKey: string, action: () => Promise<void>) {
    setPendingItemAction(actionKey);
    try {
      await action();
    } catch (cause) {
      showAlert(t('errors.updateLiveFailed'), cause instanceof Error ? cause.message : t('common.pleaseTryAgain'));
    } finally {
      setPendingItemAction(null);
    }
  }

  async function clearLiveSession() {
    setIsClearing(true);
    try {
      await clearSession();
    } catch (cause) {
      showAlert(t('live.unableToClear'), cause instanceof Error ? cause.message : t('common.pleaseTryAgain'));
    } finally {
      setIsClearing(false);
    }
  }

  async function saveSession() {
    if (!sessionName.trim()) {
      setSaveError(t('live.enterSessionNameError'));
      return;
    }
    setIsSaving(true);
    setSaveError(null);
    try {
      await savePresentationSession(
        sessionName,
        items.map(({ songId, singerId, pitch }) => ({ songId, singerId, pitch })),
        {
          centerIds: selectedCenterIds,
          templateId: selectedTemplateId,
          createdBy: user?.email,
        },
      );
      setSessionName('');
      setSelectedCenterIds([]);
      setSelectedTemplateId(null);
      setShowSaveModal(false);
    } catch (cause) {
      setSaveError(cause instanceof Error ? cause.message : t('live.unableToSaveSession'));
    } finally {
      setIsSaving(false);
    }
  }

  async function saveSessionToFile() {
    if (!items.length) return;
    setIsSavingFile(true);
    setSaveError(null);
    try {
      await exportLiveSessionToFile(items, t('live.saveSessionLabel'));
      setShowSaveModal(false);
    } catch (cause) {
      setSaveError(cause instanceof Error ? cause.message : t('live.unableToExportFile'));
    } finally {
      setIsSavingFile(false);
    }
  }

  async function loadSessionFromFile() {
    setIsLoadingFile(true);
    try {
      const picked = await pickAndReadLiveSessionFile();
      if (!picked) return;
      const rows = parseLiveSessionFile(picked.content);
      if (!rows.length) {
        showAlert(t('live.unableToLoadFile'), t('live.noValidSongsInFile'));
        return;
      }
      const singers = user
        ? (getCachedSingersSync() ?? (await fetchSingers().catch(() => [])))
        : [];
      const { items: nextItems, skippedCount } = resolveLoadedLiveItems(rows, songs, singers);
      if (!nextItems.length) {
        showAlert(t('live.unableToLoadFile'), t('live.noValidSongsInFile'));
        return;
      }

      const applyLoadedItems = () => {
        void replaceItems(nextItems)
          .then(() => {
            if (skippedCount > 0) {
              showAlert(
                t('live.loadedWithSkippedTitle'),
                t('live.loadedWithSkippedBody', { loaded: nextItems.length, skipped: skippedCount }),
              );
            }
          })
          .catch((cause: unknown) => {
            showAlert(t('live.unableToLoadFile'), cause instanceof Error ? cause.message : t('common.pleaseTryAgain'));
          });
      };

      if (items.length > 0) {
        confirmAction({
          title: t('live.loadFileConfirmTitle'),
          message: t('live.loadFileConfirmBody'),
          cancelLabel: t('common.cancel'),
          confirmLabel: t('common.load'),
          onConfirm: applyLoadedItems,
        });
      } else {
        applyLoadedItems();
      }
    } catch (cause) {
      showAlert(t('live.unableToLoadFile'), cause instanceof Error ? cause.message : t('common.pleaseTryAgain'));
    } finally {
      setIsLoadingFile(false);
    }
  }

  return (
    <View style={styles.screen}>
      {items.length ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('live.shareSession')}
          onPress={() => void shareContent({ message: buildLiveShareMessage(items, t), title: t('live.heading') }, t)}
          style={({ pressed }) => [styles.clearFab, styles.shareFab, pressed && styles.pressed]}
        >
          <Share2 color={fg(colors.white)} size={14} />
          <Text style={styles.clearFabLabel}>{t('common.share')}</Text>
        </Pressable>
      ) : null}
      {items.length ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('live.clearSession')}
          disabled={isClearing}
          onPress={() => void clearLiveSession()}
          style={({ pressed }) => [styles.clearFab, pressed && styles.pressed]}
        >
          {isClearing ? <ActivityIndicator color={fg(colors.white)} size="small" /> : <Trash2 color={fg(colors.white)} size={14} />}
          <Text style={styles.clearFabLabel}>{isClearing ? t('common.wait') : t('common.clear')}</Text>
        </Pressable>
      ) : null}
      <PageHeading
        path="/live"
        title={t('live.heading')}
        detail={items.length
          ? t(items.length === 1 ? 'live.introCountOne' : 'live.introCountMany', {
            count: formatCount(visibleItems.length, items.length),
          })
          : t('live.introEmpty')}
        count={items.length
          ? t(items.length === 1 ? 'common.songCountOne' : 'common.songCountMany', { count: formatCount(visibleItems.length, items.length) })
          : undefined}
      />
      <SearchBar label={t('search.liveQueue')} value={query} onChangeText={setQuery} />
      <FlatList
        data={visibleItems}
        keyExtractor={liveSessionItemKey}
        contentContainerStyle={[styles.listContent, items.length === 0 && styles.emptyListContent]}
        ItemSeparatorComponent={() => <View style={styles.rowGap} />}
        renderItem={({ item }) => {
          const index = items.indexOf(item);
          const itemKey = liveSessionItemKey(item);
          const upKey = `${itemKey}:up`;
          const downKey = `${itemKey}:down`;
          const topKey = `${itemKey}:top`;
          const bottomKey = `${itemKey}:bottom`;
          const removeKey = `${itemKey}:remove`;
          const song = songsById.get(item.songId);
          const singerPitch = item.pitch ? formatReferencePitch(item.pitch) || item.pitch : '';
          const tags = [item.deity || song?.deity, item.language || song?.language]
            .filter(Boolean)
            .map((value) => formatTagLabel(value as string))
            .join(' · ');
          const singerCenterIds = user && item.singerId
            ? singersById.get(item.singerId)?.centerIds ?? (item.singerId === user.id ? user.centerIds : undefined) ?? []
            : [];
          const singerCenters = singerCenterIds
            .map((centerId) => centersById.get(centerId))
            .filter((center): center is AccountCenter => Boolean(center));
          return (
            <View style={[styles.songRow, isWideLayout && styles.songRowWide]}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('songs.presentNamed', { name: item.songName })}
              onPress={(event) => openPreview(event, {
                pathname: '/presentation/[id]',
                params: {
                  id: 'song',
                  songId: item.songId,
                  singerName: item.singerName || '',
                  singerGender: item.singerGender || '',
                  pitch: item.pitch || '',
                  returnTo: '/live',
                  skipExitConfirm: '1',
                },
              })}
              style={({ pressed }) => [styles.songContent, pressed && styles.pressed]}
            >
            <View style={styles.songTitleRow}>
              <Text style={styles.position}>{String(index + 1).padStart(2, '0')}</Text>
              <Text style={styles.songTitle}>{item.songName} <PlayIcon /></Text>
            </View>
            <View style={styles.songBody}>
            <View style={styles.songCopy}>
              <Text numberOfLines={1} style={styles.songSubtitle}>{tags || t('common.saiBhajan')}</Text>
              <Text numberOfLines={1} style={styles.pitchLine}>
                <Text style={styles.gentsLabel}>{t('common.gents')}: </Text>
                {formatReferencePitch(song?.refGents) || 'NA'}
                {' · '}
                <Text style={styles.ladiesLabel}>{t('common.ladies')}: </Text>
                {formatReferencePitch(song?.refLadies) || 'NA'}
              </Text>
              {item.singerName || singerPitch ? (
                <View style={styles.singerRow}>
                  {item.singerName ? <Text style={[styles.singerName, { color: fg(singerNameColor(item.singerGender)) }]}>{item.singerName}</Text> : null}
                  {singerCenters.map((center) => (
                    <CenterBadge key={center.id} name={center.name} color={center.badgeTextColor} />
                  ))}
                  {singerPitch ? (
                    <View style={styles.pitchBadgeInline}>
                      <Text style={styles.pitchBadgeInlineText}>{singerPitch}</Text>
                    </View>
                  ) : null}
                </View>
              ) : null}
            </View>
            </View>
            </Pressable>
            <View style={[tabScreenStyles.rowActions, styles.songActions, isWideLayout ? styles.songActionsRight : styles.songActionsBelow]}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('live.moveToTop', { name: item.songName })}
                accessibilityState={{ disabled: index === 0 || pendingItemAction !== null }}
                disabled={index === 0 || pendingItemAction !== null}
                onPress={() => void runItemAction(topKey, () => moveSongTo(itemKey, 'top'))}
                style={[styles.jumpButton, !isWideLayout && styles.iconButtonMobile, (index === 0 || pendingItemAction !== null) && styles.disabledButton]}
              >
                {pendingItemAction === topKey ? <ActivityIndicator color={fg(colors.ink)} size="small" /> : <ArrowUpToLine color={fg(isWideLayout ? colors.forest : colors.muted)} size={17} strokeWidth={1.3} />}
                {isWideLayout ? <Text style={styles.jumpActionLabel}>{t('live.top')}</Text> : null}
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('live.moveUp', { name: item.songName })}
                accessibilityState={{ disabled: index === 0 || pendingItemAction !== null }}
                disabled={index === 0 || pendingItemAction !== null}
                onPress={() => void runItemAction(upKey, () => moveSong(itemKey, -1))}
                style={[styles.iconButton, !isWideLayout && styles.iconButtonMobile, (index === 0 || pendingItemAction !== null) && styles.disabledButton]}
              >
                {pendingItemAction === upKey ? <ActivityIndicator color={fg(colors.ink)} size="small" /> : <ArrowUp color={fg(isWideLayout ? colors.forest : colors.muted)} size={17} strokeWidth={1.3} />}
                {isWideLayout ? <Text style={styles.rowActionLabel}>{t('live.up')}</Text> : null}
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('live.moveDown', { name: item.songName })}
                accessibilityState={{ disabled: index === items.length - 1 || pendingItemAction !== null }}
                disabled={index === items.length - 1 || pendingItemAction !== null}
                onPress={() => void runItemAction(downKey, () => moveSong(itemKey, 1))}
                style={[styles.iconButton, !isWideLayout && styles.iconButtonMobile, (index === items.length - 1 || pendingItemAction !== null) && styles.disabledButton]}
              >
                {pendingItemAction === downKey ? <ActivityIndicator color={fg(colors.ink)} size="small" /> : <ArrowDown color={fg(isWideLayout ? colors.forest : colors.muted)} size={17} strokeWidth={1.3} />}
                {isWideLayout ? <Text style={styles.rowActionLabel}>{t('live.down')}</Text> : null}
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('live.moveToBottom', { name: item.songName })}
                accessibilityState={{ disabled: index === items.length - 1 || pendingItemAction !== null }}
                disabled={index === items.length - 1 || pendingItemAction !== null}
                onPress={() => void runItemAction(bottomKey, () => moveSongTo(itemKey, 'bottom'))}
                style={[styles.jumpButton, !isWideLayout && styles.iconButtonMobile, (index === items.length - 1 || pendingItemAction !== null) && styles.disabledButton]}
              >
                {pendingItemAction === bottomKey ? <ActivityIndicator color={fg(colors.ink)} size="small" /> : <ArrowDownToLine color={fg(isWideLayout ? colors.forest : colors.muted)} size={17} strokeWidth={1.3} />}
                {isWideLayout ? <Text style={styles.jumpActionLabel}>{t('live.bottom')}</Text> : null}
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={item.singerName
                  ? t('pitches.removeForSingerFromLive', { bhajan: item.songName, singer: item.singerName })
                  : t('songs.removeNamedFromLive', { name: item.songName })}
                accessibilityState={{ disabled: pendingItemAction !== null }}
                disabled={pendingItemAction !== null}
                onPress={() => confirmAction({
                  title: t('live.removeSongTitle'),
                  message: t('live.removeSongBody', { name: item.songName }),
                  cancelLabel: t('common.cancel'),
                  confirmLabel: t('common.remove'),
                  destructive: true,
                  onConfirm: () => runItemAction(removeKey, () => removeItem(itemKey)),
                })}
                style={[styles.removeButton, !isWideLayout && styles.iconButtonMobile]}
              >
                {pendingItemAction === removeKey ? <ActivityIndicator color={fg(colors.rose)} size="small" /> : <Trash2 color={fg(colors.rose)} size={17} strokeWidth={1.3} />}
                {isWideLayout ? <Text numberOfLines={1} style={styles.deleteActionLabel}>{t('common.remove')}</Text> : null}
              </Pressable>
            </View>
            </View>
          );
        }}
        ListEmptyComponent={(
          <View style={styles.emptyState}>
            <Text style={styles.emptyTitle}>{isLoading ? t('live.loadingQueue') : t('live.emptyQueueTitle')}</Text>
            <Text style={styles.emptyBody}>{t('live.emptyQueueBody')}</Text>
            <Pressable accessibilityRole="button" onPress={() => router.navigate('/')} style={styles.browseButton}>
              <Text style={styles.browseLabel}>{t('live.browseSongs')}</Text>
            </Pressable>
          </View>
        )}
        showsVerticalScrollIndicator={false}
      />
      <View style={styles.footer}>
        <View style={styles.footerActions}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('live.loadFromFileLabel')}
            disabled={isLoadingFile}
            onPress={() => void loadSessionFromFile()}
            style={[styles.loadFileButton, isLoadingFile && styles.presentButtonDisabled]}
          >
            {isLoadingFile ? <ActivityIndicator color={fg(colors.forestDeep)} size="small" /> : <FolderOpen color={fg(colors.forestDeep)} size={14} />}
            <Text style={styles.loadFileLabel}>{t('common.load')}</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('live.saveSessionLabel')}
            disabled={!items.length || isSavingFile}
            onPress={openSaveModal}
            style={[styles.saveButton, (!items.length || isSavingFile) && styles.presentButtonDisabled]}
          >
            <Save color={fg(colors.white)} size={14} />
            <Text style={styles.saveLabel}>{t('common.save')}</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('live.presentWithCount', { count: items.length })}
            disabled={!items.length}
            onPress={(event) => openPreview(event, { pathname: '/presentation/[id]', params: { id: 'live' } })}
            style={[styles.presentButton, !items.length && styles.presentButtonDisabled]}
          >
            <Play color={fg(colors.white)} fill={colors.white} size={14} />
            <Text style={styles.presentLabel}>{t('common.present')} {items.length ? `(${items.length})` : ''}</Text>
          </Pressable>
        </View>
      </View>
      <BottomSheetModal
        visible={showSaveModal}
        title={t('live.saveSessionLabel')}
        onClose={() => setShowSaveModal(false)}
        closeLabel={t('common.close')}
        backdropLabel={t('live.closeSaveDialog')}
      >
            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            <Pressable
              accessibilityRole="button"
              disabled={isSavingFile || isSaving}
              onPress={() => void saveSessionToFile()}
              style={[styles.saveFileButton, (isSavingFile || isSaving) && styles.presentButtonDisabled]}
            >
              {isSavingFile ? <ActivityIndicator color={fg(colors.forestDeep)} size="small" /> : <Download color={fg(colors.forestDeep)} size={17} />}
              <Text style={styles.saveFileLabel}>{t('live.saveToFileButton')}</Text>
            </Pressable>
            <Text style={styles.saveFileHint}>{t('live.saveToFileHint')}</Text>
            {canSaveSession ? (
              <View style={styles.presentationsSection}>
                <Text style={styles.sectionLabel}>{t('live.saveToPresentations')}</Text>
                <TextInput
                  accessibilityLabel={t('live.sessionName')}
                  autoCapitalize="sentences"
                  onChangeText={setSessionName}
                  onSubmitEditing={() => void saveSession()}
                  placeholder={t('live.sessionName')}
                  placeholderTextColor={fg(colors.muted)}
                  returnKeyType="done"
                  style={styles.nameInput}
                  value={sessionName}
                />

                <Text style={styles.fieldLabel}>{t('presentations.centersLabel')}</Text>
                <Text style={styles.fieldHint}>{t('presentations.centersHint')}</Text>
                <MultiSelectDropdown<number>
                  options={centerOptions}
                  selected={selectedCenterSet}
                  onChange={(next) => setSelectedCenterIds(Array.from(next))}
                  disabled={isSaving || isSavingFile}
                  title={t('presentations.centersLabel')}
                  hint={t('presentations.centersHint')}
                  placeholder={t('templates.allCentersBadge')}
                  multipleText={t('presentations.centersSelected', { count: '{count}' })}
                  emptyText={t('singers.noCentersAvailable')}
                  accessibilityLabel={t('presentations.centersDropdownLabel', { count: selectedCenterIds.length })}
                />

                <Text style={styles.fieldLabel}>{t('presentations.templateLabel')}</Text>
                <Text style={styles.fieldHint}>{t('presentations.templateHint')}</Text>
                <SessionTemplatePicker
                  templates={accessibleTemplates}
                  selectedTemplateId={selectedTemplateId}
                  onChange={setSelectedTemplateId}
                  disabled={isSaving || isSavingFile}
                />

                <Pressable
                  accessibilityRole="button"
                  disabled={isSaving || isSavingFile}
                  onPress={() => void saveSession()}
                  style={[styles.confirmSaveButton, (isSaving || isSavingFile) && styles.presentButtonDisabled]}
                >
                  {isSaving ? <ActivityIndicator color={fg(colors.white)} size="small" /> : <Save color={fg(colors.white)} size={17} />}
                  <Text style={styles.presentLabel}>{isSaving ? t('common.saving') : t('live.saveSessionButton')}</Text>
                </Pressable>
              </View>
            ) : (
              <Text style={styles.accessHint}>{t('live.editorRequiredHint')}</Text>
            )}
            {saveError ? <Text accessibilityRole="alert" style={styles.saveError}>{saveError}</Text> : null}
            </ScrollView>
      </BottomSheetModal>
    </View>
  );
}

const styles = themed(StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.white },
  clearFab: { position: 'absolute', top: 4, right: 18, zIndex: 5, width: 38, height: 38, borderRadius: 19, backgroundColor: '#006D6D', alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.72 },
  shareFab: { right: 64 },
  clearFabLabel: { color: colors.white, fontSize: 8, lineHeight: 9, fontWeight: '700' },
  listContent: { paddingHorizontal: 14, paddingBottom: 16 },
  emptyListContent: { flexGrow: 1, justifyContent: 'center' },
  rowGap: { height: 1, backgroundColor: colors.line },
  songRow: { paddingHorizontal: 4, paddingVertical: 6 },
  songRowWide: { flexDirection: 'row', alignItems: 'center' },
  songContent: { flex: 1, minWidth: 0, justifyContent: 'center' },
  songTitleRow: { flexDirection: 'row', alignItems: 'center' },
  songBody: { flexDirection: 'row', alignItems: 'center', paddingLeft: 28 },
  songActions: { flexDirection: 'row', alignItems: 'flex-start' },
  songActionsRight: { flexShrink: 0, marginLeft: 8, gap: 6 },
  songActionsBelow: { marginTop: 2, gap: 0, paddingLeft: 28 },
  iconButtonMobile: { width: 'auto', height: 30, gap: 0, paddingLeft: 0, paddingRight: 10, alignItems: 'flex-start' },
  position: { width: 28, color: colors.saffron, fontSize: 11, lineHeight: 16, fontWeight: '700', fontVariant: ['tabular-nums'] },
  songCopy: { flex: 1, minWidth: 0, marginRight: 4 },
  songTitle: { flex: 1, minWidth: 0, color: colors.ink, fontSize: 13, lineHeight: 16, fontWeight: '600' },
  songSubtitle: { color: colors.muted, fontSize: 10, lineHeight: 13 },
  pitchLine: { color: colors.ink, fontSize: 10, lineHeight: 13, marginTop: 1 },
  gentsLabel: { color: '#008B8B' },
  ladiesLabel: { color: '#DB2777' },
  singerRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginTop: 2 },
  singerName: { color: colors.ink, fontSize: 12, fontWeight: '400', lineHeight: 16 },
  pitchBadgeInline: { paddingHorizontal: 6, paddingVertical: 1, borderRadius: 5, backgroundColor: '#4B5563', alignItems: 'center', justifyContent: 'center' },
  pitchBadgeInlineText: { color: '#FFFFFF', fontSize: 10, fontWeight: '400', lineHeight: 14 },
  iconButton: { width: 30, height: 42, alignItems: 'center', justifyContent: 'center', gap: 2 },
  removeButton: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center', gap: 2 },
  jumpButton: { width: 25, height: 42, alignItems: 'center', justifyContent: 'center', gap: 2 },
  rowActionLabel: { color: colors.muted, fontSize: 7, lineHeight: 9, fontWeight: '600' },
  jumpActionLabel: { color: colors.muted, fontSize: 6, lineHeight: 8, fontWeight: '600' },
  deleteActionLabel: { color: colors.rose, fontSize: 8, lineHeight: 10, fontWeight: '600', textAlign: 'center' },
  disabledButton: { opacity: 0.32 },
  emptyState: { alignItems: 'center', padding: 28 },
  emptyTitle: { color: colors.ink, fontSize: 18, textAlign: 'center' },
  emptyBody: { color: colors.muted, fontSize: 13, lineHeight: 19, textAlign: 'center', marginTop: 7, maxWidth: 270 },
  browseButton: { minHeight: 42, justifyContent: 'center', paddingHorizontal: 18, marginTop: 16, backgroundColor: colors.sage, borderRadius: 7 },
  browseLabel: { color: colors.forestDeep, fontSize: 13, fontWeight: '600' },
  footer: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 12, borderTopWidth: 1, borderTopColor: colors.line, backgroundColor: colors.surface },
  footerActions: { flexDirection: 'row', gap: 9 },
  loadFileButton: { flex: 1, minHeight: 32, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingHorizontal: 8, borderRadius: 6, backgroundColor: colors.sage },
  loadFileLabel: { color: colors.forestDeep, fontSize: 10, fontWeight: '700' },
  saveButton: { flex: 1, minHeight: 32, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingHorizontal: 8, borderRadius: 6, backgroundColor: colors.forest },
  saveLabel: { color: colors.white, fontSize: 10, fontWeight: '700' },
  presentButton: { flex: 1, minHeight: 32, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingHorizontal: 8, borderRadius: 6, backgroundColor: colors.forest },
  presentButtonDisabled: { opacity: 0.4 },
  presentLabel: { color: colors.white, fontSize: 10, fontWeight: '700' },
  accessHint: { color: colors.muted, fontSize: 11, textAlign: 'center', marginTop: 14 },
  saveFileButton: { minHeight: 46, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 8, backgroundColor: colors.sage },
  saveFileLabel: { color: colors.forestDeep, fontSize: 13, fontWeight: '700' },
  saveFileHint: { color: colors.muted, fontSize: 11, textAlign: 'center', marginTop: 6 },
  presentationsSection: { marginTop: 18, paddingTop: 16, borderTopWidth: 1, borderTopColor: colors.line },
  sectionLabel: { color: colors.muted, fontSize: 11, fontWeight: '700', letterSpacing: 0.8, textTransform: 'uppercase', marginBottom: 8 },
  nameInput: { minHeight: 48, paddingHorizontal: 13, borderWidth: 1, borderColor: colors.line, borderRadius: 7, color: colors.ink, fontSize: 14, backgroundColor: colors.surface },
  fieldLabel: { color: colors.muted, fontSize: 10, fontWeight: '700', letterSpacing: 0.6, marginTop: 14, marginBottom: 4 },
  fieldHint: { color: colors.muted, fontSize: 11, marginBottom: 6 },
  saveError: { color: colors.rose, fontSize: 12, lineHeight: 18, marginTop: 8 },
  confirmSaveButton: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 14, borderRadius: 8, backgroundColor: colors.forest },
}));