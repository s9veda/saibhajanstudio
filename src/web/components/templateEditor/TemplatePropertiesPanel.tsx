import { X } from 'lucide-react-native';
import { Pressable, TextInput, View } from 'react-native';
import { useTranslation } from '../../i18n';
import type { MediaUploadKind } from '../../lib/mediaUpload';
import type {
  PresentationAudioOverlay,
  PresentationImageOverlay,
  PresentationTemplateSlide,
  PresentationTextOverlay,
  PresentationVideoOverlay,
} from '../../lib/presentation';
import {
  applySameDimension,
  isElementLocked,
  resolveSongStyleForKey,
  updateElementBounds,
  type CanvasElementRef,
  type SongStyleKey,
} from '../../lib/templateEditorOps';
import type { NormalizedTemplateDraft } from '../../lib/templateLayout';
import { colors } from '../../lib/theme';
import {
  PropertyCheckbox,
  PropertySelect,
  PropertySlider,
} from '../TemplatePropertiesControls';
import {
  MediaUrlInput,
  NumericField,
  type TemplateMediaField,
} from './TemplateEditorControls';
import { CollapsiblePanel } from './CollapsiblePanel';
import { templateEditorStyles as styles } from './templateEditorStyles';
import { Text } from '../AppText';
import { fg } from '@saicommons/drawer';

type ElementBox = {
  x: number;
  y: number;
  width: number;
  height: number;
  zIndex: number;
};

interface TemplatePropertiesPanelProps {
  draft: NormalizedTemplateDraft;
  currentSlide: PresentationTemplateSlide;
  currentSlideIndex: number;
  isReferenceSlide: boolean;
  validatedSelections: CanvasElementRef[];
  primarySelection: CanvasElementRef | null;
  selectedBox: ElementBox | null;
  uploadingField: TemplateMediaField | null;
  onUploadMedia: (
    field: TemplateMediaField,
    kind: MediaUploadKind,
    onUploaded: (url: string) => void,
  ) => void;
  updateSlideAt: (
    slideIndex: number,
    updater: (slide: PresentationTemplateSlide) => PresentationTemplateSlide,
  ) => void;
  updateTextOverlay: (id: string, patch: Partial<PresentationTextOverlay>) => void;
  updateImageOverlay: (id: string, patch: Partial<PresentationImageOverlay>) => void;
  updateVideoOverlay: (id: string, patch: Partial<PresentationVideoOverlay>) => void;
  updateAudioOverlay: (id: string, patch: Partial<PresentationAudioOverlay>) => void;
  onClearSelection: () => void;
  onSelectElements: (refs: CanvasElementRef[]) => void;
}

