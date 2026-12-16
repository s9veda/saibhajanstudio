import { useMemo, useState } from 'react';
import {
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Check, Search, Sparkles, X } from 'lucide-react-native';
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
    <Modal animationType="slide" onRequestClose={onClose} presentationStyle="overFullScreen" transparent visible={visible}>
      <View style={styles.backdrop}>
        <Pressable accessibilityRole="button" accessibilityLabel={t('songs.closeFilters')} onPress={onClose} style={styles.scrim} />
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} pointerEvents="box-none" style={styles.keyboardAvoiding}>
          <View style={styles.sheet}>
            <View style={styles.header}>
              <Text style={styles.title}>{t('songs.filterSongsTitle')}</Text>
              <View style={styles.headerActions}>
                {activeFilterCount > 0 ? (
                  <Pressable accessibilityRole="button" onPress={onClearAll} style={styles.clearAllButton}>
                    <Text style={styles.clearAllText}>{t('songs.clearFilters')}</Text>
                  </Pressable>
                ) : null}
                <Pressable accessibilityRole="button" accessibilityLabel={t('songs.closeFilters')} onPress={onClose} style={styles.closeButton}>
                  <X color={colors.ink} size={19} />
                </Pressable>
              </View>
            </View>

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
                    <Sparkles color={filters.goldenVoiceOnly ? colors.forestDeep : colors.saffron} size={12} strokeWidth={2} />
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
                    <Search color={colors.muted} size={16} />
                    <TextInput
                      accessibilityLabel={t('songs.searchTagsPlaceholder', { category: t(categoryLabelKey(resolvedCategory)).toLocaleLowerCase() })}
                      onChangeText={setTagSearch}
                      placeholder={t('songs.searchTagsPlaceholder', { category: t(categoryLabelKey(resolvedCategory)).toLocaleLowerCase() })}
                      placeholderTextColor={colors.muted}
                      style={styles.searchInput}
                      value={tagSearch}
                    />
                    {tagSearch ? (
                      <Pressable accessibilityRole="button" accessibilityLabel={t('common.clear')} hitSlop={8} onPress={() => setTagSearch('')}>
                        <X color={colors.muted} size={15} />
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
                            {item.selected ? <Check color={colors.white} size={13} strokeWidth={2.5} /> : null}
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
          </View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(24,37,31,0.45)' },
  scrim: { ...StyleSheet.absoluteFill },
  keyboardAvoiding: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    maxHeight: '88%',
    backgroundColor: colors.paper,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 24,
  },
  header: { flexShrink: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  title: { color: colors.ink, fontFamily: 'Georgia', fontSize: 21, lineHeight: 26 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  clearAllButton: { paddingHorizontal: 8, paddingVertical: 6 },
  clearAllText: { color: colors.rose, fontSize: 12, fontWeight: '700' },
  closeButton: { width: 34, height: 34, borderRadius: 17, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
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
  categoryTabHasSelection: { backgroundColor: colors.saffronLight, borderColor: colors.saffronLight },
  categoryTabActive: { backgroundColor: colors.forest, borderColor: colors.forest },
  categoryTabGoldenActive: { backgroundColor: colors.saffronLight, borderColor: colors.saffronLight },
  categoryTabLabel: { color: colors.muted, fontSize: 12, lineHeight: 14, fontWeight: '600' },
  categoryTabLabelSelected: { color: colors.forestDeep },
  categoryTabLabelActive: { color: colors.white },
  categoryTabValue: { color: colors.forestDeep, fontSize: 9, lineHeight: 11, fontWeight: '500', marginTop: 1 },
  categoryTabValueActive: { color: colors.sage },
  categoryTabGoldenLabel: { color: colors.forestDeep },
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
  clearCategoryText: { color: colors.rose, fontSize: 12, fontWeight: '600' },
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
  optionLabel: { flex: 1, color: colors.ink, fontSize: 13, fontWeight: '500' },
  optionLabelSelected: { color: colors.forestDeep, fontWeight: '700' },
  countPill: { backgroundColor: colors.paper, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 2 },
  countPillSelected: { backgroundColor: colors.sage },
  countText: { color: colors.muted, fontSize: 11, fontWeight: '600', fontVariant: ['tabular-nums'] },
  countTextSelected: { color: colors.forestDeep },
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
});
