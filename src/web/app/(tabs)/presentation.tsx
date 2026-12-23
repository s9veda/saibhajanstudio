import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { MultiSelectDropdown, type MultiSelectOption } from '@saicommons/drawer';
import { ArrowRight, Check, CloudDownload, Download, ListMusic, Pencil, Play, Share2, Trash2, X } from 'lucide-react-native';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { SearchBar } from '../../components/SearchBar';
import { CenterBadge } from '../../components/CenterBadge';
import { SessionTemplatePicker } from '../../components/SessionTemplatePicker';
import { useAuth } from '../../contexts/AuthContext';
import { useLiveSession, type LiveSessionItem } from '../../contexts/LiveSessionContext';
import { useSongCatalog } from '../../contexts/SongsContext';
import { useTranslation, type TranslateFn } from '../../i18n';
import { compareNames } from '@saicommons/drawer';
import { confirmAction, showAlert } from '../../lib/alerts';
import { tabScreenStyles } from '../../lib/tabScreenStyles';
import { colors } from '../../lib/theme';
import { formatCount } from '../../lib/count';
import { exportPresentationToPptx } from '../../lib/pptxIo';
import { SHARE_BASE_URL, shareContent } from '../../lib/shareSong';
import {
  getOfflinePresentationMap,
  removePresentationOffline,
  takePresentationOffline,
  type OfflineDownloadProgress,
  type OfflinePresentationRecord,
} from '../../lib/offlinePresentations';
import {
  canUserEditSession,
  deletePresentationSession,
  fetchPresentationSessions,
  fetchPresentationTemplates,
  filterSessionsForUser,
  filterTemplatesForUser,
  getCachedPresentationSessionsSync,
  getCachedPresentationTemplatesSync,
  resolveSessionTemplate,
  updatePresentationSession,
  type PresentationSession,
  type PresentationTemplate,
} from '../../lib/presentation';
import {
  fetchAccountCenters,
  getCachedAccountCentersSync,
  type AccountCenter,
} from '../../lib/singers';
import { Text } from '../../components/AppText';

function shareSession(session: PresentationSession, t: TranslateFn) {
  const link = `${SHARE_BASE_URL}/s/${encodeURIComponent(session.id)}`;
  const count = t(session.items.length === 1 ? 'common.songCountOne' : 'common.songCountMany', { count: session.items.length });
  return shareContent({
    message: [`${session.name} (${count})`, t('common.openInApp', { link })].join('\n'),
    title: session.name,
  }, t);
}

