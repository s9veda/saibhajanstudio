/**
 * Fuzzy song/singer name matching and body similarity helpers.
 * Ported from the saisongs admin tools.
 */

import type { Singer } from './singers';
import type { Song } from './songs';

export interface SingerMatch {
  singer: Singer;
  similarity: number;
  matched: boolean;
}

const BODY_COMPARE_LEN = 500;

/** Dice coefficient over character bigrams (same scale as string-similarity). */
function compareTwoStrings(first: string, second: string): number {
  const s1 = first.replace(/\s+/g, '');
  const s2 = second.replace(/\s+/g, '');
  if (s1 === s2) return 1;
  if (s1.length < 2 || s2.length < 2) return 0;
  const bigrams = new Map<string, number>();
  for (let i = 0; i < s1.length - 1; i += 1) {
    const gram = s1.slice(i, i + 2);
    bigrams.set(gram, (bigrams.get(gram) || 0) + 1);
  }
  let intersection = 0;
  for (let i = 0; i < s2.length - 1; i += 1) {
    const gram = s2.slice(i, i + 2);
    const count = bigrams.get(gram) || 0;
    if (count > 0) {
      bigrams.set(gram, count - 1);
      intersection += 1;
    }
  }
  return (2 * intersection) / (s1.length - 1 + (s2.length - 1));
}

function normalizeVariations(str: string): string {
  let normalized = str;
  const variations: [RegExp, string][] = [
    [/\baadi\b/gi, 'adi'],
    [/\bsaai\b/gi, 'sai'],
    [/\bshree\b/gi, 'sri'],
    [/\bshri\b/gi, 'sri'],
    [/\bjaya\b/gi, 'jai'],
    [/\bjai\b/gi, 'jai'],
    [/\bhey\b/gi, 'he'],
    [/\bhe\b/gi, 'he'],
    [/\baum\b/gi, 'om'],
    [/\bohm\b/gi, 'om'],
    [/\bmruthyunjaya\b/gi, 'mrityunjaya'],
    [/\bbhooshana\b/gi, 'bhushana'],
    [/\bneeraja\b/gi, 'niraja'],
    [/\bgowri\b/gi, 'gauri'],
    [/\bneelakanta\b/gi, 'neela kanta'],
    [/\bjatadhara\b/gi, 'jata dhara'],
    [/\bmano\b/gi, 'mana'],
    [/\bmanohara\b/gi, 'manohar'],
    [/\bjhulena\b/gi, 'jhulana'],
    [/\bjhuley\b/gi, 'jhule'],
    [/\braasa\b/gi, 'rasa'],
    [/\bdheerey\b/gi, 'dheere'],
    [/\bhauley\b/gi, 'holey'],
    [/\baavo\b/gi, 'aao'],
    [/\bdarshana\b/gi, 'darshan'],
    [/\bthum\b/gi, 'tum'],
    [/\bthumhi\b/gi, 'tum hi'],
    [/\bjagada\b/gi, 'jagat'],
    [/\bvidhatha\b/gi, 'vidhata'],
    [/\bviswa\b/gi, 'vishwa'],
    [/\bsainatha\b/gi, 'sai natha'],
    [/\bjaganatha\b/gi, 'jagannatha'],
    [/\bkey\b/gi, 'ke'],
    [/\btharas\b/gi, 'taras'],
    [/\bhein\b/gi, 'hain'],
    [/\bshankar\b/gi, 'shankara'],
    [/\bparameshwar\b/gi, 'parameshwara'],
    [/\bantharyami\b/gi, 'antaryami'],
    [/\bshanti\b/gi, 'shanthi'],
  ];
  for (const [pattern, replacement] of variations) {
    normalized = normalized.replace(pattern, replacement);
  }
  return normalized;
}

function calculatePrefixMatch(str1: string, str2: string): number {
  let s1 = str1.toLowerCase().trim().replace(/[,.\s]+$/, '');
  let s2 = str2.toLowerCase().trim().replace(/[,.\s]+$/, '');
  s1 = normalizeVariations(s1);
  s2 = normalizeVariations(s2);
  let matchCount = 0;
  const minLength = Math.min(s1.length, s2.length);
  for (let i = 0; i < minLength; i += 1) {
    if (s1[i] === s2[i]) matchCount += 1;
    else break;
  }
  return matchCount;
}

function compareNormalized(s1: string, s2: string): number {
  if (s1 === s2) return 100;
  if (s1.length === 0 || s2.length === 0) return 0;
  const prefixMatchCount = calculatePrefixMatch(s1, s2);
  const minLength = Math.min(s1.length, s2.length);
  const maxLength = Math.max(s1.length, s2.length);
  const prefixScore = (prefixMatchCount / minLength) * 70;
  const matrix: number[][] = [];
  for (let i = 0; i <= s2.length; i += 1) matrix[i] = [i];
  for (let j = 0; j <= s1.length; j += 1) matrix[0][j] = j;
  for (let i = 1; i <= s2.length; i += 1) {
    for (let j = 1; j <= s1.length; j += 1) {
      if (s2.charAt(i - 1) === s1.charAt(j - 1)) {
        matrix[i][j] = matrix[i - 1][j - 1];
      } else {
        matrix[i][j] = Math.min(matrix[i - 1][j - 1] + 1, matrix[i][j - 1] + 1, matrix[i - 1][j] + 1);
      }
    }
  }
  const distance = matrix[s2.length][s1.length];
  const overallSimilarity = ((maxLength - distance) / maxLength) * 30;
  return Math.round(Math.min(100, prefixScore + overallSimilarity));
}

