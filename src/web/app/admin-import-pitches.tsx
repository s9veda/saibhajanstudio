import { ArrowLeft, X } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ProgressBar } from '../components/ProgressBar';
import { navigateBackOrReplace } from '../lib/navigation';
import { PITCH_OPTIONS } from '../lib/pitch';
import { addPitchMapping, normalizePitch } from '../lib/pitchNormalization';
import {
  createSingerProfile,
  createSingerSongPitch,
  fetchAccountCenters,
  fetchSingers,
  fetchSingerSongPitches,
  type AccountCenter,
  type Singer,
  type SingerSongPitch,
} from '../lib/singers';
import { findBestSingerMatch, findBestSongMatch } from '../lib/songMatcher';
import { fetchSongs, type Song } from '../lib/songs';
import { colors } from '../lib/theme';
import { Text } from '../components/AppText';
import { fg, themed } from '@saicommons/drawer';

interface CsvPitchRow {
  songName: string;
  singerName: string;
  pitch: string;
}

interface PreviewRow {
  id: string;
  originalSongName: string;
  singerName: string;
  singerId?: string;
  singerExists: boolean;
  songId?: string;
  songName: string;
  songMatch: 'exact' | 'fuzzy' | 'manual' | 'none';
  similarity?: number;
  rawPitch: string;
  normalizedPitch?: string;
  pitchRecognized: boolean;
  pitchExists: boolean;
  existingPitch?: string;
  status: 'ready' | 'needs_song' | 'needs_pitch' | 'exists' | 'dropped';
  errorMessage?: string;
}

interface ImportSummary {
  singersCreated: number;
  pitchesCreated: number;
  skipped: number;
  errors: string[];
}

type Step = 'input' | 'preview' | 'done';

function parseCsvLine(line: string): string[] {
  const fields: string[] = [];
  let currentField = '';
  let insideQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    const next = line[i + 1];
    if (char === '"') {
      if (insideQuotes && next === '"') {
        currentField += '"';
        i += 1;
      } else {
        insideQuotes = !insideQuotes;
      }
    } else if (char === ',' && !insideQuotes) {
      fields.push(currentField.trim());
      currentField = '';
    } else {
      currentField += char;
    }
  }
  fields.push(currentField.trim());
  return fields;
}

function findColumnIndex(headers: string[], aliases: string[]): number {
  const lower = headers.map((header) => header.toLowerCase().trim());
  for (const alias of aliases) {
    const idx = lower.findIndex((header) => header.includes(alias) || alias.includes(header));
    if (idx >= 0) return idx;
  }
  return -1;
}

function parsePitchCsv(content: string): CsvPitchRow[] {
  const lines = content.replace(/^\uFEFF/, '').split(/\r?\n/).filter((line) => line.trim());
  if (lines.length === 0) return [];
  let songIdx = 0;
  let singerIdx = 1;
  let pitchIdx = 2;
  let dataStartRow = 0;
  const firstParts = parseCsvLine(lines[0]);
  const firstLower = firstParts[0]?.toLowerCase() ?? '';
  if (firstLower.includes('song') || firstLower.includes('singer') || firstLower.includes('pitch') || firstLower.includes('title')) {
    const headerText = firstParts.map((part) => part.toLowerCase()).join(' ');
    if (headerText.includes('song') || headerText.includes('singer') || headerText.includes('pitch')) {
      const foundSong = findColumnIndex(firstParts, ['song', 'title', 'name']);
      const foundSinger = findColumnIndex(firstParts, ['singer']);
      const foundPitch = findColumnIndex(firstParts, ['pitch', 'key']);
      songIdx = foundSong >= 0 ? foundSong : 0;
      singerIdx = foundSinger >= 0 ? foundSinger : 1;
      pitchIdx = foundPitch >= 0 ? foundPitch : 2;
      dataStartRow = 1;
    }
  }
  const rows: CsvPitchRow[] = [];
  for (let i = dataStartRow; i < lines.length; i += 1) {
    const parts = parseCsvLine(lines[i]);
    const songName = (parts[songIdx] ?? '').trim();
    const singerName = (parts[singerIdx] ?? '').trim();
    const pitch = (parts[pitchIdx] ?? '').trim();
    if (!songName || !singerName) continue;
    rows.push({ songName, singerName, pitch });
  }
  return rows;
}

function isBlankPitch(pitch: string): boolean {
  const value = pitch.trim().toLowerCase();
  return !value || value === '-' || value === 'null' || value === 'n/a';
}

function normalizeDbPitch(pitch: string): string {
  return normalizePitch(pitch) ?? pitch.trim();
}

function normalizeName(value: string | null | undefined): string {
  return (value ?? '').toLowerCase().trim().replace(/\s+/g, ' ');
}

function pitchNameKey(songName: string | null | undefined, singerName: string | null | undefined): string | null {
  const song = normalizeName(songName);
  const singer = normalizeName(singerName);
  return song && singer ? `name|${song}|${singer}` : null;
}

