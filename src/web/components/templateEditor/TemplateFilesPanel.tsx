import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, View } from 'react-native';
import { Trash2 } from 'lucide-react-native';
import { useTranslation } from '../../i18n';
import type { PresentationAudioOverlay, PresentationTemplateSlide } from '../../lib/presentation';
import {
  buildTemplateFileRows,
  collectSlideMediaRefs,
  deleteTemplateMediaObject,
  fetchTemplateFolderMedia,
  getCachedTemplateFolderMediaSync,
  type SlideMediaElementRef,
  type TemplateFileRow,
  type TemplateMediaObject,
  type TemplateMediaType,
} from '../../lib/templateFiles';
import { colors } from '../../lib/theme';
import { templateEditorStyles as styles } from './templateEditorStyles';
import { Text } from '../AppText';
import { fg } from '@saicommons/drawer';

interface TemplateFilesPanelProps {
  slides: PresentationTemplateSlide[];
  backgroundAudio?: PresentationAudioOverlay;
  templateFolder: string;
  onOpenSlide: (slideIndex: number) => void;
}

interface FilesTableProps {
  rows: TemplateFileRow[];
  emptyText: string;
  onOpenSlide: (slideIndex: number) => void;
  onRequestDelete: (row: TemplateFileRow) => void;
  /** When set, only element names for this 1-based slide number are shown. */
  slideNumber?: number;
  hideSlidesColumn?: boolean;
}

