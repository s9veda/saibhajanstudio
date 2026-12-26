import { Upload } from 'lucide-react-native';
import { ActivityIndicator, Pressable, TextInput, View } from 'react-native';
import type { MediaUploadKind } from '../../lib/mediaUpload';
import type { AspectRatio } from '../../lib/templateLayout';
import { colors } from '../../lib/theme';
import { templateEditorStyles as styles } from './templateEditorStyles';
import { Text } from '../AppText';
import { fg } from '@saicommons/drawer';

export const BG_SWATCHES = ['#152D33', '#1A1A2E', '#008080', '#21483B', '#4A2C2A', '#1E293B'];
export const TEXT_SWATCHES = ['#ffffff', '#F7F4EC', '#FB7832', '#E6C08B', '#97A338', '#CCCCCC'];

export const ASPECT_RATIO_OPTIONS: Array<{ label: string; value: AspectRatio }> = [
  { label: '16:9 (1920×1080)', value: '16:9' },
  { label: '4:3 (1600×1200)', value: '4:3' },
];

export type TemplateMediaField = 'bg' | 'image' | 'video' | 'audio' | 'bgAudio';

export function MediaUrlInput({
  field,
  kind,
  value,
  placeholder,
  onChange,
  uploadingField,
  onUpload,
  accessibilityLabel,
  uploadLabel,
  uploadingLabel,
}: {
  field: TemplateMediaField;
  kind: MediaUploadKind;
  value: string;
  placeholder: string;
  onChange: (url: string) => void;
  uploadingField: TemplateMediaField | null;
  onUpload: (field: TemplateMediaField, kind: MediaUploadKind, onChange: (url: string) => void) => void;
  accessibilityLabel: string;
  uploadLabel: string;
  uploadingLabel: string;
}) {
  const isBusy = uploadingField === field;
  const isDisabled = uploadingField !== null;
  return (
    <View style={styles.urlInputRow}>
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor="#9CA3AF"
        autoCapitalize="none"
        style={[styles.input, styles.urlInputFlex]}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        accessibilityState={{ disabled: isDisabled, busy: isBusy }}
        disabled={isDisabled}
        onPress={() => onUpload(field, kind, onChange)}
        style={[styles.uploadUrlButton, isDisabled && styles.disabledButton]}
      >
        {isBusy
          ? <ActivityIndicator size="small" color={fg(colors.white)} />
          : <Upload size={13} color={fg(colors.white)} />}
        <Text style={styles.uploadUrlButtonText}>
          {isBusy ? uploadingLabel : uploadLabel}
        </Text>
      </Pressable>
    </View>
  );
}

export function NumericField({
  label,
  value,
  disabled = false,
  placeholder,
  onChangeNumber,
}: {
  label: string;
  value: number | null;
  disabled?: boolean;
  placeholder?: string;
  onChangeNumber: (nextValue: number) => void;
}) {
  return (
    <View style={styles.fieldGroup}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        value={value === null ? '' : String(Math.round(value))}
        editable={!disabled}
        placeholder={placeholder}
        placeholderTextColor="#9CA3AF"
        keyboardType="numeric"
        onChangeText={(raw) => {
          const parsed = Number.parseInt(raw, 10);
          if (Number.isFinite(parsed)) {
            onChangeNumber(parsed);
          }
        }}
        style={[styles.input, disabled && styles.disabledInput]}
      />
    </View>
  );
}
