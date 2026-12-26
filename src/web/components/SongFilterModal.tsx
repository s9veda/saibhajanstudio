import { useMemo, useState } from 'react';
import {
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { Check, Search, Sparkles, X } from 'lucide-react-native';
import { BottomSheetModal } from './BottomSheetModal';
import { useTranslation } from '../i18n';
import { colors } from '../lib/theme';
import {
  formatTagLabel,
  getActiveSongFilterCount,
  getFacetOptions,
  type IndexedSongEntry,
  type SongFilterCategory,
  type SongFilters,
} from '../lib/songFilters';
import { Text } from './AppText';
import { fg, themed } from '@saicommons/drawer';

interface SongFilterModalProps {
  visible: boolean;
  initialCategory: SongFilterCategory;
  categories: SongFilterCategory[];
  entries: IndexedSongEntry[];
  filters: SongFilters;
  normalizedQuery: string;
  matchingCount: number;
  hasGoldenVoice: boolean;
  onToggleValue: (category: SongFilterCategory, value: string) => void;
  onToggleGoldenVoice: () => void;
  onClearCategory: (category: SongFilterCategory) => void;
  onClearAll: () => void;
  onClose: () => void;
}

export function categoryLabelKey(category: SongFilterCategory): string {
  switch (category) {
    case 'language':
      return 'songs.language';
    case 'deity':
      return 'songs.deity';
    case 'raga':
      return 'songs.raga';
    case 'tempo':
      return 'songs.tempo';
    case 'beat':
      return 'songs.beat';
    case 'level':
      return 'songs.level';
    case 'songTags':
      return 'songs.songTags';
  }
}

export function SongFilterModal({
  visible,
  initialCategory,
  categories,
  entries,
  filters,
  normalizedQuery,
  matchingCount,
  hasGoldenVoice,
  onToggleValue,
  onToggleGoldenVoice,
  onClearCategory,
  onClearAll,
  onClose,
}: SongFilterModalProps) {
  const { t } = useTranslation();
  const [activeCategory, setActiveCategory] = useState<SongFilterCategory>(
    categories.includes(initialCategory) ? initialCategory : (categories[0] ?? 'language'),
  );
  const [tagSearch, setTagSearch] = useState('');

  const resolvedCategory = categories.includes(activeCategory) ? activeCategory : (categories[0] ?? 'language');
  const categoryOptions = useMemo(
    () => getFacetOptions(entries, filters, normalizedQuery, resolvedCategory),
    [entries, filters, normalizedQuery, resolvedCategory],
  );
  const normalizedTagSearch = tagSearch.trim().toLocaleLowerCase();
  const visibleOptions = useMemo(
    () => normalizedTagSearch
      ? categoryOptions.filter((option) => option.label.toLocaleLowerCase().includes(normalizedTagSearch))
      : categoryOptions,
    [categoryOptions, normalizedTagSearch],
  );
  const activeFilterCount = getActiveSongFilterCount(filters);
  const categorySelectedCount = filters[resolvedCategory].length;

  function selectCategory(category: SongFilterCategory) {
    setActiveCategory(category);
    setTagSearch('');
  }

  return (
    <BottomSheetModal
      visible={visible}
      title={t('songs.filterSongsTitle')}
      onClose={onClose}
      closeLabel={t('songs.closeFilters')}
      headerRight={activeFilterCount > 0 ? (
        <Pressable accessibilityRole="button" onPress={onClearAll} style={styles.clearAllButton}>
          <Text style={styles.clearAllText}>{t('songs.clearFilters')}</Text>
        </Pressable>
      ) : null}
    >

            {categories.length > 0 || hasGoldenVoice ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.categoryScroll} contentContainerStyle={styles.categoryRow}>
                {categories.map((category) => {
                  const isActive = category === resolvedCategory;
                  const selectedValues = filters[category];
                  const hasSelection = selectedValues.length > 0;
                  const selectedSummary = hasSelection
                    ? selectedValues.map(formatTagLabel).join(', ')
                    : '';
                  return (
                    <Pressable
                      key={category}
                      accessibilityRole="tab"
                      accessibilityState={{ selected: isActive }}
                      onPress={() => selectCategory(category)}
                      style={[
                        styles.categoryTab,
                        hasSelection && styles.categoryTabHasSelection,
                        isActive && styles.categoryTabActive,
                      ]}
                    >
                      <Text style={[styles.categoryTabLabel, hasSelection && styles.categoryTabLabelSelected, isActive && styles.categoryTabLabelActive]}>
                        {t(categoryLabelKey(category))}
                      </Text>
                      {hasSelection ? (
                        <Text numberOfLines={1} style={[styles.categoryTabValue, isActive && styles.categoryTabValueActive]}>
                          {selectedSummary}
                        </Text>
                      ) : null}
                    </Pressable>
                  );
                })}
                {hasGoldenVoice ? (
                  <Pressable
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: filters.goldenVoiceOnly }}
                    onPress={onToggleGoldenVoice}
                    style={[styles.categoryTab, styles.categoryTabRow, filters.goldenVoiceOnly && styles.categoryTabGoldenActive]}
                  >
                    <Sparkles color={fg(filters.goldenVoiceOnly ? colors.forestDeep : colors.saffron)} size={12} strokeWidth={2} />
                    <Text style={[styles.categoryTabLabel, filters.goldenVoiceOnly && styles.categoryTabGoldenLabel]}>
                      {t('songs.goldenVoice')}
                    </Text>
                  </Pressable>
                ) : null}
              </ScrollView>
            ) : null}

            {categories.length > 0 ? (
              <>

                <View style={styles.searchRow}>
                  <View style={styles.searchBox}>
                    <Search color={fg(colors.muted)} size={16} />
                    <TextInput
                      accessibilityLabel={t('songs.searchTagsPlaceholder', { category: t(categoryLabelKey(resolvedCategory)).toLocaleLowerCase() })}
                      onChangeText={setTagSearch}
                      placeholder={t('songs.searchTagsPlaceholder', { category: t(categoryLabelKey(resolvedCategory)).toLocaleLowerCase() })}
                      placeholderTextColor={fg(colors.muted)}
                      style={styles.searchInput}
                      value={tagSearch}
                    />
                    {tagSearch ? (
                      <Pressable accessibilityRole="button" accessibilityLabel={t('common.clear')} hitSlop={8} onPress={() => setTagSearch('')}>
                        <X color={fg(colors.muted)} size={15} />
                      </Pressable>
                    ) : null}
                  </View>
                  {categorySelectedCount > 0 ? (
                    <Pressable accessibilityRole="button" onPress={() => onClearCategory(resolvedCategory)} style={styles.clearCategoryButton}>
                      <Text style={styles.clearCategoryText}>{t('common.clear')}</Text>
                    </Pressable>
                  ) : null}
                </View>

                <FlatList
                  keyboardShouldPersistTaps="handled"
                  data={visibleOptions}
                  keyExtractor={(item) => item.value}
                  style={styles.optionsScroll}
                  contentContainerStyle={styles.optionsList}
                  ItemSeparatorComponent={() => <View style={styles.separator} />}
                  ListEmptyComponent={<Text style={styles.emptyResults}>{t('common.noMatches')}</Text>}
                  renderItem={({ item }) => {
                    const isDimmed = item.count === 0 && !item.selected;
                    return (
                      <Pressable
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: item.selected }}
                        onPress={() => onToggleValue(resolvedCategory, item.value)}
                        style={({ pressed }) => [styles.optionRow, isDimmed && styles.optionRowDimmed, pressed && styles.optionPressed]}
                      >
                        <View style={styles.optionLeft}>
                          <View style={[styles.checkbox, item.selected && styles.checkboxSelected]}>
                            {item.selected ? <Check color={fg(colors.white)} size={13} strokeWidth={2.5} /> : null}
                          </View>
                          <Text numberOfLines={1} style={[styles.optionLabel, item.selected && styles.optionLabelSelected]}>
                            {item.label}
                          </Text>
                        </View>
                        <View style={[styles.countPill, item.selected && styles.countPillSelected]}>
                          <Text style={[styles.countText, item.selected && styles.countTextSelected]}>{item.count}</Text>
                        </View>
                      </Pressable>
                    );
                  }}
                />
              </>
            ) : null}

            <Pressable accessibilityRole="button" onPress={onClose} style={styles.applyButton}>
              <Text style={styles.applyButtonText}>
                {t(matchingCount === 1 ? 'songs.showMatchingOne' : 'songs.showMatchingMany', { count: matchingCount })}
              </Text>
            </Pressable>
    </BottomSheetModal>
  );
}

