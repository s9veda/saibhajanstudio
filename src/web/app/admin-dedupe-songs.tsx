import { ArrowLeft, ChevronDown, ChevronUp } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { confirmAction, showAlert } from '../lib/alerts';
import { ProgressBar } from '../components/ProgressBar';
import { SongComparison } from '../components/SongComparison';
import { navigateBackOrReplace } from '../lib/navigation';
import { calculateBodySimilarity, findSimilarSongPairs } from '../lib/songMatcher';
import { fetchSongs, getCachedSongsSync, mergeSongs, type Song } from '../lib/songs';
import { colors } from '../lib/theme';
import { Text } from '../components/AppText';
import { fg, themed } from '@saicommons/drawer';

interface SimilarPair {
  song1: Song;
  song2: Song;
  similarity: number;
  bodySimilarity: number;
}

type DedupeStatus = 'idle' | 'scanning' | 'filtering' | 'ready' | 'merging' | 'error';

const BODY_THRESHOLD = 50;

export default function AdminDedupeSongsScreen() {
  const [songs, setSongs] = useState<Song[]>(() => getCachedSongsSync() ?? []);
  const [loadingSongs, setLoadingSongs] = useState(songs.length === 0);
  const [status, setStatus] = useState<DedupeStatus>('idle');
  const [pairs, setPairs] = useState<SimilarPair[]>([]);
  const [threshold, setThreshold] = useState(85);
  const [error, setError] = useState<string | null>(null);
  const [mergedCount, setMergedCount] = useState(0);
  const [scanProgress, setScanProgress] = useState<{ current: number; total: number } | null>(null);
  const [expandedKey, setExpandedKey] = useState<string | null>(null);

  useEffect(() => {
    if (songs.length > 0) return undefined;
    let active = true;
    void fetchSongs({ forceRefresh: true })
      .then((loaded) => {
        if (!active) return;
        setSongs(loaded);
        setError(null);
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : 'Unable to load bhajans.');
      })
      .finally(() => {
        if (active) setLoadingSongs(false);
      });
    return () => {
      active = false;
    };
    // Run once on mount using the initial cached song count.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleScan = useCallback(async () => {
    if (songs.length < 2) {
      setError('Need at least 2 bhajans to scan for duplicates.');
      return;
    }
    setStatus('scanning');
    setError(null);
    setPairs([]);
    setExpandedKey(null);
    setMergedCount(0);
    const total = (songs.length * (songs.length - 1)) / 2;
    setScanProgress({ current: 0, total });
    try {
      await new Promise((resolve) => setTimeout(resolve, 50));
      const found = await findSimilarSongPairs(songs, threshold, (current, tot) => {
        setScanProgress({ current, total: tot });
      });
      setScanProgress(null);

      if (found.length === 0) {
        setPairs([]);
        setStatus('ready');
        return;
      }

      setStatus('filtering');
      const filtered: SimilarPair[] = [];
      for (const pair of found) {
        const body1 = (pair.song1.lyrics ?? '').trim();
        const body2 = (pair.song2.lyrics ?? '').trim();
        if (!body1 || !body2) continue;
        const bodySimilarity = calculateBodySimilarity(body1, body2);
        if (bodySimilarity >= BODY_THRESHOLD) {
          filtered.push({ ...pair, bodySimilarity });
        }
      }
      setPairs(filtered);
      setStatus('ready');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Scan failed.');
      setStatus('error');
      setScanProgress(null);
    } finally {
      setScanProgress(null);
    }
  }, [songs, threshold]);

  const handleMerge = useCallback(
    (target: Song, duplicate: Song) => {
      confirmAction({
        title: 'Merge bhajans?',
        message: `Merge "${duplicate.name}" into "${target.name}"? Pitches and session items move to the kept bhajan, then the duplicate is deleted.`,
        confirmLabel: 'Merge',
        cancelLabel: 'Cancel',
        destructive: true,
        onConfirm: async () => {
          setStatus('merging');
          setError(null);
          try {
            await mergeSongs(target.id, duplicate.id);
            setPairs((current) => current.filter((pair) => pair.song1.id !== duplicate.id && pair.song2.id !== duplicate.id));
            setMergedCount((count) => count + 1);
            setSongs((current) => current.filter((song) => song.id !== duplicate.id));
          } catch (cause) {
            showAlert('Merge failed', cause instanceof Error ? cause.message : 'Failed to merge bhajans.');
          } finally {
            setStatus('ready');
          }
        },
      });
    },
    [],
  );

  const scanPercent = scanProgress && scanProgress.total > 0
    ? Math.round((scanProgress.current / scanProgress.total) * 100)
    : 0;

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'left', 'right', 'bottom']}>
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => navigateBackOrReplace('/')} style={styles.backButton}>
          <ArrowLeft color={fg(colors.ink)} size={22} />
        </Pressable>
        <Text style={styles.headerTitle}>Deduplicate Bhajans</Text>
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.intro}>
          Find and merge songs that look similar (for example, Om Sai Ram and Om Sai Rama). Pairs must match by
          name and have lyrics at least 50% similar. Choose which song to keep; the other is merged into it.
        </Text>

        <View style={styles.scanBox}>
          <Text style={styles.scanTitle}>Scan for similar bhajans</Text>
          <Text style={styles.scanText}>{songs.length} songs loaded.</Text>
          <View style={styles.thresholdRow}>
            <Text style={styles.label}>Name similarity threshold</Text>
            <View style={styles.thresholdOptions}>
              {[80, 85, 90, 95].map((value) => (
                <Pressable
                  key={value}
                  accessibilityRole="button"
                  accessibilityState={{ selected: threshold === value }}
                  disabled={status === 'scanning' || status === 'filtering'}
                  onPress={() => setThreshold(value)}
                  style={[styles.thresholdChip, threshold === value && styles.thresholdChipActive]}
                >
                  <Text style={[styles.thresholdChipText, threshold === value && styles.thresholdChipTextActive]}>{value}%</Text>
                </Pressable>
              ))}
            </View>
          </View>
          <Pressable
            accessibilityRole="button"
            disabled={status === 'scanning' || status === 'filtering' || status === 'merging' || songs.length < 2 || loadingSongs}
            onPress={() => void handleScan()}
            style={[styles.primaryButton, (status === 'scanning' || status === 'filtering' || status === 'merging' || songs.length < 2 || loadingSongs) && styles.disabled]}
          >
            {status === 'scanning' || status === 'filtering' || loadingSongs ? <ActivityIndicator color="#FFFFFF" size="small" /> : null}
            <Text style={styles.primaryLabel}>
              {loadingSongs
                ? 'Loading bhajans...'
                : status === 'filtering'
                  ? 'Checking lyrics...'
                  : status === 'scanning'
                    ? 'Scanning...'
                    : 'Find Similar Bhajans'}
            </Text>
          </Pressable>
        </View>

        {error ? <Text style={styles.errorText}>{error}</Text> : null}

        {status === 'scanning' && scanProgress ? (
          <View style={styles.progressBox}>
            <ProgressBar
              label={`Comparing ${songs.length} bhajans...`}
              detail={`${scanPercent}%`}
              percent={scanPercent}
            />
            <Text style={styles.progressDetail}>
              {scanProgress.current.toLocaleString()} of {scanProgress.total.toLocaleString()} comparisons
            </Text>
          </View>
        ) : null}

        {status === 'merging' ? (
          <View style={styles.progressBox}>
            <Text style={styles.progressLabel}>Merging bhajans...</Text>
          </View>
        ) : null}

        {status === 'ready' && pairs.length === 0 && !error ? (
          <View style={styles.emptyBox}>
            <Text style={styles.emptyText}>No similar bhajan pairs to merge (name match and lyrics at least 50%). Try a lower name threshold.</Text>
          </View>
        ) : null}

        {pairs.length > 0 ? (
          <View style={styles.pairsBox}>
            <Text style={styles.pairsHeading}>
              {pairs.length} similar pair{pairs.length === 1 ? '' : 's'} found{mergedCount > 0 ? ` (${mergedCount} merged)` : ''}
            </Text>
            {pairs.map((pair) => {
              const pairKey = `${pair.song1.id}-${pair.song2.id}`;
              const isExpanded = expandedKey === pairKey;
              return (
              <View key={pairKey} style={styles.pairCard}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ expanded: isExpanded }}
                  onPress={() => setExpandedKey(isExpanded ? null : pairKey)}
                  style={styles.pairInfo}
                >
                  <View style={styles.pairTitleRow}>
                    <Text style={styles.pairSongName}>{pair.song1.name}</Text>
                    <Text style={styles.pairBadge}>{pair.similarity}% name</Text>
                    <Text style={styles.pairBadgeBody}>body {pair.bodySimilarity}%</Text>
                    <View style={styles.pairToggle}>
                      {isExpanded ? <ChevronUp color={fg(colors.muted)} size={15} /> : <ChevronDown color={fg(colors.muted)} size={15} />}
                      <Text style={styles.pairToggleText}>{isExpanded ? 'Hide details' : 'Compare'}</Text>
                    </View>
                  </View>
                  <Text style={styles.pairVs}>vs {pair.song2.name}</Text>
                </Pressable>
                {isExpanded ? (
                  <SongComparison before={pair.song1} after={pair.song2} beforeLabel="First bhajan" afterLabel="Second bhajan" />
                ) : null}
                <View style={styles.pairActions}>
                  <Pressable
                    accessibilityRole="button"
                    disabled={status === 'merging'}
                    onPress={() => handleMerge(pair.song1, pair.song2)}
                    style={[styles.keepButton, status === 'merging' && styles.disabled]}
                  >
                    <Text style={styles.keepButtonText}>Keep first</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    disabled={status === 'merging'}
                    onPress={() => handleMerge(pair.song2, pair.song1)}
                    style={[styles.keepButton, status === 'merging' && styles.disabled]}
                  >
                    <Text style={styles.keepButtonText}>Keep second</Text>
                  </Pressable>
                </View>
              </View>
              );
            })}
          </View>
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
  scanBox: { borderWidth: 1, borderColor: '#BFDBFE', backgroundColor: '#EFF6FF', borderRadius: 8, padding: 12, gap: 10 },
  scanTitle: { color: '#1E3A8A', fontSize: 14, fontWeight: '700' },
  scanText: { color: '#1D4ED8', fontSize: 12 },
  thresholdRow: { gap: 6 },
  label: { color: '#1E3A8A', fontSize: 12, fontWeight: '700' },
  thresholdOptions: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  thresholdChip: { borderWidth: 1, borderColor: '#93C5FD', borderRadius: 6, paddingHorizontal: 10, paddingVertical: 5, backgroundColor: '#FFFFFF' },
  thresholdChipActive: { backgroundColor: '#2563EB', borderColor: '#2563EB' },
  thresholdChipText: { color: '#1D4ED8', fontSize: 12, fontWeight: '700' },
  thresholdChipTextActive: { color: '#FFFFFF' },
  primaryButton: {
    minHeight: 42,
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
    backgroundColor: colors.forest,
  },
  primaryLabel: { color: colors.white, fontSize: 13, fontWeight: '700' },
  disabled: { opacity: 0.45 },
  errorText: { color: colors.rose, fontSize: 12, lineHeight: 18 },
  progressBox: { borderWidth: 1, borderColor: '#BFDBFE', backgroundColor: '#EFF6FF', borderRadius: 8, padding: 12, gap: 6 },
  progressHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  progressLabel: { color: '#1E3A8A', fontSize: 12, fontWeight: '600' },
  progressPercent: { color: '#1D4ED8', fontSize: 12, fontWeight: '700' },
  progressTrack: { height: 8, borderRadius: 999, backgroundColor: '#BFDBFE', overflow: 'hidden' },
  progressFill: { height: 8, borderRadius: 999, backgroundColor: '#2563EB' },
  progressDetail: { color: '#1D4ED8', fontSize: 11 },
  emptyBox: { borderWidth: 1, borderColor: colors.line, borderRadius: 8, padding: 14, backgroundColor: colors.white },
  emptyText: { color: colors.muted, fontSize: 12, textAlign: 'center' },
  pairsBox: { gap: 10 },
  pairsHeading: { color: colors.ink, fontSize: 13, fontWeight: '700' },
  pairCard: { borderWidth: 1, borderColor: colors.line, borderRadius: 8, backgroundColor: colors.white, padding: 12, gap: 10 },
  pairInfo: { gap: 4 },
  pairTitleRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  pairSongName: { color: colors.ink, fontSize: 13, fontWeight: '600', flexShrink: 1 },
  pairBadge: { color: '#1D4ED8', backgroundColor: '#DBEAFE', borderRadius: 999, paddingHorizontal: 7, paddingVertical: 2, fontSize: 10, fontWeight: '700', overflow: 'hidden' },
  pairBadgeBody: { color: '#374151', backgroundColor: '#F3F4F6', borderRadius: 999, paddingHorizontal: 7, paddingVertical: 2, fontSize: 10, fontWeight: '600', overflow: 'hidden' },
  pairVs: { color: colors.muted, fontSize: 12 },
  pairActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  keepButton: { borderRadius: 6, backgroundColor: '#16A34A', paddingHorizontal: 12, paddingVertical: 7 },
  keepButtonText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  pairToggle: { flexDirection: 'row', alignItems: 'center', gap: 3, marginLeft: 'auto' },
  pairToggleText: { color: colors.muted, fontSize: 11, fontWeight: '600' },
}));
