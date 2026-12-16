import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createEmptySongFilters,
  extractSongCategoryTokens,
  getActiveSongFilterCount,
  getAvailableFilterCategories,
  getFacetOptions,
  indexSongsForFilter,
  matchesSongFilters,
  toggleSongFilterValue,
} from '../src/web/lib/songFilters.ts';

const sampleSongs = [
  {
    id: '1',
    name: 'Om Sri Sai Ram',
    language: 'sanskrit / hindi',
    deity: 'Sai, Rama',
    raga: 'Hamsadhwani',
    tempo: 'medium',
    beat: '8 beat / keherwa / adi',
    level: 'simple',
    songTags: 'dhyana, opening',
    goldenVoice: true,
  },
  {
    id: '2',
    name: 'Ganesha Sharanam',
    language: 'sanskrit',
    deity: 'Ganesha',
    raga: 'Mohanam',
    tempo: 'fast',
    beat: '8 beat / keherwa / adi',
    level: 'intermediate',
    songTags: 'opening',
    goldenVoice: false,
  },
  {
    id: '3',
    name: 'Nandalala',
    language: 'hindi',
    deity: 'Krishna',
    raga: 'Bhairavi, Desh',
    tempo: 'slow',
    beat: '6 beat / dadra',
    level: 'simple',
    songTags: 'evening',
    goldenVoice: false,
  },
];

test('extractSongCategoryTokens splits multi-value fields without breaking beat labels', () => {
  assert.deepEqual(extractSongCategoryTokens(sampleSongs[0], 'language'), ['sanskrit', 'hindi']);
  assert.deepEqual(extractSongCategoryTokens(sampleSongs[0], 'deity'), ['sai', 'rama']);
  assert.deepEqual(extractSongCategoryTokens(sampleSongs[2], 'raga'), ['bhairavi', 'desh']);
  assert.deepEqual(extractSongCategoryTokens(sampleSongs[0], 'beat'), ['8 beat / keherwa / adi']);
  assert.deepEqual(extractSongCategoryTokens(sampleSongs[0], 'songTags'), ['dhyana', 'opening']);
});

test('matchesSongFilters combines OR within a category and AND across categories', () => {
  const indexed = indexSongsForFilter(sampleSongs);
  let filters = createEmptySongFilters();
  filters = toggleSongFilterValue(filters, 'language', 'hindi');
  assert.equal(indexed.filter((entry) => matchesSongFilters(entry, filters, '')).length, 2);

  // OR within language
  filters = toggleSongFilterValue(filters, 'language', 'sanskrit');
  assert.equal(indexed.filter((entry) => matchesSongFilters(entry, filters, '')).length, 3);

  // AND with tempo
  filters = toggleSongFilterValue(filters, 'tempo', 'fast');
  const fastHindiOrSanskrit = indexed.filter((entry) => matchesSongFilters(entry, filters, ''));
  assert.deepEqual(fastHindiOrSanskrit.map((entry) => entry.song.id), ['2']);

  // Text query matches raga/tempo/tags too
  assert.equal(indexed.filter((entry) => matchesSongFilters(entry, createEmptySongFilters(), 'mohana'.slice(0, 5))).length, 1);
  assert.equal(indexed.filter((entry) => matchesSongFilters(entry, createEmptySongFilters(), 'dhyana')).length, 1);
  assert.equal(getActiveSongFilterCount(filters), 3);
});

test('getFacetOptions computes cross-filtered counts and lists available categories', () => {
  const indexed = indexSongsForFilter(sampleSongs);
  assert.deepEqual(getAvailableFilterCategories(indexed), [
    'language',
    'deity',
    'raga',
    'tempo',
    'beat',
    'level',
    'songTags',
  ]);

  let filters = createEmptySongFilters();
  filters = toggleSongFilterValue(filters, 'level', 'simple');

  const ragaOptions = getFacetOptions(indexed, filters, '', 'raga');
  assert.deepEqual(ragaOptions, [
    { value: 'bhairavi', label: 'Bhairavi', count: 1, selected: false },
    { value: 'desh', label: 'Desh', count: 1, selected: false },
    { value: 'hamsadhwani', label: 'Hamsadhwani', count: 1, selected: false },
    { value: 'mohanam', label: 'Mohanam', count: 0, selected: false },
  ]);
});
