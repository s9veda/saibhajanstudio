import { createElement, useState, type CSSProperties, type ChangeEvent } from 'react';
import { Check, ChevronDown, Minus, Plus, X } from 'lucide-react-native';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { Text } from './AppText';

export interface SelectOption {
  label: string;
  value: string;
  fontFamily?: string;
}

export interface SelectOptionGroup {
  label: string;
  options: SelectOption[];
}

interface PropertySelectProps {
  value: string;
  onChange: (value: string) => void;
  options?: SelectOption[];
  groups?: SelectOptionGroup[];
  placeholder?: string;
  disabled?: boolean;
  compact?: boolean;
  title?: string;
  accessibilityLabel?: string;
}

function normalizePickerHex(raw: string, fallback: string): string {
  const trimmed = raw.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) {
    return trimmed.toLowerCase();
  }
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    const [, r, g, b] = trimmed.split('');
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  return fallback;
}

const WEB_SELECT_STYLE: CSSProperties = {
  width: '100%',
  height: 34,
  padding: '6px 8px',
  fontSize: 13,
  border: '1px solid #D1D5DB',
  borderRadius: 6,
  backgroundColor: '#FFFFFF',
  color: '#111827',
  boxSizing: 'border-box',
};

const WEB_COLOR_INPUT_STYLE: CSSProperties = {
  width: 40,
  height: 34,
  padding: 2,
  border: '1px solid #D1D5DB',
  borderRadius: 6,
  backgroundColor: '#FFFFFF',
  cursor: 'pointer',
  flexShrink: 0,
  boxSizing: 'border-box',
};

const WEB_RANGE_STYLE: CSSProperties = {
  width: '100%',
  accentColor: '#2563EB',
  margin: 0,
};

function findOptionLabel(
  value: string,
  options?: SelectOption[],
  groups?: SelectOptionGroup[],
): string | null {
  if (options) {
    const found = options.find((item) => item.value === value);
    if (found) return found.label;
  }
  if (groups) {
    for (const group of groups) {
      const found = group.options.find((item) => item.value === value);
      if (found) return found.label;
    }
  }
  return null;
}

/** Cross-platform select dropdown rendering native `<select>` on web and a modal picker on native. */
export function PropertySelect({
  value,
  onChange,
  options,
  groups,
  placeholder,
  disabled = false,
  compact = false,
  title,
  accessibilityLabel,
}: PropertySelectProps) {
  const [open, setOpen] = useState(false);

  const knownLabel = findOptionLabel(value, options, groups);
  const hasUnknownValue = Boolean(value) && knownLabel === null;

  if (Platform.OS === 'web') {
    const children: ReturnType<typeof createElement>[] = [];
    if (placeholder !== undefined) {
      children.push(
        createElement(
          'option',
          { key: '__placeholder__', value: '', disabled: value !== '' },
          placeholder,
        ),
      );
    }
    if (groups && groups.length > 0) {
      for (const group of groups) {
        children.push(
          createElement(
            'optgroup',
            { key: group.label, label: group.label },
            group.options.map((opt) =>
              createElement(
                'option',
                {
                  key: `${group.label}:${opt.value}:${opt.label}`,
                  value: opt.value,
                  style: opt.fontFamily ? { fontFamily: opt.fontFamily } : undefined,
                },
                opt.label,
              ),
            ),
          ),
        );
      }
    } else if (options) {
      for (const opt of options) {
        children.push(
          createElement(
            'option',
            {
              key: `${opt.value}:${opt.label}`,
              value: opt.value,
              style: opt.fontFamily ? { fontFamily: opt.fontFamily } : undefined,
            },
            opt.label,
          ),
        );
      }
    }
    if (hasUnknownValue) {
      children.push(
        createElement('option', { key: `__custom__:${value}`, value }, value),
      );
    }

    return createElement(
      'select',
      {
        value,
        disabled,
        'aria-label': accessibilityLabel || title,
        onChange: (event: ChangeEvent<HTMLSelectElement>) => onChange(event.target.value),
        style: {
          ...WEB_SELECT_STYLE,
          ...(compact ? { height: 26, padding: '2px 6px', fontSize: 12 } : {}),
          cursor: disabled ? 'not-allowed' : 'pointer',
          opacity: disabled ? 0.5 : 1,
        },
      },
      children,
    );
  }

  const displayLabel = knownLabel ?? (value || placeholder || '');

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel || title}
        disabled={disabled}
        onPress={() => setOpen(true)}
        style={[
          styles.nativeSelectTrigger,
          compact && styles.nativeSelectTriggerCompact,
          disabled && styles.controlDisabled,
        ]}
      >
        <Text
          numberOfLines={1}
          style={[
            styles.nativeSelectText,
            !knownLabel && !value && Boolean(placeholder) && styles.nativeSelectPlaceholder,
          ]}
        >
          {displayLabel}
        </Text>
        <ChevronDown size={15} color="#6B7280" />
      </Pressable>

      <Modal
        visible={open}
        transparent
        animationType="fade"
        onRequestClose={() => setOpen(false)}
      >
        <View style={styles.pickerBackdrop}>
          <Pressable style={styles.pickerBackdropPress} onPress={() => setOpen(false)} />
          <View style={styles.pickerCard}>
            <View style={styles.pickerHeader}>
              <Text style={styles.pickerTitle}>{title || accessibilityLabel || ''}</Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => setOpen(false)}
                style={styles.pickerCloseBtn}
              >
                <X size={18} color="#4B5563" />
              </Pressable>
            </View>
            <ScrollView style={styles.pickerList} contentContainerStyle={styles.pickerListContent}>
              {groups && groups.length > 0
                ? groups.map((group) => (
                    <View key={group.label} style={styles.pickerGroup}>
                      <Text style={styles.pickerGroupLabel}>{group.label}</Text>
                      {group.options.map((opt) => {
                        const selected = opt.value === value;
                        return (
                          <Pressable
                            key={`${group.label}:${opt.value}:${opt.label}`}
                            accessibilityRole="button"
                            onPress={() => {
                              onChange(opt.value);
                              setOpen(false);
                            }}
                            style={[styles.pickerOptionRow, selected && styles.pickerOptionSelected]}
                          >
                            <Text
                              style={[
                                styles.pickerOptionText,
                                selected && styles.pickerOptionTextSelected,
                              ]}
                            >
                              {opt.label}
                            </Text>
                            {selected ? <Check size={15} color="#2563EB" /> : null}
                          </Pressable>
                        );
                      })}
                    </View>
                  ))
                : (options || []).map((opt) => {
                    const selected = opt.value === value;
                    return (
                      <Pressable
                        key={`${opt.value}:${opt.label}`}
                        accessibilityRole="button"
                        onPress={() => {
                          onChange(opt.value);
                          setOpen(false);
                        }}
                        style={[styles.pickerOptionRow, selected && styles.pickerOptionSelected]}
                      >
                        <Text
                          style={[
                            styles.pickerOptionText,
                            selected && styles.pickerOptionTextSelected,
                          ]}
                        >
                          {opt.label}
                        </Text>
                        {selected ? <Check size={15} color="#2563EB" /> : null}
                      </Pressable>
                    );
                  })}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </>
  );
}