export default function PresentationScreen() {
  const { user, isLoading: isAuthLoading } = useAuth();
  const { width: windowWidth } = useWindowDimensions();
  const isWideLayout = windowWidth >= 720;
  const { t } = useTranslation();
  const tRef = useRef(t);
  useEffect(() => {
    tRef.current = t;
  }, [t]);
  const { items: liveItems, isLoading: isLiveLoading, replaceItems } = useLiveSession();
  const { songs } = useSongCatalog();
  const initialSessions = getCachedPresentationSessionsSync();
  const [sessions, setSessions] = useState<PresentationSession[]>(() => initialSessions ?? []);
  const [centers, setCenters] = useState<AccountCenter[]>(() => getCachedAccountCentersSync() ?? []);
  const [templates, setTemplates] = useState<PresentationTemplate[]>(() => getCachedPresentationTemplatesSync() ?? []);
  const [query, setQuery] = useState('');
  const isAdmin = user?.role === 'admin';
  const editableCenterIds = useMemo(() => user?.editorFor || [], [user?.editorFor]);
  const centerById = useMemo(
    () => new Map(centers.map((center) => [center.id, center])),
    [centers],
  );
  const selectableCenters = useMemo(
    () => (isAdmin ? centers : centers.filter((center) => editableCenterIds.includes(center.id))),
    [isAdmin, centers, editableCenterIds],
  );
  const selectableCenterIdSet = useMemo(
    () => new Set(selectableCenters.map((center) => center.id)),
    [selectableCenters],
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
  const accessibleSessions = useMemo(
    () => filterSessionsForUser(sessions, user),
    [sessions, user],
  );
  const visibleSessions = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const matching = needle
      ? accessibleSessions.filter((session) => `${session.name} ${session.description || ''}`.toLowerCase().includes(needle))
      : accessibleSessions;
    return [...matching].sort((first, second) => compareNames(first.name, second.name));
  }, [accessibleSessions, query]);
  const accountKey = user?.id || 'public';
  const [loadedForAccount, setLoadedForAccount] = useState<string | null>(() => (initialSessions ? accountKey : null));
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [deletingSessionId, setDeletingSessionId] = useState<string | null>(null);
  const [loadingSessionId, setLoadingSessionId] = useState<string | null>(null);
  const [offlineMap, setOfflineMap] = useState<Record<string, OfflinePresentationRecord>>({});
  const [downloadingSessionId, setDownloadingSessionId] = useState<string | null>(null);
  const [exportingSessionId, setExportingSessionId] = useState<string | null>(null);
  const [downloadProgress, setDownloadProgress] = useState<OfflineDownloadProgress | null>(null);
  const [editingSession, setEditingSession] = useState<PresentationSession | null>(null);
  const [editName, setEditName] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editCenterIds, setEditCenterIds] = useState<number[]>([]);
  const [editTemplateId, setEditTemplateId] = useState<string | null>(null);
  const [editError, setEditError] = useState<string | null>(null);
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isLoading = isAuthLoading || loadedForAccount !== accountKey || isRefreshing;

  function canDeleteSession(session: PresentationSession) {
    if (user?.role === 'admin') return true;
    if (user?.role === 'viewer') return Boolean(user.email) && session.createdBy === user.email;
    if (user?.role === 'editor') {
      return !session.centerIds?.length || session.centerIds.some((centerId) => user.editorFor.includes(centerId));
    }
    return false;
  }

  function openEditSession(session: PresentationSession) {
    setEditingSession(session);
    setEditName(session.name);
    setEditDescription(session.description || '');
    setEditCenterIds([...(session.centerIds || [])]);
    setEditError(null);
    // Refresh templates so the edit modal and list stay in sync
    fetchPresentationTemplates({ forceRefresh: true })
      .then((loaded) => setTemplates(loaded))
      .catch(() => {});
    setEditTemplateId(session.templateId ?? null);
  }

  function closeEditSession() {
    if (isSavingEdit) return;
    setEditingSession(null);
    setEditError(null);
  }

  async function saveSessionEdits() {
    if (!editingSession) return;
    const trimmedName = editName.trim();
    if (!trimmedName) {
      setEditError(t('presentations.nameRequired'));
      return;
    }

    setIsSavingEdit(true);
    setEditError(null);
    try {
      const updated = await updatePresentationSession(editingSession.id, {
        name: trimmedName,
        description: editDescription.trim() || null,
        centerIds: editCenterIds,
        templateId: editTemplateId,
        updatedBy: user?.email,
      });
      setSessions((prev) =>
        prev.map((item) =>
          item.id === updated.id
            ? { ...updated, items: updated.items.length ? updated.items : item.items }
            : item,
        ),
      );
      setEditingSession(null);
    } catch (cause: unknown) {
      setEditError(cause instanceof Error ? cause.message : t('presentations.unableToSave'));
    } finally {
      setIsSavingEdit(false);
    }
  }

  function loadSession(session: PresentationSession) {
    const songById = new Map(songs.map((s) => [s.id, s]));
    const nextItems: LiveSessionItem[] = session.items.map((item) => {
      const song = songById.get(item.songId);
      return {
        songId: item.songId,
        songName: song?.name ?? item.songName ?? 'Bhajan',
        singerId: item.singerId,
        singerName: item.singerName,
        singerGender: item.singerGender,
        pitch: item.pitch,
        language: item.language,
        deity: item.deity,
      };
    });
    const confirmLoad = () => {
      setLoadingSessionId(session.id);
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          void replaceItems(nextItems)
            .then(() => router.navigate('/live'))
            .catch((cause: unknown) => showAlert(t('presentations.unableToLoadLive'), cause instanceof Error ? cause.message : t('common.pleaseTryAgain')))
            .finally(() => setLoadingSessionId(null));
        });
      });
    };

    if (liveItems.length) {
      confirmAction({
        title: t('presentations.loadConfirmTitle'),
        message: t('presentations.loadConfirmBody'),
        cancelLabel: t('common.cancel'),
        confirmLabel: t('common.load'),
        onConfirm: confirmLoad,
      });
    } else {
      confirmLoad();
    }
  }

  function confirmDeleteSession(session: PresentationSession) {
    confirmAction({
      title: t('presentations.deleteConfirmTitle'),
      message: t('presentations.deleteConfirmBody', { name: session.name }),
      cancelLabel: t('common.cancel'),
      confirmLabel: t('common.delete'),
      destructive: true,
      onConfirm: () => {
        setDeletingSessionId(session.id);
        void deletePresentationSession(session.id)
          .then(() => loadSessions())
          .catch((cause: unknown) => showAlert(t('presentations.unableToDelete'), cause instanceof Error ? cause.message : t('common.pleaseTryAgain')))
          .finally(() => setDeletingSessionId(null));
      },
    });
  }

  function handleExportSession(session: PresentationSession, resolvedTemplate: PresentationTemplate | null) {
    if (exportingSessionId) return;
    setExportingSessionId(session.id);
    void exportPresentationToPptx(session, {
      template: resolvedTemplate,
      labels: {
        currentPrefix: t('presentations.currentPrefix'),
        nextPrefix: t('presentations.nextPrefix'),
        gentsLabel: t('common.gents'),
        ladiesLabel: t('common.ladies'),
        dialogTitle: t('presentations.exportPptxNamed', { name: session.name }),
      },
    })
      .then(() => {
        showAlert(
          t('presentations.exportPptx'),
          t('presentations.exportedPptxMessage', { name: session.name }),
        );
      })
      .catch((cause: unknown) => {
        showAlert(
          t('presentations.unableToExportPptx'),
          cause instanceof Error ? cause.message : t('common.pleaseTryAgain'),
        );
      })
      .finally(() => setExportingSessionId(null));
  }

  function handleOfflineAction(session: PresentationSession) {
    if (downloadingSessionId) return;
    const existing = offlineMap[session.id];
    if (existing) {
      confirmAction({
        title: t('presentations.removeOfflineTitle'),
        message: t('presentations.removeOfflineBody', {
          name: session.name,
          songs: existing.songCount,
          media: existing.mediaCount,
        }),
        confirmLabel: t('presentations.removeOfflineAction'),
        cancelLabel: t('common.cancel'),
        destructive: true,
        onConfirm: () => {
          void removePresentationOffline(session.id).then(setOfflineMap);
        },
      });
      return;
    }

    setDownloadingSessionId(session.id);
    setDownloadProgress({ sessionId: session.id, phase: 'session', completed: 0, total: 1 });
    void takePresentationOffline(session.id, {
      user,
      onProgress: setDownloadProgress,
    })
      .then((record) => {
        setOfflineMap((prev) => ({ ...prev, [session.id]: record }));
        showAlert(
          t('presentations.offlineSavedTitle'),
          record.failedMediaCount > 0
            ? t('presentations.offlineSavedWithWarningsBody', {
                name: session.name,
                songs: record.songCount,
                media: record.mediaCount,
                failed: record.failedMediaCount,
              })
            : t('presentations.offlineSavedBody', {
                name: session.name,
                songs: record.songCount,
                media: record.mediaCount,
              }),
        );
      })
      .catch((cause: unknown) => {
        showAlert(
          t('presentations.offlineFailedTitle'),
          cause instanceof Error ? cause.message : t('common.pleaseTryAgain'),
        );
      })
      .finally(() => {
        setDownloadingSessionId(null);
        setDownloadProgress(null);
      });
  }

  const loadSessions = useCallback(async () => {
    setIsRefreshing(true);
    setError(null);
    try {
      const [loadedSessions, loadedCenters, loadedTemplates] = await Promise.all([
        fetchPresentationSessions({ forceRefresh: true }),
        fetchAccountCenters({ forceRefresh: true }).catch(() => [] as AccountCenter[]),
        fetchPresentationTemplates({ forceRefresh: true }).catch(() => [] as PresentationTemplate[]),
      ]);
      setSessions(loadedSessions);
      if (loadedCenters.length > 0) setCenters(loadedCenters);
      if (loadedTemplates.length > 0) setTemplates(loadedTemplates);
    } catch (cause) {
      if (sessions.length === 0) {
        setError(cause instanceof Error ? cause.message : tRef.current('presentations.unableToLoadBody'));
      }
    } finally {
      setLoadedForAccount(accountKey);
      setIsRefreshing(false);
    }
  }, [accountKey, sessions.length]);

  useFocusEffect(useCallback(() => {
    if (isAuthLoading) return undefined;
    setLoadingSessionId(null);
    let isActive = true;
    void getOfflinePresentationMap().then((saved) => {
      if (isActive) setOfflineMap(saved);
    });
    void fetchAccountCenters()
      .then((loadedCenters) => {
        if (isActive && loadedCenters.length > 0) setCenters(loadedCenters);
      })
      .catch(() => {});
    void fetchPresentationTemplates()
      .then((loadedTemplates) => {
        if (isActive) setTemplates(loadedTemplates);
      })
      .catch(() => {});
    void fetchPresentationSessions()
      .then((loadedSessions) => {
        if (isActive) {
          setSessions(loadedSessions);
          setError(null);
        }
      })
      .catch((cause: unknown) => {
        if (isActive) setError(cause instanceof Error ? cause.message : tRef.current('presentations.unableToLoadBody'));
      })
      .finally(() => {
        if (isActive) setLoadedForAccount(accountKey);
      });
    return () => {
      isActive = false;
    };
  }, [accountKey, isAuthLoading]));

  const preservedEditCenterIds = useMemo(
    () => (isAdmin ? [] : editCenterIds.filter((id) => !editableCenterIds.includes(id))),
    [isAdmin, editCenterIds, editableCenterIds],
  );
  const selectedEditableCenterIds = useMemo(
    () => new Set(editCenterIds.filter((id) => selectableCenterIdSet.has(id))),
    [editCenterIds, selectableCenterIdSet],
  );
  const templateById = useMemo(
    () => new Map(templates.map((template) => [template.id, template])),
    [templates],
  );
  const accessibleTemplates = useMemo(
    () => filterTemplatesForUser(templates, user),
    [templates, user],
  );
  const defaultTemplate = useMemo(
    () => resolveSessionTemplate(null, accessibleTemplates),
    [accessibleTemplates],
  );

  return (
    <View style={styles.screen}>
      <View>
        <View style={tabScreenStyles.header}>
          <Text style={tabScreenStyles.heading}>{t('presentations.heading')}</Text>
          <Text style={tabScreenStyles.intro}>
            {t(accessibleSessions.length === 1 ? 'presentations.introOne' : 'presentations.introMany', {
              count: formatCount(visibleSessions.length, accessibleSessions.length),
            })}
          </Text>
        </View>
        <SearchBar label={t('search.presentations')} value={query} onChangeText={setQuery} />
        {downloadingSessionId && downloadProgress ? (
          <View style={styles.offlineProgressBanner}>
            <ActivityIndicator color={colors.forest} size="small" />
            <Text numberOfLines={1} style={styles.offlineProgressText}>
              {t('presentations.offlineProgress', {
                name: sessions.find((s) => s.id === downloadingSessionId)?.name || '',
                completed: downloadProgress.completed,
                total: downloadProgress.total,
              })}
            </Text>
          </View>
        ) : null}
      </View>
      <FlatList
        style={styles.sessionList}
        data={visibleSessions}
        keyExtractor={(session) => session.id}
        renderItem={({ item }) => {
          const isLoadingSession = loadingSessionId === item.id;
          const offlineEntry = offlineMap[item.id];
          const isDownloadingThis = downloadingSessionId === item.id;
          const itemCenterIds = item.centerIds || [];
          const ownTemplate = item.templateId ? templateById.get(item.templateId) ?? null : null;
          const templateLabel = ownTemplate
            ? ownTemplate.name
            : defaultTemplate
              ? `${defaultTemplate.name} (${t('presentations.defaultTemplate')})`
              : t('presentations.defaultTemplate');
          return (
            <View style={[styles.sessionRow, isWideLayout && styles.sessionRowWide]}>
            <View style={styles.sessionCopyWrap}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('presentations.presentNamed', { name: item.name, count: item.items.length })}
              onPress={() => router.push({ pathname: '/presentation/[id]', params: { id: item.id } })}
              style={({ pressed }) => [styles.sessionTitleWrap, pressed && styles.pressed]}
            >
              <Text style={styles.sessionName}>{item.name}</Text>
            </Pressable>
            <Pressable
              accessible={false}
              onPress={() => router.push({ pathname: '/presentation/[id]', params: { id: item.id } })}
              style={({ pressed }) => [styles.sessionCopy, pressed && styles.pressed]}
            >
              <View style={styles.sessionMetaRow}>
                <Text style={styles.sessionMeta}>
                  {[
                    item.description,
                    t(item.items.length === 1 ? 'common.songCountOne' : 'common.songCountMany', { count: item.items.length }),
                    offlineEntry ? t('presentations.offlineBadge') : null,
                  ].filter(Boolean).join('  ·  ')}
                </Text>
                {itemCenterIds.length === 0 ? (
                  <CenterBadge name={t('templates.allCentersBadge')} color="#6B7280" />
                ) : (
                  itemCenterIds.map((centerId) => (
                    <CenterBadge
                      key={centerId}
                      name={centerById.get(centerId)?.name || t('singers.centerFallback', { id: centerId })}
                      color={centerById.get(centerId)?.badgeTextColor}
                    />
                  ))
                )}
              </View>
              <Text style={styles.sessionMeta}>
                {t('presentations.templateButton')}: {templateLabel}
              </Text>
            </Pressable>
            </View>
            <View style={[tabScreenStyles.rowActions, styles.sessionActions, isWideLayout ? styles.sessionActionsRight : styles.sessionActionsBelow]}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('presentations.presentNamed', { name: item.name, count: item.items.length })}
              onPress={() => router.push({ pathname: '/presentation/[id]', params: { id: item.id } })}
              style={[styles.presentButton, !isWideLayout && styles.iconButtonMobile]}
            >
              <Play color={isWideLayout ? colors.forest : colors.muted} size={16} strokeWidth={1.3} />
              {isWideLayout ? <Text style={styles.presentLabel}>{t('common.present')}</Text> : null}
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                offlineEntry
                  ? t('presentations.manageOfflineNamed', { name: item.name })
                  : t('presentations.takeOfflineNamed', { name: item.name })
              }
              accessibilityState={{ disabled: downloadingSessionId !== null, selected: Boolean(offlineEntry) }}
              disabled={downloadingSessionId !== null}
              onPress={() => handleOfflineAction(item)}
              style={[
                styles.actionButton,
                !isWideLayout && styles.iconButtonMobile,
                downloadingSessionId !== null && !isDownloadingThis && styles.disabledAction,
              ]}
            >
              {isDownloadingThis ? (
                <ActivityIndicator color={colors.forest} size="small" />
              ) : offlineEntry ? (
                <Check color="#0F766E" size={18} strokeWidth={1.6} />
              ) : (
                <CloudDownload color={isWideLayout ? colors.forest : colors.muted} size={18} strokeWidth={1.3} />
              )}
              {isWideLayout ? (
                <Text style={[styles.actionLabel, offlineEntry && styles.offlineSavedLabel]}>
                  {isDownloadingThis
                    ? t('presentations.savingOffline')
                    : offlineEntry
                      ? t('presentations.offlineSaved')
                      : t('presentations.takeOffline')}
                </Text>
              ) : null}
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('presentations.loadToLiveLabel', { name: item.name })}
              accessibilityState={{ disabled: isLiveLoading || loadingSessionId !== null }}
              disabled={isLiveLoading || loadingSessionId !== null}
              onPress={() => loadSession(item)}
              style={[styles.actionButton, !isWideLayout && styles.iconButtonMobile, (isLiveLoading || loadingSessionId !== null) && styles.disabledAction]}
            >
              {isLoadingSession ? <ActivityIndicator color={colors.forest} size="small" /> : <ListMusic color={isWideLayout ? colors.forest : colors.muted} size={18} strokeWidth={1.3} />}
              {isWideLayout ? <Text style={styles.actionLabel}>{isLoadingSession ? t('common.loadingShort') : t('presentations.loadToLive')}</Text> : null}
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('songs.shareNamed', { name: item.name })}
              onPress={() => void shareSession(item, t)}
              style={[styles.actionButton, !isWideLayout && styles.iconButtonMobile]}
            >
              <Share2 color={isWideLayout ? colors.forest : colors.muted} size={18} strokeWidth={1.3} />
              {isWideLayout ? <Text style={styles.actionLabel}>{t('common.share')}</Text> : null}
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('presentations.exportPptxNamed', { name: item.name })}
              accessibilityState={{ disabled: exportingSessionId !== null }}
              disabled={exportingSessionId !== null}
              onPress={() => handleExportSession(item, ownTemplate ?? defaultTemplate)}
              style={[styles.actionButton, !isWideLayout && styles.iconButtonMobile, exportingSessionId !== null && exportingSessionId !== item.id && styles.disabledAction]}
            >
              {exportingSessionId === item.id
                ? <ActivityIndicator color={colors.forest} size="small" />
                : <Download color={isWideLayout ? colors.forest : colors.muted} size={18} strokeWidth={1.3} />}
              {isWideLayout ? (
                <Text style={styles.actionLabel}>
                  {exportingSessionId === item.id ? t('presentations.exportingPptx') : t('presentations.exportPptx')}
                </Text>
              ) : null}
            </Pressable>
            {canUserEditSession(item, user) ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('presentations.editNamed', { name: item.name })}
                onPress={() => openEditSession(item)}
                style={[styles.actionButton, !isWideLayout && styles.iconButtonMobile]}
              >
                <Pencil color={isWideLayout ? colors.forest : colors.muted} size={17} strokeWidth={1.3} />
                {isWideLayout ? <Text style={styles.actionLabel}>{t('common.edit')}</Text> : null}
              </Pressable>
            ) : null}
            {canDeleteSession(item) ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('songs.deleteNamed', { name: item.name })}
                accessibilityState={{ disabled: deletingSessionId === item.id }}
                disabled={deletingSessionId === item.id}
                onPress={() => confirmDeleteSession(item)}
                style={[styles.deleteButton, !isWideLayout && styles.iconButtonMobile]}
              >
                {deletingSessionId === item.id
                  ? <ActivityIndicator color={colors.rose} size="small" />
                  : <Trash2 color={colors.rose} size={18} strokeWidth={1.3} />}
                {isWideLayout ? <Text style={styles.deleteLabel}>{t('common.delete')}</Text> : null}
              </Pressable>
            ) : null}
            </View>
            </View>
          );
        }}
        ListEmptyComponent={
          <View style={styles.emptyState}>
            {isLoading ? <ActivityIndicator color={colors.forest} /> : <ArrowRight color={colors.saffron} size={22} />}
            <Text style={styles.emptyTitle}>
              {error ? t('presentations.unableToLoadTitle') : isLoading ? t('presentations.loadingSessions') : t('presentations.noSessionsTitle')}
            </Text>
            <Text style={styles.emptyBody}>
              {error || (isLoading
                ? ''
                : !user
                  ? t('presentations.signedOutEmptyBody')
                  : t('presentations.signedInEmptyBody'))}
            </Text>
          </View>
        }
        contentContainerStyle={styles.listContent}
        ItemSeparatorComponent={() => <View style={tabScreenStyles.separator} />}
        refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={() => void loadSessions()} tintColor={colors.forest} />}
        showsVerticalScrollIndicator={false}
      />

      <Modal
        animationType="fade"
        onRequestClose={closeEditSession}
        transparent
        visible={editingSession !== null}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalBackdrop}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('common.close')}
            onPress={closeEditSession}
            style={styles.modalScrim}
          />
          <View style={styles.editCard}>
            <View style={styles.editHeader}>
              <Text numberOfLines={1} style={styles.editTitle}>{t('presentations.editTitle')}</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('common.close')}
                disabled={isSavingEdit}
                onPress={closeEditSession}
                style={styles.editCloseButton}
              >
                <X color={colors.ink} size={18} />
              </Pressable>
            </View>

            <ScrollView keyboardShouldPersistTaps="handled" style={styles.editBody}>
              <Text style={styles.fieldLabel}>{t('presentations.nameLabel')}</Text>
              <TextInput
                editable={!isSavingEdit}
                onChangeText={setEditName}
                placeholder={t('presentations.namePlaceholder')}
                placeholderTextColor={colors.muted}
                style={styles.fieldInput}
                value={editName}
              />

              <Text style={styles.fieldLabel}>{t('presentations.descriptionLabel')}</Text>
              <TextInput
                editable={!isSavingEdit}
                onChangeText={setEditDescription}
                placeholder={t('presentations.descriptionPlaceholder')}
                placeholderTextColor={colors.muted}
                style={styles.fieldInput}
                value={editDescription}
              />

              <Text style={styles.fieldLabel}>{t('presentations.centersLabel')}</Text>
              <Text style={styles.fieldHint}>{t('presentations.centersHint')}</Text>
              <MultiSelectDropdown<number>
                options={centerOptions}
                selected={selectedEditableCenterIds}
                onChange={(nextEditable) =>
                  setEditCenterIds([...preservedEditCenterIds, ...Array.from(nextEditable)])
                }
                disabled={isSavingEdit}
                title={t('presentations.centersLabel')}
                hint={t('presentations.centersHint')}
                placeholder={
                  preservedEditCenterIds.length > 0
                    ? t('presentations.centersSelected', { count: preservedEditCenterIds.length })
                    : t('templates.allCentersBadge')
                }
                multipleText={t('presentations.centersSelected', { count: '{count}' })}
                emptyText={t('singers.noCentersAvailable')}
                accessibilityLabel={t('presentations.centersDropdownLabel', { count: editCenterIds.length })}
              />

              {preservedEditCenterIds.length > 0 ? (
                <Text style={styles.preservedHint}>
                  {t('singers.preservedCenters')}{' '}
                  {preservedEditCenterIds
                    .map((id) => centerById.get(id)?.name || t('singers.centerFallback', { id }))
                    .join(', ')}
                </Text>
              ) : null}

              <Text style={styles.fieldLabel}>{t('presentations.templateLabel')}</Text>
              <Text style={styles.fieldHint}>{t('presentations.templateHint')}</Text>
              <SessionTemplatePicker
                templates={accessibleTemplates}
                selectedTemplateId={editTemplateId}
                onChange={setEditTemplateId}
                disabled={isSavingEdit}
              />

              {editError ? <Text style={styles.editErrorText}>{editError}</Text> : null}
            </ScrollView>

            <View style={styles.editFooter}>
              <Pressable
                accessibilityRole="button"
                disabled={isSavingEdit}
                onPress={closeEditSession}
                style={styles.cancelButton}
              >
                <Text style={styles.cancelButtonText}>{t('common.cancel')}</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={isSavingEdit}
                onPress={() => void saveSessionEdits()}
                style={[styles.saveButton, isSavingEdit && styles.disabledAction]}
              >
                {isSavingEdit ? (
                  <ActivityIndicator color={colors.white} size="small" />
                ) : (
                  <Text style={styles.saveButtonText}>{t('common.save')}</Text>
                )}
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.white },
  sessionList: { flex: 1 },
  listContent: { flexGrow: 1, backgroundColor: colors.white, paddingHorizontal: 16, paddingBottom: 16 },
  sessionRow: { paddingHorizontal: 2, paddingVertical: 6 },
  sessionRowWide: { flexDirection: 'row', alignItems: 'flex-start' },
  sessionTitleWrap: {},
  sessionCopyWrap: { flex: 1, minWidth: 0 },
  sessionActions: { alignItems: 'flex-start', gap: 6 },
  sessionActionsRight: { flexShrink: 0, marginLeft: 8 },
  sessionActionsBelow: { marginTop: 2, gap: 0 },
  iconButtonMobile: { width: 'auto', height: 30, gap: 0, paddingLeft: 0, paddingRight: 10, alignItems: 'flex-start' },
  pressed: { opacity: 0.72 },
  sessionCopy: {},
  sessionName: { color: colors.ink, fontSize: 13, lineHeight: 16, fontWeight: '700' },
  sessionMetaRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 4 },
  sessionMeta: { color: colors.muted, fontSize: 10, lineHeight: 14 },
  presentButton: { width: 40, height: 42, alignItems: 'center', justifyContent: 'center', gap: 2 },
  presentLabel: { color: colors.forest, fontSize: 8, lineHeight: 10, fontWeight: '600' },
  actionButton: { width: 42, height: 42, flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 2 },
  actionLabel: { color: colors.forest, fontSize: 8, lineHeight: 10, fontWeight: '600', textAlign: 'center' },
  offlineSavedLabel: { color: '#0F766E' },
  offlineProgressBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#EDF4EF',
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  offlineProgressText: {
    flex: 1,
    color: colors.forestDeep,
    fontSize: 12,
    fontWeight: '600',
  },
  disabledAction: { opacity: 0.45 },
  deleteButton: { width: 40, height: 42, flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 2 },
  deleteLabel: { color: colors.rose, fontSize: 8, lineHeight: 10, fontWeight: '600' },
  emptyState: { alignItems: 'center', paddingHorizontal: 28, paddingVertical: 38 },
  emptyTitle: { color: colors.ink, fontSize: 18, textAlign: 'center', marginTop: 12 },
  emptyBody: { color: colors.muted, fontSize: 13, lineHeight: 19, textAlign: 'center', marginTop: 7, maxWidth: 280 },
  modalBackdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 18,
    backgroundColor: 'rgba(16, 29, 23, 0.48)',
  },
  modalScrim: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  editCard: {
    width: '100%',
    maxWidth: 460,
    maxHeight: '85%',
    backgroundColor: colors.paper,
    borderRadius: 14,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.line,
  },
  editHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
    backgroundColor: colors.surface,
  },
  editTitle: {
    flex: 1,
    color: colors.ink,
    fontSize: 18,
    fontWeight: '700',
    marginRight: 10,
  },
  editCloseButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F3F4F6',
  },
  editBody: {
    paddingHorizontal: 18,
    paddingVertical: 14,
  },
  fieldLabel: {
    color: colors.muted,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.6,
    marginBottom: 5,
    marginTop: 10,
  },
  fieldHint: {
    color: colors.muted,
    fontSize: 11,
    marginBottom: 8,
  },
  fieldInput: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    color: colors.ink,
    fontSize: 14,
  },
  preservedHint: {
    color: colors.muted,
    fontSize: 11,
    marginTop: 4,
    marginBottom: 6,
  },
  editErrorText: {
    color: colors.rose,
    fontSize: 12,
    fontWeight: '600',
    marginTop: 8,
  },
  editFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 10,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    backgroundColor: colors.surface,
  },
  cancelButton: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 8,
    backgroundColor: '#F3F4F6',
  },
  cancelButtonText: {
    color: colors.ink,
    fontSize: 13,
    fontWeight: '600',
  },
  saveButton: {
    minWidth: 78,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 8,
    backgroundColor: colors.forest,
  },
  saveButtonText: {
    color: colors.white,
    fontSize: 13,
    fontWeight: '700',
  },
});