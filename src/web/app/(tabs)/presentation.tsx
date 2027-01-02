import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { MultiSelectDropdown, type MultiSelectOption, compareNames, fg, themed } from '@saicommons/drawer';
import { ArrowDown, ArrowDownToLine, ArrowRight, ArrowUp, ArrowUpToLine, Check, ChevronDown, ChevronUp, CloudDownload, Download, ListMusic, Pencil, Share2, Trash2, X } from 'lucide-react-native';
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
import { BulkCollapseButtons } from '../../components/BulkCollapseButtons';
import { SessionTemplatePicker } from '../../components/SessionTemplatePicker';
import { TemplatePreviewModal } from '../../components/TemplatePreviewModal';
import { usePresentationAudio } from '../../hooks/usePresentationAudio';
import { useAuth } from '../../contexts/AuthContext';
import { useLiveSession, type LiveSessionItem } from '../../contexts/LiveSessionContext';
import { useSongCatalog } from '../../contexts/SongsContext';
import { useTranslation, type TranslateFn } from '../../i18n';
import { draftFromTemplate, type NormalizedTemplateDraft } from '../../lib/templateLayout';
import { confirmAction, showAlert } from '../../lib/alerts';
import { PageHeading } from '../../lib/pageHeading';
import { tabScreenStyles } from '../../lib/tabScreenStyles';
import { colors } from '../../lib/theme';
import { formatCount } from '../../lib/count';
import { formatReferencePitch } from '../../lib/pitch';
import { singerNameColor } from '../../lib/singerColors';
import { withSingerDetails } from '../../lib/sessionSingers';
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
  updatePresentationSessionItems,
  type PresentationItem,
  type PresentationSession,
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
import { PlayIcon } from '../../components/PlayIcon';
import { Text } from '../../components/AppText';
import { closePreview, openedInNewTab, openPreview } from '../../lib/openPreview';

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
  const [singers, setSingers] = useState<Singer[]>(() => getCachedSingersSync() ?? []);
  const [templates, setTemplates] = useState<PresentationTemplate[]>(() => getCachedPresentationTemplatesSync() ?? []);
  const [query, setQuery] = useState('');
  const isAdmin = user?.role === 'admin';
  const editableCenterIds = useMemo(() => user?.editorFor || [], [user?.editorFor]);
  const centerById = useMemo(
    () => new Map(centers.map((center) => [center.id, center])),
    [centers],
  );
  const singerById = useMemo(
    () => new Map(singers.map((singer) => [singer.id, singer])),
    [singers],
  );
  const songById = useMemo(
    () => new Map(songs.map((song) => [song.id, song])),
    [songs],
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
  const [templatePreview, setTemplatePreview] = useState<{
    name: string;
    draft: NormalizedTemplateDraft;
    slideIndex: number;
  } | null>(null);
  const templatePreviewAudio = usePresentationAudio({
    enabled: templatePreview !== null,
    slides: templatePreview?.draft.slides || [],
    currentSlideIndex: templatePreview?.slideIndex ?? 0,
    backgroundAudio: templatePreview?.draft.backgroundAudio,
  });
  // A template preview opened in its own tab arrives as `?templateId=…&newTab=1`.
  const { templateId: linkedTemplateId, newTab } = useLocalSearchParams<{ templateId?: string; newTab?: string }>();
  const openedTemplateIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (!linkedTemplateId || openedTemplateIdRef.current === linkedTemplateId) return;
    const template = templates.find((item) => item.id === linkedTemplateId);
    if (!template) return;
    const timer = setTimeout(() => {
      openedTemplateIdRef.current = linkedTemplateId;
      setTemplatePreview({ name: template.name, draft: draftFromTemplate(template), slideIndex: 0 });
    }, 0);
    return () => clearTimeout(timer);
  }, [linkedTemplateId, templates]);
  const [editingSession, setEditingSession] = useState<PresentationSession | null>(null);
  const [editName, setEditName] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editCenterIds, setEditCenterIds] = useState<number[]>([]);
  const [editTemplateId, setEditTemplateId] = useState<string | null>(null);
  const [editError, setEditError] = useState<string | null>(null);
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [pendingItemAction, setPendingItemAction] = useState<string | null>(null);
  const [expandedSessionIds, setExpandedSessionIds] = useState<Set<string>>(() => new Set());
  const [error, setError] = useState<string | null>(null);
  const isLoading = isAuthLoading || loadedForAccount !== accountKey || isRefreshing;

  function collapseAllSessions() {
    setExpandedSessionIds(new Set());
  }

  function expandAllSessions() {
    setExpandedSessionIds(new Set(visibleSessions.map((session) => session.id)));
  }

  function toggleSessionExpanded(sessionId: string) {
    setExpandedSessionIds((prev) => {
      const next = new Set(prev);
      if (next.has(sessionId)) {
        next.delete(sessionId);
      } else {
        next.add(sessionId);
      }
      return next;
    });
  }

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

  // The singer list may still be loading when a session is loaded or exported.
  async function resolveSessionSingers(session: PresentationSession) {
    const needsSingers = session.items.some((item) => item.singerId && !singerById.has(item.singerId));
    const list = needsSingers ? await fetchSingers().catch(() => singers) : singers;
    return withSingerDetails(session, list);
  }

  function loadSession(session: PresentationSession) {
    const songById = new Map(songs.map((s) => [s.id, s]));
    const buildItems = (resolved: PresentationSession): LiveSessionItem[] => resolved.items.map((item) => {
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
          void resolveSessionSingers(session)
            .then((resolved) => replaceItems(buildItems(resolved)))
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

  async function runSessionItemAction(actionKey: string, session: PresentationSession, nextItems: PresentationItem[]) {
    setPendingItemAction(actionKey);
    try {
      const updated = await updatePresentationSessionItems(
        session.id,
        nextItems.map(({ songId, singerId, pitch }) => ({ songId, singerId, pitch })),
      );
      setSessions((prev) => (
        updated.items.length === 0
          ? prev.filter((existing) => existing.id !== updated.id)
          : prev.map((existing) => (existing.id === updated.id ? updated : existing))
      ));
    } catch (cause) {
      showAlert(t('presentations.unableToSave'), cause instanceof Error ? cause.message : t('common.pleaseTryAgain'));
    } finally {
      setPendingItemAction(null);
    }
  }

  function moveSessionItem(session: PresentationSession, index: number, target: 'top' | 'bottom' | -1 | 1) {
    const items = [...session.items];
    const [entry] = items.splice(index, 1);
    const insertAt = target === 'top'
      ? 0
      : target === 'bottom'
        ? items.length
        : Math.min(Math.max(index + target, 0), items.length);
    items.splice(insertAt, 0, entry);
    return items;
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
    void resolveSessionSingers(session).then((resolved) => exportPresentationToPptx(resolved, {
      template: resolvedTemplate,
      labels: {
        currentPrefix: t('presentations.currentPrefix'),
        nextPrefix: t('presentations.nextPrefix'),
        gentsLabel: t('common.gents'),
        ladiesLabel: t('common.ladies'),
        dialogTitle: t('presentations.exportPptxNamed', { name: session.name }),
      },
    }))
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
          bhajans: existing.songCount,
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
                bhajans: record.songCount,
                media: record.mediaCount,
                failed: record.failedMediaCount,
              })
            : t('presentations.offlineSavedBody', {
                name: session.name,
                bhajans: record.songCount,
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
      const [loadedSessions, loadedCenters, loadedTemplates, loadedSingers] = await Promise.all([
        fetchPresentationSessions({ forceRefresh: true }),
        fetchAccountCenters({ forceRefresh: true }).catch(() => [] as AccountCenter[]),
        fetchPresentationTemplates({ forceRefresh: true }).catch(() => [] as PresentationTemplate[]),
        fetchSingers({ forceRefresh: true }).catch(() => [] as Singer[]),
      ]);
      setSessions(loadedSessions);
      if (loadedCenters.length > 0) setCenters(loadedCenters);
      if (loadedTemplates.length > 0) setTemplates(loadedTemplates);
      if (loadedSingers.length > 0) setSingers(loadedSingers);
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
    void fetchSingers()
      .then((loadedSingers) => {
        if (isActive && loadedSingers.length > 0) setSingers(loadedSingers);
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
        <PageHeading
          path="/presentation"
          title={t('presentations.heading')}
          detail={t(accessibleSessions.length === 1 ? 'presentations.introOne' : 'presentations.introMany', {
            count: formatCount(visibleSessions.length, accessibleSessions.length),
          })}
          count={t('header.presentationCount', { count: formatCount(visibleSessions.length, accessibleSessions.length) })}
        />
        <SearchBar label={t('search.presentations')} value={query} onChangeText={setQuery} />
        {visibleSessions.length > 0 ? (
          <View style={tabScreenStyles.bulkControls}>
            <BulkCollapseButtons onCollapseAll={collapseAllSessions} onExpandAll={expandAllSessions} />
          </View>
        ) : null}
        {downloadingSessionId && downloadProgress ? (
          <View style={styles.offlineProgressBanner}>
            <ActivityIndicator color={fg(colors.forest)} size="small" />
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
          const activeTemplate = ownTemplate ?? defaultTemplate;
          const slideCount = Math.max(1, activeTemplate?.slides?.length ?? 0);
          const refIndex = Math.min(Math.max(activeTemplate?.referenceSlideIndex ?? 0, 0), slideCount - 1);
          const bhajanCount = item.items.length;
          const introCount = refIndex;
          const outroCount = slideCount - refIndex - 1;
          const slideBreakdown = t('presentations.slideBreakdown', {
            intro: introCount,
            bhajans: t(bhajanCount === 1 ? 'common.songCountOne' : 'common.songCountMany', { count: bhajanCount }),
            outro: outroCount,
          });
          const canEditThisSession = canUserEditSession(item, user);
          const isExpanded = expandedSessionIds.has(item.id);
          return (
            <View style={styles.sessionGroup}>
            <View style={styles.sessionGroupLine} />
            <View style={[styles.sessionRow, isExpanded && styles.sessionRowDivider, isWideLayout && styles.sessionRowWide]}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('presentations.presentNamed', { name: item.name, count: item.items.length })}
              onPress={(event) => openPreview(event, { pathname: '/presentation/[id]', params: { id: item.id } })}
              style={({ pressed }) => [styles.sessionCopyWrap, pressed && styles.pressed]}
            >
            <View style={styles.sessionTitleWrap}>
              <View style={styles.sessionTitleRow}>
                <Text style={styles.sessionName}>{item.name} <PlayIcon /></Text>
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
            </View>
            <View style={styles.sessionCopy}>
              <View style={styles.sessionMetaRow}>
                <Text style={styles.sessionMeta}>
                  {[
                    item.description,
                    t(item.items.length === 1 ? 'common.songCountOne' : 'common.songCountMany', { count: item.items.length }),
                    offlineEntry ? t('presentations.offlineBadge') : null,
                  ].filter(Boolean).join('  ·  ')}
                </Text>
              </View>
              <Text style={styles.sessionMeta}>
                {t('presentations.templateButton')}:{' '}
                {activeTemplate ? (
                  <Text
                    accessibilityRole="link"
                    accessibilityLabel={t('presentations.openTemplateNamed', { name: activeTemplate.name })}
                    onPress={(event) => {
                      event.stopPropagation?.();
                      if (openedInNewTab(event, { pathname: '/presentation', params: { templateId: activeTemplate.id } })) return;
                      setTemplatePreview({
                        name: activeTemplate.name,
                        draft: draftFromTemplate(activeTemplate),
                        slideIndex: 0,
                      });
                    }}
                    style={styles.templateNameLink}
                  >
                    {activeTemplate.name} <PlayIcon />
                  </Text>
                ) : (
                  t('presentations.defaultTemplate')
                )}
                {!ownTemplate && activeTemplate ? ` (${t('presentations.defaultTemplate')})` : ''}
                {activeTemplate
                  ? ` · ${slideBreakdown} · ${t('presentations.totalSlides', { total: introCount + outroCount + bhajanCount })}`
                  : ''}
              </Text>
            </View>
            </Pressable>
            <View style={[tabScreenStyles.rowActions, styles.sessionActions, isWideLayout ? styles.sessionActionsRight : styles.sessionActionsBelow]}>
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
                <ActivityIndicator color={fg(colors.forest)} size="small" />
              ) : offlineEntry ? (
                <Check color="#0F766E" size={18} strokeWidth={1.6} />
              ) : (
                <CloudDownload color={fg(isWideLayout ? colors.forest : colors.muted)} size={18} strokeWidth={1.3} />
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
              {isLoadingSession ? <ActivityIndicator color={fg(colors.forest)} size="small" /> : <ListMusic color={fg(isWideLayout ? colors.forest : colors.muted)} size={18} strokeWidth={1.3} />}
              {isWideLayout ? <Text style={styles.actionLabel}>{isLoadingSession ? t('common.loadingShort') : t('presentations.loadToLive')}</Text> : null}
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('songs.shareNamed', { name: item.name })}
              onPress={() => void shareSession(item, t)}
              style={[styles.actionButton, !isWideLayout && styles.iconButtonMobile]}
            >
              <Share2 color={fg(isWideLayout ? colors.forest : colors.muted)} size={18} strokeWidth={1.3} />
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
                ? <ActivityIndicator color={fg(colors.forest)} size="small" />
                : <Download color={fg(isWideLayout ? colors.forest : colors.muted)} size={18} strokeWidth={1.3} />}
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
                <Pencil color={fg(isWideLayout ? colors.forest : colors.muted)} size={17} strokeWidth={1.3} />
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
                  ? <ActivityIndicator color={fg(colors.rose)} size="small" />
                  : <Trash2 color={fg(colors.rose)} size={18} strokeWidth={1.3} />}
                {isWideLayout ? <Text style={styles.deleteLabel}>{t('common.delete')}</Text> : null}
              </Pressable>
            ) : null}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={isExpanded
                ? t('presentations.collapseNamed', { name: item.name })
                : t('presentations.expandNamed', { name: item.name })}
              accessibilityState={{ expanded: isExpanded }}
              onPress={() => toggleSessionExpanded(item.id)}
              hitSlop={8}
              style={[styles.expandButton, !isWideLayout && styles.iconButtonMobile]}
            >
              {isExpanded
                ? <ChevronUp color={fg(colors.muted)} size={18} strokeWidth={1.6} />
                : <ChevronDown color={fg(colors.muted)} size={18} strokeWidth={1.6} />}
            </Pressable>
            </View>
            </View>
            {isExpanded ? item.items.map((entry, idx) => {
              const catalogSong = songById.get(entry.songId);
              const catalogSinger = entry.singerId ? singerById.get(entry.singerId) : undefined;
              const songTitle = catalogSong?.name || entry.songName || t('common.untitledBhajan');
              const singerTitle = catalogSinger?.name || entry.singerName || t('singers.singerFallback');
              const singerGender = catalogSinger?.gender || entry.singerGender;
              const singerCenters = (catalogSinger?.centerIds ?? (user && entry.singerId === user.id ? user.centerIds : undefined) ?? [])
                .map((centerId) => centerById.get(centerId))
                .filter((center): center is AccountCenter => Boolean(center));
              const itemKey = `${item.id}:${entry.id}`;
              const topKey = `${itemKey}:top`;
              const upKey = `${itemKey}:up`;
              const downKey = `${itemKey}:down`;
              const bottomKey = `${itemKey}:bottom`;
              const removeKey = `${itemKey}:remove`;
              const isFirst = idx === 0;
              const isLastItem = idx === item.items.length - 1;
              return (
                <View
                  key={entry.id}
                  style={[
                    styles.sessionDetailRow,
                    idx > 0 && styles.sessionDetailDivider,
                    isWideLayout && styles.sessionDetailRowWide,
                  ]}
                >
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('songs.presentNamed', { name: songTitle })}
                    onPress={(event) => openPreview(event, {
                      pathname: '/presentation/[id]',
                      params: {
                        id: 'song',
                        songId: entry.songId,
                        singerName: entry.singerId ? singerTitle : '',
                        singerGender: entry.singerId ? singerGender || '' : '',
                        pitch: entry.pitch || '',
                        returnTo: '/presentation',
                        skipExitConfirm: '1',
                      },
                    })}
                    style={({ pressed }) => [styles.sessionDetailContent, pressed && styles.pressed]}
                  >
                    <View style={styles.sessionDetailTitleRow}>
                      <Text style={styles.sessionDetailPosition}>{String(idx + 1).padStart(2, '0')}</Text>
                      <Text numberOfLines={1} style={styles.sessionDetailSong}>{songTitle}</Text>
                      <PlayIcon />
                    </View>
                    <View style={styles.sessionDetailBody}>
                      <Text style={[styles.singerName, { color: fg(singerNameColor(singerGender)) }]}>{singerTitle}</Text>
                      {singerCenters.map((center) => (
                        <CenterBadge key={center.id} name={center.name} color={center.badgeTextColor} />
                      ))}
                      {entry.pitch ? (
                        <View style={styles.pitchBadgeInline}>
                          <Text style={styles.pitchBadgeInlineText}>{formatReferencePitch(entry.pitch) || entry.pitch}</Text>
                        </View>
                      ) : null}
                    </View>
                  </Pressable>
                  {canEditThisSession ? (
                    <View style={[styles.sessionDetailActions, isWideLayout ? styles.sessionDetailActionsRight : styles.sessionDetailActionsBelow]}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={t('live.moveToTop', { name: songTitle })}
                        accessibilityState={{ disabled: isFirst || pendingItemAction !== null }}
                        disabled={isFirst || pendingItemAction !== null}
                        onPress={() => void runSessionItemAction(topKey, item, moveSessionItem(item, idx, 'top'))}
                        style={[styles.detailJumpButton, !isWideLayout && styles.detailIconButtonMobile, (isFirst || pendingItemAction !== null) && styles.disabledAction]}
                      >
                        {pendingItemAction === topKey ? <ActivityIndicator color={fg(colors.ink)} size="small" /> : <ArrowUpToLine color={fg(isWideLayout ? colors.forest : colors.muted)} size={17} strokeWidth={1.3} />}
                        {isWideLayout ? <Text style={styles.detailJumpLabel}>{t('live.top')}</Text> : null}
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={t('live.moveUp', { name: songTitle })}
                        accessibilityState={{ disabled: isFirst || pendingItemAction !== null }}
                        disabled={isFirst || pendingItemAction !== null}
                        onPress={() => void runSessionItemAction(upKey, item, moveSessionItem(item, idx, -1))}
                        style={[styles.detailIconButton, !isWideLayout && styles.detailIconButtonMobile, (isFirst || pendingItemAction !== null) && styles.disabledAction]}
                      >
                        {pendingItemAction === upKey ? <ActivityIndicator color={fg(colors.ink)} size="small" /> : <ArrowUp color={fg(isWideLayout ? colors.forest : colors.muted)} size={17} strokeWidth={1.3} />}
                        {isWideLayout ? <Text style={styles.detailActionLabel}>{t('live.up')}</Text> : null}
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={t('live.moveDown', { name: songTitle })}
                        accessibilityState={{ disabled: isLastItem || pendingItemAction !== null }}
                        disabled={isLastItem || pendingItemAction !== null}
                        onPress={() => void runSessionItemAction(downKey, item, moveSessionItem(item, idx, 1))}
                        style={[styles.detailIconButton, !isWideLayout && styles.detailIconButtonMobile, (isLastItem || pendingItemAction !== null) && styles.disabledAction]}
                      >
                        {pendingItemAction === downKey ? <ActivityIndicator color={fg(colors.ink)} size="small" /> : <ArrowDown color={fg(isWideLayout ? colors.forest : colors.muted)} size={17} strokeWidth={1.3} />}
                        {isWideLayout ? <Text style={styles.detailActionLabel}>{t('live.down')}</Text> : null}
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={t('live.moveToBottom', { name: songTitle })}
                        accessibilityState={{ disabled: isLastItem || pendingItemAction !== null }}
                        disabled={isLastItem || pendingItemAction !== null}
                        onPress={() => void runSessionItemAction(bottomKey, item, moveSessionItem(item, idx, 'bottom'))}
                        style={[styles.detailJumpButton, !isWideLayout && styles.detailIconButtonMobile, (isLastItem || pendingItemAction !== null) && styles.disabledAction]}
                      >
                        {pendingItemAction === bottomKey ? <ActivityIndicator color={fg(colors.ink)} size="small" /> : <ArrowDownToLine color={fg(isWideLayout ? colors.forest : colors.muted)} size={17} strokeWidth={1.3} />}
                        {isWideLayout ? <Text style={styles.detailJumpLabel}>{t('live.bottom')}</Text> : null}
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={singerTitle && entry.singerId
                          ? t('pitches.removeForSingerFromLive', { bhajan: songTitle, singer: singerTitle })
                          : t('songs.removeNamedFromLive', { name: songTitle })}
                        accessibilityState={{ disabled: pendingItemAction !== null }}
                        disabled={pendingItemAction !== null}
                        onPress={() => confirmAction({
                          title: t('live.removeSongTitle'),
                          message: t('live.removeSongBody', { name: songTitle }),
                          cancelLabel: t('common.cancel'),
                          confirmLabel: t('common.remove'),
                          destructive: true,
                          onConfirm: () => void runSessionItemAction(
                            removeKey,
                            item,
                            item.items.filter((candidate) => candidate.id !== entry.id),
                          ),
                        })}
                        style={[styles.detailRemoveButton, !isWideLayout && styles.detailIconButtonMobile]}
                      >
                        {pendingItemAction === removeKey ? <ActivityIndicator color={fg(colors.rose)} size="small" /> : <Trash2 color={fg(colors.rose)} size={17} strokeWidth={1.3} />}
                        {isWideLayout ? <Text numberOfLines={1} style={styles.detailRemoveLabel}>{t('common.remove')}</Text> : null}
                      </Pressable>
                    </View>
                  ) : null}
                </View>
              );
            }) : null}
            <View style={styles.sessionGroupLine} />
            </View>
          );
        }}
        ListEmptyComponent={
          <View style={styles.emptyState}>
            {isLoading ? <ActivityIndicator color={fg(colors.forest)} /> : <ArrowRight color={fg(colors.saffron)} size={22} />}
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
        refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={() => void loadSessions()} tintColor={fg(colors.forest)} />}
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
                <X color={fg(colors.ink)} size={18} />
              </Pressable>
            </View>

            <ScrollView keyboardShouldPersistTaps="handled" style={styles.editBody}>
              <Text style={styles.fieldLabel}>{t('presentations.nameLabel')}</Text>
              <TextInput
                editable={!isSavingEdit}
                onChangeText={setEditName}
                placeholder={t('presentations.namePlaceholder')}
                placeholderTextColor={fg(colors.muted)}
                style={styles.fieldInput}
                value={editName}
              />

              <Text style={styles.fieldLabel}>{t('presentations.descriptionLabel')}</Text>
              <TextInput
                editable={!isSavingEdit}
                onChangeText={setEditDescription}
                placeholder={t('presentations.descriptionPlaceholder')}
                placeholderTextColor={fg(colors.muted)}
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
                  <ActivityIndicator color={fg(colors.white)} size="small" />
                ) : (
                  <Text style={styles.saveButtonText}>{t('common.save')}</Text>
                )}
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <TemplatePreviewModal
        visible={templatePreview !== null}
        name={templatePreview?.name || ''}
        draft={templatePreview?.draft || null}
        slideIndex={templatePreview?.slideIndex ?? 0}
        onSlideChange={(nextIndex) =>
          setTemplatePreview((curr) => (curr ? { ...curr, slideIndex: nextIndex } : null))
        }
        onClose={() => closePreview(newTab, () => setTemplatePreview(null))}
        isMuted={templatePreviewAudio.isMuted}
        onToggleMute={templatePreviewAudio.toggleMute}
        activeAudioTrack={templatePreviewAudio.activeTrack}
        onTogglePlayPauseAudio={templatePreviewAudio.togglePlayPause}
        onSeekAudioTo={templatePreviewAudio.seekTo}
        onSeekAudioBy={templatePreviewAudio.seekBy}
      />

    </View>
  );
}

