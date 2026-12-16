import { useCallback, useMemo, useRef, useState } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { ArrowRight, ListMusic, Play, Share2, Trash2 } from 'lucide-react-native';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SearchBar } from '../../components/SearchBar';
import { useAuth } from '../../contexts/AuthContext';
import { useLiveSession, type LiveSessionItem } from '../../contexts/LiveSessionContext';
import { useSongCatalog } from '../../contexts/SongsContext';
import { useTranslation, type TranslateFn } from '../../i18n';
import { compareNames } from '../../lib/alphabetIndex';
import { confirmAction, showAlert } from '../../lib/alerts';
import { colors } from '../../lib/theme';
import { formatCount } from '../../lib/count';
import { SHARE_BASE_URL, shareContent } from '../../lib/shareSong';
import {
  deletePresentationSession,
  fetchPresentationSessions,
  getCachedPresentationSessionsSync,
  type PresentationSession,
} from '../../lib/presentation';

function shareSession(session: PresentationSession, t: TranslateFn) {
  const link = `${SHARE_BASE_URL}/s/${encodeURIComponent(session.id)}`;
  const count = t(session.items.length === 1 ? 'common.songCountOne' : 'common.songCountMany', { count: session.items.length });
  return shareContent({
    message: [`${session.name} (${count})`, t('common.openInApp', { link })].join('\n'),
    title: session.name,
  }, t);
}

