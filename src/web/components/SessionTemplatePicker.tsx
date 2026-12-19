import { useMemo, useState } from 'react';
import { Check, ChevronDown, X } from 'lucide-react-native';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useTranslation } from '../i18n';
import type { PresentationTemplate } from '../lib/presentation';
import { colors } from '../lib/theme';

export interface SessionTemplatePickerProps {
  templates: PresentationTemplate[];
  selectedTemplateId: string | null;
  onChange: (templateId: string | null) => void;
  disabled?: boolean;
}

/** Single-select picker for choosing a presentation session's default template. */
export function SessionTemplatePicker({
  templates,
  selectedTemplateId,
  onChange,
  disabled = false,
}: SessionTemplatePickerProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);

  const selectedTemplate = useMemo(
    () => (selectedTemplateId ? templates.find((item) => item.id === selectedTemplateId) ?? null : null),
    [templates, selectedTemplateId],
  );

  const selectedLabel = selectedTemplate ? selectedTemplate.name : t('presentations.useDefaultTemplate');

  function selectTemplate(nextId: string | null) {
    onChange(nextId);
    setOpen(false);
  }

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('presentations.templateDropdownLabel', { name: selectedLabel })}
        accessibilityState={{ expanded: open, disabled }}
        disabled={disabled}
        onPress={() => setOpen(true)}
        style={({ pressed }) => [
          styles.trigger,
          disabled && styles.disabled,
          pressed && !disabled && styles.pressed,
        ]}
      >
        <Text numberOfLines={1} style={styles.triggerText}>
          {selectedLabel}
        </Text>
        <ChevronDown
          color={colors.muted}
          size={16}
          style={{ transform: [{ rotate: open ? '180deg' : '0deg' }] }}
        />
      </Pressable>

      <Modal
        animationType={Platform.OS === 'web' ? 'fade' : 'slide'}
        onRequestClose={() => setOpen(false)}
        transparent
        visible={open}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : Platform.OS === 'android' ? 'height' : undefined}
          style={styles.overlay}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('common.close')}
            onPress={() => setOpen(false)}
            style={StyleSheet.absoluteFill}
          />
          <View style={styles.dialog}>
            <View style={styles.header}>
              <Text accessibilityRole="header" numberOfLines={2} style={styles.title}>
                {t('presentations.chooseTemplateTitle')}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('common.close')}
                hitSlop={8}
                onPress={() => setOpen(false)}
                style={({ pressed }) => [styles.closeButton, pressed && styles.closePressed]}
              >
                <X color={colors.ink} size={18} />
              </Pressable>
            </View>
            <Text style={styles.hint}>{t('presentations.templateHint')}</Text>
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.listContent}>
              <View style={styles.listCard}>
                <Pressable
                  accessibilityRole="radio"
                  accessibilityState={{ selected: selectedTemplateId === null }}
                  onPress={() => selectTemplate(null)}
                  style={({ pressed }) => [
                    styles.row,
                    templates.length === 0 && styles.rowLast,
                    selectedTemplateId === null && styles.rowSelected,
                    pressed && styles.rowPressed,
                  ]}
                >
                  <Text
                    style={[
                      styles.label,
                      selectedTemplateId === null && styles.labelSelected,
                    ]}
                  >
                    {t('presentations.useDefaultTemplate')}
                  </Text>
                  {selectedTemplateId === null ? (
                    <Check color={colors.forest} size={18} strokeWidth={2.4} />
                  ) : null}
                </Pressable>
                {templates.map((template, index) => {
                  const isSelected = selectedTemplateId === template.id;
                  const isLast = index === templates.length - 1;
                  return (
                    <Pressable
                      key={template.id}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: isSelected }}
                      onPress={() => selectTemplate(template.id)}
                      style={({ pressed }) => [
                        styles.row,
                        isLast && styles.rowLast,
                        isSelected && styles.rowSelected,
                        pressed && styles.rowPressed,
                      ]}
                    >
                      <View style={styles.rowCopy}>
                        <Text style={[styles.label, isSelected && styles.labelSelected]}>
                          {template.name}
                        </Text>
                        {template.isDefault ? (
                          <View style={styles.defaultBadge}>
                            <Text style={styles.defaultBadgeText}>{t('presentations.defaultBadge')}</Text>
                          </View>
                        ) : null}
                      </View>
                      {isSelected ? (
                        <Check color={colors.forest} size={18} strokeWidth={2.4} />
                      ) : null}
                    </Pressable>
                  );
                })}
              </View>
            </ScrollView>
            <View style={styles.footer}>
              <Pressable
                accessibilityRole="button"
                onPress={() => setOpen(false)}
                style={({ pressed }) => [styles.doneButton, pressed && styles.pressed]}
              >
                <Text style={styles.doneButtonText}>{t('common.done')}</Text>
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </>
  );
}

const isWeb = Platform.OS === 'web';

const styles = StyleSheet.create({
  trigger: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 46,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 8,
    gap: 8,
  },
  triggerText: {
    color: colors.ink,
    fontSize: 14,
    fontWeight: '600',
    flex: 1,
  },
  disabled: {
    opacity: 0.5,
  },
  pressed: {
    opacity: 0.75,
  },
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(16,29,23,0.48)',
    alignItems: 'center',
    justifyContent: isWeb ? 'center' : 'flex-end',
    padding: isWeb ? 16 : 0,
  },
  dialog: {
    backgroundColor: colors.paper,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    borderBottomLeftRadius: isWeb ? 16 : 0,
    borderBottomRightRadius: isWeb ? 16 : 0,
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: isWeb ? 20 : 26,
    width: '100%',
    maxWidth: 520,
    maxHeight: '85%',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.16,
    shadowRadius: 24,
    elevation: 12,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  title: {
    flex: 1,
    marginRight: 12,
    fontSize: 20,
    fontFamily: Platform.OS === 'android' ? 'serif' : 'Georgia',
    color: colors.ink,
  },
  closeButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closePressed: {
    opacity: 0.7,
  },
  hint: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 18,
    marginBottom: 12,
  },
  listContent: {
    paddingBottom: 4,
  },
  listCard: {
    backgroundColor: colors.surface,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.line,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 50,
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  rowLast: {
    borderBottomWidth: 0,
  },
  rowSelected: {
    backgroundColor: `${colors.forest}12`,
  },
  rowPressed: {
    opacity: 0.8,
  },
  rowCopy: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  label: {
    color: colors.ink,
    fontSize: 14,
    fontWeight: '500',
    flexShrink: 1,
  },
  labelSelected: {
    fontWeight: '600',
  },
  defaultBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: colors.sage,
  },
  defaultBadgeText: {
    color: colors.forest,
    fontSize: 10,
    fontWeight: '700',
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    marginTop: 14,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  doneButton: {
    minHeight: 44,
    minWidth: 96,
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: 12,
    backgroundColor: colors.forest,
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneButtonText: {
    color: colors.white,
    fontWeight: '700',
    fontSize: 14,
  },
});