const styles = themed(StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.white },
  sessionList: { flex: 1 },
  listContent: { flexGrow: 1, backgroundColor: colors.white, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 16 },
  sessionGroup: { marginBottom: 22, marginHorizontal: 8, borderLeftWidth: 2, borderRightWidth: 2, borderColor: colors.line },
  sessionGroupLine: { height: 2, backgroundColor: colors.line },
  sessionRow: { paddingHorizontal: 2, paddingVertical: 6, backgroundColor: '#F4F5F5' },
  sessionRowDivider: { borderBottomWidth: 1, borderBottomColor: colors.line },
  sessionDetailRow: { paddingHorizontal: 2, paddingVertical: 5 },
  sessionDetailRowWide: { flexDirection: 'row', alignItems: 'center' },
  sessionDetailDivider: { borderTopWidth: 1, borderTopColor: colors.line },
  sessionDetailContent: { flex: 1, minWidth: 0, justifyContent: 'center' },
  sessionDetailTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  sessionDetailPosition: { width: 26, color: colors.saffron, fontSize: 11, lineHeight: 16, fontWeight: '700', fontVariant: ['tabular-nums'] },
  sessionDetailBody: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginTop: 2, paddingLeft: 26 },
  sessionDetailSong: { flexShrink: 1, minWidth: 0, color: colors.ink, fontSize: 13, lineHeight: 16, fontWeight: '400' },
  singerName: { color: colors.ink, fontSize: 12, fontWeight: '400', lineHeight: 16 },
  pitchBadgeInline: { paddingHorizontal: 6, paddingVertical: 1, borderRadius: 5, backgroundColor: '#4B5563', alignItems: 'center', justifyContent: 'center' },
  pitchBadgeInlineText: { color: '#FFFFFF', fontSize: 10, fontWeight: '400', lineHeight: 14 },
  sessionDetailActions: { flexDirection: 'row', alignItems: 'flex-start' },
  sessionDetailActionsRight: { flexShrink: 0, marginLeft: 8, gap: 6 },
  sessionDetailActionsBelow: { marginTop: 2, gap: 0, paddingLeft: 26 },
  detailIconButtonMobile: { width: 'auto', height: 30, gap: 0, paddingLeft: 0, paddingRight: 10, alignItems: 'flex-start' },
  detailIconButton: { width: 30, height: 42, alignItems: 'center', justifyContent: 'center', gap: 2 },
  detailJumpButton: { width: 25, height: 42, alignItems: 'center', justifyContent: 'center', gap: 2 },
  detailRemoveButton: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center', gap: 2 },
  detailActionLabel: { color: colors.muted, fontSize: 7, lineHeight: 9, fontWeight: '600', textAlign: 'center' },
  detailJumpLabel: { color: colors.muted, fontSize: 6, lineHeight: 8, fontWeight: '600', textAlign: 'center' },
  detailRemoveLabel: { color: colors.rose, fontSize: 8, lineHeight: 10, fontWeight: '600', textAlign: 'center' },
  sessionRowWide: { flexDirection: 'row', alignItems: 'flex-start' },
  sessionTitleWrap: {},
  sessionTitleRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  expandButton: { marginLeft: 'auto', width: 40, height: 42, alignItems: 'center', justifyContent: 'center' },
  sessionCopyWrap: { flex: 1, minWidth: 0 },
  sessionActions: { alignItems: 'flex-start', gap: 6 },
  sessionActionsRight: { flexShrink: 0, marginLeft: 8 },
  sessionActionsBelow: { marginTop: 2, gap: 0 },
  iconButtonMobile: { width: 'auto', height: 30, gap: 0, paddingLeft: 0, paddingRight: 10, alignItems: 'flex-start' },
  pressed: { opacity: 0.72 },
  sessionCopy: {},
  sessionName: { color: colors.ink, fontSize: 13, lineHeight: 16, fontWeight: '700', flexShrink: 1 },
  sessionMetaRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 4 },
  sessionMeta: { color: colors.muted, fontSize: 10, lineHeight: 14 },
  templateNameLink: { color: colors.forest, textDecorationLine: 'underline' },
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
}));