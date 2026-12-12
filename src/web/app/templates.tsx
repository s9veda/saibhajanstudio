import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Copy,
  Eye,
  Pencil,
  Plus,
  Star,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react-native';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SearchBar } from '../components/SearchBar';
import { TemplateEditorModal } from '../components/TemplateEditorModal';
import { TemplateSlidePreview } from '../components/TemplateSlidePreview';
import { useAuth } from '../contexts/AuthContext';
import { usePresentationAudio } from '../hooks/usePresentationAudio';
import { useTranslation } from '../i18n';
import { formatCount } from '../lib/count';
import { navigateBackOrReplace } from '../lib/navigation';
import {
  createPresentationTemplate,
  deletePresentationTemplate,
  duplicatePresentationTemplate,
  fetchPresentationTemplates,
  getCachedPresentationTemplatesSync,
  setDefaultPresentationTemplate,
  updatePresentationTemplate,
  type PresentationTemplate,
} from '../lib/presentation';
import {
  createEmptyTemplateDraft,
  draftFromTemplate,
  serializeTemplateLayout,
  type NormalizedTemplateDraft,
} from '../lib/templateLayout';
import { colors } from '../lib/theme';
import { useWebEscape } from '../lib/webKeyboard';

export default function TemplatesScreen() {
  const { user, isLoading: isAuthLoading } = useAuth();
  const { t } = useTranslation();
  const tRef = useRef(t);
  tRef.current = t;

  const canManage = user?.role === 'editor' || user?.role === 'admin';

  const initialTemplates = getCachedPresentationTemplatesSync();
  const [templates, setTemplates] = useState<PresentationTemplate[]>(() => initialTemplates ?? []);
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

  const [duplicatingTemplate, setDuplicatingTemplate] = useState<PresentationTemplate | null>(null);
  const [duplicateName, setDuplicateName] = useState('');
  const [duplicateError, setDuplicateError] = useState<string | null>(null);
  const [isDuplicating, setIsDuplicating] = useState(false);

  const [deletingTarget, setDeletingTarget] = useState<PresentationTemplate | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [settingDefaultId, setSettingDefaultId] = useState<string | null>(null);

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
      const loaded = await fetchPresentationTemplates({ forceRefresh: refresh });
      setTemplates(loaded);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : tRef.current('templates.unableToLoad'));
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (!canManage) return;
    void loadTemplates();
  }, [canManage, loadTemplates]);

  const anyModalOpen = editorVisible || previewState !== null || duplicatingTemplate !== null || deletingTarget !== null;
  useWebEscape(() => navigateBackOrReplace('/'), !anyModalOpen);
  const previewAudio = usePresentationAudio({
    enabled: previewState !== null,
    slides: previewState?.draft.slides || [],
    currentSlideIndex: previewState?.slideIndex ?? 0,
    backgroundAudio: previewState?.draft.backgroundAudio,
  });

  const visibleTemplates = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return templates;
    return templates.filter((item) => (
      `${item.name} ${item.description || ''}`.toLowerCase().includes(needle)
    ));
  }, [templates, query]);

  function openCreate() {
    setEditingTemplateId(null);
    setEditorInitialDraft(createEmptyTemplateDraft('16:9'));
    setEditorVisible(true);
  }

  function openEdit(template: PresentationTemplate) {
    setEditingTemplateId(template.id);
    setEditorInitialDraft(draftFromTemplate(template));
    setEditorVisible(true);
  }

  async function saveTemplateDraft(draft: NormalizedTemplateDraft) {
    const layout = serializeTemplateLayout(draft);
    const actor = user?.email || user?.name || 'system';
    if (editingTemplateId) {
      await updatePresentationTemplate(editingTemplateId, {
        name: draft.name,
        description: draft.description,
        layout,
        isDefault: draft.isDefault,
        updatedBy: actor,
      });
      showStatus(t('templates.updatedMessage', { name: draft.name }));
    } else {
      await createPresentationTemplate({
        name: draft.name,
        description: draft.description,
        layout,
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
    setDuplicateError(null);
  }

  async function confirmDuplicate() {
    if (!duplicatingTemplate) return;
    const nextName = duplicateName.trim();
    if (!nextName) {
      setDuplicateError(t('templates.nameRequired'));
      return;
    }
    setIsDuplicating(true);
    setDuplicateError(null);
    try {
      const actor = user?.email || user?.name || 'system';
      await duplicatePresentationTemplate(duplicatingTemplate.id, nextName, actor);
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
    return <View style={styles.loading}><ActivityIndicator color={colors.forest} /></View>;
  }

  if (!canManage) {
    return (
      <View style={styles.screen}>
        <View style={styles.header}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('common.back')}
            onPress={() => navigateBackOrReplace('/')}
            style={styles.backButton}
          >
            <ArrowLeft color={colors.white} size={20} />
          </Pressable>
          <View style={styles.headerCopy}>
            <Text style={styles.heading}>{t('templates.heading')}</Text>
          </View>
        </View>
        <Text style={styles.accessDenied}>{t('templates.editorsRequired')}</Text>
      </View>
    );
  }

  if (isLoading) {
    return <View style={styles.loading}><ActivityIndicator color={colors.forest} /></View>;
  }

  const previewSlide = previewState
    ? (previewState.draft.slides[previewState.slideIndex] || previewState.draft.slides[0])
    : null;

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('common.back')}
          onPress={() => navigateBackOrReplace('/')}
          style={styles.backButton}
        >
          <ArrowLeft color={colors.white} size={20} />
        </Pressable>
        <View style={styles.headerCopy}>
          <Text style={styles.heading}>{t('templates.heading')}</Text>
          <Text style={styles.intro}>
            {t('templates.intro', { count: formatCount(visibleTemplates.length, templates.length) })}
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('templates.createTitle')}
          onPress={openCreate}
          style={styles.addButton}
        >
          <Plus color={colors.white} size={18} />
        </Pressable>
      </View>

      <SearchBar label={t('templates.searchLabel')} value={query} onChangeText={setQuery} />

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
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        refreshControl={
          <RefreshControl refreshing={isRefreshing} onRefresh={() => void loadTemplates(true)} tintColor={colors.forest} />
        }
        renderItem={({ item }) => {
          const slideCount = item.slides?.length || 1;
          const refSlideNumber = (item.referenceSlideIndex ?? 0) + 1;
          return (
            <View style={styles.row}>
              <View style={styles.rowHeader}>
                <Text numberOfLines={1} style={styles.rowTitle}>{item.name}</Text>
                {item.isDefault ? <Text style={styles.defaultBadge}>{t('presentations.defaultBadge')}</Text> : null}
              </View>
              {item.description ? (
                <Text numberOfLines={2} style={styles.rowDescription}>{item.description}</Text>
              ) : null}
              <Text style={styles.rowMeta}>
                {item.aspectRatio || '16:9'} · {t(slideCount === 1 ? 'presentations.slideCountOne' : 'presentations.slideCountMany', { count: slideCount })} · {t('templates.referenceNumber', { number: refSlideNumber })}
              </Text>
              <View style={styles.rowActions}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('templates.previewNamed', { name: item.name })}
                  onPress={() => setPreviewState({
                    name: item.name,
                    draft: draftFromTemplate(item),
                    slideIndex: 0,
                  })}
                  style={styles.actionPill}
                >
                  <Eye color={colors.forest} size={14} />
                  <Text style={styles.actionLabel}>{t('templates.preview')}</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('songs.editNamed', { name: item.name })}
                  onPress={() => openEdit(item)}
                  style={styles.actionPill}
                >
                  <Pencil color={colors.forest} size={14} />
                  <Text style={styles.actionLabel}>{t('common.edit')}</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('templates.duplicateNamed', { name: item.name })}
                  onPress={() => openDuplicate(item)}
                  style={styles.actionPill}
                >
                  <Copy color={colors.forest} size={14} />
                  <Text style={styles.actionLabel}>{t('templates.duplicate')}</Text>
                </Pressable>
                {!item.isDefault ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('templates.setDefaultNamed', { name: item.name })}
                    disabled={settingDefaultId === item.id}
                    onPress={() => void handleSetDefault(item)}
                    style={styles.actionPill}
                  >
                    {settingDefaultId === item.id
                      ? <ActivityIndicator color={colors.saffron} size="small" />
                      : <Star color={colors.saffron} size={14} />}
                    <Text style={styles.actionLabel}>{t('templates.setDefault')}</Text>
                  </Pressable>
                ) : null}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('songs.deleteNamed', { name: item.name })}
                  disabled={deletingId === item.id}
                  onPress={() => setDeletingTarget(item)}
                  style={styles.deletePill}
                >
                  {deletingId === item.id
                    ? <ActivityIndicator color={colors.rose} size="small" />
                    : <Trash2 color={colors.rose} size={14} />}
                  <Text style={styles.deleteLabel}>{t('common.delete')}</Text>
                </Pressable>
              </View>
            </View>
          );
        }}
        ListEmptyComponent={<Text style={styles.empty}>{error || t('templates.noneFound')}</Text>}
      />

      <TemplateEditorModal
        initialDraft={editorInitialDraft}
        isEditingExisting={editingTemplateId !== null}
        onClose={() => setEditorVisible(false)}
        onPreview={(draft, slideIndex) => setPreviewState({
          name: draft.name || t('templates.untitled'),
          draft,
          slideIndex,
        })}
        onSave={saveTemplateDraft}
        visible={editorVisible}
      />

      <Modal
        animationType="fade"
        onRequestClose={() => setPreviewState(null)}
        transparent
        visible={previewState !== null}
      >
        <View style={styles.modalBackdrop}>
          <Pressable accessibilityRole="button" accessibilityLabel={t('common.close')} onPress={() => setPreviewState(null)} style={styles.modalScrim} />
          {previewState && previewSlide ? (
            <View style={styles.dialogCard}>
              <View style={styles.dialogHeader}>
                <View style={styles.dialogTitleWrap}>
                  <Text numberOfLines={1} style={styles.dialogTitle}>{previewState.name}</Text>
                  <Text style={styles.dialogMeta}>
                    {t('templates.slideCounter', {
                      current: previewState.slideIndex + 1,
                      total: previewState.draft.slides.length,
                    })}
                    {previewState.slideIndex === previewState.draft.referenceSlideIndex
                      ? ` · ${t('templates.referenceShort')}`
                      : ''}
                  </Text>
                </View>
                <View style={styles.dialogHeaderActions}>
                  {previewAudio.hasAudioTracks ? (
                    <>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={t('templates.playAudio')}
                        onPress={previewAudio.playActiveTracks}
                        style={styles.audioPillBtn}
                      >
                        <Volume2 color={colors.forest} size={15} />
                        <Text style={styles.audioPillLabel}>{t('templates.playAudio')}</Text>
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={previewAudio.isMuted ? t('templates.unmuteAudio') : t('templates.muteAudio')}
                        onPress={previewAudio.toggleMute}
                        style={styles.dialogClose}
                      >
                        {previewAudio.isMuted ? (
                          <VolumeX color={colors.rose} size={16} />
                        ) : (
                          <Volume2 color={colors.ink} size={16} />
                        )}
                      </Pressable>
                    </>
                  ) : null}
                  <Pressable accessibilityRole="button" accessibilityLabel={t('common.close')} onPress={() => setPreviewState(null)} style={styles.dialogClose}>
                    <X color={colors.ink} size={18} />
                  </Pressable>
                </View>
              </View>
              <TemplateSlidePreview
                aspectRatio={previewState.draft.aspectRatio}
                hideAudioPlaceholders
                maxHeight={240}
                maxWidth={460}
                showSongOverlay={previewState.slideIndex === previewState.draft.referenceSlideIndex}
                slide={previewSlide}
              />
              {previewState.draft.slides.length > 1 ? (
                <View style={styles.previewControls}>
                  <Pressable
                    accessibilityRole="button"
                    disabled={previewState.slideIndex === 0}
                    onPress={() => setPreviewState((curr) => (curr ? { ...curr, slideIndex: Math.max(0, curr.slideIndex - 1) } : null))}
                    style={[styles.previewNavBtn, previewState.slideIndex === 0 && styles.disabled]}
                  >
                    <ArrowLeft color={colors.ink} size={16} />
                    <Text style={styles.previewNavLabel}>{t('presentations.previous')}</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    disabled={previewState.slideIndex >= previewState.draft.slides.length - 1}
                    onPress={() => setPreviewState((curr) => (
                      curr ? { ...curr, slideIndex: Math.min(curr.draft.slides.length - 1, curr.slideIndex + 1) } : null
                    ))}
                    style={[styles.previewNavBtn, previewState.slideIndex >= previewState.draft.slides.length - 1 && styles.disabled]}
                  >
                    <Text style={styles.previewNavLabel}>{t('presentations.next')}</Text>
                    <ArrowRight color={colors.ink} size={16} />
                  </Pressable>
                </View>
              ) : null}
            </View>
          ) : null}
        </View>
      </Modal>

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
                <X color={colors.ink} size={18} />
              </Pressable>
            </View>
            <Text style={styles.fieldLabel}>{t('templates.newNameLabel')}</Text>
            <TextInput
              autoFocus
              onChangeText={setDuplicateName}
              placeholder={t('templates.namePlaceholder')}
              placeholderTextColor={colors.muted}
              style={styles.input}
              value={duplicateName}
            />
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
                {isDuplicating ? <ActivityIndicator color={colors.white} size="small" /> : null}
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
                {deletingId !== null ? <ActivityIndicator color={colors.white} size="small" /> : null}
                <Text style={styles.primaryLabel}>{t('common.delete')}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.paper },
  header: { backgroundColor: colors.forest, paddingLeft: 12, paddingRight: 16, paddingTop: 2, paddingBottom: 23, flexDirection: 'row', alignItems: 'center' },
  backButton: { width: 38, height: 40, alignItems: 'center', justifyContent: 'center' },
  headerCopy: { flex: 1 },
  addButton: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 19, backgroundColor: '#426756' },
  heading: { color: '#E6C08B', fontSize: 22, lineHeight: 28, fontWeight: '700', textAlign: 'center', marginTop: -8 },
  intro: { color: '#C3D2C8', fontSize: 12, lineHeight: 16, marginTop: 3, textAlign: 'center' },
  statusBanner: { marginHorizontal: 16, marginTop: 8, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8, backgroundColor: colors.sage },
  statusText: { color: colors.forestDeep, fontSize: 12, fontWeight: '600' },
  error: { color: colors.rose, fontSize: 12, lineHeight: 18, marginHorizontal: 18, marginTop: 8 },
  listContent: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 24 },
  separator: { height: 1, backgroundColor: colors.line },
  row: { paddingVertical: 12, gap: 6 },
  rowHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  rowTitle: { color: colors.ink, fontSize: 15, fontWeight: '700', flexShrink: 1 },
  defaultBadge: { color: colors.forestDeep, backgroundColor: colors.sage, borderRadius: 9, paddingHorizontal: 7, paddingVertical: 2, fontSize: 10, fontWeight: '700' },
  rowDescription: { color: colors.muted, fontSize: 12, lineHeight: 17 },
  rowMeta: { color: colors.saffron, fontSize: 11, fontWeight: '600' },
  rowActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  actionPill: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 7, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line },
  actionLabel: { color: colors.forest, fontSize: 11, fontWeight: '600' },
  deletePill: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 7, backgroundColor: colors.surface, borderWidth: 1, borderColor: '#EBC8C3' },
  deleteLabel: { color: colors.rose, fontSize: 11, fontWeight: '600' },
  empty: { color: colors.muted, fontSize: 13, textAlign: 'center', padding: 28 },
  accessDenied: { color: colors.muted, fontSize: 14, textAlign: 'center', margin: 30 },
  modalBackdrop: { flex: 1, justifyContent: 'center', padding: 18, backgroundColor: 'rgba(16, 29, 23, 0.52)' },
  modalScrim: { ...StyleSheet.absoluteFill },
  dialogCard: { backgroundColor: colors.paper, borderRadius: 14, padding: 18, borderWidth: 1, borderColor: colors.line },
  dialogHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12, gap: 10 },
  dialogHeaderActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  audioPillBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 14, backgroundColor: colors.sage, borderWidth: 1, borderColor: colors.forest },
  audioPillLabel: { color: colors.forestDeep, fontSize: 11, fontWeight: '700' },
  dialogTitleWrap: { flex: 1 },
  dialogTitle: { color: colors.ink, fontFamily: 'Georgia', fontSize: 19 },
  dialogMeta: { color: colors.muted, fontSize: 11, marginTop: 2 },
  dialogBody: { color: colors.muted, fontSize: 13, lineHeight: 19, marginTop: 8 },
  dialogClose: { width: 34, height: 34, borderRadius: 17, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  previewControls: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 12, gap: 10 },
  previewNavBtn: { flex: 1, minHeight: 38, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: 8, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line },
  previewNavLabel: { color: colors.ink, fontSize: 12, fontWeight: '600' },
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
});
