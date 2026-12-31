import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { compareNames, fg, themed } from '@saicommons/drawer';
import {
  Copy,
  Download,
  Pencil,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react-native';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  RefreshControl,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { AddFab } from '../../components/AddFab';
import { SearchBar } from '../../components/SearchBar';
import { TemplateCenterPicker } from '../../components/TemplateCenterPicker';
import { CenterBadge } from '../../components/CenterBadge';
import { TemplateEditorModal } from '../../components/TemplateEditorModal';
import { TemplatePreviewModal } from '../../components/TemplatePreviewModal';
import { useAuth } from '../../contexts/AuthContext';
import { usePresentationAudio } from '../../hooks/usePresentationAudio';
import { useTranslation } from '../../i18n';
import { formatCount } from '../../lib/count';
import {
  canUserEditTemplate,
  createPresentationTemplate,
  deletePresentationTemplate,
  duplicatePresentationTemplate,
  fetchPresentationTemplates,
  filterTemplatesForUser,
  getCachedPresentationTemplatesSync,
  setDefaultPresentationTemplate,
  updatePresentationTemplate,
  type PresentationTemplate,
} from '../../lib/presentation';
import {
  fetchAccountCenters,
  getCachedAccountCentersSync,
  type AccountCenter,
} from '../../lib/singers';
import {
  createEmptyTemplateDraft,
  draftFromTemplate,
  serializeTemplateLayout,
  type NormalizedTemplateDraft,
} from '../../lib/templateLayout';
import { exportTemplateToPptx, pickAndImportPptxTemplate } from '../../lib/pptxIo';
import { onTabHeaderLayout } from '../../lib/tabHeader';
import { tabScreenStyles } from '../../lib/tabScreenStyles';
import { colors } from '../../lib/theme';
import { PlayIcon } from '../../components/PlayIcon';
import { Text } from '../../components/AppText';
import { closePreview, openedInNewTab } from '../../lib/openPreview';

export default function TemplatesScreen() {
  const { user, isLoading: isAuthLoading } = useAuth();
  const { t } = useTranslation();
  const { width: windowWidth } = useWindowDimensions();
  const isWideLayout = windowWidth >= 720;
  const tRef = useRef(t);
  useEffect(() => {
    tRef.current = t;
  }, [t]);

  const canManage = user?.role === 'editor' || user?.role === 'admin';
  const isAdmin = user?.role === 'admin';
  const editableCenterIds = useMemo(() => user?.editorFor || [], [user?.editorFor]);

  const initialTemplates = getCachedPresentationTemplatesSync();
  const [templates, setTemplates] = useState<PresentationTemplate[]>(() => initialTemplates ?? []);
  const [centers, setCenters] = useState<AccountCenter[]>(() => getCachedAccountCentersSync() ?? []);
  const [query, setQuery] = useState('');
  const [isLoading, setIsLoading] = useState(() => !initialTemplates);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [editingTemplateId, setEditingTemplateId] = useState<string | null>(null);
  const [editorVisible, setEditorVisible] = useState(false);
  const [editorInitialDraft, setEditorInitialDraft] = useState<NormalizedTemplateDraft>(() => createEmptyTemplateDraft());

  const [previewState, setPreviewState] = useState<{
    name: string;
    draft: NormalizedTemplateDraft;
    slideIndex: number;
  } | null>(null);
  const { templateId: focusTemplateIdParam, newTab } = useLocalSearchParams<{ templateId?: string; newTab?: string }>();
  const focusTemplateId = typeof focusTemplateIdParam === 'string' && focusTemplateIdParam ? focusTemplateIdParam : null;
  const handledFocusTemplateIdRef = useRef<string | null>(null);

  const [duplicatingTemplate, setDuplicatingTemplate] = useState<PresentationTemplate | null>(null);
  const [duplicateName, setDuplicateName] = useState('');
  const [duplicateCenterIds, setDuplicateCenterIds] = useState<number[]>([]);
  const [duplicateError, setDuplicateError] = useState<string | null>(null);
  const [isDuplicating, setIsDuplicating] = useState(false);

  const [deletingTarget, setDeletingTarget] = useState<PresentationTemplate | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [settingDefaultId, setSettingDefaultId] = useState<string | null>(null);
  const [isImportingPptx, setIsImportingPptx] = useState(false);
  const [importProgressMessage, setImportProgressMessage] = useState<string | null>(null);
  const [exportingTemplateId, setExportingTemplateId] = useState<string | null>(null);

  const statusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showStatus = useCallback((message: string) => {
    setStatusMessage(message);
    if (statusTimerRef.current) clearTimeout(statusTimerRef.current);
    statusTimerRef.current = setTimeout(() => {
      statusTimerRef.current = null;
      setStatusMessage(null);
    }, 3000);
  }, []);

  useEffect(() => () => {
    if (statusTimerRef.current) clearTimeout(statusTimerRef.current);
  }, []);

  const loadTemplates = useCallback(async (refresh = false) => {
    if (refresh) setIsRefreshing(true);
    setError(null);
    try {
      const [loaded, loadedCenters] = await Promise.all([
        fetchPresentationTemplates({ forceRefresh: refresh }),
        fetchAccountCenters({ forceRefresh: refresh }).catch(() => [] as AccountCenter[]),
      ]);
      setTemplates(loaded);
      if (loadedCenters.length > 0) setCenters(loadedCenters);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : tRef.current('templates.unableToLoad'));
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (!canManage) return;
    let active = true;
    void Promise.all([
      fetchPresentationTemplates({ forceRefresh: false }),
      fetchAccountCenters({ forceRefresh: false }).catch(() => [] as AccountCenter[]),
    ])
      .then(([loaded, loadedCenters]) => {
        if (!active) return;
        setTemplates(loaded);
        if (loadedCenters.length > 0) setCenters(loadedCenters);
        setError(null);
      })
      .catch((cause: unknown) => {
        if (!active) return;
        setError(cause instanceof Error ? cause.message : tRef.current('templates.unableToLoad'));
      })
      .finally(() => {
        if (!active) return;
        setIsLoading(false);
        setIsRefreshing(false);
      });
    return () => {
      active = false;
    };
  }, [canManage]);

  const previewAudio = usePresentationAudio({
    enabled: previewState !== null,
    slides: previewState?.draft.slides || [],
    currentSlideIndex: previewState?.slideIndex ?? 0,
    backgroundAudio: previewState?.draft.backgroundAudio,
  });

  const centerById = useMemo(
    () => new Map(centers.map((center) => [center.id, center])),
    [centers],
  );

  const selectableCenters = useMemo(
    () => (isAdmin ? centers : centers.filter((center) => editableCenterIds.includes(center.id))),
    [isAdmin, centers, editableCenterIds],
  );

  const accessibleTemplates = useMemo(
    () => filterTemplatesForUser(templates, user),
    [templates, user],
  );

  const visibleTemplates = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const matching = needle
      ? accessibleTemplates.filter((item) => (
          `${item.name} ${item.description || ''}`.toLowerCase().includes(needle)
        ))
      : accessibleTemplates;
    return [...matching].sort((first, second) => compareNames(first.name, second.name));
  }, [accessibleTemplates, query]);

  useEffect(() => {
    if (!focusTemplateId || handledFocusTemplateIdRef.current === focusTemplateId) return;
    const match = accessibleTemplates.find((item) => item.id === focusTemplateId);
    if (!match) return;
    const timer = setTimeout(() => {
      handledFocusTemplateIdRef.current = focusTemplateId;
      setPreviewState({ name: match.name, draft: draftFromTemplate(match), slideIndex: 0 });
    }, 0);
    return () => clearTimeout(timer);
  }, [accessibleTemplates, focusTemplateId]);

  function openCreate() {
    setEditingTemplateId(null);
    const defaultCenters = !isAdmin && editableCenterIds.length === 1 ? [editableCenterIds[0]] : [];
    setEditorInitialDraft(createEmptyTemplateDraft('16:9', defaultCenters));
    setEditorVisible(true);
  }

  function openEdit(template: PresentationTemplate) {
    setEditingTemplateId(template.id);
    setEditorInitialDraft(draftFromTemplate(template));
    setEditorVisible(true);
  }

  async function handleImportPptx() {
    if (isImportingPptx) return;
    setIsImportingPptx(true);
    setImportProgressMessage(t('templates.importParsing'));
    setError(null);
    try {
      const defaultCenters = !isAdmin && editableCenterIds.length === 1 ? [editableCenterIds[0]] : [];
      const imported = await pickAndImportPptxTemplate({
        centerIds: defaultCenters,
        onProgress: (step, current, total) => {
          if (step === 'parsing') {
            setImportProgressMessage(t('templates.importParsing'));
          } else {
            setImportProgressMessage(
              t('templates.importUploadingMedia', { current: current ?? 0, total: total ?? 0 }),
            );
          }
        },
      });
      if (!imported) return;
      setEditingTemplateId(null);
      setEditorInitialDraft(imported.draft);
      setEditorVisible(true);
      showStatus(
        t('templates.importedPptxMessage', {
          slides: imported.slideCount,
          media: imported.uploadedMediaCount,
        }),
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('templates.unableToImportPptx'));
    } finally {
      setIsImportingPptx(false);
      setImportProgressMessage(null);
    }
  }

  async function handleExportPptx(template: PresentationTemplate) {
    if (exportingTemplateId) return;
    setExportingTemplateId(template.id);
    setError(null);
    try {
      await exportTemplateToPptx(template, {
        dialogTitle: t('templates.exportPptxNamed', { name: template.name }),
      });
      showStatus(t('templates.exportedPptxMessage', { name: template.name }));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('templates.unableToExportPptx'));
    } finally {
      setExportingTemplateId(null);
    }
  }

  async function saveTemplateDraft(draft: NormalizedTemplateDraft) {
    const layout = serializeTemplateLayout(draft);
    const actor = user?.email || user?.name || 'system';
    if (editingTemplateId) {
      await updatePresentationTemplate(editingTemplateId, {
        name: draft.name,
        description: draft.description,
        layout,
        centerIds: draft.centerIds,
        isDefault: draft.isDefault,
        updatedBy: actor,
      });
      showStatus(t('templates.updatedMessage', { name: draft.name }));
    } else {
      await createPresentationTemplate({
        name: draft.name,
        description: draft.description,
        layout,
        centerIds: draft.centerIds,
        isDefault: draft.isDefault,
        createdBy: actor,
      });
      showStatus(t('templates.createdMessage', { name: draft.name }));
    }
    setEditorVisible(false);
    await loadTemplates();
  }

  function openDuplicate(template: PresentationTemplate) {
    setDuplicatingTemplate(template);
    setDuplicateName(`${template.name} (${t('templates.copySuffix')})`);
    if (isAdmin) {
      setDuplicateCenterIds(template.centerIds ? [...template.centerIds] : []);
    } else {
      const matching = (template.centerIds || []).filter((id) => editableCenterIds.includes(id));
      setDuplicateCenterIds(
        matching.length > 0 ? matching : editableCenterIds.length > 0 ? [editableCenterIds[0]] : [],
      );
    }
    setDuplicateError(null);
  }

  async function confirmDuplicate() {
    if (!duplicatingTemplate) return;
    const nextName = duplicateName.trim();
    if (!nextName) {
      setDuplicateError(t('templates.nameRequired'));
      return;
    }
    if (!isAdmin && duplicateCenterIds.length === 0) {
      setDuplicateError(t('templates.centerRequiredForEditor'));
      return;
    }
    setIsDuplicating(true);
    setDuplicateError(null);
    try {
      const actor = user?.email || user?.name || 'system';
      await duplicatePresentationTemplate(
        duplicatingTemplate.id,
        nextName,
        actor,
        duplicateCenterIds,
      );
      setDuplicatingTemplate(null);
      showStatus(t('templates.duplicatedMessage', { name: nextName }));
      await loadTemplates();
    } catch (cause) {
      setDuplicateError(cause instanceof Error ? cause.message : t('templates.unableToDuplicate'));
    } finally {
      setIsDuplicating(false);
    }
  }

  async function handleSetDefault(template: PresentationTemplate) {
    setSettingDefaultId(template.id);
    setError(null);
    try {
      const actor = user?.email || user?.name || 'system';
      await setDefaultPresentationTemplate(template.id, actor);
      showStatus(t('templates.defaultSetMessage', { name: template.name }));
      await loadTemplates();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('templates.unableToSetDefault'));
    } finally {
      setSettingDefaultId(null);
    }
  }

  async function confirmDelete() {
    if (!deletingTarget) return;
    const target = deletingTarget;
    setDeletingId(target.id);
    setError(null);
    try {
      await deletePresentationTemplate(target.id);
      setDeletingTarget(null);
      setTemplates((current) => current.filter((item) => item.id !== target.id));
      showStatus(t('templates.deletedMessage', { name: target.name }));
    } catch (cause) {
      setDeletingTarget(null);
      setError(cause instanceof Error ? cause.message : t('templates.unableToDelete'));
    } finally {
      setDeletingId(null);
    }
  }

  if (isAuthLoading) {
    return <View style={styles.loading}><ActivityIndicator color={fg(colors.forest)} /></View>;
  }

  if (!canManage) {
    return (
      <View style={styles.screen}>
        <View style={tabScreenStyles.header} onLayout={onTabHeaderLayout('/templates')}>
          <Text style={tabScreenStyles.heading}>{t('templates.heading')}</Text>
        </View>
        <Text style={styles.accessDenied}>{t('templates.editorsRequired')}</Text>
      </View>
    );
  }

  if (isLoading) {
    return <View style={styles.loading}><ActivityIndicator color={fg(colors.forest)} /></View>;
  }

  return (
    <View style={styles.screen}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={isImportingPptx ? t('templates.importingPptx') : t('templates.importPptx')}
        disabled={isImportingPptx}
        onPress={() => void handleImportPptx()}
        style={({ pressed }) => [
          styles.importFab,
          isImportingPptx && styles.disabled,
          pressed && styles.pressed,
        ]}
      >
        {isImportingPptx
          ? <ActivityIndicator color="#FFFFFF" size="small" />
          : <Upload color="#FFFFFF" size={18} strokeWidth={2} />}
      </Pressable>
      <AddFab label={t('templates.createTitle')} onPress={openCreate} />
      <View style={tabScreenStyles.header} onLayout={onTabHeaderLayout('/templates')}>
        <Text style={tabScreenStyles.heading}>{t('templates.heading')}</Text>
        <Text style={tabScreenStyles.intro}>
          {t('templates.intro', {
            count: formatCount(visibleTemplates.length, accessibleTemplates.length),
          })}
        </Text>
      </View>

      <SearchBar label={t('templates.searchLabel')} value={query} onChangeText={setQuery} />

      {importProgressMessage ? (
        <View style={styles.progressBanner}>
          <ActivityIndicator color={fg(colors.forest)} size="small" />
          <Text style={styles.progressText}>{importProgressMessage}</Text>
        </View>
      ) : null}
      {statusMessage ? (
        <View accessibilityRole="alert" style={styles.statusBanner}>
          <Text style={styles.statusText}>{statusMessage}</Text>
        </View>
      ) : null}
      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}

      <FlatList
        data={visibleTemplates}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        ItemSeparatorComponent={() => <View style={tabScreenStyles.separator} />}
        refreshControl={
          <RefreshControl refreshing={isRefreshing} onRefresh={() => void loadTemplates(true)} tintColor={fg(colors.forest)} />
        }
        renderItem={({ item }) => {
          const slideCount = Math.max(1, item.slides?.length ?? 0);
          const refIndex = Math.min(Math.max(item.referenceSlideIndex ?? 0, 0), slideCount - 1);
          const refSlideNumber = refIndex + 1;
          const introCount = refIndex;
          const outroCount = slideCount - refIndex - 1;
          const canEdit = canUserEditTemplate(item, user);
          const itemCenterIds = item.centerIds || [];
          return (
            <View style={[styles.row, isWideLayout && styles.rowWide]}>
              <View style={styles.rowCopy}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('templates.previewNamed', { name: item.name })}
                onPress={(event) => !openedInNewTab(event, { pathname: '/templates', params: { templateId: item.id } }) && setPreviewState({
                  name: item.name,
                  draft: draftFromTemplate(item),
                  slideIndex: 0,
                })}
                style={({ pressed }) => [styles.rowTitleWrap, pressed && styles.pressed]}
              >
                <View style={styles.rowHeader}>
                  <Text style={styles.rowTitle}>{item.name} <PlayIcon /></Text>
                  {item.isDefault ? <Text style={styles.defaultBadge}>{t('presentations.defaultBadge')}</Text> : null}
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
              </Pressable>
              <Pressable
                accessible={false}
                onPress={(event) => !openedInNewTab(event, { pathname: '/templates', params: { templateId: item.id } }) && setPreviewState({
                  name: item.name,
                  draft: draftFromTemplate(item),
                  slideIndex: 0,
                })}
                style={({ pressed }) => [styles.rowMain, pressed && styles.pressed]}
              >
                {item.description ? (
                  <Text numberOfLines={1} style={styles.rowDescription}>{item.description}</Text>
                ) : null}
                <View style={styles.rowMetaRow}>
                  <Text style={[styles.aspectPill, (item.aspectRatio || '16:9') === '4:3' ? styles.aspectPillBlue : styles.aspectPillRed]}>
                    {item.aspectRatio || '16:9'}
                  </Text>
                  <Text style={styles.rowMeta}>
                    {t(slideCount === 1 ? 'presentations.slideCountOne' : 'presentations.slideCountMany', { count: slideCount })} · {t('templates.referenceNumber', { number: refSlideNumber })} · {t('templates.slideBreakdown', { intro: introCount, ref: 1, outro: outroCount })}
                  </Text>
                </View>
              </Pressable>
              </View>
              <View style={[styles.rowActions, isWideLayout ? styles.rowActionsRight : styles.rowActionsBelow]}>
                {canEdit ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('songs.editNamed', { name: item.name })}
                    onPress={() => openEdit(item)}
                    style={({ pressed }) => [styles.actionButton, !isWideLayout && styles.actionButtonMobile, pressed && styles.pressed]}
                  >
                    <Pencil color={fg(isWideLayout ? colors.forest : colors.muted)} size={17} strokeWidth={1.3} />
                    {isWideLayout ? <Text numberOfLines={1} style={styles.actionLabel}>{t('common.edit')}</Text> : null}
                  </Pressable>
                ) : null}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('templates.duplicateNamed', { name: item.name })}
                  onPress={() => openDuplicate(item)}
                  style={({ pressed }) => [styles.actionButton, !isWideLayout && styles.actionButtonMobile, pressed && styles.pressed]}
                >
                  <Copy color={fg(isWideLayout ? colors.forest : colors.muted)} size={17} strokeWidth={1.3} />
                  {isWideLayout ? <Text numberOfLines={1} style={styles.actionLabel}>{t('templates.duplicate')}</Text> : null}
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('templates.exportPptxNamed', { name: item.name })}
                  disabled={exportingTemplateId !== null}
                  onPress={() => void handleExportPptx(item)}
                  style={({ pressed }) => [
                    styles.actionButton,
                    !isWideLayout && styles.actionButtonMobile,
                    exportingTemplateId !== null && exportingTemplateId !== item.id && styles.disabled,
                    pressed && styles.pressed,
                  ]}
                >
                  {exportingTemplateId === item.id
                    ? <ActivityIndicator color={fg(isWideLayout ? colors.forest : colors.muted)} size="small" />
                    : <Download color={fg(isWideLayout ? colors.forest : colors.muted)} size={17} strokeWidth={1.3} />}
                  {isWideLayout ? (
                    <Text numberOfLines={1} style={styles.actionLabel}>
                      {exportingTemplateId === item.id ? t('templates.exportingPptx') : t('templates.exportPptx')}
                    </Text>
                  ) : null}
                </Pressable>
                {item.isDefault ? (
                  <View
                    accessibilityLabel={t('presentations.defaultTemplate')}
                    accessibilityState={{ selected: true }}
                    style={[styles.actionButton, !isWideLayout && styles.actionButtonMobile]}
                  >
                    <Star color={fg(colors.saffron)} fill={colors.saffron} size={17} strokeWidth={1.3} />
                    {isWideLayout ? <Text numberOfLines={1} style={styles.defaultActionLabel}>{t('templates.setDefault')}</Text> : null}
                  </View>
                ) : (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('templates.setDefaultNamed', { name: item.name })}
                    disabled={settingDefaultId === item.id}
                    onPress={() => void handleSetDefault(item)}
                    style={({ pressed }) => [
                      styles.actionButton,
                      !isWideLayout && styles.actionButtonMobile,
                      settingDefaultId === item.id && styles.disabled,
                      pressed && styles.pressed,
                    ]}
                  >
                    {settingDefaultId === item.id
                      ? <ActivityIndicator color={fg(colors.saffron)} size="small" />
                      : <Star color={fg(colors.saffron)} size={17} strokeWidth={1.3} />}
                    {isWideLayout ? <Text numberOfLines={1} style={styles.defaultActionLabel}>{t('templates.setDefault')}</Text> : null}
                  </Pressable>
                )}
                {canEdit ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('songs.deleteNamed', { name: item.name })}
                    disabled={deletingId === item.id}
                    onPress={() => setDeletingTarget(item)}
                    style={({ pressed }) => [
                      styles.actionButton,
                      !isWideLayout && styles.actionButtonMobile,
                      deletingId === item.id && styles.disabled,
                      pressed && styles.pressed,
                    ]}
                  >
                    {deletingId === item.id
                      ? <ActivityIndicator color={fg(colors.rose)} size="small" />
                      : <Trash2 color={fg(colors.rose)} size={17} strokeWidth={1.3} />}
                    {isWideLayout ? <Text numberOfLines={1} style={styles.deleteLabel}>{t('common.delete')}</Text> : null}
                  </Pressable>
                ) : null}
              </View>
            </View>
          );
        }}
        ListEmptyComponent={<Text style={styles.empty}>{error || t('templates.noneFound')}</Text>}
      />

      <TemplateEditorModal
        centers={centers}
        editableCenterIds={editableCenterIds}
        initialDraft={editorInitialDraft}
        isEditingExisting={editingTemplateId !== null}
        templateId={editingTemplateId}
        onClose={() => setEditorVisible(false)}
        onPreview={(draft, slideIndex) => setPreviewState({
          name: draft.name || t('templates.untitled'),
          draft,
          slideIndex,
        })}
        onSave={saveTemplateDraft}
        userRole={user?.role || 'viewer'}
        isPreviewOpen={previewState !== null}
        visible={editorVisible}
      />

      <TemplatePreviewModal
        visible={previewState !== null}
        name={previewState?.name || ''}
        draft={previewState?.draft || null}
        slideIndex={previewState?.slideIndex ?? 0}
        onSlideChange={(nextIndex) =>
          setPreviewState((curr) => (curr ? { ...curr, slideIndex: nextIndex } : null))
        }
        onClose={() => closePreview(newTab, () => setPreviewState(null))}
        isMuted={previewAudio.isMuted}
        onToggleMute={previewAudio.toggleMute}
        activeAudioTrack={previewAudio.activeTrack}
        onTogglePlayPauseAudio={previewAudio.togglePlayPause}
        onSeekAudioTo={previewAudio.seekTo}
        onSeekAudioBy={previewAudio.seekBy}
      />

      <Modal
        animationType="fade"
        onRequestClose={() => setDuplicatingTemplate(null)}
        transparent
        visible={duplicatingTemplate !== null}
      >
        <View style={styles.modalBackdrop}>
          <Pressable accessibilityRole="button" accessibilityLabel={t('common.close')} onPress={() => setDuplicatingTemplate(null)} style={styles.modalScrim} />
          <View style={styles.dialogCard}>
            <View style={styles.dialogHeader}>
              <Text style={styles.dialogTitle}>{t('templates.duplicateTitle')}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel={t('common.close')} onPress={() => setDuplicatingTemplate(null)} style={styles.dialogClose}>
                <X color={fg(colors.ink)} size={18} />
              </Pressable>
            </View>
            <Text style={styles.fieldLabel}>{t('templates.newNameLabel')}</Text>
            <TextInput
              autoFocus
              onChangeText={setDuplicateName}
              placeholder={t('templates.namePlaceholder')}
              placeholderTextColor={fg(colors.muted)}
              style={styles.input}
              value={duplicateName}
            />
            {centers.length > 0 || duplicateCenterIds.length > 0 || !isAdmin ? (
              <View style={styles.duplicateCentersWrap}>
                <TemplateCenterPicker
                  compact
                  centers={centers}
                  selectableCenters={selectableCenters}
                  selectedCenterIds={duplicateCenterIds}
                  readOnlyCenterIds={!isAdmin && duplicateCenterIds.length === 1 ? duplicateCenterIds : []}
                  onChange={setDuplicateCenterIds}
                  label={t('templates.centersLabel')}
                  hint={isAdmin ? t('templates.centersAdminHint') : t('templates.centersEditorHint')}
                />
              </View>
            ) : null}
            {duplicateError ? <Text accessibilityRole="alert" style={styles.dialogError}>{duplicateError}</Text> : null}
            <View style={styles.dialogActions}>
              <Pressable accessibilityRole="button" onPress={() => setDuplicatingTemplate(null)} style={styles.secondaryBtn}>
                <Text style={styles.secondaryLabel}>{t('common.cancel')}</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={isDuplicating}
                onPress={() => void confirmDuplicate()}
                style={[styles.primaryBtn, isDuplicating && styles.disabled]}
              >
                {isDuplicating ? <ActivityIndicator color={fg(colors.white)} size="small" /> : null}
                <Text style={styles.primaryLabel}>{t('templates.duplicate')}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      <Modal
        animationType="fade"
        onRequestClose={() => setDeletingTarget(null)}
        transparent
        visible={deletingTarget !== null}
      >
        <View style={styles.modalBackdrop}>
          <Pressable accessibilityRole="button" accessibilityLabel={t('common.close')} onPress={() => setDeletingTarget(null)} style={styles.modalScrim} />
          <View style={styles.dialogCard}>
            <Text style={styles.dialogTitle}>{t('templates.deleteConfirmTitle')}</Text>
            <Text style={styles.dialogBody}>
              {t('templates.deleteConfirmBody', { name: deletingTarget?.name || '' })}
            </Text>
            <View style={styles.dialogActions}>
              <Pressable accessibilityRole="button" onPress={() => setDeletingTarget(null)} style={styles.secondaryBtn}>
                <Text style={styles.secondaryLabel}>{t('common.cancel')}</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={deletingId !== null}
                onPress={() => void confirmDelete()}
                style={[styles.dangerBtn, deletingId !== null && styles.disabled]}
              >
                {deletingId !== null ? <ActivityIndicator color={fg(colors.white)} size="small" /> : null}
                <Text style={styles.primaryLabel}>{t('common.delete')}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = themed(StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.white },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.white },
  importFab: {
    position: 'absolute',
    top: 4,
    right: 64,
    zIndex: 5,
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#006D6D',
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 16,
    marginTop: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: colors.sage,
  },
  progressText: { color: colors.forestDeep, fontSize: 12, fontWeight: '600', flex: 1 },
  statusBanner: { marginHorizontal: 16, marginTop: 8, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8, backgroundColor: colors.sage },
  statusText: { color: colors.forestDeep, fontSize: 12, fontWeight: '600' },
  error: { color: colors.rose, fontSize: 12, lineHeight: 18, marginHorizontal: 18, marginTop: 8 },
  listContent: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 24 },
  row: { paddingHorizontal: 2, paddingVertical: 6 },
  rowWide: { flexDirection: 'row', alignItems: 'flex-start' },
  rowCopy: { flex: 1, minWidth: 0 },
  rowTitleWrap: {},
  rowActions: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  rowActionsRight: { flexShrink: 0, marginLeft: 8 },
  rowActionsBelow: { marginTop: 2, gap: 0 },
  actionButtonMobile: { width: 'auto', height: 30, gap: 0, paddingLeft: 0, paddingRight: 10, alignItems: 'flex-start' },
  rowMain: { gap: 2 },
  pressed: { opacity: 0.72 },
  rowHeader: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  rowTitle: { color: colors.ink, fontSize: 13, lineHeight: 16, fontWeight: '600', flexShrink: 1 },
  defaultBadge: { color: colors.forestDeep, backgroundColor: colors.sage, borderRadius: 9, paddingHorizontal: 6, paddingVertical: 1, fontSize: 9, fontWeight: '700' },
  rowDescription: { color: colors.muted, fontSize: 10, lineHeight: 14 },
  rowMetaRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 4 },
  aspectPill: { color: colors.white, fontSize: 9, lineHeight: 12, fontWeight: '400', paddingHorizontal: 5, paddingVertical: 1, borderRadius: 999, overflow: 'hidden' },
  aspectPillBlue: { backgroundColor: '#7EA6E0' },
  aspectPillRed: { backgroundColor: '#E58A8A' },
  rowMeta: { color: colors.muted, fontSize: 10, lineHeight: 14 },
  duplicateCentersWrap: { marginTop: 12 },
  actionButton: { width: 40, height: 42, flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 2 },
  actionLabel: { color: colors.forest, fontSize: 8, lineHeight: 10, fontWeight: '600', textAlign: 'center' },
  defaultActionLabel: { color: colors.saffron, fontSize: 8, lineHeight: 10, fontWeight: '600', textAlign: 'center' },
  deleteLabel: { color: colors.rose, fontSize: 8, lineHeight: 10, fontWeight: '600', textAlign: 'center' },
  empty: { color: colors.muted, fontSize: 13, textAlign: 'center', padding: 28 },
  accessDenied: { color: colors.muted, fontSize: 14, textAlign: 'center', margin: 30 },
  modalBackdrop: { flex: 1, justifyContent: 'center', padding: 18, backgroundColor: 'rgba(16, 29, 23, 0.52)' },
  modalScrim: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  dialogCard: { backgroundColor: colors.paper, borderRadius: 14, padding: 18, borderWidth: 1, borderColor: colors.line },
  dialogHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12, gap: 10 },
  dialogTitle: { color: colors.ink, fontSize: 19 },
  dialogBody: { color: colors.muted, fontSize: 13, lineHeight: 19, marginTop: 8 },
  dialogClose: { width: 34, height: 34, borderRadius: 17, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  fieldLabel: { color: colors.muted, fontSize: 10, fontWeight: '700', marginBottom: 5 },
  input: { minHeight: 42, paddingHorizontal: 10, borderWidth: 1, borderColor: colors.line, borderRadius: 7, backgroundColor: colors.surface, color: colors.ink, fontSize: 13 },
  dialogError: { color: colors.rose, fontSize: 12, marginTop: 8 },
  dialogActions: { flexDirection: 'row', gap: 10, marginTop: 16 },
  secondaryBtn: { flex: 1, minHeight: 42, borderRadius: 8, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  secondaryLabel: { color: colors.ink, fontSize: 13, fontWeight: '600' },
  primaryBtn: { flex: 1, minHeight: 42, flexDirection: 'row', gap: 6, borderRadius: 8, backgroundColor: colors.forest, alignItems: 'center', justifyContent: 'center' },
  dangerBtn: { flex: 1, minHeight: 42, flexDirection: 'row', gap: 6, borderRadius: 8, backgroundColor: colors.rose, alignItems: 'center', justifyContent: 'center' },
  primaryLabel: { color: colors.white, fontSize: 13, fontWeight: '700' },
  disabled: { opacity: 0.45 },
}));
