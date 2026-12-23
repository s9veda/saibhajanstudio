import { useMemo, useState } from 'react';
import { MultiSelectDropdown, type MultiSelectOption } from '@saicommons/drawer';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { BottomSheetModal } from './BottomSheetModal';
import { useTranslation } from '../i18n';
import type { Singer, SingerUser, AccountCenter, SingerInput } from '../lib/singers';
import { colors } from '../lib/theme';
import { CenterBadge } from './CenterBadge';
import { Text } from './AppText';

interface SingerEditorModalProps {
  singer: Singer | null;
  user: SingerUser;
  centers: AccountCenter[];
  onClose: () => void;
  onSubmit: (input: SingerInput) => Promise<void>;
}

const GENDERS = ['Male', 'Female', 'Boy', 'Girl', 'Other'] as const;

export function SingerEditorModal({ singer, user, centers, onClose, onSubmit }: SingerEditorModalProps) {
  const { t } = useTranslation();
  const isAdmin = user.role === 'admin';
  const allowedCenterIds = centers.map((center) => center.id);
  const fixedCenterIds = !isAdmin
    ? (singer?.centerIds || []).filter((centerId) => !allowedCenterIds.includes(centerId))
    : [];
  const [name, setName] = useState(singer?.name || '');
  const [gender, setGender] = useState(singer?.gender || '');
  const [email, setEmail] = useState(singer?.email || '');
  const [selectedCenterIds, setSelectedCenterIds] = useState<number[]>(
    (singer?.centerIds || []).filter((centerId) => isAdmin || allowedCenterIds.includes(centerId)),
  );
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const centerOptions = useMemo<MultiSelectOption<number>[]>(
    () =>
      centers.map((center) => ({
        id: center.id,
        label: center.name,
        color: center.badgeTextColor || colors.forest,
      })),
    [centers],
  );
  const selectedCenterSet = useMemo(() => new Set(selectedCenterIds), [selectedCenterIds]);

  async function submit() {
    const trimmedName = name.trim();
    const centerIds = [...new Set([...fixedCenterIds, ...selectedCenterIds])];
    if (!trimmedName) {
      setError(t('singers.nameRequired'));
      return;
    }
    if (!gender) {
      setError(t('singers.genderRequired'));
      return;
    }
    if (centerIds.length === 0) {
      setError(t('singers.centerRequired'));
      return;
    }
    setError(null);
    setIsSaving(true);
    try {
      await onSubmit({ name: trimmedName, gender, email: email.trim() || undefined, centerIds });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('singers.unableToSave'));
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <BottomSheetModal
      visible
      title={singer ? t('singers.editSinger') : t('singers.addSinger')}
      onClose={onClose}
      closeLabel={t('common.close')}
      backdropLabel={t('singers.closeForm')}
    >
          <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            <Text style={styles.fieldLabel}>{t('singers.nameLabel')}</Text>
            <TextInput accessibilityLabel={t('singers.singerNamePlaceholder')} onChangeText={setName} placeholder={t('singers.singerNamePlaceholder')} placeholderTextColor={colors.muted} style={styles.input} value={name} />
            <Text style={styles.fieldLabel}>{t('singers.genderLabel')}</Text>
            <View style={styles.genderOptions}>
              {GENDERS.map((option) => {
                const selected = gender === option;
                return (
                  <Pressable key={option} accessibilityRole="radio" accessibilityState={{ selected }} onPress={() => setGender(option)} style={[styles.genderOption, selected && styles.genderOptionSelected]}>
                    <Text style={[styles.genderLabel, selected && styles.genderLabelSelected]}>{t(`gender.${option}`)}</Text>
                  </Pressable>
                );
              })}
            </View>
            <Text style={styles.fieldLabel}>{t('singers.emailOptionalLabel')}</Text>
            <TextInput accessibilityLabel={t('singers.singerEmailLabel')} autoCapitalize="none" keyboardType="email-address" onChangeText={setEmail} placeholder="name@example.com" placeholderTextColor={colors.muted} style={styles.input} value={email} />
            <Text style={styles.fieldLabel}>{t('singers.centersLabel')}</Text>
            {fixedCenterIds.length ? (
              <View style={styles.fixedCenters}>
                <Text style={styles.fixedCenterLabel}>{t('singers.preservedCenters')}</Text>
                <View style={styles.fixedCenterList}>
                  {fixedCenterIds.map((centerId) => {
                    const matched = centers.find((center) => center.id === centerId);
                    return (
                      <CenterBadge
                        key={centerId}
                        name={matched?.name || t('singers.centerFallback', { id: centerId })}
                        color={matched?.badgeTextColor}
                      />
                    );
                  })}
                </View>
              </View>
            ) : null}
            <MultiSelectDropdown<number>
              options={centerOptions}
              selected={selectedCenterSet}
              onChange={(next) => setSelectedCenterIds(Array.from(next))}
              disabled={isSaving}
              title={t('presentations.centersLabel')}
              hint={t('singers.centerRequired')}
              placeholder={t('singers.centerRequired')}
              multipleText={t('presentations.centersSelected', { count: '{count}' })}
              emptyText={t('singers.noCentersAvailable')}
              accessibilityLabel={t('presentations.centersDropdownLabel', { count: selectedCenterIds.length })}
            />
            {error ? <Text accessibilityRole="alert" style={styles.errorText}>{error}</Text> : null}
            <Pressable accessibilityRole="button" disabled={isSaving} onPress={() => void submit()} style={[styles.saveButton, isSaving && styles.disabledButton]}>
              {isSaving ? <ActivityIndicator color={colors.white} size="small" /> : null}
              <Text style={styles.saveLabel}>{isSaving ? t('common.saving') : singer ? t('common.saveChanges') : t('singers.addSinger')}</Text>
            </Pressable>
          </ScrollView>
    </BottomSheetModal>
  );
}

const styles = StyleSheet.create({
  fieldLabel: { color: colors.muted, fontSize: 10, fontWeight: '700', letterSpacing: 1, marginTop: 12, marginBottom: 6 },
  input: { minHeight: 46, paddingHorizontal: 12, borderWidth: 1, borderColor: colors.line, borderRadius: 7, backgroundColor: colors.surface, color: colors.ink, fontSize: 14 },
  genderOptions: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  genderOption: { minHeight: 34, justifyContent: 'center', paddingHorizontal: 10, borderWidth: 1, borderColor: colors.line, borderRadius: 7, backgroundColor: colors.surface },
  genderOptionSelected: { borderColor: colors.forest, backgroundColor: colors.sage },
  genderLabel: { color: colors.muted, fontSize: 11, fontWeight: '600' },
  genderLabelSelected: { color: colors.forest, fontWeight: '700' },
  fixedCenters: { padding: 10, marginBottom: 6, borderRadius: 7, backgroundColor: '#EDEAE2' },
  fixedCenterLabel: { color: colors.muted, fontSize: 10, marginBottom: 4 },
  fixedCenterList: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  errorText: { color: colors.rose, fontSize: 12, lineHeight: 18, marginTop: 10 },
  saveButton: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 18, borderRadius: 8, backgroundColor: colors.forest },
  disabledButton: { opacity: 0.55 },
  saveLabel: { color: colors.white, fontSize: 14, fontWeight: '700' },
});