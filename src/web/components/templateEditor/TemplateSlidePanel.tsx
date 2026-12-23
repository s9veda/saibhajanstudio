import { View } from 'react-native';
import { useTranslation } from '../../i18n';
import type { MediaUploadKind } from '../../lib/mediaUpload';
import type { PresentationBackground, PresentationTemplateSlide } from '../../lib/presentation';
import type { NormalizedTemplateDraft } from '../../lib/templateLayout';
import {
  PropertyCheckbox,
  PropertyColorField,
  PropertySelect,
  PropertySlider,
} from '../TemplatePropertiesControls';
import {
  BG_SWATCHES,
  MediaUrlInput,
  type TemplateMediaField,
} from './TemplateEditorControls';
import { CollapsiblePanel } from './CollapsiblePanel';
import { templateEditorStyles as styles } from './templateEditorStyles';
import { Text } from '../AppText';

interface TemplateSlidePanelProps {
  draft: NormalizedTemplateDraft;
  currentSlide: PresentationTemplateSlide;
  uploadingField: TemplateMediaField | null;
  onUploadMedia: (
    field: TemplateMediaField,
    kind: MediaUploadKind,
    onUploaded: (url: string) => void,
  ) => void;
  commitDraft: (updater: (current: NormalizedTemplateDraft) => NormalizedTemplateDraft) => void;
  updateBackground: (patch: Partial<PresentationBackground>) => void;
}

export function TemplateSlidePanel({
  draft,
  currentSlide,
  uploadingField,
  onUploadMedia,
  commitDraft,
  updateBackground,
}: TemplateSlidePanelProps) {
  const { t } = useTranslation();

  const currentBgType = currentSlide.background?.type || 'color';
  const currentBgOpacityPct = Math.round((currentSlide.background?.opacity ?? 1) * 100);
  const hasSlideProperties = Boolean(currentSlide.background?.type);

  const renderMediaUrlInput = (
    field: TemplateMediaField,
    kind: MediaUploadKind,
    value: string,
    placeholder: string,
    onChange: (url: string) => void,
  ) => (
    <MediaUrlInput
      field={field}
      kind={kind}
      value={value}
      placeholder={placeholder}
      onChange={onChange}
      uploadingField={uploadingField}
      onUpload={onUploadMedia}
      accessibilityLabel={t('templates.uploadMediaLabel', { kind })}
      uploadLabel={t('templates.uploadMedia')}
      uploadingLabel={t('templates.uploadingMedia')}
    />
  );

  return (
    <CollapsiblePanel
      title={t('templates.slideHeading')}
      defaultCollapsed={hasSlideProperties}
    >
      <View style={styles.propertiesSectionDivider}>
        <Text style={styles.fieldLabel}>{t('templates.backgroundHeading')}</Text>

        <View style={styles.fieldGroup}>
          <Text style={styles.fieldLabel}>{t('templates.backgroundTypeLabel')}</Text>
          <PropertySelect
            title={t('templates.backgroundTypeLabel')}
            accessibilityLabel={t('templates.backgroundTypeLabel')}
            value={currentBgType}
            options={[
              { label: t('templates.bgColor'), value: 'color' },
              { label: t('templates.bgImage'), value: 'image' },
              { label: t('templates.bgVideo'), value: 'video' },
            ]}
            onChange={(nextType) => {
              if (nextType === 'color' || nextType === 'image' || nextType === 'video') {
                updateBackground({
                  type: nextType,
                  value: nextType === 'color' ? '#152D33' : '',
                });
              }
            }}
          />
        </View>

        {currentBgType === 'color' ? (
          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>{t('templates.colorLabel')}</Text>
            <PropertyColorField
              value={currentSlide.background?.value || '#152D33'}
              onChange={(value) => updateBackground({ type: 'color', value })}
              presets={BG_SWATCHES}
              placeholder="#152D33"
              fallbackHex="#152d33"
              accessibilityLabel={t('templates.colorLabel')}
              selectColorLabel={(color) => t('centers.selectColor', { color })}
            />
          </View>
        ) : (
          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>
              {currentBgType === 'video' ? t('templates.bgVideoUrl') : t('templates.bgImageUrl')}
            </Text>
            {renderMediaUrlInput(
              'bg',
              currentBgType === 'video' ? 'video' : 'image',
              currentSlide.background?.value || '',
              'https://...',
              (value) =>
                updateBackground({
                  type: currentBgType === 'video' ? 'video' : 'image',
                  value,
                }),
            )}
          </View>
        )}

        <PropertySlider
          label={t('templates.opacityLabel')}
          displayValue={`${currentBgOpacityPct}%`}
          value={currentBgOpacityPct}
          min={0}
          max={100}
          step={1}
          onChange={(pct) => updateBackground({ opacity: pct / 100 })}
        />
      </View>

      <View style={styles.fieldGroup}>
        <Text style={styles.fieldLabel}>{t('templates.bgAudioHeading')}</Text>
        {renderMediaUrlInput(
          'bgAudio',
          'audio',
          draft.backgroundAudio?.url || '',
          'https://...audio.mp3',
          (value) =>
            commitDraft((current) => ({
              ...current,
              backgroundAudio: value.trim()
                ? {
                    id: current.backgroundAudio?.id || 'bg-audio',
                    autoPlay: current.backgroundAudio?.autoPlay ?? true,
                    loop: current.backgroundAudio?.loop ?? true,
                    volume: current.backgroundAudio?.volume ?? 0.5,
                    playAcrossAllSlides: true,
                    ...current.backgroundAudio,
                    url: value,
                  }
                : undefined,
            })),
        )}
        {draft.backgroundAudio?.url ? (
          <View style={styles.checkboxList}>
            <PropertyCheckbox
              label={t('templates.autoPlayLabel')}
              checked={draft.backgroundAudio.autoPlay ?? true}
              onChange={(autoPlay) =>
                commitDraft((current) => ({
                  ...current,
                  backgroundAudio: current.backgroundAudio
                    ? { ...current.backgroundAudio, autoPlay }
                    : undefined,
                }))
              }
            />
            <PropertyCheckbox
              label={t('templates.loopLabel')}
              checked={draft.backgroundAudio.loop ?? true}
              onChange={(loop) =>
                commitDraft((current) => ({
                  ...current,
                  backgroundAudio: current.backgroundAudio
                    ? { ...current.backgroundAudio, loop }
                    : undefined,
                }))
              }
            />
            <PropertySlider
              label={t('templates.volumeLabel')}
              displayValue={`${Math.round((draft.backgroundAudio.volume ?? 0.5) * 100)}%`}
              value={Math.round((draft.backgroundAudio.volume ?? 0.5) * 100)}
              min={0}
              max={100}
              step={5}
              onChange={(pct) =>
                commitDraft((current) => ({
                  ...current,
                  backgroundAudio: current.backgroundAudio
                    ? { ...current.backgroundAudio, volume: pct / 100 }
                    : undefined,
                }))
              }
            />
          </View>
        ) : null}
      </View>
    </CollapsiblePanel>
  );
}
