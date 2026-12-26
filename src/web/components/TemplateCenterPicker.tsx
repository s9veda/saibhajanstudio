import { useMemo } from 'react';
import { MultiSelectDropdown, type MultiSelectOption, themed } from '@saicommons/drawer';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from '../i18n';
import type { AccountCenter } from '../lib/singers';
import { colors } from '../lib/theme';
import { CenterBadge } from './CenterBadge';
import { Text } from './AppText';

interface TemplateCenterPickerProps {
  centers: AccountCenter[];
  selectableCenters: AccountCenter[];
  selectedCenterIds: number[];
  readOnlyCenterIds?: number[];
  onChange: (nextCenterIds: number[]) => void;
  label?: string;
  hint?: string;
  disabled?: boolean;
  compact?: boolean;
}

/** Multi-select picker allowing admins/editors to associate templates with one or more centers. */
export function TemplateCenterPicker({
  centers,
  selectableCenters,
  selectedCenterIds,
  readOnlyCenterIds = [],
  onChange,
  label,
  hint,
  disabled = false,
  compact = false,
}: TemplateCenterPickerProps) {
  const { t } = useTranslation();

  const centerMap = useMemo(() => {
    const map = new Map<number, AccountCenter>();
    for (const c of centers) map.set(c.id, c);
    for (const c of selectableCenters) map.set(c.id, c);
    return map;
  }, [centers, selectableCenters]);

  const selectableIdSet = useMemo(
    () => new Set(selectableCenters.map((c) => c.id)),
    [selectableCenters],
  );

  const readOnlySet = useMemo(() => new Set(readOnlyCenterIds), [readOnlyCenterIds]);

  const preservedCenterIds = useMemo(
    () => selectedCenterIds.filter((id) => !selectableIdSet.has(id)),
    [selectedCenterIds, selectableIdSet],
  );

  const selectedEditableSet = useMemo(
    () => new Set(selectedCenterIds.filter((id) => selectableIdSet.has(id))),
    [selectedCenterIds, selectableIdSet],
  );

  const options = useMemo<MultiSelectOption<number>[]>(
    () =>
      selectableCenters.map((center) => ({
        id: center.id,
        label: center.name,
        color: center.badgeTextColor || colors.forest,
        secondaryLabel:
          readOnlySet.has(center.id) && selectedEditableSet.has(center.id)
            ? t('templates.readOnlyCenterTag')
            : undefined,
      })),
    [selectableCenters, readOnlySet, selectedEditableSet, t],
  );

  function handleChange(nextEditable: Set<number>) {
    const merged = new Set<number>(preservedCenterIds);
    for (const id of nextEditable) merged.add(id);
    for (const id of selectedCenterIds) {
      if (readOnlySet.has(id)) merged.add(id);
    }
    onChange(Array.from(merged));
  }

  return (
    <View style={styles.container}>
      {label || hint ? (
        <View style={[styles.labelRow, compact && styles.labelRowCompact]}>
          {label ? <Text style={styles.label}>{label}</Text> : null}
          {hint ? <Text style={styles.hint}>{hint}</Text> : null}
        </View>
      ) : null}

      <MultiSelectDropdown<number>
        options={options}
        selected={selectedEditableSet}
        onChange={handleChange}
        disabled={disabled}
        title={label || t('templates.centersLabel')}
        hint={hint}
        placeholder={
          preservedCenterIds.length > 0
            ? t('presentations.centersSelected', { count: preservedCenterIds.length })
            : t('templates.noCentersSelected')
        }
        multipleText={t('presentations.centersSelected', { count: '{count}' })}
        emptyText={t('singers.noCentersAvailable')}
        accessibilityLabel={label || t('templates.centersLabel')}
      />

      {preservedCenterIds.length > 0 ? (
        <View style={styles.preservedWrap}>
          <Text style={styles.preservedLabel}>{t('singers.preservedCenters')}</Text>
          <View style={styles.preservedList}>
            {preservedCenterIds.map((centerId) => {
              const center = centerMap.get(centerId);
              return (
                <CenterBadge
                  key={centerId}
                  name={center?.name || t('singers.centerFallback', { id: centerId })}
                  color={center?.badgeTextColor}
                />
              );
            })}
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = themed(StyleSheet.create({
  container: {
    gap: 6,
  },
  labelRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  labelRowCompact: {
    gap: 4,
  },
  label: {
    color: '#4B5563',
    fontSize: 12,
    fontWeight: '600',
  },
  hint: {
    color: '#6B7280',
    fontSize: 11,
  },
  preservedWrap: {
    padding: 8,
    borderRadius: 7,
    backgroundColor: '#EDEAE2',
    gap: 4,
  },
  preservedLabel: {
    color: colors.muted,
    fontSize: 10,
  },
  preservedList: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
}));