function lookupExistingPitch(
  map: Map<string, string>,
  songId: string | undefined,
  singerId: string | undefined,
  songName: string | null | undefined,
  singerName: string | null | undefined,
): string | undefined {
  if (songId && singerId) {
    const byId = map.get(`${songId}|${singerId}`);
    if (byId) return byId;
  }
  const key = pitchNameKey(songName, singerName);
  return key ? map.get(key) : undefined;
}

const STATUS_ORDER: Record<PreviewRow['status'], number> = {
  needs_song: 1,
  needs_pitch: 2,
  ready: 3,
  exists: 4,
  dropped: 99,
};

export default function AdminImportPitchesScreen() {
  const [step, setStep] = useState<Step>('input');
  const [csvText, setCsvText] = useState('');
  const [songs, setSongs] = useState<Song[]>([]);
  const [singers, setSingers] = useState<Singer[]>([]);
  const [centers, setCenters] = useState<AccountCenter[]>([]);
  const [selectedCenterIds, setSelectedCenterIds] = useState<number[]>([]);
  const [previewRows, setPreviewRows] = useState<PreviewRow[]>([]);
  const [existingPitchByKey, setExistingPitchByKey] = useState<Map<string, string>>(() => new Map());
  const [isBusy, setIsBusy] = useState(false);
  const [previewProgress, setPreviewProgress] = useState<{ percent: number; label: string } | null>(null);
  const [importProgress, setImportProgress] = useState<{ percent: number; label: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<ImportSummary | null>(null);

  const [songPickerRowId, setSongPickerRowId] = useState<string | null>(null);
  const [songSearch, setSongSearch] = useState('');
  const [pitchRowId, setPitchRowId] = useState<string | null>(null);
  const [pitchInput, setPitchInput] = useState('');
  const [pitchError, setPitchError] = useState<string | null>(null);

  const newSingerNames = useMemo(() => {
    const names = new Set<string>();
    for (const row of previewRows) {
      if (row.status === 'ready' && !row.singerExists) names.add(row.singerName);
    }
    return Array.from(names);
  }, [previewRows]);

  const readyCount = previewRows.filter((row) => row.status === 'ready').length;
  const needsSongCount = previewRows.filter((row) => row.status === 'needs_song').length;
  const needsPitchCount = previewRows.filter((row) => row.status === 'needs_pitch').length;
  const existsCount = previewRows.filter((row) => row.status === 'exists').length;
  const droppedCount = previewRows.filter((row) => row.status === 'dropped').length;

  const singerGroups = useMemo(() => {
    const map = new Map<string, { key: string; singerName: string; singerExists: boolean; rows: PreviewRow[] }>();
    for (const row of previewRows) {
      const key = row.singerName.toLowerCase().trim();
      let group = map.get(key);
      if (!group) {
        group = { key, singerName: row.singerName, singerExists: row.singerExists, rows: [] };
        map.set(key, group);
      }
      if (row.singerExists) group.singerExists = true;
      group.rows.push(row);
    }
    return [...map.values()].sort((a, b) => a.singerName.localeCompare(b.singerName));
  }, [previewRows]);

  const pickerSongs = useMemo(() => {
    const needle = songSearch.trim().toLowerCase();
    if (!needle) return songs.slice(0, 80);
    return songs.filter((song) => song.name.toLowerCase().includes(needle)).slice(0, 80);
  }, [songs, songSearch]);

  async function handlePreview() {
    if (!csvText.trim() || isBusy) return;
    setError(null);
    const parsed = parsePitchCsv(csvText);
    if (parsed.length === 0) {
      setError('No valid rows found. Each row needs Bhajan Name, Singer, Pitch.');
      return;
    }
    setIsBusy(true);
    setPreviewProgress({ percent: 5, label: 'Loading bhajans, singers and pitches...' });
    try {
      const [loadedSongs, loadedSingers, existingPitches, loadedCenters] = await Promise.all([
        fetchSongs({ forceRefresh: true }),
        fetchSingers({ forceRefresh: true }),
        fetchSingerSongPitches({ forceRefresh: true }),
        fetchAccountCenters().catch(() => [] as AccountCenter[]),
      ]);
      setSongs(loadedSongs);
      setSingers(loadedSingers);
      setCenters(loadedCenters);
      setSelectedCenterIds((current) => (current.length > 0 ? current : loadedCenters.map((center) => center.id)));
      setPreviewProgress({ percent: 25, label: 'Comparing CSV rows with database...' });
      await new Promise((resolve) => setTimeout(resolve, 0));

      const songNameById = new Map(loadedSongs.map((song) => [song.id, song.name]));
      const singerNameById = new Map(loadedSingers.map((singer) => [singer.id, singer.name]));
      const existingMap = new Map<string, string>();
      for (const pitch of existingPitches as SingerSongPitch[]) {
        const normalized = normalizeDbPitch(pitch.pitch);
        existingMap.set(`${pitch.songId}|${pitch.singerId}`, normalized);
        const nameKey = pitchNameKey(
          pitch.songName ?? songNameById.get(pitch.songId),
          pitch.singerName ?? singerNameById.get(pitch.singerId),
        );
        if (nameKey) existingMap.set(nameKey, normalized);
      }
      setExistingPitchByKey(existingMap);
      const seenImportKeys = new Set<string>();
      const rows: PreviewRow[] = [];
      let counter = 0;

      for (const data of parsed) {
        counter += 1;
        if (counter > 1 && counter % 20 === 0) {
          setPreviewProgress({
            percent: 25 + Math.round((counter / parsed.length) * 70),
            label: `Comparing rows ${counter} of ${parsed.length}...`,
          });
          await new Promise((resolve) => setTimeout(resolve, 0));
        }
        const id = `row-${counter}`;
        const singerName = data.singerName.trim();
        const originalSongName = data.songName.trim();
        const rawPitch = data.pitch.trim();

        if (isBlankPitch(rawPitch)) {
          rows.push({
            id,
            originalSongName,
            singerName,
            singerExists: false,
            songName: originalSongName,
            songMatch: 'none',
            rawPitch,
            pitchRecognized: false,
            pitchExists: false,
            status: 'dropped',
            errorMessage: `Dropped: pitch is blank or empty (${rawPitch || 'empty'})`,
          });
          continue;
        }

        const normalizedPitch = normalizePitch(rawPitch) ?? undefined;
        const pitchRecognized = Boolean(normalizedPitch);

        let singerId: string | undefined;
        let singerExists = false;
        const exactSinger = loadedSingers.find((singer) => normalizeName(singer.name) === normalizeName(singerName));
        if (exactSinger) {
          singerId = exactSinger.id;
          singerExists = true;
        } else {
          const fuzzy = findBestSingerMatch(singerName, loadedSingers, 85);
          if (fuzzy) {
            singerId = fuzzy.singer.id;
            singerExists = true;
          }
        }

        let songId: string | undefined;
        let songName = originalSongName;
        let songMatch: PreviewRow['songMatch'] = 'none';
        let similarity: number | undefined;
        const best = findBestSongMatch(data.songName, loadedSongs, 90);
        if (best) {
          songId = best.song.id;
          songName = best.song.name;
          songMatch = best.similarity === 100 ? 'exact' : 'fuzzy';
          similarity = best.similarity;
        } else {
          const lower = data.songName.toLowerCase().trim();
          const startsWith = loadedSongs.filter((song) => song.name.toLowerCase().trim().startsWith(lower));
          if (startsWith.length === 1) {
            songId = startsWith[0].id;
            songName = startsWith[0].name;
            songMatch = 'fuzzy';
            similarity = 100;
          }
        }

        let status: PreviewRow['status'];
        let errorMessage: string | undefined;
        if (!pitchRecognized) {
          status = 'needs_pitch';
          errorMessage = `Pitch format "${rawPitch}" not recognized`;
        } else if (!songId) {
          status = 'needs_song';
          errorMessage = 'No matching bhajan found';
        } else {
          status = 'ready';
        }

        let existingPitch: string | undefined;
        let pitchExists = false;
        if (status === 'ready' && singerId && normalizedPitch && songId) {
          const existing = lookupExistingPitch(existingMap, songId, singerId, songName, data.singerName);
          if (existing) {
            existingPitch = existing;
            pitchExists = true;
            if (existing === normalizedPitch) {
              status = 'exists';
            }
          }
          const importKey = `${songId}|${singerId}|${normalizedPitch}`;
          if (seenImportKeys.has(importKey)) {
            status = 'exists';
            pitchExists = true;
            existingPitch = existing ?? normalizedPitch;
            errorMessage = 'Duplicate row in pasted CSV';
          }
          seenImportKeys.add(importKey);
        }

        rows.push({
          id,
          originalSongName,
          singerName,
          singerId,
          singerExists,
          songId,
          songName,
          songMatch,
          similarity,
          rawPitch,
          normalizedPitch,
          pitchRecognized,
          pitchExists,
          existingPitch,
          status,
          errorMessage,
        });
      }

      rows.sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status]);
      setPreviewProgress({ percent: 100, label: 'Preview ready' });
      setPreviewRows(rows);
      setStep('preview');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to prepare preview.');
    } finally {
      setPreviewProgress(null);
      setIsBusy(false);
    }
  }

  function pickSong(rowId: string, song: Song) {
    setPreviewRows((current) =>
      current.map((row) => {
        if (row.id !== rowId) return row;
        const existing = lookupExistingPitch(existingPitchByKey, song.id, row.singerId, song.name, row.singerName);
        let status: PreviewRow['status'] = 'ready';
        if (!row.pitchRecognized) status = 'needs_pitch';
        else if (existing && row.normalizedPitch === existing) status = 'exists';
        return {
          ...row,
          songId: song.id,
          songName: song.name,
          songMatch: 'manual',
          pitchExists: Boolean(existing),
          existingPitch: existing,
          status,
          errorMessage: status === 'needs_pitch' ? row.errorMessage : undefined,
        };
      }),
    );
    setSongPickerRowId(null);
    setSongSearch('');
  }

  function applyPitchMapping(rowId: string) {
    const target = previewRows.find((row) => row.id === rowId);
    if (!target) return;
    const rawInput = pitchInput.trim();
    const normalized = normalizePitch(rawInput) ?? (PITCH_OPTIONS.includes(rawInput) ? rawInput : null);
    if (!normalized) {
      setPitchError('Unrecognized pitch. Try values like 4m, G, C major, or 2 Madhyam.');
      return;
    }
    addPitchMapping(target.rawPitch, normalized);
    setPreviewRows((current) =>
      current
        .map((row) => {
          if (row.rawPitch !== target.rawPitch || row.status === 'dropped') return row;
          const existing = lookupExistingPitch(existingPitchByKey, row.songId, row.singerId, row.songName, row.singerName);
          let status: PreviewRow['status'] = 'ready';
          if (!row.songId) status = 'needs_song';
          else if (existing === normalized) status = 'exists';
          return {
            ...row,
            normalizedPitch: normalized,
            pitchRecognized: true,
            pitchExists: Boolean(existing),
            existingPitch: existing,
            status,
            errorMessage: status === 'needs_song' ? 'No matching bhajan found' : undefined,
          };
        })
        .sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status]),
    );
    setPitchRowId(null);
    setPitchInput('');
    setPitchError(null);
  }

  async function handleImport() {
    if (isBusy) return;
    if (newSingerNames.length > 0 && selectedCenterIds.length === 0) {
      setError('Select at least one center for the new singers.');
      return;
    }
    const readyRows = previewRows.filter((row) => row.status === 'ready');
    if (readyRows.length === 0) {
      setError('There are no ready rows to import.');
      return;
    }
    setIsBusy(true);
    setError(null);
    const totalSteps = newSingerNames.length + readyRows.length;
    let completedSteps = 0;
    const updateImportProgress = (label: string) => {
      setImportProgress({
        percent: totalSteps > 0 ? Math.round((completedSteps / totalSteps) * 100) : 100,
        label,
      });
    };
    setImportProgress({ percent: 0, label: `Importing ${totalSteps} item${totalSteps === 1 ? '' : 's'}...` });
    const errors: string[] = [];
    let singersCreated = 0;
    let pitchesCreated = 0;
    const singerIdByName = new Map<string, string>();
    for (const singer of singers) {
      if (singer.name && singer.id) singerIdByName.set(singer.name.toLowerCase().trim(), singer.id);
    }
    try {
      for (const name of newSingerNames) {
        try {
          const created = await createSingerProfile({ name, gender: '', centerIds: selectedCenterIds });
          singerIdByName.set(name.toLowerCase().trim(), created.id);
          singersCreated += 1;
        } catch (cause) {
          errors.push(`Failed to create singer "${name}": ${cause instanceof Error ? cause.message : 'Unknown error'}`);
        }
        completedSteps += 1;
        updateImportProgress(`Creating singer ${name}...`);
      }

      for (const row of readyRows) {
        const singerId = row.singerId || singerIdByName.get(row.singerName.toLowerCase().trim());
        if (!singerId) {
          errors.push(`No singer ID for "${row.singerName}".`);
          continue;
        }
        if (!row.songId || !row.normalizedPitch) {
          errors.push(`Missing bhajan or pitch for "${row.originalSongName}" - "${row.singerName}".`);
          continue;
        }
        try {
          await createSingerSongPitch({ songId: row.songId, singerId, pitch: row.normalizedPitch });
          pitchesCreated += 1;
        } catch (cause) {
          errors.push(`Failed to import pitch for ${row.singerName} - ${row.songName}: ${cause instanceof Error ? cause.message : 'Unknown error'}`);
        }
        completedSteps += 1;
        updateImportProgress(`Importing pitch: ${row.songName} - ${row.singerName}`);
      }

      // Refresh singers in case some were created, so a second run matches them.
      fetchSingers({ forceRefresh: true }).then(setSingers).catch(() => {});
      setImportProgress({ percent: 100, label: 'Import complete' });
      setSummary({ singersCreated, pitchesCreated, skipped: existsCount, errors });
      setStep('done');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Import failed.');
    } finally {
      setImportProgress(null);
      setIsBusy(false);
    }
  }

  function resetImport() {
    setStep('input');
    setCsvText('');
    setPreviewRows([]);
    setSummary(null);
    setExistingPitchByKey(new Map());
    setPreviewProgress(null);
    setImportProgress(null);
    setError(null);
  }

  const songPickerTarget = previewRows.find((row) => row.id === songPickerRowId) ?? null;
  const pitchTarget = previewRows.find((row) => row.id === pitchRowId) ?? null;
  const pitchInputNormalized = pitchInput.trim()
    ? normalizePitch(pitchInput.trim()) ?? (PITCH_OPTIONS.includes(pitchInput.trim()) ? pitchInput.trim() : null)
    : null;

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'left', 'right', 'bottom']}>
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => navigateBackOrReplace('/')} style={styles.backButton}>
          <ArrowLeft color={fg(colors.ink)} size={22} />
        </Pressable>
        <Text style={styles.headerTitle}>Import Singers and Pitches</Text>
      </View>

      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {step === 'input' ? (
          <>
            <Text style={styles.intro}>
              Paste CSV rows with three columns: Song Name, Singer, Pitch. A header row is optional and column
              order can vary when headers are present.
            </Text>
            <View style={styles.infoBox}>
              <Text style={styles.infoTitle}>Example CSV</Text>
              <Text style={styles.monoText}>Bhajan Name,Singer,Pitch{'\n'}Om Namah Shivaya,Shambhavi,G{'\n'}Raghu Pathey,Ameya,4m</Text>
            </View>
            <Text style={styles.label}>Paste CSV data</Text>
            <TextInput
              editable={!isBusy}
              multiline
              onChangeText={setCsvText}
              placeholder={'Bhajan Name,Singer,Pitch\nOm Namah Shivaya,Shambhavi,G'}
              placeholderTextColor="#9CA3AF"
              style={styles.textArea}
              textAlignVertical="top"
              value={csvText}
            />
            {error ? <Text style={styles.errorText}>{error}</Text> : null}
            <Pressable
              accessibilityRole="button"
              disabled={isBusy || !csvText.trim()}
              onPress={() => void handlePreview()}
              style={[styles.primaryButton, (isBusy || !csvText.trim()) && styles.disabled]}
            >
              {isBusy ? <ActivityIndicator color="#FFFFFF" size="small" /> : null}
              <Text style={styles.primaryLabel}>{isBusy ? 'Preparing preview...' : 'Build Preview'}</Text>
            </Pressable>
            {previewProgress ? (
              <ProgressBar percent={previewProgress.percent} label={previewProgress.label} detail={`${previewProgress.percent}%`} />
            ) : null}
          </>
        ) : null}

        {step === 'preview' ? (
          <>
            <View style={styles.summaryRow}>
              <View style={styles.summaryBox}>
                <Text style={[styles.summaryValue, { color: fg('#15803D') }]}>{readyCount}</Text>
                <Text style={styles.summaryLabel}>Ready</Text>
              </View>
              <View style={styles.summaryBox}>
                <Text style={[styles.summaryValue, { color: fg('#B45309') }]}>{needsSongCount}</Text>
                <Text style={styles.summaryLabel}>Needs bhajan</Text>
              </View>
              <View style={styles.summaryBox}>
                <Text style={[styles.summaryValue, { color: fg('#B45309') }]}>{needsPitchCount}</Text>
                <Text style={styles.summaryLabel}>Needs pitch</Text>
              </View>
              <View style={styles.summaryBox}>
                <Text style={styles.summaryValue}>{existsCount}</Text>
                <Text style={styles.summaryLabel}>Already exists</Text>
              </View>
              <View style={styles.summaryBox}>
                <Text style={[styles.summaryValue, { color: fg('#6B7280') }]}>{droppedCount}</Text>
                <Text style={styles.summaryLabel}>Dropped</Text>
              </View>
            </View>

            {newSingerNames.length > 0 ? (
              <View style={styles.sectionBox}>
                <Text style={styles.sectionTitle}>
                  {newSingerNames.length} new singer{newSingerNames.length === 1 ? '' : 's'} will be created
                </Text>
                <Text style={styles.sectionHint}>Choose which centers these singers belong to.</Text>
                {centers.length === 0 ? (
                  <Text style={styles.sectionHint}>No centers were found. New singers cannot be created without a center.</Text>
                ) : (
                  <View style={styles.centerChips}>
                    {centers.map((center) => {
                      const selected = selectedCenterIds.includes(center.id);
                      return (
                        <Pressable
                          key={center.id}
                          accessibilityRole="button"
                          accessibilityState={{ selected }}
                          onPress={() =>
                            setSelectedCenterIds((current) =>
                              selected ? current.filter((id) => id !== center.id) : [...current, center.id],
                            )
                          }
                          style={[styles.centerChip, selected && styles.centerChipActive]}
                        >
                          <Text style={[styles.centerChipText, selected && styles.centerChipTextActive]}>{center.name}</Text>
                        </Pressable>
                      );
                    })}
                  </View>
                )}
              </View>
            ) : null}

            {error ? <Text style={styles.errorText}>{error}</Text> : null}

            {singerGroups.length > 0 ? (
              <View style={styles.table}>
                <View style={styles.tableHeader}>
                  <Text style={styles.tableHeaderSinger}>Singer</Text>
                  <Text style={styles.tableHeaderSongs}>Bhajan match and pitch comparison</Text>
                </View>
                {singerGroups.map((group) => (
                  <View key={group.key} style={styles.tableRow}>
                    <View style={styles.singerCell}>
                      <Text style={styles.singerCellName}>{group.singerName}</Text>
                      <Text style={[styles.singerTag, group.singerExists ? styles.singerTagExisting : styles.singerTagNew]}>
                        {group.singerExists ? 'Existing' : 'New'}
                      </Text>
                      <Text style={styles.singerSongCount}>
                        {group.rows.length} song{group.rows.length === 1 ? '' : 's'}
                      </Text>
                    </View>
                    <View style={styles.songCell}>
                      {group.rows.map((row) => (
                        <View key={row.id} style={styles.songItem}>
                          <View style={styles.rowHeader}>
                            <Text
                              style={[
                                styles.statusBadge,
                                row.status === 'ready' && styles.statusReady,
                                (row.status === 'needs_song' || row.status === 'needs_pitch') && styles.statusNeeds,
                                row.status === 'exists' && styles.statusExists,
                                row.status === 'dropped' && styles.statusDropped,
                              ]}
                            >
                              {row.status === 'ready' ? 'Ready' : row.status === 'needs_song' ? 'Needs bhajan' : row.status === 'needs_pitch' ? 'Needs pitch' : row.status === 'exists' ? 'Already exists' : 'Dropped'}
                            </Text>
                          </View>
                          <Text style={styles.rowLine}>
                            <Text style={styles.rowLineLabel}>CSV bhajan: </Text>
                            {row.originalSongName}
                          </Text>
                          <Text style={[styles.rowLine, row.status === 'needs_song' ? styles.matchBad : styles.matchGood]}>
                            <Text style={styles.rowLineLabel}>Bhajan match: </Text>
                            {row.status === 'needs_song'
                              ? 'No match'
                              : `${row.songName}${row.songMatch === 'fuzzy' && row.similarity !== undefined ? ` (Fuzzy ${row.similarity}%)` : row.songMatch === 'manual' ? ' (Manual)' : ' (Exact)'}`}
                          </Text>
                          <Text style={styles.rowLine}>
                            <Text style={styles.rowLineLabel}>Pitch: </Text>
                            {row.rawPitch || '(empty)'} → {row.normalizedPitch ?? '—'}
                          </Text>
                          {row.normalizedPitch ? (
                            row.pitchExists && row.existingPitch ? (
                              <Text style={[styles.rowLine, row.status === 'exists' ? styles.matchGood : styles.matchChange]}>
                                <Text style={styles.rowLineLabel}>Pitch check: </Text>
                                {row.status === 'exists'
                                  ? `Already at ${row.existingPitch} (same after normalization) — skip`
                                  : `Exists at ${row.existingPitch} → will update to ${row.normalizedPitch}`}
                              </Text>
                            ) : row.status === 'needs_song' ? null : (
                              <Text style={[styles.rowLine, styles.matchGood]}>
                                <Text style={styles.rowLineLabel}>Pitch check: </Text>
                                New pitch {row.normalizedPitch}
                              </Text>
                            )
                          ) : null}
                          {row.errorMessage ? <Text style={styles.rowError}>{row.errorMessage}</Text> : null}
                          {row.status === 'needs_song' ? (
                            <Pressable
                              accessibilityRole="button"
                              onPress={() => {
                                setSongSearch(row.originalSongName);
                                setSongPickerRowId(row.id);
                              }}
                              style={styles.rowAction}
                            >
                              <Text style={styles.rowActionText}>Pick song</Text>
                            </Pressable>
                          ) : null}
                          {row.status === 'needs_pitch' ? (
                            <Pressable
                              accessibilityRole="button"
                              onPress={() => {
                                setPitchInput('');
                                setPitchError(null);
                                setPitchRowId(row.id);
                              }}
                              style={styles.rowAction}
                            >
                              <Text style={styles.rowActionText}>Set pitch</Text>
                            </Pressable>
                          ) : null}
                        </View>
                      ))}
                    </View>
                  </View>
                ))}
              </View>
            ) : null}

            <Pressable
              accessibilityRole="button"
              disabled={isBusy || readyCount === 0}
              onPress={() => void handleImport()}
              style={[styles.primaryButton, (isBusy || readyCount === 0) && styles.disabled]}
            >
              {isBusy ? <ActivityIndicator color="#FFFFFF" size="small" /> : null}
              <Text style={styles.primaryLabel}>
                {isBusy ? 'Importing...' : `Import ${readyCount} ready item${readyCount === 1 ? '' : 's'}`}
              </Text>
            </Pressable>
            {importProgress ? (
              <ProgressBar percent={importProgress.percent} label={importProgress.label} detail={`${importProgress.percent}%`} />
            ) : null}
            <Pressable accessibilityRole="button" disabled={isBusy} onPress={resetImport} style={styles.secondaryButton}>
              <Text style={styles.secondaryLabel}>Back to CSV input</Text>
            </Pressable>
          </>
        ) : null}

        {step === 'done' && summary ? (
          <View style={styles.doneBox}>
            <Text style={styles.doneTitle}>Import complete</Text>
            <Text style={styles.doneLine}>Singers created: {summary.singersCreated}</Text>
            <Text style={styles.doneLine}>Pitches imported: {summary.pitchesCreated}</Text>
            <Text style={styles.doneLine}>Already existed (skipped): {summary.skipped}</Text>
            {summary.errors.length > 0 ? (
              <>
                <Text style={[styles.doneLine, { color: fg('#B91C1C'), fontWeight: '700' }]}>
                  Errors ({summary.errors.length})
                </Text>
                {summary.errors.map((message, index) => (
                  <Text key={index} style={styles.rowError}>{message}</Text>
                ))}
              </>
            ) : null}
            <Pressable accessibilityRole="button" onPress={resetImport} style={styles.primaryButton}>
              <Text style={styles.primaryLabel}>Import more</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={() => navigateBackOrReplace('/')} style={styles.secondaryButton}>
              <Text style={styles.secondaryLabel}>Done</Text>
            </Pressable>
          </View>
        ) : null}
      </ScrollView>

      <Modal animationType="fade" transparent visible={songPickerRowId !== null} onRequestClose={() => setSongPickerRowId(null)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Pick a song</Text>
              <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={() => setSongPickerRowId(null)} style={styles.modalClose}>
                <X color={fg(colors.ink)} size={18} />
              </Pressable>
            </View>
            {songPickerTarget ? (
              <Text style={styles.modalHint}>CSV name: {songPickerTarget.originalSongName}</Text>
            ) : null}
            <View style={styles.modalSearch}>
              <TextInput
                onChangeText={setSongSearch}
                placeholder="Search bhajans"
                placeholderTextColor="#9CA3AF"
                style={styles.modalSearchInput}
                value={songSearch}
              />
              {songSearch ? (
                <Pressable accessibilityRole="button" accessibilityLabel={"Clear"} hitSlop={10} onPress={() => setSongSearch('')}>
                  <X color={fg(colors.muted)} size={16} />
                </Pressable>
              ) : null}
            </View>
            <ScrollView style={styles.modalList} keyboardShouldPersistTaps="handled">
              {pickerSongs.map((song) => (
                <Pressable
                  key={song.id}
                  accessibilityRole="button"
                  disabled={!songPickerRowId}
                  onPress={() => {
                    if (songPickerRowId) pickSong(songPickerRowId, song);
                  }}
                  style={styles.modalOption}
                >
                  <Text style={styles.modalOptionText}>{song.name}</Text>
                </Pressable>
              ))}
              {pickerSongs.length === 0 ? <Text style={styles.modalHint}>No songs match your search.</Text> : null}
            </ScrollView>
          </View>
        </View>
      </Modal>

      <Modal animationType="fade" transparent visible={pitchRowId !== null} onRequestClose={() => setPitchRowId(null)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Set pitch</Text>
              <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={() => setPitchRowId(null)} style={styles.modalClose}>
                <X color={fg(colors.ink)} size={18} />
              </Pressable>
            </View>
            {pitchTarget ? <Text style={styles.modalHint}>CSV pitch: {pitchTarget.rawPitch} (applies to all rows with this pitch)</Text> : null}
            <TextInput
              autoFocus
              onChangeText={(value) => {
                setPitchInput(value);
                setPitchError(null);
              }}
              placeholder="e.g. 4m, G, C major, 2 Madhyam"
              placeholderTextColor="#9CA3AF"
              style={styles.modalInput}
              value={pitchInput}
            />
            <Text style={styles.modalHint}>Normalized pitch: {pitchInputNormalized ?? '—'}</Text>
            {pitchError ? <Text style={styles.errorText}>{pitchError}</Text> : null}
            <Pressable
              accessibilityRole="button"
              disabled={!pitchInputNormalized}
              onPress={() => {
                if (pitchRowId) applyPitchMapping(pitchRowId);
              }}
              style={[styles.primaryButton, !pitchInputNormalized && styles.disabled]}
            >
              <Text style={styles.primaryLabel}>Apply</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = themed(StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  header: {
    minHeight: 52,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
    backgroundColor: colors.paper,
  },
  backButton: { padding: 4 },
  headerTitle: { color: colors.ink, fontSize: 18, flex: 1 },
  content: { padding: 16, paddingBottom: 40, gap: 14 },
  intro: { color: colors.muted, fontSize: 13, lineHeight: 19 },
  infoBox: { backgroundColor: '#EBF7F7', borderWidth: 1, borderColor: '#B3DEDE', borderRadius: 8, padding: 12, gap: 6 },
  infoTitle: { color: '#005757', fontSize: 12, fontWeight: '700' },
  monoText: { color: '#006D6D', fontSize: 11, lineHeight: 17, fontFamily: 'monospace' },
  label: { color: colors.ink, fontSize: 12, fontWeight: '700' },
  textArea: {
    minHeight: 170,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 8,
    backgroundColor: colors.white,
    padding: 10,
    color: colors.ink,
    fontSize: 12,
    fontFamily: 'monospace',
  },
  primaryButton: {
    minHeight: 44,
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
    backgroundColor: colors.forest,
  },
  primaryLabel: { color: colors.white, fontSize: 13, fontWeight: '700' },
  secondaryButton: { minHeight: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 8, borderWidth: 1, borderColor: colors.forest },
  secondaryLabel: { color: colors.forest, fontSize: 13, fontWeight: '700' },
  disabled: { opacity: 0.45 },
  errorText: { color: colors.rose, fontSize: 12, lineHeight: 18 },
  summaryRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  summaryBox: { flexGrow: 1, flexBasis: '18%', minWidth: 64, borderWidth: 1, borderColor: colors.line, borderRadius: 8, backgroundColor: colors.white, paddingVertical: 8, alignItems: 'center' },
  summaryValue: { color: colors.ink, fontSize: 16, fontWeight: '700' },
  summaryLabel: { color: colors.muted, fontSize: 10, marginTop: 2, textAlign: 'center' },
  sectionBox: { borderWidth: 1, borderColor: '#B3DEDE', backgroundColor: '#EBF7F7', borderRadius: 8, padding: 12, gap: 6 },
  sectionTitle: { color: '#005757', fontSize: 13, fontWeight: '700' },
  sectionHint: { color: '#006D6D', fontSize: 11 },
  centerChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  centerChip: { borderWidth: 1, borderColor: '#80C5C5', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5, backgroundColor: '#FFFFFF' },
  centerChipActive: { backgroundColor: '#008B8B', borderColor: '#008B8B' },
  centerChipText: { color: '#006D6D', fontSize: 11, fontWeight: '600' },
  centerChipTextActive: { color: '#FFFFFF' },
  table: { borderWidth: 1, borderColor: colors.line, borderRadius: 8, overflow: 'hidden', backgroundColor: colors.white },
  tableHeader: { flexDirection: 'row', backgroundColor: '#F3F4F6', borderBottomWidth: 1, borderBottomColor: colors.line },
  tableHeaderSinger: { width: 108, paddingHorizontal: 8, paddingVertical: 7, color: colors.ink, fontSize: 11, fontWeight: '700', borderRightWidth: 1, borderRightColor: colors.line },
  tableHeaderSongs: { flex: 1, paddingHorizontal: 8, paddingVertical: 7, color: colors.ink, fontSize: 11, fontWeight: '700' },
  tableRow: { flexDirection: 'row', borderTopWidth: 1, borderTopColor: colors.line },
  singerCell: { width: 108, paddingHorizontal: 8, paddingVertical: 8, gap: 4, backgroundColor: '#FAFAF8', borderRightWidth: 1, borderRightColor: colors.line },
  singerCellName: { color: colors.ink, fontSize: 12, fontWeight: '700', lineHeight: 16 },
  singerTag: { alignSelf: 'flex-start', fontSize: 9, fontWeight: '700', borderRadius: 999, paddingHorizontal: 6, paddingVertical: 1, overflow: 'hidden' },
  singerTagExisting: { color: '#166534', backgroundColor: '#DCFCE7' },
  singerTagNew: { color: '#006D6D', backgroundColor: '#D6EEEE' },
  singerSongCount: { color: colors.muted, fontSize: 10 },
  songCell: { flex: 1 },
  songItem: { paddingHorizontal: 8, paddingVertical: 8, gap: 3, borderTopWidth: 1, borderTopColor: '#F3F4F6' },
  rowHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  rowLineLabel: { color: colors.ink, fontWeight: '700' },
  matchGood: { color: '#15803D' },
  matchBad: { color: '#B91C1C', fontWeight: '600' },
  matchChange: { color: '#B45309', fontWeight: '600' },
  statusExists: { color: '#006D6D', backgroundColor: '#D6EEEE' },
  statusBadge: { fontSize: 10, fontWeight: '700', borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2, overflow: 'hidden' },
  statusReady: { color: '#166534', backgroundColor: '#DCFCE7' },
  statusNeeds: { color: '#92400E', backgroundColor: '#FEF3C7' },
  statusDropped: { color: '#6B7280', backgroundColor: '#F3F4F6' },
  rowSinger: { color: colors.ink, fontSize: 12, fontWeight: '700', flexShrink: 1, textAlign: 'right' },
  rowLine: { color: colors.muted, fontSize: 12, lineHeight: 17 },
  rowError: { color: '#B91C1C', fontSize: 11, lineHeight: 16 },
  rowAction: { alignSelf: 'flex-start', marginTop: 4, borderRadius: 6, backgroundColor: '#D6EEEE', paddingHorizontal: 10, paddingVertical: 5 },
  rowActionText: { color: '#006D6D', fontSize: 11, fontWeight: '700' },
  doneBox: { borderWidth: 1, borderColor: colors.line, borderRadius: 8, backgroundColor: colors.white, padding: 14, gap: 8 },
  doneTitle: { color: colors.ink, fontSize: 16, fontWeight: '700' },
  doneLine: { color: colors.ink, fontSize: 13 },
  modalBackdrop: { flex: 1, justifyContent: 'center', padding: 18, backgroundColor: 'rgba(16, 29, 23, 0.52)' },
  modalCard: { maxHeight: '80%', backgroundColor: colors.paper, borderRadius: 14, padding: 16, borderWidth: 1, borderColor: colors.line, gap: 10 },
  modalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  modalTitle: { color: colors.ink, fontSize: 16, fontWeight: '700' },
  modalClose: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  modalHint: { color: colors.muted, fontSize: 11, lineHeight: 16 },
  modalInput: { minHeight: 40, borderWidth: 1, borderColor: colors.line, borderRadius: 7, backgroundColor: colors.white, paddingHorizontal: 10, color: colors.ink, fontSize: 13 },
  modalSearch: { minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderColor: colors.line, borderRadius: 7, backgroundColor: colors.white, paddingHorizontal: 10 },
  modalSearchInput: { flex: 1, minWidth: 0, minHeight: 38, color: colors.ink, fontSize: 13 },
  modalList: { maxHeight: 320 },
  modalOption: { paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#F3F4F6' },
  modalOptionText: { color: colors.ink, fontSize: 13 },
}));