/** Percentage (0-100) similarity for two song or singer names. */
export function calculateSimilarity(str1: string, str2: string): number {
  let s1 = str1.toLowerCase().trim().replace(/[,.\s]+$/, '');
  let s2 = str2.toLowerCase().trim().replace(/[,.\s]+$/, '');
  s1 = normalizeVariations(s1);
  s2 = normalizeVariations(s2);
  s1 = s1.replace(/\s+/g, ' ');
  s2 = s2.replace(/\s+/g, ' ');
  const s1NoSpaces = s1.replace(/\s/g, '');
  const s2NoSpaces = s2.replace(/\s/g, '');
  const withSpaces = compareNormalized(s1, s2);
  const withoutSpaces = s1NoSpaces === s2NoSpaces ? 100 : compareNormalized(s1NoSpaces, s2NoSpaces);
  return Math.max(withSpaces, withoutSpaces);
}

export interface SongMatch {
  song: Song;
  similarity: number;
  matched: boolean;
}

export function findBestSongMatch(searchName: string, songs: Song[], threshold = 90): SongMatch | null {
  if (!searchName || songs.length === 0) return null;
  let bestMatch: SongMatch | null = null;
  let highestSimilarity = 0;
  for (const song of songs) {
    const similarity = calculateSimilarity(searchName, song.name);
    if (similarity > highestSimilarity) {
      highestSimilarity = similarity;
      bestMatch = { song, similarity, matched: similarity >= threshold };
    }
    if (similarity === 100) break;
  }
  return bestMatch && bestMatch.matched ? bestMatch : null;
}

export function findBestSingerMatch(searchName: string, singers: Singer[], threshold = 85): SingerMatch | null {
  if (!searchName || singers.length === 0) return null;
  let bestMatch: SingerMatch | null = null;
  let highestSimilarity = 0;
  for (const singer of singers) {
    const similarity = calculateSimilarity(searchName, singer.name ?? '');
    if (similarity > highestSimilarity) {
      highestSimilarity = similarity;
      bestMatch = { singer, similarity, matched: similarity >= threshold };
    }
    if (similarity === 100) break;
  }
  return bestMatch && bestMatch.matched ? bestMatch : null;
}

export async function findSimilarSongPairs(
  songs: Song[],
  threshold = 85,
  onProgress?: (current: number, total: number) => void,
): Promise<{ song1: Song; song2: Song; similarity: number }[]> {
  if (songs.length < 2) return [];
  const pairs: { song1: Song; song2: Song; similarity: number }[] = [];
  const total = (songs.length * (songs.length - 1)) / 2;
  let comparisons = 0;
  const progressInterval = Math.max(1, Math.floor(total / 100));
  for (let i = 0; i < songs.length; i += 1) {
    for (let j = i + 1; j < songs.length; j += 1) {
      const similarity = calculateSimilarity(songs[i].name, songs[j].name);
      if (similarity >= threshold) pairs.push({ song1: songs[i], song2: songs[j], similarity });
      comparisons += 1;
      if (onProgress && comparisons % progressInterval === 0) {
        onProgress(comparisons, total);
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
    }
  }
  if (onProgress) onProgress(total, total);
  pairs.sort((a, b) => b.similarity - a.similarity);
  return pairs;
}

export function findTopSongMatches(searchName: string, songs: Song[], topN = 5): SongMatch[] {
  if (!searchName || songs.length === 0) return [];
  const matches = songs.map((song) => ({ song, similarity: calculateSimilarity(searchName, song.name), matched: false }));
  matches.sort((a, b) => b.similarity - a.similarity);
  return matches.slice(0, topN);
}

/** Normalized key for comparing/mapping CSV song names. */
export function normalizeSongNameForMapping(songName: string): string {
  let normalized = songName.trim().toLowerCase();
  normalized = normalized.replace(/[,.\s]+$/, '');
  normalized = normalizeVariations(normalized);
  normalized = normalized.replace(/\s+/g, ' ');
  return normalized;
}

function extractBodyWordSet(text: string): Set<string> {
  const raw = (text || '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (!raw) return new Set();
  const norm = normalizeVariations(raw);
  const normWord = (word: string) => normalizeVariations(word.replace(/[^a-z0-9]/g, ''));
  return new Set(norm.split(/\s+/).filter((word) => word.length > 1).map(normWord));
}

function calculateWordSetSimilarity(set1: Set<string>, set2: Set<string>): number {
  if (set1.size === 0 && set2.size === 0) return 100;
  if (set1.size === 0 || set2.size === 0) return 0;
  let overlap = 0;
  const smaller = set1.size <= set2.size ? set1 : set2;
  const larger = set1.size <= set2.size ? set2 : set1;
  for (const word of smaller) {
    if (larger.has(word)) overlap += 1;
  }
  const unionSize = set1.size + set2.size - overlap;
  return Math.round((overlap / unionSize) * 100);
}

/** Approximate similarity of two lyric bodies (word overlap + bigram Dice). */
export function calculateBodySimilarity(str1: string, str2: string): number {
  const set1 = extractBodyWordSet(str1);
  const set2 = extractBodyWordSet(str2);
  const wordSim = calculateWordSetSimilarity(set1, set2);
  const raw1 = (str1 || '').trim().toLowerCase().replace(/\s+/g, ' ');
  const raw2 = (str2 || '').trim().toLowerCase().replace(/\s+/g, ' ');
  const norm1 = normalizeVariations(raw1).slice(0, BODY_COMPARE_LEN);
  const norm2 = normalizeVariations(raw2).slice(0, BODY_COMPARE_LEN);
  const diceSim = norm1 && norm2 ? Math.round(compareTwoStrings(norm1, norm2) * 100) : 0;
  return Math.max(wordSim, diceSim);
}