interface PropertyColorFieldProps {
  value: string;
  onChange: (value: string) => void;
  presets: string[];
  placeholder?: string;
  fallbackHex?: string;
  accessibilityLabel?: string;
  selectColorLabel?: (color: string) => string;
}

/** Cross-platform color picker paired with a monospace hex input. */
export function PropertyColorField({
  value,
  onChange,
  presets,
  placeholder = '#ffffff',
  fallbackHex = '#ffffff',
  accessibilityLabel,
  selectColorLabel,
}: PropertyColorFieldProps) {
  const [showSwatches, setShowSwatches] = useState(false);
  const pickerHex = normalizePickerHex(value, fallbackHex);

  if (Platform.OS === 'web') {
    return (
      <View style={styles.colorRow}>
        {createElement('input', {
          type: 'color',
          value: pickerHex,
          'aria-label': accessibilityLabel,
          onChange: (event: ChangeEvent<HTMLInputElement>) => onChange(event.target.value),
          style: WEB_COLOR_INPUT_STYLE,
        })}
        <TextInput
          value={value}
          onChangeText={onChange}
          placeholder={placeholder}
          placeholderTextColor="#9CA3AF"
          autoCapitalize="none"
          style={styles.hexInput}
        />
      </View>
    );
  }

  return (
    <View style={styles.colorFieldWrap}>
      <View style={styles.colorRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={accessibilityLabel}
          onPress={() => setShowSwatches((prev) => !prev)}
          style={[styles.nativeColorSwatch, { backgroundColor: pickerHex }]}
        />
        <TextInput
          value={value}
          onChangeText={onChange}
          placeholder={placeholder}
          placeholderTextColor="#9CA3AF"
          autoCapitalize="none"
          style={styles.hexInput}
        />
      </View>
      {showSwatches ? (
        <View style={styles.swatchTray}>
          {presets.map((swatch) => {
            const active = value.toLowerCase() === swatch.toLowerCase();
            return (
              <Pressable
                key={swatch}
                accessibilityRole="button"
                accessibilityLabel={selectColorLabel ? selectColorLabel(swatch) : swatch}
                onPress={() => {
                  onChange(swatch);
                  setShowSwatches(false);
                }}
                style={[styles.presetDot, { backgroundColor: swatch }, active && styles.presetDotActive]}
              />
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

interface PropertySliderProps {
  label: string;
  displayValue: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  disabled?: boolean;
  onChange: (value: number) => void;
}

/** Cross-platform numeric slider with native `<input type="range">` on web and stepper bar on native. */
export function PropertySlider({
  label,
  displayValue,
  value,
  min,
  max,
  step = 1,
  disabled = false,
  onChange,
}: PropertySliderProps) {
  const clamped = Math.min(max, Math.max(min, value));
  const pct = max > min ? ((clamped - min) / (max - min)) * 100 : 0;

  return (
    <View style={styles.sliderWrap}>
      <Text style={styles.sliderLabel}>
        {label}: {displayValue}
      </Text>
      {Platform.OS === 'web' ? (
        createElement('input', {
          type: 'range',
          min,
          max,
          step,
          value: clamped,
          disabled,
          'aria-label': label,
          onChange: (event: ChangeEvent<HTMLInputElement>) => {
            const parsed = Number.parseFloat(event.target.value);
            if (Number.isFinite(parsed)) onChange(parsed);
          },
          style: {
            ...WEB_RANGE_STYLE,
            cursor: disabled ? 'not-allowed' : 'pointer',
            opacity: disabled ? 0.5 : 1,
          },
        })
      ) : (
        <View style={[styles.nativeSliderRow, disabled && styles.controlDisabled]}>
          <Pressable
            accessibilityRole="button"
            disabled={disabled || clamped <= min}
            onPress={() => onChange(Math.max(min, clamped - Math.max(step, 5)))}
            style={styles.sliderStepBtn}
          >
            <Minus size={12} color="#374151" />
          </Pressable>
          <View style={styles.sliderTrack}>
            <View style={[styles.sliderFill, { width: `${pct}%` }]} />
          </View>
          <Pressable
            accessibilityRole="button"
            disabled={disabled || clamped >= max}
            onPress={() => onChange(Math.min(max, clamped + Math.max(step, 5)))}
            style={styles.sliderStepBtn}
          >
            <Plus size={12} color="#374151" />
          </Pressable>
        </View>
      )}
    </View>
  );
}

interface PropertyCheckboxProps {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}

/** Standard square blue checkbox matching `saisongs` properties inspector checkboxes. */
export function PropertyCheckbox({
  label,
  checked,
  onChange,
  disabled = false,
}: PropertyCheckboxProps) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked, disabled }}
      disabled={disabled}
      onPress={() => onChange(!checked)}
      style={[styles.checkboxRow, disabled && styles.controlDisabled]}
    >
      <View style={[styles.checkboxBox, checked && styles.checkboxBoxChecked]}>
        {checked ? <Check size={11} color="#FFFFFF" /> : null}
      </View>
      <Text style={styles.checkboxLabel}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  controlDisabled: {
    opacity: 0.5,
  },
  nativeSelectTrigger: {
    height: 34,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: '#D1D5DB',
    borderRadius: 6,
    backgroundColor: '#FFFFFF',
  },
  nativeSelectTriggerCompact: {
    height: 26,
    paddingHorizontal: 6,
  },
  nativeSelectText: {
    flex: 1,
    color: '#111827',
    fontSize: 13,
  },
  nativeSelectPlaceholder: {
    color: '#6B7280',
  },
  pickerBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(17, 24, 39, 0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  pickerBackdropPress: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  pickerCard: {
    width: '100%',
    maxWidth: 360,
    maxHeight: '75%',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    overflow: 'hidden',
  },
  pickerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
  },
  pickerTitle: {
    color: '#111827',
    fontSize: 15,
    fontWeight: '700',
  },
  pickerCloseBtn: {
    padding: 4,
  },
  pickerList: {
    maxHeight: 360,
  },
  pickerListContent: {
    padding: 8,
    gap: 2,
  },
  pickerGroup: {
    marginBottom: 8,
  },
  pickerGroupLabel: {
    color: '#6B7280',
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  pickerOptionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderRadius: 6,
  },
  pickerOptionSelected: {
    backgroundColor: '#EFF6FF',
  },
  pickerOptionText: {
    color: '#1F2937',
    fontSize: 14,
  },
  pickerOptionTextSelected: {
    color: '#1D4ED8',
    fontWeight: '600',
  },
  colorFieldWrap: {
    gap: 6,
  },
  colorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  nativeColorSwatch: {
    width: 38,
    height: 34,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#D1D5DB',
  },
  hexInput: {
    flex: 1,
    minWidth: 0,
    height: 34,
    borderWidth: 1,
    borderColor: '#D1D5DB',
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
    backgroundColor: '#FFFFFF',
    color: '#111827',
    fontSize: 13,
    fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' }),
  },
  swatchTray: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    padding: 8,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  presetDot: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: '#D1D5DB',
  },
  presetDotActive: {
    borderColor: '#2563EB',
    borderWidth: 2,
  },
  sliderWrap: {
    gap: 4,
  },
  sliderLabel: {
    color: '#4B5563',
    fontSize: 12,
    fontWeight: '500',
  },
  nativeSliderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sliderStepBtn: {
    width: 26,
    height: 26,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#D1D5DB',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sliderTrack: {
    flex: 1,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#E5E7EB',
    overflow: 'hidden',
  },
  sliderFill: {
    height: '100%',
    backgroundColor: '#2563EB',
  },
  checkboxRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 3,
  },
  checkboxBox: {
    width: 16,
    height: 16,
    borderRadius: 4,
    borderWidth: 1.5,
    borderColor: '#D1D5DB',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxBoxChecked: {
    borderColor: '#2563EB',
    backgroundColor: '#2563EB',
  },
  checkboxLabel: {
    color: '#374151',
    fontSize: 13,
  },
});