const styles = themed(StyleSheet.create({
  clearAllButton: { paddingHorizontal: 8, paddingVertical: 6 },
  clearAllText: { color: colors.rose, fontSize: 12, fontWeight: '400' },
  categoryScroll: { flexGrow: 0, flexShrink: 0, height: 40, marginBottom: 10 },
  categoryRow: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingRight: 8 },
  categoryTab: {
    minHeight: 34,
    maxWidth: 150,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    paddingHorizontal: 12,
    paddingVertical: 4,
    justifyContent: 'center',
  },
  categoryTabRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  categoryTabHasSelection: { backgroundColor: '#ECECEC', borderColor: '#ECECEC' },
  categoryTabActive: { backgroundColor: '#DCDCDC', borderColor: '#DCDCDC' },
  categoryTabGoldenActive: { backgroundColor: '#ECECEC', borderColor: '#ECECEC' },
  categoryTabLabel: { color: colors.muted, fontSize: 12, lineHeight: 14, fontWeight: '400' },
  categoryTabLabelSelected: { color: colors.ink },
  categoryTabLabelActive: { color: colors.ink },
  categoryTabValue: { color: colors.muted, fontSize: 9, lineHeight: 11, fontWeight: '400', marginTop: 1 },
  categoryTabValueActive: { color: colors.muted },
  categoryTabGoldenLabel: { color: colors.ink },
  searchRow: { flexShrink: 0, flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 },
  searchBox: {
    flex: 1,
    minHeight: 40,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 8,
    paddingHorizontal: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  searchInput: { flex: 1, minHeight: 38, color: colors.ink, fontSize: 13, paddingVertical: 0 },
  clearCategoryButton: { paddingHorizontal: 8, paddingVertical: 8 },
  clearCategoryText: { color: colors.rose, fontSize: 12, fontWeight: '400' },
  optionsScroll: { flexShrink: 1, maxHeight: 280, minHeight: 120, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 8 },
  optionsList: { paddingHorizontal: 12, paddingVertical: 4 },
  optionRow: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8, gap: 10 },
  optionRowDimmed: { opacity: 0.48 },
  optionPressed: { opacity: 0.72 },
  optionLeft: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 10 },
  checkbox: {
    width: 20,
    height: 20,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: colors.muted,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxSelected: { backgroundColor: colors.forest, borderColor: colors.forest },
  optionLabel: { flex: 1, color: colors.ink, fontSize: 13, fontWeight: '400' },
  optionLabelSelected: { color: colors.ink, fontWeight: '400' },
  countPill: { backgroundColor: colors.paper, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 2 },
  countPillSelected: { backgroundColor: '#ECECEC' },
  countText: { color: colors.muted, fontSize: 11, fontWeight: '400', fontVariant: ['tabular-nums'] },
  countTextSelected: { color: colors.ink },
  separator: { height: 1, backgroundColor: colors.line },
  emptyResults: { color: colors.muted, fontSize: 13, textAlign: 'center', paddingVertical: 22 },
  applyButton: {
    flexShrink: 0,
    minHeight: 46,
    backgroundColor: colors.forest,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 12,
  },
  applyButtonText: { color: colors.white, fontSize: 14, fontWeight: '700' },
}));