export function TemplatePropertiesPanel({
  draft,
  currentSlide,
  currentSlideIndex,
  isReferenceSlide,
  validatedSelections,
  primarySelection,
  selectedBox,
  uploadingField,
  onUploadMedia,
  updateSlideAt,
  updateTextOverlay,
  updateImageOverlay,
  updateVideoOverlay,
  updateAudioOverlay,
  onClearSelection,
  onSelectElements,
}: TemplatePropertiesPanelProps) {
  const { t } = useTranslation();

  const songStyleTabs: Array<{ key: SongStyleKey; label: string }> = [
    { key: 'songTitleStyle', label: t('templates.styleTitle') },
    { key: 'songLyricsStyle', label: t('templates.styleLyrics') },
    { key: 'songTranslationStyle', label: t('templates.styleMeaning') },
    { key: 'bottomLeftTextStyle', label: t('templates.styleBottomLeft') },
    { key: 'bottomRightTextStyle', label: t('templates.styleBottomRight') },
  ];

  const isMultiSelect = validatedSelections.length > 1;
  const isPrimaryLocked = Boolean(primarySelection && isElementLocked(currentSlide, primarySelection));

  const selectedTextOverlay = primarySelection?.kind === 'text'
    ? currentSlide.text?.find((item) => item.id === primarySelection.id)
    : undefined;
  const selectedImageOverlay = primarySelection?.kind === 'image'
    ? currentSlide.images?.find((item) => item.id === primarySelection.id)
    : undefined;
  const selectedVideoOverlay = primarySelection?.kind === 'video'
    ? currentSlide.videos?.find((item) => item.id === primarySelection.id)
    : undefined;
  const selectedAudioOverlay = primarySelection?.kind === 'audio'
    ? currentSlide.audios?.find((item) => item.id === primarySelection.id)
    : undefined;
  const selectedSongStyle = primarySelection?.kind === 'songStyle'
    ? resolveSongStyleForKey(currentSlide, primarySelection.key, draft.aspectRatio)
    : undefined;

  const selectionTitle = isMultiSelect
    ? t('templates.selectedCount', { count: validatedSelections.length })
    : primarySelection?.kind === 'songStyle'
      ? songStyleTabs.find((item) => item.key === primarySelection.key)?.label || ''
      : primarySelection?.kind === 'text'
        ? t('templates.textItemTitle', {
            index: (currentSlide.text?.findIndex((i) => i.id === primarySelection.id) ?? 0) + 1,
          })
        : primarySelection?.kind === 'image'
          ? t('templates.imageItemTitle', {
              index: (currentSlide.images?.findIndex((i) => i.id === primarySelection.id) ?? 0) + 1,
            })
          : primarySelection?.kind === 'video'
            ? t('templates.videoItemTitle', {
                index: (currentSlide.videos?.findIndex((i) => i.id === primarySelection.id) ?? 0) + 1,
              })
            : primarySelection?.kind === 'audio'
              ? t('templates.audioItemTitle', {
                  index: (currentSlide.audios?.findIndex((i) => i.id === primarySelection.id) ?? 0) + 1,
                })
              : '';

  const isSongStyleSelection =
    !isMultiSelect && primarySelection?.kind === 'songStyle' && Boolean(selectedSongStyle);
  const primaryOverlayRotation = isMultiSelect
    ? null
    : (selectedTextOverlay?.rotation
        ?? selectedImageOverlay?.rotation
        ?? selectedVideoOverlay?.rotation
        ?? selectedAudioOverlay?.rotation
        ?? 0);
  const primaryOverlayOpacityPct = isMultiSelect
    ? 50
    : Math.round(
        (selectedTextOverlay?.opacity
          ?? selectedImageOverlay?.opacity
          ?? selectedVideoOverlay?.opacity
          ?? selectedAudioOverlay?.opacity
          ?? 1) * 100,
      );

  function updatePrimaryOverlayVisual(patch: { rotation?: number; opacity?: number }) {
    if (isMultiSelect || !primarySelection || primarySelection.kind === 'songStyle') return;
    if (primarySelection.kind === 'text') {
      updateTextOverlay(primarySelection.id, patch);
    } else if (primarySelection.kind === 'image') {
      updateImageOverlay(primarySelection.id, patch);
    } else if (primarySelection.kind === 'video') {
      updateVideoOverlay(primarySelection.id, patch);
    } else if (primarySelection.kind === 'audio') {
      updateAudioOverlay(primarySelection.id, patch);
    }
  }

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
    <CollapsiblePanel title={t('templates.elementHeading')}>
      {primarySelection && selectedBox ? (
        <View style={styles.propertiesSectionBody}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>{selectionTitle}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('common.close')}
              onPress={onClearSelection}
              style={styles.chipButton}
            >
              <X size={13} color={fg(colors.forestDeep)} />
            </Pressable>
          </View>

          {!isSongStyleSelection ? (
            <>
              {!isMultiSelect && primarySelection.kind === 'image' && selectedImageOverlay ? (
                <>
                  <View style={styles.fieldGroup}>
                    <Text style={styles.fieldLabel}>{t('templates.bgImageUrl')}</Text>
                    {renderMediaUrlInput(
                      'image',
                      'image',
                      selectedImageOverlay.url,
                      'https://...',
                      (value) => updateImageOverlay(selectedImageOverlay.id, { url: value }),
                    )}
                  </View>
                  <View style={styles.sectionHr} />
                </>
              ) : null}

              {!isMultiSelect && primarySelection.kind === 'video' && selectedVideoOverlay ? (
                <>
                  <View style={styles.fieldGroup}>
                    <Text style={styles.fieldLabel}>{t('templates.videoUrlLabel')}</Text>
                    {renderMediaUrlInput(
                      'video',
                      'video',
                      selectedVideoOverlay.url,
                      'https://...',
                      (value) => updateVideoOverlay(selectedVideoOverlay.id, { url: value }),
                    )}
                  </View>
                  <View style={styles.checkboxList}>
                    <PropertyCheckbox
                      label={t('templates.autoPlayLabel')}
                      checked={selectedVideoOverlay.autoPlay ?? true}
                      onChange={(autoPlay) => updateVideoOverlay(selectedVideoOverlay.id, { autoPlay })}
                    />
                    <PropertyCheckbox
                      label={t('templates.loopLabel')}
                      checked={selectedVideoOverlay.loop ?? false}
                      onChange={(loop) => updateVideoOverlay(selectedVideoOverlay.id, { loop })}
                    />
                    <PropertyCheckbox
                      label={t('templates.mutedLabel')}
                      checked={selectedVideoOverlay.muted ?? false}
                      onChange={(muted) => updateVideoOverlay(selectedVideoOverlay.id, { muted })}
                    />
                    <PropertyCheckbox
                      label={t('templates.hideVideoLabel')}
                      checked={selectedVideoOverlay.hideVideo ?? false}
                      onChange={(hideVideo) => updateVideoOverlay(selectedVideoOverlay.id, { hideVideo })}
                    />
                    <PropertyCheckbox
                      label={t('templates.hideAudioLabel')}
                      checked={selectedVideoOverlay.hideAudio ?? false}
                      onChange={(hideAudio) => updateVideoOverlay(selectedVideoOverlay.id, { hideAudio })}
                    />
                  </View>
                  <View style={styles.sectionHr} />
                </>
              ) : null}

              {!isMultiSelect && primarySelection.kind === 'audio' && selectedAudioOverlay ? (
                <>
                  <View style={styles.fieldGroup}>
                    <Text style={styles.fieldLabel}>{t('templates.audioUrlLabel')}</Text>
                    {renderMediaUrlInput(
                      'audio',
                      'audio',
                      selectedAudioOverlay.url,
                      'https://...audio.mp3',
                      (value) => updateAudioOverlay(selectedAudioOverlay.id, { url: value }),
                    )}
                  </View>
                  <View style={styles.checkboxList}>
                    <PropertyCheckbox
                      label={t('templates.autoPlayLabel')}
                      checked={selectedAudioOverlay.autoPlay ?? true}
                      onChange={(autoPlay) => updateAudioOverlay(selectedAudioOverlay.id, { autoPlay })}
                    />
                    <PropertyCheckbox
                      label={t('templates.loopLabel')}
                      checked={selectedAudioOverlay.loop ?? false}
                      onChange={(loop) => updateAudioOverlay(selectedAudioOverlay.id, { loop })}
                    />
                    <PropertyCheckbox
                      label={t('templates.hideAudioLabel')}
                      checked={selectedAudioOverlay.visualHidden ?? false}
                      onChange={(visualHidden) =>
                        updateAudioOverlay(selectedAudioOverlay.id, { visualHidden })
                      }
                    />
                    <PropertyCheckbox
                      label={t('templates.playAcrossSlidesLabel')}
                      checked={selectedAudioOverlay.playAcrossAllSlides ?? false}
                      onChange={(playAcrossAllSlides) =>
                        updateAudioOverlay(selectedAudioOverlay.id, { playAcrossAllSlides })
                      }
                    />
                  </View>
                  <PropertySlider
                    label={t('templates.volumeLabel')}
                    displayValue={`${Math.round((selectedAudioOverlay.volume ?? 1) * 100)}%`}
                    value={Math.round((selectedAudioOverlay.volume ?? 1) * 100)}
                    min={0}
                    max={100}
                    step={5}
                    onChange={(pct) => updateAudioOverlay(selectedAudioOverlay.id, { volume: pct / 100 })}
                  />
                  {!selectedAudioOverlay.playAcrossAllSlides ? (
                    <View style={styles.twoColRow}>
                      <View style={styles.twoColCell}>
                        <NumericField
                          label={t('templates.startSlideLabel')}
                          value={selectedAudioOverlay.startSlide ?? currentSlideIndex + 1}
                          onChangeNumber={(parsed) =>
                            updateAudioOverlay(selectedAudioOverlay.id, {
                              startSlide: Math.max(1, Math.min(draft.slides.length, parsed)),
                            })
                          }
                        />
                      </View>
                      <View style={styles.twoColCell}>
                        <NumericField
                          label={t('templates.endSlideLabel')}
                          value={selectedAudioOverlay.endSlide ?? currentSlideIndex + 1}
                          onChangeNumber={(parsed) =>
                            updateAudioOverlay(selectedAudioOverlay.id, {
                              endSlide: Math.max(1, Math.min(draft.slides.length, parsed)),
                            })
                          }
                        />
                      </View>
                    </View>
                  ) : null}
                  <View style={styles.sectionHr} />
                </>
              ) : null}

              {!isMultiSelect && primarySelection.kind === 'text' && selectedTextOverlay ? (
                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>{t('templates.contentLabel')}</Text>
                  <TextInput
                    value={selectedTextOverlay.content || ''}
                    onChangeText={(content) =>
                      updateTextOverlay(selectedTextOverlay.id, { content })
                    }
                    placeholder={t('templates.textContentPlaceholder')}
                    placeholderTextColor="#9CA3AF"
                    multiline
                    textAlignVertical="top"
                    style={[styles.input, styles.textContentInput]}
                  />
                </View>
              ) : null}

              {!isMultiSelect ? (
                <NumericField
                  label={t('templates.zIndexLabel')}
                  value={selectedBox.zIndex}
                  onChangeNumber={(zIndex) =>
                    updateSlideAt(currentSlideIndex, (slide) =>
                      updateElementBounds(slide, primarySelection, { zIndex }, draft.aspectRatio),
                    )
                  }
                />
              ) : null}

              <PropertySlider
                label={t('templates.opacityLabel')}
                displayValue={isMultiSelect ? t('templates.mixedValue') : `${primaryOverlayOpacityPct}%`}
                value={primaryOverlayOpacityPct}
                min={0}
                max={100}
                step={1}
                disabled={isMultiSelect}
                onChange={(pct) => updatePrimaryOverlayVisual({ opacity: pct / 100 })}
              />

              <View style={styles.sectionHr} />

              <View style={styles.twoColRow}>
                <View style={styles.twoColCell}>
                  <NumericField
                    label={t('templates.xPositionLabel')}
                    value={isMultiSelect ? null : selectedBox.x}
                    disabled={isMultiSelect || isPrimaryLocked}
                    placeholder={isMultiSelect ? t('templates.mixedValue') : undefined}
                    onChangeNumber={(nextX) =>
                      updateSlideAt(currentSlideIndex, (slide) =>
                        updateElementBounds(slide, primarySelection, { x: nextX }, draft.aspectRatio),
                      )
                    }
                  />
                </View>
                <View style={styles.twoColCell}>
                  <NumericField
                    label={t('templates.yPositionLabel')}
                    value={isMultiSelect ? null : selectedBox.y}
                    disabled={isMultiSelect || isPrimaryLocked}
                    placeholder={isMultiSelect ? t('templates.mixedValue') : undefined}
                    onChangeNumber={(nextY) =>
                      updateSlideAt(currentSlideIndex, (slide) =>
                        updateElementBounds(slide, primarySelection, { y: nextY }, draft.aspectRatio),
                      )
                    }
                  />
                </View>
              </View>

              <NumericField
                label={t('templates.rotationLabel')}
                value={primaryOverlayRotation}
                disabled={isMultiSelect || isPrimaryLocked}
                placeholder={isMultiSelect ? t('templates.mixedValue') : undefined}
                onChangeNumber={(rotation) => updatePrimaryOverlayVisual({ rotation })}
              />

              <View style={styles.twoColRow}>
                <View style={styles.twoColCell}>
                  <NumericField
                    label={t('templates.widthLabel')}
                    value={isMultiSelect ? null : selectedBox.width}
                    disabled={isMultiSelect || isPrimaryLocked}
                    placeholder={isMultiSelect ? t('templates.mixedValue') : undefined}
                    onChangeNumber={(nextWidth) =>
                      updateSlideAt(currentSlideIndex, (slide) =>
                        updateElementBounds(
                          slide,
                          primarySelection,
                          { width: nextWidth },
                          draft.aspectRatio,
                        ),
                      )
                    }
                  />
                </View>
                <View style={styles.twoColCell}>
                  <NumericField
                    label={t('templates.heightLabel')}
                    value={isMultiSelect ? null : selectedBox.height}
                    disabled={isMultiSelect || isPrimaryLocked}
                    placeholder={isMultiSelect ? t('templates.mixedValue') : undefined}
                    onChangeNumber={(nextHeight) =>
                      updateSlideAt(currentSlideIndex, (slide) =>
                        updateElementBounds(
                          slide,
                          primarySelection,
                          { height: nextHeight },
                          draft.aspectRatio,
                        ),
                      )
                    }
                  />
                </View>
              </View>
            </>
          ) : selectedSongStyle && primarySelection.kind === 'songStyle' ? (
            <>
              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>{t('templates.songStylesHeading')}</Text>
                <PropertySelect
                  title={t('templates.songStylesHeading')}
                  accessibilityLabel={t('templates.songStylesHeading')}
                  value={primarySelection.key}
                  options={songStyleTabs.map((item) => ({ label: item.label, value: item.key }))}
                  onChange={(nextKey) =>
                    onSelectElements([{ kind: 'songStyle', key: nextKey as SongStyleKey }])
                  }
                />
              </View>

              <NumericField
                label={t('templates.zIndexLabel')}
                value={selectedBox.zIndex}
                onChangeNumber={(zIndex) =>
                  updateSlideAt(currentSlideIndex, (slide) =>
                    updateElementBounds(slide, primarySelection, { zIndex }, draft.aspectRatio),
                  )
                }
              />

              <View style={styles.sectionHr} />

              <View style={styles.twoColRow}>
                <View style={styles.twoColCell}>
                  <NumericField
                    label={t('templates.xPositionLabel')}
                    value={selectedBox.x}
                    disabled={isPrimaryLocked}
                    onChangeNumber={(nextX) =>
                      updateSlideAt(currentSlideIndex, (slide) =>
                        updateElementBounds(slide, primarySelection, { x: nextX }, draft.aspectRatio),
                      )
                    }
                  />
                </View>
                <View style={styles.twoColCell}>
                  <NumericField
                    label={t('templates.yPositionLabel')}
                    value={selectedBox.y}
                    disabled={isPrimaryLocked}
                    onChangeNumber={(nextY) =>
                      updateSlideAt(currentSlideIndex, (slide) =>
                        updateElementBounds(slide, primarySelection, { y: nextY }, draft.aspectRatio),
                      )
                    }
                  />
                </View>
              </View>

              <View style={styles.twoColRow}>
                <View style={styles.twoColCell}>
                  <NumericField
                    label={t('templates.widthLabel')}
                    value={selectedBox.width}
                    disabled={isPrimaryLocked}
                    onChangeNumber={(nextWidth) =>
                      updateSlideAt(currentSlideIndex, (slide) =>
                        updateElementBounds(
                          slide,
                          primarySelection,
                          { width: nextWidth },
                          draft.aspectRatio,
                        ),
                      )
                    }
                  />
                </View>
                <View style={styles.twoColCell}>
                  <NumericField
                    label={t('templates.heightLabel')}
                    value={selectedBox.height}
                    disabled={isPrimaryLocked}
                    onChangeNumber={(nextHeight) =>
                      updateSlideAt(currentSlideIndex, (slide) =>
                        updateElementBounds(
                          slide,
                          primarySelection,
                          { height: nextHeight },
                          draft.aspectRatio,
                        ),
                      )
                    }
                  />
                </View>
              </View>
            </>
          ) : null}

          {isMultiSelect ? (
            <>
              <View style={styles.sectionHr} />
              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>{t('templates.groupSizeLabel')}</Text>
                <PropertySelect
                  title={t('templates.groupSizeLabel')}
                  accessibilityLabel={t('templates.groupSizeLabel')}
                  value=""
                  placeholder={t('templates.selectOptionPlaceholder')}
                  options={[
                    { label: t('templates.sameWidth'), value: 'width' },
                    { label: t('templates.sameHeight'), value: 'height' },
                  ]}
                  onChange={(dim) => {
                    if (dim !== 'width' && dim !== 'height') return;
                    updateSlideAt(currentSlideIndex, (slide) =>
                      applySameDimension(slide, validatedSelections, dim, draft.aspectRatio),
                    );
                  }}
                />
              </View>
            </>
          ) : null}
        </View>
      ) : (
        <View style={styles.propertiesSectionBody}>
          <View style={styles.emptySelectionBox}>
            <Text style={styles.emptySelectionText}>{t('templates.selectElementPrompt')}</Text>
            <Text style={styles.emptySelectionSubText}>{t('templates.selectElementSubPrompt')}</Text>
          </View>
          {isReferenceSlide ? (
            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>{t('templates.songStylesHeading')}</Text>
              <PropertySelect
                title={t('templates.songStylesHeading')}
                accessibilityLabel={t('templates.songStylesHeading')}
                value=""
                placeholder={t('templates.selectOptionPlaceholder')}
                options={songStyleTabs.map((item) => ({ label: item.label, value: item.key }))}
                onChange={(nextKey) => {
                  if (!nextKey) return;
                  onSelectElements([{ kind: 'songStyle', key: nextKey as SongStyleKey }]);
                }}
              />
            </View>
          ) : null}
        </View>
      )}
    </CollapsiblePanel>
  );
}
