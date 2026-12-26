import { TextInput, View } from 'react-native';
import { useTranslation } from '../../i18n';
import type { AccountCenter } from '../../lib/singers';
import type { AspectRatio, NormalizedTemplateDraft } from '../../lib/templateLayout';
import { colors } from '../../lib/theme';
import { TemplateCenterPicker } from '../TemplateCenterPicker';
import { PropertyCheckbox, PropertySelect } from '../TemplatePropertiesControls';
import { ASPECT_RATIO_OPTIONS } from './TemplateEditorControls';
import { CollapsiblePanel } from './CollapsiblePanel';
import { templateEditorStyles as styles } from './templateEditorStyles';
import { Text } from '../AppText';
import { fg } from '@saicommons/drawer';

interface TemplateMetadataCardProps {
  draft: NormalizedTemplateDraft;
  centers: AccountCenter[];
  selectableCenters: AccountCenter[];
  readOnlyCenterIds: number[];
  isAdmin: boolean;
  commitDraft: (updater: (current: NormalizedTemplateDraft) => NormalizedTemplateDraft) => void;
  onAspectRatioChange: (nextRatio: AspectRatio) => void;
}

export function TemplateMetadataCard({
  draft,
  centers,
  selectableCenters,
  readOnlyCenterIds,
  isAdmin,
  commitDraft,
  onAspectRatioChange,
}: TemplateMetadataCardProps) {
  const { t } = useTranslation();
  const hasTemplateInfo = draft.name.trim().length > 0;

  return (
    <CollapsiblePanel
      title={t('templates.templateHeading')}
      defaultCollapsed={hasTemplateInfo}
    >
      <View style={styles.fieldGroup}>
        <Text style={styles.fieldLabel}>{t('templates.nameLabel')}</Text>
        <TextInput
          value={draft.name}
          onChangeText={(value) => commitDraft((current) => ({ ...current, name: value }))}
          placeholder={t('templates.namePlaceholder')}
          placeholderTextColor={fg(colors.muted)}
          style={styles.input}
        />
      </View>

      <View style={styles.fieldGroup}>
        <Text style={styles.fieldLabel}>{t('templates.descriptionLabel')}</Text>
        <TextInput
          value={draft.description}
          onChangeText={(value) => commitDraft((current) => ({ ...current, description: value }))}
          placeholder={t('templates.descriptionPlaceholder')}
          placeholderTextColor={fg(colors.muted)}
          style={styles.input}
        />
      </View>

      <View style={styles.twoColRow}>
        <View style={styles.twoColCell}>
          <Text style={styles.fieldLabel}>{t('templates.aspectRatioLabel')}</Text>
          <PropertySelect
            title={t('templates.aspectRatioLabel')}
            accessibilityLabel={t('templates.aspectRatioLabel')}
            value={draft.aspectRatio}
            options={ASPECT_RATIO_OPTIONS}
            onChange={(nextRatio) => {
              if (nextRatio === '16:9' || nextRatio === '4:3') {
                onAspectRatioChange(nextRatio);
              }
            }}
          />
        </View>

        <View style={styles.defaultCheckboxWrap}>
          <PropertyCheckbox
            label={t('templates.defaultLabel')}
            checked={draft.isDefault}
            onChange={(checked) => commitDraft((current) => ({ ...current, isDefault: checked }))}
          />
        </View>
      </View>

      {centers.length > 0 || draft.centerIds.length > 0 || !isAdmin ? (
        <TemplateCenterPicker
          compact
          centers={centers}
          selectableCenters={selectableCenters}
          selectedCenterIds={draft.centerIds}
          readOnlyCenterIds={readOnlyCenterIds}
          onChange={(centerIds) => commitDraft((current) => ({ ...current, centerIds }))}
          label={t('templates.centersLabel')}
          hint={isAdmin ? t('templates.centersAdminHint') : t('templates.centersEditorHint')}
        />
      ) : null}
    </CollapsiblePanel>
  );
}
