import type { LiveSessionItem } from '../contexts/LiveSessionContext';
import type { Singer } from './singers';
import type { Song } from './songs';

export const SESSION_CSV_HEADERS = ['songId', 'songName', 'singerId', 'singerName', 'pitch'] as const;

export interface ParsedLiveSessionRow {
  songId: string;
  songName: string;
  singerId: string;
  singerName: string;
  pitch: string;
  language?: string;
  deity?: string;
  singerGender?: string;
}

function escapeCsvField(value: string): string {
  const str = String(value ?? '').trim();
  if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildLiveSessionCsv(
  items: Pick<LiveSessionItem, 'songId' | 'songName' | 'singerId' | 'singerName' | 'pitch'>[],
): string {
  const header = SESSION_CSV_HEADERS.join(',');
  const rows = items.map((item) =>
    SESSION_CSV_HEADERS.map((column) => escapeCsvField(item[column] ?? '')).join(','),
  );
  return [header, ...rows].join('\n');
}

function parseCsvRow(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (inQuotes) {
      current += ch;
    } else if (ch === ',') {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function normalizeText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function parseJsonRows(content: string): ParsedLiveSessionRow[] {
  const parsed: unknown = JSON.parse(content);
  const rawList = Array.isArray(parsed)
    ? parsed
    : typeof parsed === 'object' && parsed !== null
      ? ((parsed as { items?: unknown; songs?: unknown }).items ?? (parsed as { songs?: unknown }).songs)
      : null;

  if (!Array.isArray(rawList)) return [];

  return rawList.flatMap((entry): ParsedLiveSessionRow[] => {
    if (typeof entry !== 'object' || entry === null) return [];
    const record = entry as Record<string, unknown>;
    const songId = normalizeText(record.songId ?? record.song_id ?? record.id);
    const songName = normalizeText(record.songName ?? record.song_name ?? record.name);
    const singerId = normalizeText(record.singerId ?? record.singer_id);
    const singerName = normalizeText(record.singerName ?? record.singer_name);
    const pitch = normalizeText(record.pitch);
    const language = normalizeText(record.language) || undefined;
    const deity = normalizeText(record.deity) || undefined;
    const singerGender = normalizeText(record.singerGender ?? record.singer_gender) || undefined;
    if (!songId && !songName) return [];
    return [{ songId, songName, singerId, singerName, pitch, language, deity, singerGender }];
  });
}

export function parseLiveSessionFile(content: string): ParsedLiveSessionRow[] {
  const clean = content.replace(/^\uFEFF/, '').trim();
  if (!clean) return [];

  if (clean.startsWith('[') || clean.startsWith('{')) {
    try {
      return parseJsonRows(clean);
    } catch {
      return [];
    }
  }

  const lines = clean.split(/\r?\n/).filter((line) => line.trim());
  if (lines.length < 2) return [];

  const headerCols = parseCsvRow(lines[0]).map((col) => col.toLowerCase());
  const songIdIdx = headerCols.findIndex((col) => col === 'songid' || col === 'song_id' || col === 'id');
  const songNameIdx = headerCols.findIndex((col) => col === 'songname' || col === 'song_name' || col === 'name');
  const singerIdIdx = headerCols.findIndex((col) => col === 'singerid' || col === 'singer_id');
  const singerNameIdx = headerCols.findIndex((col) => col === 'singername' || col === 'singer_name');
  const pitchIdx = headerCols.findIndex((col) => col === 'pitch');

  if (songIdIdx < 0 && songNameIdx < 0) return [];

  const rows: ParsedLiveSessionRow[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = parseCsvRow(lines[i]);
    const get = (idx: number) => (idx >= 0 && idx < cols.length ? cols[idx].trim() : '');
    const songId = get(songIdIdx);
    const songName = get(songNameIdx);
    if (!songId && !songName) continue;
    rows.push({
      songId,
      songName,
      singerId: get(singerIdIdx),
      singerName: get(singerNameIdx),
      pitch: get(pitchIdx),
    });
  }
  return rows;
}

export function resolveLoadedLiveItems(
  rows: ParsedLiveSessionRow[],
  songs: Pick<Song, 'id' | 'name' | 'language' | 'deity'>[],
  singers: Pick<Singer, 'id' | 'name' | 'gender'>[] = [],
): { items: LiveSessionItem[]; skippedCount: number } {
  const songsById = new Map(songs.map((song) => [song.id, song]));
  const songsByName = new Map(songs.map((song) => [song.name.trim().toLocaleLowerCase(), song]));
  const singersById = new Map(singers.map((singer) => [singer.id, singer]));
  const singersByName = new Map(singers.map((singer) => [singer.name.trim().toLocaleLowerCase(), singer]));

  const seenKeys = new Set<string>();
  const items: LiveSessionItem[] = [];
  let skippedCount = 0;

  for (const row of rows) {
    const matchedSong = (row.songId ? songsById.get(row.songId) : undefined)
      ?? (row.songName ? songsByName.get(row.songName.trim().toLocaleLowerCase()) : undefined);

    let resolvedSongId = matchedSong?.id;
    let resolvedSongName = matchedSong?.name;

    if (!resolvedSongId && songs.length === 0 && row.songId && row.songName) {
      resolvedSongId = row.songId;
      resolvedSongName = row.songName;
    }

    if (!resolvedSongId) {
      skippedCount++;
      continue;
    }

    const matchedSinger = (row.singerId ? singersById.get(row.singerId) : undefined)
      ?? (row.singerName ? singersByName.get(row.singerName.trim().toLocaleLowerCase()) : undefined);

    const resolvedSingerId = matchedSinger?.id || (singers.length === 0 && row.singerId ? row.singerId : undefined);
    const resolvedSingerName = matchedSinger?.name || (row.singerName || undefined);
    const resolvedSingerGender = matchedSinger?.gender || row.singerGender;
    const key = `${resolvedSongId}|${resolvedSingerId || 'none'}`;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);

    items.push({
      songId: resolvedSongId,
      songName: resolvedSongName || row.songName,
      singerId: resolvedSingerId,
      singerName: resolvedSingerName,
      singerGender: resolvedSingerGender,
      pitch: row.pitch || undefined,
      language: matchedSong?.language ?? row.language ?? null,
      deity: matchedSong?.deity ?? row.deity ?? null,
    });
  }

  return { items, skippedCount };
}
