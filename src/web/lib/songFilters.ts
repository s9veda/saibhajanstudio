import type { Song } from './songs';

export type SongFilterCategory =
  | 'language'
  | 'deity'
  | 'raga'
  | 'tempo'
  | 'beat'
  | 'level'
  | 'songTags';

export const SONG_FILTER_CATEGORIES: readonly SongFilterCategory[] = [
  'language',
  'deity',
  'raga',
  'tempo',
  'beat',
  'level',
  'songTags',
];

export interface SongFilters {
  language: string[];
  deity: string[];
  raga: string[];
  tempo: string[];
  beat: string[];
  level: string[];
  songTags: string[];
  goldenVoiceOnly: boolean;
}

export interface IndexedSongEntry {
  song: Song;
  tags: Record<SongFilterCategory, Set<string>>;
  searchText: string;
}

export interface SongFilterOption {
  value: string;
  label: string;
  count: number;
  selected: boolean;
}

export const EMPTY_SONG_FILTERS: SongFilters = {
  language: [],
  deity: [],
  raga: [],
  tempo: [],
  beat: [],
  level: [],
  songTags: [],
  goldenVoiceOnly: false,
};

export function createEmptySongFilters(): SongFilters {
  return {
    language: [],
    deity: [],
    raga: [],
    tempo: [],
    beat: [],
    level: [],
    songTags: [],
    goldenVoiceOnly: false,
  };
}

export function formatTagLabel(value: string): string {
  return value.replace(/\b\w/g, (letter) => letter.toLocaleUpperCase());
}

function normalizeTagToken(value: string): string {
  return value.trim().toLocaleLowerCase();
}

export function extractSongCategoryTokens(song: Song, category: SongFilterCategory): string[] {
  const raw = song[category];
  if (typeof raw !== 'string') return [];
  const trimmed = raw.trim();
  if (!trimmed) return [];

  if (category === 'language' || category === 'deity') {
    return trimmed.split(/[,/]/).map(normalizeTagToken).filter(Boolean);
  }
  if (category === 'raga' || category === 'songTags') {
    return trimmed.split(',').map(normalizeTagToken).filter(Boolean);
  }
  return [normalizeTagToken(trimmed)];
}

export function indexSongsForFilter(songs: Song[]): IndexedSongEntry[] {
  return songs.map((song) => ({
    song,
    tags: {
      language: new Set(extractSongCategoryTokens(song, 'language')),
      deity: new Set(extractSongCategoryTokens(song, 'deity')),
      raga: new Set(extractSongCategoryTokens(song, 'raga')),
      tempo: new Set(extractSongCategoryTokens(song, 'tempo')),
      beat: new Set(extractSongCategoryTokens(song, 'beat')),
      level: new Set(extractSongCategoryTokens(song, 'level')),
      songTags: new Set(extractSongCategoryTokens(song, 'songTags')),
    },
    searchText: [
      song.name,
      song.language,
      song.deity,
      song.raga,
      song.tempo,
      song.beat,
      song.level,
      song.songTags,
      song.lyrics,
      song.meaning,
    ]
      .filter(Boolean)
      .join(' ')
      .toLocaleLowerCase(),
  }));
}

export function matchesSongFilters(
  entry: IndexedSongEntry,
  filters: SongFilters,
  normalizedQuery: string,
  excludeCategory?: SongFilterCategory,
): boolean {
  if (normalizedQuery && !entry.searchText.includes(normalizedQuery)) {
    return false;
  }
  if (filters.goldenVoiceOnly && !entry.song.goldenVoice) {
    return false;
  }
  for (const category of SONG_FILTER_CATEGORIES) {
    if (category === excludeCategory) continue;
    const selectedValues = filters[category];
    if (selectedValues.length === 0) continue;
    if (!selectedValues.some((value) => entry.tags[category].has(value))) {
      return false;
    }
  }
  return true;
}

export function getActiveSongFilterCount(filters: SongFilters): number {
  let count = filters.goldenVoiceOnly ? 1 : 0;
  for (const category of SONG_FILTER_CATEGORIES) {
    count += filters[category].length;
  }
  return count;
}

export function toggleSongFilterValue(
  filters: SongFilters,
  category: SongFilterCategory,
  value: string,
): SongFilters {
  const normalized = normalizeTagToken(value);
  const current = filters[category];
  const exists = current.includes(normalized);
  return {
    ...filters,
    [category]: exists ? current.filter((item) => item !== normalized) : [...current, normalized],
  };
}

export function getAvailableFilterCategories(entries: IndexedSongEntry[]): SongFilterCategory[] {
  return SONG_FILTER_CATEGORIES.filter((category) =>
    entries.some((entry) => entry.tags[category].size > 0),
  );
}

export function getFacetOptions(
  entries: IndexedSongEntry[],
  filters: SongFilters,
  normalizedQuery: string,
  category: SongFilterCategory,
): SongFilterOption[] {
  const allValues = new Set<string>();
  const counts = new Map<string, number>();

  for (const entry of entries) {
    for (const token of entry.tags[category]) {
      allValues.add(token);
    }
    if (matchesSongFilters(entry, filters, normalizedQuery, category)) {
      for (const token of entry.tags[category]) {
        counts.set(token, (counts.get(token) || 0) + 1);
      }
    }
  }

  const selectedSet = new Set(filters[category]);
  return [...allValues]
    .sort((first, second) => first.localeCompare(second, undefined, { sensitivity: 'base' }))
    .map((value) => ({
      value,
      label: formatTagLabel(value),
      count: counts.get(value) || 0,
      selected: selectedSet.has(value),
    }));
}