function FilesTable({
  rows,
  emptyText,
  onOpenSlide,
  onRequestDelete,
  slideNumber,
  hideSlidesColumn = false,
}: FilesTableProps) {
  const { t } = useTranslation();

  const typeLabel = (mediaType: TemplateMediaType): string => {
    if (mediaType === 'image') return t('templates.filesTypeImage');
    if (mediaType === 'video') return t('templates.filesTypeVideo');
    if (mediaType === 'audio') return t('templates.filesTypeAudio');
    return t('templates.filesTypeUnknown');
  };

  const elementLabel = (element: SlideMediaElementRef): string => {
    if (element.kind === 'background') return t('templates.backgroundHeading');
    if (element.kind === 'backgroundAudio') return t('templates.bgAudioHeading');
    const index = element.index ?? 1;
    if (element.kind === 'image') return t('templates.imageItemTitle', { index });
    if (element.kind === 'video') return t('templates.videoItemTitle', { index });
    return t('templates.audioItemTitle', { index });
  };

  const elementNames = (row: TemplateFileRow): string => {
    const labels: string[] = [];
    for (const element of row.elements) {
      if (slideNumber !== undefined && element.slide !== slideNumber) continue;
      const label = elementLabel(element);
      if (!labels.includes(label)) labels.push(label);
    }
    return labels.join(', ');
  };

  if (rows.length === 0) {
    return <Text style={styles.filesEmptyText}>{emptyText}</Text>;
  }

  return (
    <ScrollView horizontal showsHorizontalScrollIndicator bounces={false}>
      <View style={[styles.filesTable, hideSlidesColumn && styles.filesTableCompact]}>
        <View style={styles.filesHeaderRow}>
          <Text style={[styles.filesHeaderText, styles.filesElementCell]}>{t('templates.filesElementColumn')}</Text>
          <Text style={[styles.filesHeaderText, styles.filesNameCell]}>{t('templates.filesNameColumn')}</Text>
          <Text style={[styles.filesHeaderText, styles.filesTypeCell]}>{t('templates.filesTypeColumn')}</Text>
          <Text style={[styles.filesHeaderText, styles.filesLocationCell]}>{t('templates.filesLocationColumn')}</Text>
          <Text style={[styles.filesHeaderText, styles.filesStatusCell]}>{t('templates.filesStatusColumn')}</Text>
          <Text style={[styles.filesHeaderText, styles.filesUrlCell]}>{t('templates.filesUrlColumn')}</Text>
          {hideSlidesColumn ? null : (
            <Text style={[styles.filesHeaderText, styles.filesSlidesCell]}>{t('templates.filesSlidesColumn')}</Text>
          )}
          <View style={styles.filesActionCell} />
        </View>
        {rows.map((row) => (
          <View key={row.id} style={styles.filesRow}>
            <View style={styles.filesElementCell}>
              {elementNames(row) ? (
                <Text numberOfLines={2} style={styles.filesNameText}>{elementNames(row)}</Text>
              ) : (
                <Text style={styles.filesDashText}>—</Text>
              )}
            </View>
            <View style={styles.filesNameCell}>
              <Text numberOfLines={2} style={styles.filesNameText}>{row.name}</Text>
            </View>
            <View style={styles.filesTypeCell}>
              <Text style={styles.filesMetaText}>{typeLabel(row.mediaType)}</Text>
            </View>
            <View style={styles.filesLocationCell}>
              <Text style={styles.filesMetaText}>
                {row.internal ? t('templates.filesInternal') : t('templates.filesExternal')}
              </Text>
            </View>
            <View style={styles.filesStatusCell}>
              <View style={[styles.filesStatusPill, row.used ? styles.filesStatusPillUsed : styles.filesStatusPillUnused]}>
                <Text style={[styles.filesStatusText, row.used ? styles.filesStatusTextUsed : styles.filesStatusTextUnused]}>
                  {row.used ? t('templates.filesUsed') : t('templates.filesUnused')}
                </Text>
              </View>
            </View>
            <View style={styles.filesUrlCell}>
              <Text numberOfLines={1} ellipsizeMode="middle" style={styles.filesUrlText}>{row.displayUrl}</Text>
            </View>
            {hideSlidesColumn ? null : (
              <View style={styles.filesSlidesCell}>
                {row.slides.length > 0 ? (
                  row.slides.map((slideNumber) => (
                    <Pressable
                      key={`${row.id}-slide-${slideNumber}`}
                      accessibilityRole="button"
                      accessibilityLabel={t('templates.filesOpenSlide', { number: slideNumber })}
                      onPress={() => onOpenSlide(slideNumber - 1)}
                      style={({ pressed }) => [styles.filesSlideChip, pressed && styles.filesSlideChipPressed]}
                    >
                      <Text style={styles.filesSlideChipText}>{slideNumber}</Text>
                    </Pressable>
                  ))
                ) : (
                  <Text style={styles.filesDashText}>—</Text>
                )}
              </View>
            )}
            <View style={styles.filesActionCell}>
              {row.canDelete ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('templates.filesDeleteFile')}
                  onPress={() => onRequestDelete(row)}
                  style={({ pressed }) => [styles.filesDeleteButton, pressed && styles.filesDeleteButtonPressed]}
                >
                  <Trash2 size={14} color="#B91C1C" />
                </Pressable>
              ) : null}
            </View>
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

export function TemplateFilesPanel({
  slides,
  backgroundAudio,
  templateFolder,
  onOpenSlide,
}: TemplateFilesPanelProps) {
  const { t } = useTranslation();
  const [objects, setObjects] = useState<TemplateMediaObject[]>(() => getCachedTemplateFolderMediaSync(templateFolder) ?? []);
  const [loading, setLoading] = useState(() => getCachedTemplateFolderMediaSync(templateFolder) === null);
  const [error, setError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TemplateFileRow | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [filesView, setFilesView] = useState<'files' | 'slide'>('files');

  useEffect(() => {
    let active = true;
    fetchTemplateFolderMedia(templateFolder)
      .then((listed) => {
        if (!active) return;
        setObjects(listed);
        setError(null);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error && err.message ? err.message : t('templates.filesLoadFailed'));
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [templateFolder, t]);

  const refs = useMemo(
    () => collectSlideMediaRefs(slides, backgroundAudio),
    [slides, backgroundAudio],
  );

  const rows = useMemo(
    () => buildTemplateFileRows(templateFolder, objects, refs),
    [templateFolder, objects, refs],
  );

  const rowsBySlide = useMemo(
    () =>
      slides.map((_, index) => {
        const slideNumber = index + 1;
        return rows.filter((row) => row.slides.includes(slideNumber));
      }),
    [rows, slides],
  );

  const unusedRows = useMemo(() => rows.filter((row) => !row.used), [rows]);

  const handleConfirmDelete = useCallback(async () => {
    const target = deleteTarget;
    if (!target?.key) return;
    setDeleting(true);
    setError(null);
    try {
      await deleteTemplateMediaObject(target.key);
      setObjects((prev) => prev.filter((item) => item.key !== target.key));
      setDeleteTarget(null);
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : t('templates.filesDeleteFailed'));
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  }, [deleteTarget, t]);

  return (
    <View style={styles.card}>
      <Text style={styles.fieldLabel}>{t('templates.filesHeading')}</Text>

      {error ? <Text style={styles.filesErrorText}>{error}</Text> : null}

      <View style={styles.jsonViewToggleRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: filesView === 'files' }}
          onPress={() => setFilesView('files')}
          style={[styles.jsonViewToggleButton, filesView === 'files' && styles.jsonViewToggleButtonActive]}
        >
          <Text style={[styles.jsonViewToggleText, filesView === 'files' && styles.jsonViewToggleTextActive]}>
            {t('templates.filesViewByFile')}
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: filesView === 'slide' }}
          onPress={() => setFilesView('slide')}
          style={[styles.jsonViewToggleButton, filesView === 'slide' && styles.jsonViewToggleButtonActive]}
        >
          <Text style={[styles.jsonViewToggleText, filesView === 'slide' && styles.jsonViewToggleTextActive]}>
            {t('templates.filesViewBySlide')}
          </Text>
        </Pressable>
      </View>

      {loading ? (
        <View style={styles.filesLoadingWrap}>
          <ActivityIndicator size="small" color={fg(colors.forestDeep)} />
          <Text style={styles.filesLoadingText}>{t('templates.filesLoading')}</Text>
        </View>
      ) : filesView === 'slide' ? (
        <View>
          {slides.map((_, index) => {
            const slideNumber = index + 1;
            const slideRows = rowsBySlide[index] || [];
            return (
              <View key={`slide-group-${slideNumber}`} style={styles.filesSlideGroup}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('templates.filesOpenSlide', { number: slideNumber })}
                  onPress={() => onOpenSlide(index)}
                  style={({ pressed }) => [styles.filesSlideGroupButton, pressed && styles.filesSlideGroupButtonPressed]}
                >
                  <Text style={styles.filesSlideGroupTitle}>
                    {t('templates.slideNumber', { number: slideNumber })}
                  </Text>
                </Pressable>
                {slideRows.length > 0 ? (
                  <FilesTable
                    rows={slideRows}
                    emptyText={t('templates.filesSlideEmpty')}
                    onOpenSlide={onOpenSlide}
                    onRequestDelete={setDeleteTarget}
                    slideNumber={slideNumber}
                    hideSlidesColumn
                  />
                ) : (
                  <Text style={styles.filesSlideEmptyText}>{t('templates.filesSlideEmpty')}</Text>
                )}
              </View>
            );
          })}
          {unusedRows.length > 0 ? (
            <View style={styles.filesSlideGroup}>
              <Text style={styles.fieldLabel}>{t('templates.filesUnusedHeading')}</Text>
              <FilesTable
                rows={unusedRows}
                emptyText={t('templates.filesEmpty')}
                onOpenSlide={onOpenSlide}
                onRequestDelete={setDeleteTarget}
              />
            </View>
          ) : null}
        </View>
      ) : (
        <FilesTable
          rows={rows}
          emptyText={t('templates.filesEmpty')}
          onOpenSlide={onOpenSlide}
          onRequestDelete={setDeleteTarget}
        />
      )}

      <Modal
        visible={deleteTarget !== null}
        transparent
        animationType="none"
        onRequestClose={() => {
          if (!deleting) setDeleteTarget(null);
        }}
      >
        <View style={styles.confirmBackdrop}>
          <View style={styles.confirmCard}>
            <Text style={styles.confirmTitle}>{t('templates.filesDeleteTitle')}</Text>
            <Text style={styles.confirmBody}>
              {t('templates.filesDeleteBody', { name: deleteTarget?.name ?? '' })}
            </Text>
            <View style={styles.confirmActions}>
              <Pressable
                accessibilityRole="button"
                disabled={deleting}
                onPress={() => setDeleteTarget(null)}
                style={styles.confirmCancelButton}
              >
                <Text style={styles.confirmCancelText}>{t('common.cancel')}</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={deleting}
                onPress={() => void handleConfirmDelete()}
                style={[styles.confirmDiscardButton, deleting && styles.disabledButton]}
              >
                <Text style={styles.confirmDiscardText}>{t('common.delete')}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}
