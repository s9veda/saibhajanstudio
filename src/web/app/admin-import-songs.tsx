import { ArrowLeft, ChevronDown, ChevronUp } from 'lucide-react-native';
import { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ProgressBar } from '../components/ProgressBar';
import { SongComparison, normalizeComparable } from '../components/SongComparison';
import { navigateBackOrReplace } from '../lib/navigation';
import { extractReferencePitches, fetchSongs, createSong, updateSong, type Song, type SongInput } from '../lib/songs';
import { colors } from '../lib/theme';
import { Text } from '../components/AppText';
import { fg, themed } from '@saicommons/drawer';

interface ImportProgress {
  total: number;
  processed: number;
  created: number;
  updated: number;
  failed: number;
  currentSong: string | null;
}

interface ImportError {
  songName: string;
  error: string;
}

type ImportStatus = 'idle' | 'analyzing' | 'preview' | 'importing' | 'completed' | 'error';

interface PlannedSong {
  key: string;
  name: string;
  url: string;
  payload: SongInput;
  action: 'create' | 'update';
  existing?: Song;
  issue?: string;
}

/** Returns only the fields from the pasted data that differ from the database song. */
function buildUpdateDiff(existing: Song, payload: SongInput): Partial<SongInput> {
  const diff: Record<string, unknown> = {};
  for (const key of Object.keys(payload) as (keyof SongInput)[]) {
    const incoming = payload[key];
    if (incoming === undefined) continue;
    if (key === 'goldenVoice') {
      if (Boolean(existing.goldenVoice) !== Boolean(incoming)) diff.goldenVoice = incoming;
      continue;
    }
    const current = existing[key as keyof Song];
    if (normalizeComparable(typeof current === 'string' ? current : null) !== normalizeComparable(String(incoming))) {
      diff[key] = incoming;
    }
  }
  return diff as Partial<SongInput>;
}

const EXTERNAL_SOURCE_URL = (process.env.EXPO_PUBLIC_EXTERNAL_SOURCE_URL || 'https://externalsongs.sathyasai.org').replace(/\/+$/, '');