export default function PresentationScreen() {
  const { user, isLoading: isAuthLoading } = useAuth();
  const { t } = useTranslation();
  const tRef = useRef(t);
  tRef.current = t;
  const { items: liveItems, isLoading: isLiveLoading, replaceItems } = useLiveSession();
  const { songs } = useSongCatalog();
  const initialSessions = getCachedPresentationSessionsSync();
  const [sessions, setSessions] = useState<PresentationSession[]>(() => initialSessions ?? []);
  const [query, setQuery] = useState('');
  const visibleSessions = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const matching = needle
      ? sessions.filter((session) => `${session.name} ${session.description || ''}`.toLowerCase().includes(needle))
      : sessions;
    return [...matching].sort((first, second) => compareNames(first.name, second.name));
  }, [sessions, query]);
  const accountKey = user?.id || 'public';
  const [loadedForAccount, setLoadedForAccount] = useState<string | null>(() => (initialSessions ? accountKey : null));
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [deletingSessionId, setDeletingSessionId] = useState<string | null>(null);
  const [loadingSessionId, setLoadingSessionId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const isLoading = isAuthLoading || loadedForAccount !== accountKey || isRefreshing;

  function canDeleteSession(session: PresentationSession) {
    if (user?.role === 'admin') return true;
    if (user?.role === 'viewer') return session.createdBy === user.email;
    if (user?.role === 'editor') {
      return !session.centerIds?.length || session.centerIds.some((centerId) => user.editorFor.includes(centerId));
    }
    return false;
  }

  function loadSession(session: PresentationSession) {
    const songById = new Map(songs.map((s) => [s.id, s]));
    const nextItems: LiveSessionItem[] = session.items.map((item) => {
      const song = songById.get(item.songId);
      return {
        songId: item.songId,
        songName: song?.name ?? item.songName ?? 'Bhajan',
        singerId: item.singerId,
        singerName: item.singerName,
        singerGender: item.singerGender,
        pitch: item.pitch,
        language: item.language,
        deity: item.deity,
      };
    });
    const confirmLoad = () => {
      setLoadingSessionId(session.id);
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          void replaceItems(nextItems)
            .then(() => router.navigate('/live'))
            .catch((cause: unknown) => showAlert(t('presentations.unableToLoadLive'), cause instanceof Error ? cause.message : t('common.pleaseTryAgain')))
            .finally(() => setLoadingSessionId(null));
        });
      });
    };

    if (liveItems.length) {
      confirmAction({
        title: t('presentations.loadConfirmTitle'),
        message: t('presentations.loadConfirmBody'),
        cancelLabel: t('common.cancel'),
        confirmLabel: t('common.load'),
        onConfirm: confirmLoad,
      });
    } else {
      confirmLoad();
    }
  }

  function confirmDeleteSession(session: PresentationSession) {
    confirmAction({
      title: t('presentations.deleteConfirmTitle'),
      message: t('presentations.deleteConfirmBody', { name: session.name }),
      cancelLabel: t('common.cancel'),
      confirmLabel: t('common.delete'),
      destructive: true,
      onConfirm: () => {
        setDeletingSessionId(session.id);
        void deletePresentationSession(session.id)
          .then(() => loadSessions())
          .catch((cause: unknown) => showAlert(t('presentations.unableToDelete'), cause instanceof Error ? cause.message : t('common.pleaseTryAgain')))
          .finally(() => setDeletingSessionId(null));
      },
    });
  }

  const loadSessions = useCallback(async () => {
    setIsRefreshing(true);
    setError(null);
    try {
      setSessions(await fetchPresentationSessions({ forceRefresh: true }));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : tRef.current('presentations.unableToLoadBody'));
    } finally {
      setLoadedForAccount(accountKey);
      setIsRefreshing(false);
    }
  }, [accountKey]);

  useFocusEffect(useCallback(() => {
    if (isAuthLoading) return undefined;
    setLoadingSessionId(null);
    let isActive = true;
    void fetchPresentationSessions()
      .then((loadedSessions) => {
        if (isActive) {
          setSessions(loadedSessions);
          setError(null);
        }
      })
      .catch((cause: unknown) => {
        if (isActive) setError(cause instanceof Error ? cause.message : tRef.current('presentations.unableToLoadBody'));
      })
      .finally(() => {
        if (isActive) setLoadedForAccount(accountKey);
      });
    return () => {
      isActive = false;
    };
  }, [accountKey, isAuthLoading]));

  return (
    <View style={styles.screen}>
      <View>
        <View style={styles.header}>
          <Text style={styles.heading}>{t('presentations.heading')}</Text>
          <Text style={styles.intro}>
            {t(sessions.length === 1 ? 'presentations.introOne' : 'presentations.introMany', {
              count: formatCount(visibleSessions.length, sessions.length),
            })}
          </Text>
        </View>
        <SearchBar label={t('search.presentations')} value={query} onChangeText={setQuery} />
      </View>
      <FlatList
        style={styles.sessionList}
        data={visibleSessions}
        keyExtractor={(session) => session.id}
        renderItem={({ item }) => {
          const isLoadingSession = loadingSessionId === item.id;
          return (
            <View style={styles.sessionRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('presentations.presentNamed', { name: item.name, count: item.items.length })}
              onPress={() => router.push({ pathname: '/presentation/[id]', params: { id: item.id } })}
              style={({ pressed }) => [styles.sessionMain, pressed && styles.pressed]}
            >
              <View style={styles.sessionCopy}>
                <Text numberOfLines={1} style={styles.sessionName}>{item.name}</Text>
                <Text numberOfLines={1} style={styles.sessionMeta}>
                  {t(item.items.length === 1 ? 'common.songCountOne' : 'common.songCountMany', { count: item.items.length })}{item.description ? `  ·  ${item.description}` : ''}
                </Text>
              </View>
              <View style={styles.presentButton}>
                <Play color={colors.forest} fill={colors.forest} size={16} strokeWidth={1.8} />
                <Text style={styles.presentLabel}>{t('common.present')}</Text>
              </View>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('presentations.loadToLiveLabel', { name: item.name })}
              accessibilityState={{ disabled: isLiveLoading || loadingSessionId !== null }}
              disabled={isLiveLoading || loadingSessionId !== null}
              onPress={() => loadSession(item)}
              style={[styles.actionButton, (isLiveLoading || loadingSessionId !== null) && styles.disabledAction]}
            >
              {isLoadingSession ? <ActivityIndicator color={colors.forest} size="small" /> : <ListMusic color={colors.forest} size={18} strokeWidth={1.8} />}
              <Text style={styles.actionLabel}>{isLoadingSession ? t('common.loadingShort') : t('presentations.loadToLive')}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('songs.shareNamed', { name: item.name })}
              onPress={() => void shareSession(item, t)}
              style={styles.actionButton}
            >
              <Share2 color={colors.forest} size={18} strokeWidth={1.8} />
              <Text style={styles.actionLabel}>{t('common.share')}</Text>
            </Pressable>
            {canDeleteSession(item) ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('songs.deleteNamed', { name: item.name })}
                accessibilityState={{ disabled: deletingSessionId === item.id }}
                disabled={deletingSessionId === item.id}
                onPress={() => confirmDeleteSession(item)}
                style={styles.deleteButton}
              >
                {deletingSessionId === item.id
                  ? <ActivityIndicator color={colors.rose} size="small" />
                  : <Trash2 color={colors.rose} size={18} strokeWidth={1.8} />}
                <Text style={styles.deleteLabel}>{t('common.delete')}</Text>
              </Pressable>
            ) : null}
            </View>
          );
        }}
        ListEmptyComponent={
          <View style={styles.emptyState}>
            {isLoading ? <ActivityIndicator color={colors.forest} /> : <ArrowRight color={colors.saffron} size={22} />}
            <Text style={styles.emptyTitle}>
              {error ? t('presentations.unableToLoadTitle') : isLoading ? t('presentations.loadingSessions') : t('presentations.noSessionsTitle')}
            </Text>
            <Text style={styles.emptyBody}>
              {error || (isLoading
                ? ''
                : !user
                  ? t('presentations.signedOutEmptyBody')
                  : t('presentations.signedInEmptyBody'))}
            </Text>
          </View>
        }
        contentContainerStyle={styles.listContent}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={() => void loadSessions()} tintColor={colors.forest} />}
        showsVerticalScrollIndicator={false}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  sessionList: { flex: 1 },
  listContent: { flexGrow: 1, backgroundColor: colors.paper, paddingHorizontal: 16, paddingBottom: 16 },
  header: { backgroundColor: colors.forest, paddingHorizontal: 20, paddingTop: 2, paddingBottom: 23 },
  heading: { color: '#E6C08B', fontSize: 25, lineHeight: 30, fontWeight: '700', textAlign: 'center', marginTop: -8 },
  intro: { color: '#C3D2C8', fontSize: 12, lineHeight: 16, marginTop: 3, textAlign: 'center' },
  sessionRow: { minHeight: 64, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 2 },
  sessionMain: { flex: 1, minHeight: 62, flexDirection: 'row', alignItems: 'center' },
  pressed: { opacity: 0.72 },
  sessionCopy: { flex: 1, marginRight: 8 },
  sessionName: { color: colors.ink, fontSize: 13, fontWeight: '600', marginBottom: 2 },
  sessionMeta: { color: colors.muted, fontSize: 10 },
  presentButton: { width: 40, height: 52, alignItems: 'center', justifyContent: 'center', gap: 2 },
  presentLabel: { color: colors.forest, fontSize: 8, lineHeight: 10, fontWeight: '600' },
  actionButton: { width: 40, height: 52, flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 2 },
  actionLabel: { color: colors.forest, fontSize: 8, lineHeight: 10, fontWeight: '600', textAlign: 'center' },
  disabledAction: { opacity: 0.45 },
  deleteButton: { width: 40, height: 52, flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 2 },
  deleteLabel: { color: colors.rose, fontSize: 8, lineHeight: 10, fontWeight: '600' },
  separator: { height: 1, backgroundColor: colors.line },
  emptyState: { alignItems: 'center', paddingHorizontal: 28, paddingVertical: 38 },
  emptyTitle: { color: colors.ink, fontFamily: 'Georgia', fontSize: 18, textAlign: 'center', marginTop: 12 },
  emptyBody: { color: colors.muted, fontSize: 13, lineHeight: 19, textAlign: 'center', marginTop: 7, maxWidth: 280 },
});