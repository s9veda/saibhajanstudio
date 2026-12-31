import { useMemo, useState } from 'react';
import { Search, X } from 'lucide-react-native';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useSongs } from '../contexts/SongsContext';
import { useTranslation } from '../i18n';
import { fetchSong, type Song } from '../lib/songs';
import { colors } from '../lib/theme';
import { Text } from './AppText';
import { fg, themed } from '@saicommons/drawer';

interface TemplateSongPickerModalProps {
  visible: boolean;
  onClose: () => void;
  onSelectSong: (song: Song) => void;
}

export function TemplateSongPickerModal({
  visible,
  onClose,
  onSelectSong,
}: TemplateSongPickerModalProps) {
  const { t } = useTranslation();
  const { songs, isLoading } = useSongs();
  const [query, setQuery] = useState('');
  const [loadingSongId, setLoadingSongId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const filteredSongs = useMemo(() => {
    const term = query.trim().toLowerCase();
    const matches = term
      ? songs.filter((song) =>
          [song.name, song.deity || '', song.language || '']
            .some((value) => value.toLowerCase().includes(term)),
        )
      : songs;
    return matches.slice(0, 40);
  }, [songs, query]);

  async function handlePick(songId: string) {
    setLoadingSongId(songId);
    setError(null);
    try {
      const fullSong = await fetchSong(songId);
      setQuery('');
      onSelectSong(fullSong);
    } catch {
      setError(t('templates.unableToImportSong'));
    } finally {
      setLoadingSongId(null);
    }
  }

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <View style={styles.header}>
            <Text style={styles.title}>{t('templates.importSongTitle')}</Text>
            <Pressable accessibilityRole="button" onPress={onClose} style={styles.closeButton}>
              <X size={18} color={fg(colors.ink)} />
            </Pressable>
          </View>

          <View style={styles.searchRow}>
            <Search size={16} color={fg(colors.muted)} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder={t('templates.importSongPlaceholder')}
              placeholderTextColor={fg(colors.muted)}
              style={styles.searchInput}
              autoFocus
            />
            {query ? (
              <Pressable accessibilityRole="button" accessibilityLabel={t('common.clear')} hitSlop={10} onPress={() => setQuery('')}>
                <X color={fg(colors.muted)} size={15} />
              </Pressable>
            ) : null}
          </View>

          {error ? <Text style={styles.errorText}>{error}</Text> : null}

          {loadingSongId || (isLoading && songs.length === 0) ? (
            <View style={styles.loadingState}>
              <ActivityIndicator size="small" color={fg(colors.forest)} />
              <Text style={styles.loadingText}>{t('templates.loadingSong')}</Text>
            </View>
          ) : filteredSongs.length === 0 ? (
            <Text style={styles.emptyText}>{t('templates.noSongsMatch')}</Text>
          ) : (
            <ScrollView style={styles.list} contentContainerStyle={styles.listContent}>
              {filteredSongs.map((song) => {
                const subtitle = [song.deity, song.language].filter(Boolean).join(' · ');
                return (
                  <Pressable
                    key={song.id}
                    accessibilityRole="button"
                    disabled={loadingSongId !== null}
                    onPress={() => void handlePick(song.id)}
                    style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
                  >
                    <Text numberOfLines={1} style={styles.songName}>
                      {song.name}
                    </Text>
                    {subtitle ? (
                      <Text numberOfLines={1} style={styles.songMeta}>
                        {subtitle}
                      </Text>
                    ) : null}
                  </Pressable>
                );
              })}
            </ScrollView>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = themed(StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(13, 31, 27, 0.5)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    width: '100%',
    maxWidth: 460,
    maxHeight: '80%',
    backgroundColor: colors.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 16,
    gap: 12,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  title: {
    flex: 1,
    color: colors.forestDeep,
    fontSize: 16,
    fontWeight: '700',
  },
  closeButton: {
    padding: 4,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  searchInput: {
    flex: 1,
    color: colors.ink,
    fontSize: 14,
    paddingVertical: 0,
  },
  errorText: {
    color: colors.error,
    fontSize: 13,
    fontWeight: '600',
  },
  loadingState: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 24,
  },
  loadingText: {
    color: colors.muted,
    fontSize: 13,
  },
  emptyText: {
    color: colors.muted,
    fontSize: 13,
    textAlign: 'center',
    paddingVertical: 24,
  },
  list: {
    maxHeight: 340,
  },
  listContent: {
    gap: 8,
  },
  row: {
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: colors.surface,
    gap: 2,
  },
  rowPressed: {
    backgroundColor: colors.sage,
    borderColor: colors.forest,
  },
  songName: {
    color: colors.forestDeep,
    fontSize: 14,
    fontWeight: '600',
  },
  songMeta: {
    color: colors.muted,
    fontSize: 12,
  },
}));