function normalizeSourceBase(value: string): string {
  const trimmed = value.trim().replace(/\/+$/, '');
  if (!trimmed) return EXTERNAL_SOURCE_URL;
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

/** Uses the URL path (for example /node/123) so the same song matches even if the host differs. */
function sourceKey(url: string | null | undefined): string | null {
  const trimmed = url?.trim();
  if (!trimmed) return null;
  try {
    const path = new URL(trimmed).pathname.replace(/\/+$/, '');
    if (path) return path.toLowerCase();
  } catch {
    // Relative URL, compare as-is.
  }
  return trimmed.replace(/\/+$/, '').toLowerCase();
}
const BATCH_SIZE = 5;

function cleanJsonInput(raw: string): string {
  let cleaned = raw.trim();
  if (cleaned.startsWith('`') && cleaned.endsWith('`')) cleaned = cleaned.slice(1, -1);
  if (
    (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
    (cleaned.startsWith("'") && cleaned.endsWith("'"))
  ) {
    cleaned = cleaned.slice(1, -1);
    cleaned = cleaned.replace(/\\"/g, '"').replace(/\\n/g, '\n').replace(/\\r/g, '\r').replace(/\\t/g, '\t').replace(/\\\\/g, '\\');
  }
  try {
    return cleaned;
  } catch {
    return raw;
  }
}

function toSongInput(raw: Record<string, unknown>, sourceBase: string): { name: string; url: string; payload: SongInput } {
  const str = (value: unknown): string | undefined => (typeof value === 'string' && value.trim() ? value.trim() : undefined);
  const first = (value: unknown): string | undefined => {
    if (Array.isArray(value)) return str(value[0]);
    return str(value);
  };
  const name = str(raw.name) || str(raw.title) || str(raw.title2) || 'Unknown';
  const rawUrl = str(raw.url);
  const songId = raw.song_id ?? raw.songId;
  const url = rawUrl
    ? (rawUrl.startsWith('http://') || rawUrl.startsWith('https://') ? rawUrl : `${sourceBase}${rawUrl.startsWith('/') ? '' : '/'}${rawUrl}`)
    : `${sourceBase}/node/${String(songId ?? '')}`;
  const goldenVoiceRaw = raw.goldenVoice ?? raw.golden_voice;
  const goldenVoice = Array.isArray(goldenVoiceRaw)
    ? goldenVoiceRaw.length > 0
    : goldenVoiceRaw === 'yes' || goldenVoiceRaw === true || goldenVoiceRaw === 1;
  const payload: SongInput = {
    name,
    externalSourceUrl: url,
    ...(str(raw.lyrics) ? { lyrics: str(raw.lyrics) } : {}),
    ...(str(raw.meaning) ? { meaning: str(raw.meaning) } : {}),
    ...(str(raw.language) ? { language: str(raw.language) } : {}),
    ...(str(raw.deity) ? { deity: str(raw.deity) } : {}),
    ...(str(raw.tempo) ? { tempo: str(raw.tempo) } : {}),
    ...(str(raw.beat) ? { beat: str(raw.beat) } : {}),
    ...(str(raw.raga) ?? str(raw.raaga) ? { raga: str(raw.raga) ?? str(raw.raaga) } : {}),
    ...(str(raw.level) ? { level: str(raw.level) } : {}),
    ...(str(raw.songtags) ?? str(raw.songTags) ? { songTags: str(raw.songtags) ?? str(raw.songTags) } : {}),
    ...(first(raw.audio_link) ?? first(raw.audioLink) ? { audioLink: first(raw.audio_link) ?? first(raw.audioLink) } : {}),
    ...(first(raw.video_link) ?? first(raw.videoLink) ? { videoLink: first(raw.video_link) ?? first(raw.videoLink) } : {}),
    ...(goldenVoice ? { goldenVoice: true } : {}),
  };
  return { name, url, payload };
}

export default function AdminImportSongsScreen() {
  const [pastedJson, setPastedJson] = useState('');
  const [sourceBaseInput, setSourceBaseInput] = useState(EXTERNAL_SOURCE_URL);
  const [status, setStatus] = useState<ImportStatus>('idle');
  const [plan, setPlan] = useState<PlannedSong[]>([]);
  const [progress, setProgress] = useState<ImportProgress>({
    total: 0,
    processed: 0,
    created: 0,
    updated: 0,
    failed: 0,
    currentSong: null,
  });
  const [errors, setErrors] = useState<ImportError[]>([]);
  const [criticalError, setCriticalError] = useState<string | null>(null);
  const [showErrors, setShowErrors] = useState(false);
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const [analyzeProgress, setAnalyzeProgress] = useState<{ percent: number; label: string } | null>(null);

  const isAnalyzing = status === 'analyzing';
  const isImporting = status === 'importing';
  const isBusy = isAnalyzing || isImporting;
  const percent = progress.total > 0 ? Math.round((progress.processed / progress.total) * 100) : 0;
  const createCount = plan.filter((item) => !item.issue && item.action === 'create').length;
  const updateCount = plan.filter((item) => !item.issue && item.action === 'update').length;
  const issueCount = plan.filter((item) => Boolean(item.issue)).length;
  const visiblePlan = plan.filter((item) => item.issue !== 'No changes');

  async function handleAnalyze() {
    if (isBusy || !pastedJson.trim()) return;
    setErrors([]);
    setCriticalError(null);
    setShowErrors(false);
    setPlan([]);
    setExpandedKey(null);
    setAnalyzeProgress(null);

    let rawSongs: unknown;
    try {
      const cleaned = cleanJsonInput(pastedJson);
      try {
        rawSongs = JSON.parse(cleaned);
      } catch {
        rawSongs = JSON.parse(cleaned.replace(/,(\s*[}\]])/g, '$1'));
      }
      if (!Array.isArray(rawSongs)) throw new Error('Invalid JSON format. Expected an array of bhajans.');
      if (rawSongs.length === 0) throw new Error('No bhajans found in the JSON data.');
    } catch (error) {
      setStatus('error');
      setCriticalError(error instanceof Error ? error.message : 'Invalid JSON data');
      return;
    }

    setStatus('analyzing');
    setAnalyzeProgress({ percent: 5, label: 'Reading pasted JSON...' });
    try {
      const sourceBase = normalizeSourceBase(sourceBaseInput);
      const rawList = rawSongs as Record<string, unknown>[];
      const parsed: ReturnType<typeof toSongInput>[] = [];
      for (let i = 0; i < rawList.length; i += 25) {
        const chunk = rawList.slice(i, i + 25);
        for (const raw of chunk) parsed.push(toSongInput(raw, sourceBase));
        setAnalyzeProgress({
          percent: 5 + Math.round((parsed.length / rawList.length) * 30),
          label: `Reading bhajans ${parsed.length} of ${rawList.length}...`,
        });
        await new Promise((resolve) => setTimeout(resolve, 0));
      }

      const existingSongs = await fetchSongs({ forceRefresh: true });
      const existingByUrl = new Map<string, Song>();
      for (const song of existingSongs) {
        const key = sourceKey(song.externalSourceUrl);
        if (key) existingByUrl.set(key, song);
      }
      setAnalyzeProgress({ percent: 40, label: 'Comparing with database bhajans...' });
      await new Promise((resolve) => setTimeout(resolve, 0));

      const seen = new Set<string>();
      const planned: PlannedSong[] = [];
      for (let i = 0; i < parsed.length; i += 25) {
        const chunk = parsed.slice(i, i + 25);
        for (const { name, url, payload } of chunk) {
          const key = sourceKey(url) ?? url;
          const existing = existingByUrl.get(key);
          if (seen.has(key)) {
            planned.push({ key, name, url, payload, action: existing ? 'update' : 'create', existing, issue: 'Duplicate source URL in pasted data' });
            continue;
          }
          seen.add(key);
          if (existing) {
            const diff = buildUpdateDiff(existing, payload);
            planned.push({
              key,
              name,
              url,
              payload,
              action: 'update',
              existing,
              issue: Object.keys(diff).length === 0 ? 'No changes' : undefined,
            });
            continue;
          }
          const missing: string[] = [];
          if (!payload.name || payload.name === 'Unknown') missing.push('name');
          if (!payload.language) missing.push('language');
          if (!payload.deity) missing.push('deity');
          if (!payload.lyrics) missing.push('lyrics');
          planned.push({
            key,
            name,
            url,
            payload,
            action: 'create',
            issue: missing.length > 0 ? `Missing required field(s): ${missing.join(', ')}` : undefined,
          });
        }
        setAnalyzeProgress({
          percent: 40 + Math.round((planned.length / parsed.length) * 58),
          label: `Comparing bhajans ${planned.length} of ${parsed.length}...`,
        });
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
      setAnalyzeProgress({ percent: 100, label: 'Analysis complete' });
      setPlan(planned);
      setStatus('preview');
    } catch (error) {
      setStatus('error');
      setCriticalError(error instanceof Error ? error.message : 'Analysis failed.');
    } finally {
      setAnalyzeProgress(null);
    }
  }

  async function handleImport() {
    if (isImporting || status !== 'preview') return;
    const items = plan.filter((item) => !item.issue);
    if (items.length === 0) return;
    setErrors([]);
    setCriticalError(null);
    setShowErrors(false);
    setStatus('importing');
    setProgress({ total: items.length, processed: 0, created: 0, updated: 0, failed: 0, currentSong: null });

    try {
      const existingSongs = await fetchSongs({ forceRefresh: true });
      const existingByUrl = new Map<string, Song>();
      for (const song of existingSongs) {
        const key = sourceKey(song.externalSourceUrl);
        if (key) existingByUrl.set(key, song);
      }

      for (let i = 0; i < items.length; i += BATCH_SIZE) {
        const batch = items.slice(i, i + BATCH_SIZE);
        await Promise.all(
          batch.map(async ({ key, name, url, payload }) => {
            setProgress((current) => ({ ...current, currentSong: name }));
            try {
              const pitches = await extractReferencePitches(url).catch(() => ({ refGents: null, refLadies: null }));
              const fullPayload: SongInput = {
                ...payload,
                ...(pitches.refGents ? { refGents: pitches.refGents } : {}),
                ...(pitches.refLadies ? { refLadies: pitches.refLadies } : {}),
              };
              const existing = existingByUrl.get(key);
              if (existing) {
                const diff = buildUpdateDiff(existing, fullPayload);
                const updatePayload: SongInput = { ...(diff as SongInput) };
                if (pitches.refGents && pitches.refGents !== existing.refGents) updatePayload.refGents = pitches.refGents;
                if (pitches.refLadies && pitches.refLadies !== existing.refLadies) updatePayload.refLadies = pitches.refLadies;
                if (Object.keys(updatePayload).length === 0) {
                  setProgress((current) => ({ ...current, processed: current.processed + 1 }));
                  return;
                }
                await updateSong(existing.id, updatePayload);
                existingByUrl.set(key, { ...existing, ...updatePayload });
                setProgress((current) => ({ ...current, processed: current.processed + 1, updated: current.updated + 1 }));
              } else {
                const created = await createSong(fullPayload);
                if (created) existingByUrl.set(key, created);
                setProgress((current) => ({ ...current, processed: current.processed + 1, created: current.created + 1 }));
              }
            } catch (error) {
              const message = error instanceof Error ? error.message : 'Unknown error';
              setErrors((current) => [...current, { songName: name, error: message }]);
              setProgress((current) => ({ ...current, processed: current.processed + 1, failed: current.failed + 1 }));
            }
          }),
        );
      }

      await fetchSongs({ forceRefresh: true }).catch(() => []);
      setProgress((current) => ({ ...current, currentSong: null }));
      setStatus('completed');
      setPastedJson('');
    } catch (error) {
      setStatus('error');
      setCriticalError(error instanceof Error ? error.message : 'Unknown error occurred');
    }
  }

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'left', 'right', 'bottom']}>
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => navigateBackOrReplace('/')} style={styles.backButton}>
          <ArrowLeft color={fg(colors.ink)} size={22} />
        </Pressable>
        <Text style={styles.headerTitle}>Import Bhajans</Text>
      </View>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.intro}>
          Paste song JSON copied from the external songs site to create or update songs in bulk. Existing songs
          with the same source URL are updated.
        </Text>

        {status === 'idle' || isAnalyzing || (status === 'error' && plan.length === 0) ? (
          <>
            <View style={styles.infoBox}>
              <Text style={styles.infoTitle}>How to get the JSON</Text>
              <Text style={styles.infoText}>1. Open the external bhajans page in a new tab and wait for it to load.</Text>
              <Text style={styles.infoText}>2. Open the browser console and run: copy(JSON.stringify(window.superSongJson))</Text>
              <Text style={styles.infoText}>3. Paste the copied data below and press Analyze JSON.</Text>
              <Text style={styles.infoText}>4. Check the summary and details, then approve the import.</Text>
            </View>
            <Text style={styles.label}>External source host</Text>
            <TextInput
              autoCapitalize="none"
              autoCorrect={false}
              editable={!isBusy}
              onChangeText={setSourceBaseInput}
              placeholder="https://externalsongs.sathyasai.org"
              placeholderTextColor="#9CA3AF"
              style={styles.urlInput}
              value={sourceBaseInput}
            />
            <Text style={styles.hintText}>
              Used to build the source URL from each song&apos;s path or song_id. Matching uses the URL path only.
            </Text>
            <Text style={styles.label}>Paste Bhajan JSON Data</Text>
            <TextInput
              editable={!isBusy}
              multiline
              onChangeText={setPastedJson}
              placeholder='[{"name":"Bhajan Name","url":"https://external-source/node/12345"},...]'
              placeholderTextColor="#9CA3AF"
              style={styles.textArea}
              textAlignVertical="top"
              value={pastedJson}
            />
            <Pressable
              accessibilityRole="button"
              disabled={isBusy || !pastedJson.trim()}
              onPress={() => void handleAnalyze()}
              style={[styles.primaryButton, (isBusy || !pastedJson.trim()) && styles.disabled]}
            >
              {isAnalyzing ? <ActivityIndicator color="#FFFFFF" size="small" /> : null}
              <Text style={styles.primaryLabel}>{isAnalyzing ? 'Analyzing...' : 'Analyze JSON'}</Text>
            </Pressable>
            {isAnalyzing && analyzeProgress ? (
              <ProgressBar percent={analyzeProgress.percent} label={analyzeProgress.label} detail={`${analyzeProgress.percent}%`} />
            ) : null}
          </>
        ) : null}

        {status === 'preview' ? (
          <View style={styles.previewBox}>
            <Text style={styles.previewTitle}>Review before import</Text>
            <Text style={styles.hintText}>Nothing is saved yet. Check the summary and details, then approve.</Text>
            <View style={styles.statsRow}>
              <View style={styles.statBox}>
                <Text style={[styles.statValue, { color: fg('#15803D') }]}>{createCount}</Text>
                <Text style={styles.statLabel}>To create</Text>
              </View>
              <View style={styles.statBox}>
                <Text style={[styles.statValue, { color: fg('#1D4ED8') }]}>{updateCount}</Text>
                <Text style={styles.statLabel}>To update</Text>
              </View>
              <View style={styles.statBox}>
                <Text style={[styles.statValue, { color: fg('#B91C1C') }]}>{issueCount}</Text>
                <Text style={styles.statLabel}>Skipped</Text>
              </View>
              <View style={styles.statBox}>
                <Text style={styles.statValue}>{plan.length}</Text>
                <Text style={styles.statLabel}>In pasted JSON</Text>
              </View>
            </View>
            {visiblePlan.length === 0 ? (
              <Text style={styles.hintText}>All bhajans in the pasted data already match the database. Nothing to import.</Text>
            ) : null}
            {visiblePlan.length > 0 ? <View style={styles.planList}>
              {visiblePlan.map((item, index) => {
                const rowKey = `${item.key}-${index}`;
                const isExpanded = expandedKey === rowKey;
                const canCompare = item.action === 'update' && Boolean(item.existing) && !item.issue;
                return (
                <View key={rowKey} style={styles.planRow}>
                  <Pressable
                    accessibilityRole={canCompare ? 'button' : undefined}
                    accessibilityState={canCompare ? { expanded: isExpanded } : undefined}
                    disabled={!canCompare}
                    onPress={() => setExpandedKey(isExpanded ? null : rowKey)}
                  >
                    <View style={styles.planHeader}>
                      <Text style={styles.planName}>{item.name}</Text>
                      <Text style={item.issue ? styles.planBadgeSkipped : item.action === 'create' ? styles.planBadgeCreate : styles.planBadgeUpdate}>
                        {item.issue ? 'Skip' : item.action === 'create' ? 'Create' : 'Update'}
                      </Text>
                      {canCompare ? (
                        <View style={styles.pairToggle}>
                          {isExpanded ? <ChevronUp color={fg(colors.muted)} size={15} /> : <ChevronDown color={fg(colors.muted)} size={15} />}
                          <Text style={styles.planToggleText}>{isExpanded ? 'Hide' : 'Compare'}</Text>
                        </View>
                      ) : null}
                    </View>
                    <Text style={styles.planMeta}>{item.url}</Text>
                  </Pressable>
                  {canCompare && isExpanded && item.existing ? (
                    <SongComparison before={item.existing} after={item.payload} />
                  ) : null}
                  {!canCompare && (item.payload.language || item.payload.deity) ? (
                    <Text style={styles.planMeta}>
                      {[item.payload.language, item.payload.deity, item.payload.lyrics ? `${item.payload.lyrics.length} lyrics chars` : null]
                        .filter(Boolean)
                        .join(' · ')}
                    </Text>
                  ) : null}
                  {item.issue ? <Text style={styles.planIssue}>{item.issue}</Text> : null}
                </View>
                );
              })}
            </View> : null}
            <Pressable
              accessibilityRole="button"
              disabled={createCount + updateCount === 0}
              onPress={() => void handleImport()}
              style={[styles.primaryButton, createCount + updateCount === 0 && styles.disabled]}
            >
              <Text style={styles.primaryLabel}>
                Approve and import {createCount + updateCount} song{createCount + updateCount === 1 ? '' : 's'}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setPlan([]);
                setStatus('idle');
              }}
              style={styles.secondaryButton}
            >
              <Text style={styles.secondaryLabel}>Edit JSON</Text>
            </Pressable>
          </View>
        ) : null}

        {criticalError ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorTitle}>Import failed</Text>
            <Text style={styles.errorText}>{criticalError}</Text>
          </View>
        ) : null}

        {status === 'importing' || status === 'completed' ? (
          <View style={styles.progressBox}>
            <View style={styles.progressHeader}>
              <Text style={styles.label}>Progress</Text>
              <Text style={styles.progressPercent}>{percent}%</Text>
            </View>
            <View style={styles.progressTrack}>
              <View style={[styles.progressFill, { width: `${percent}%` }]} />
            </View>
            <View style={styles.statsRow}>
              <View style={styles.statBox}>
                <Text style={styles.statValue}>{progress.processed} / {progress.total}</Text>
                <Text style={styles.statLabel}>Processed</Text>
              </View>
              <View style={styles.statBox}>
                <Text style={[styles.statValue, { color: fg('#15803D') }]}>{progress.created}</Text>
                <Text style={styles.statLabel}>Created</Text>
              </View>
              <View style={styles.statBox}>
                <Text style={[styles.statValue, { color: fg('#1D4ED8') }]}>{progress.updated}</Text>
                <Text style={styles.statLabel}>Updated</Text>
              </View>
              <View style={styles.statBox}>
                <Text style={[styles.statValue, { color: fg('#B91C1C') }]}>{progress.failed}</Text>
                <Text style={styles.statLabel}>Failed</Text>
              </View>
            </View>
            {isImporting && progress.currentSong ? (
              <Text style={styles.currentText}>Processing: {progress.currentSong}</Text>
            ) : null}
            {status === 'completed' ? (
              <View style={styles.successBox}>
                <Text style={styles.successTitle}>Import completed</Text>
                <Text style={styles.successText}>
                  Processed {progress.processed} of {progress.total} songs.
                  {progress.created > 0 ? ` Created ${progress.created} new bhajans.` : ''}
                  {progress.updated > 0 ? ` Updated ${progress.updated} existing bhajans.` : ''}
                  {progress.failed > 0 ? ` ${progress.failed} bhajans failed.` : ''}
                </Text>
              </View>
            ) : null}
            {isImporting ? (
              <Text style={styles.hintText}>Import in progress. Keep this screen open.</Text>
            ) : null}
          </View>
        ) : null}

        {errors.length > 0 ? (
          <View style={styles.errorsBox}>
            <Pressable accessibilityRole="button" onPress={() => setShowErrors((value) => !value)} style={styles.errorsHeader}>
              <Text style={styles.errorsHeaderText}>Errors ({errors.length})</Text>
              {showErrors ? <ChevronUp color="#4B5563" size={18} /> : <ChevronDown color="#4B5563" size={18} />}
            </Pressable>
            {showErrors
              ? errors.map((item, index) => (
                  <View key={`${item.songName}-${index}`} style={styles.errorRow}>
                    <Text style={styles.errorSong}>{item.songName}</Text>
                    <Text style={styles.errorText}>{item.error}</Text>
                  </View>
                ))
              : null}
          </View>
        ) : null}

        {status === 'completed' ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              setStatus('idle');
              setErrors([]);
              setShowErrors(false);
              setPlan([]);
            }}
            style={styles.secondaryButton}
          >
            <Text style={styles.secondaryLabel}>Import more bhajans</Text>
          </Pressable>
        ) : null}
      </ScrollView>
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
  headerTitle: { color: colors.ink, fontSize: 19, flex: 1 },
  content: { padding: 16, paddingBottom: 40, gap: 14 },
  intro: { color: colors.muted, fontSize: 13, lineHeight: 19 },
  infoBox: { backgroundColor: '#EFF6FF', borderWidth: 1, borderColor: '#BFDBFE', borderRadius: 8, padding: 12, gap: 6 },
  infoTitle: { color: '#1E3A8A', fontSize: 13, fontWeight: '700' },
  infoText: { color: '#1D4ED8', fontSize: 12, lineHeight: 18 },
  label: { color: colors.ink, fontSize: 12, fontWeight: '700' },
  urlInput: {
    minHeight: 40,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 8,
    backgroundColor: colors.white,
    paddingHorizontal: 10,
    paddingVertical: 8,
    color: colors.ink,
    fontSize: 12,
  },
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
  progressBox: { borderWidth: 1, borderColor: colors.line, borderRadius: 8, backgroundColor: colors.white, padding: 12, gap: 10 },
  progressHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  progressPercent: { color: '#1D4ED8', fontSize: 12, fontWeight: '700' },
  progressTrack: { height: 10, borderRadius: 999, backgroundColor: '#E5E7EB', overflow: 'hidden' },
  progressFill: { height: 10, borderRadius: 999, backgroundColor: '#2563EB' },
  statsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  statBox: { flexGrow: 1, flexBasis: '22%', minWidth: 70, borderRadius: 6, backgroundColor: '#F9FAFB', padding: 8, alignItems: 'center' },
  statValue: { color: colors.ink, fontSize: 16, fontWeight: '700' },
  statLabel: { color: colors.muted, fontSize: 10, marginTop: 2 },
  currentText: { color: '#1D4ED8', fontSize: 12 },
  successBox: { backgroundColor: '#F0FDF4', borderWidth: 1, borderColor: '#BBF7D0', borderRadius: 8, padding: 10, gap: 4 },
  successTitle: { color: '#166534', fontSize: 13, fontWeight: '700' },
  successText: { color: '#15803D', fontSize: 12, lineHeight: 18 },
  hintText: { color: colors.muted, fontSize: 11, textAlign: 'center' },
  previewBox: { borderWidth: 1, borderColor: colors.line, borderRadius: 8, backgroundColor: colors.white, padding: 12, gap: 10 },
  previewTitle: { color: colors.ink, fontSize: 14, fontWeight: '700' },
  planList: { borderWidth: 1, borderColor: colors.line, borderRadius: 6, overflow: 'hidden' },
  planRow: { paddingHorizontal: 10, paddingVertical: 8, borderTopWidth: 1, borderTopColor: '#F3F4F6', gap: 2 },
  planHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  planName: { color: colors.ink, fontSize: 12, fontWeight: '700', flex: 1 },
  planMeta: { color: colors.muted, fontSize: 11 },
  planIssue: { color: '#B91C1C', fontSize: 11 },
  planBadgeCreate: { color: '#15803D', backgroundColor: '#DCFCE7', borderRadius: 999, paddingHorizontal: 7, paddingVertical: 2, fontSize: 10, fontWeight: '700', overflow: 'hidden' },
  planBadgeUpdate: { color: '#1D4ED8', backgroundColor: '#DBEAFE', borderRadius: 999, paddingHorizontal: 7, paddingVertical: 2, fontSize: 10, fontWeight: '700', overflow: 'hidden' },
  planBadgeSkipped: { color: '#B91C1C', backgroundColor: '#FEE2E2', borderRadius: 999, paddingHorizontal: 7, paddingVertical: 2, fontSize: 10, fontWeight: '700', overflow: 'hidden' },
  planToggleText: { color: colors.muted, fontSize: 11, fontWeight: '600' },
  pairToggle: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  errorBox: { backgroundColor: '#FEF2F2', borderWidth: 1, borderColor: '#FECACA', borderRadius: 8, padding: 12, gap: 4 },
  errorTitle: { color: '#991B1B', fontSize: 13, fontWeight: '700' },
  errorText: { color: '#B91C1C', fontSize: 12, lineHeight: 18 },
  errorsBox: { borderWidth: 1, borderColor: colors.line, borderRadius: 8, overflow: 'hidden', backgroundColor: colors.white },
  errorsHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, paddingVertical: 10, backgroundColor: '#F9FAFB' },
  errorsHeaderText: { color: colors.ink, fontSize: 12, fontWeight: '700' },
  errorRow: { paddingHorizontal: 12, paddingVertical: 8, borderTopWidth: 1, borderTopColor: '#F3F4F6' },
  errorSong: { color: colors.ink, fontSize: 12, fontWeight: '600' },
}));
