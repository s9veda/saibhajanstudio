import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, GitMerge, MailX, X } from 'lucide-react-native';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useTranslation } from '../i18n';
import { singerNameColor } from '../lib/singerColors';
import { analyzeSingerMerge, isSelfAdminDeleted } from '../lib/singerMerge';
import type { AccountCenter, Singer, SingerSongPitch, SingerUser } from '../lib/singers';
import { colors } from '../lib/theme';
import { CenterBadge } from './CenterBadge';
import { Text } from './AppText';

interface SingerMergeModalProps {
  selectedSingers: Singer[];
  pitches: SingerSongPitch[];
  centers: AccountCenter[];
  user: SingerUser;
  onClose: () => void;
  onConfirm: (targetSingerId: string, singerIdsToMerge: string[]) => Promise<void>;
}

export function SingerMergeModal({
  selectedSingers,
  pitches,
  centers,
  user,
  onClose,
  onConfirm,
}: SingerMergeModalProps) {
  const { t } = useTranslation();
  const [targetId, setTargetId] = useState<string>(() =>
    user.role === 'admin' && selectedSingers.some((s) => s.id === user.id) ? user.id : '',
  );
  const [isMerging, setIsMerging] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedIds = useMemo(() => selectedSingers.map((s) => s.id), [selectedSingers]);
  const selfAdminBlocked = Boolean(targetId && isSelfAdminDeleted(targetId, selectedIds, user));

  const pitchCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const pitch of pitches) {
      counts.set(pitch.singerId, (counts.get(pitch.singerId) || 0) + 1);
    }
    return counts;
  }, [pitches]);

  const analysis = useMemo(
    () =>
      analyzeSingerMerge({
        targetId,
        selectedIds,
        singers: selectedSingers,
        pitches,
      }),
    [targetId, selectedIds, selectedSingers, pitches],
  );

  const centerById = useMemo(
    () => new Map(centers.map((center) => [center.id, center])),
    [centers],
  );

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isMerging) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isMerging, onClose]);

  async function handleConfirm() {
    if (!analysis.targetSinger || analysis.singersToDelete.length === 0 || selfAdminBlocked) return;
    setError(null);
    setIsMerging(true);
    try {
      await onConfirm(
        analysis.targetSinger.id,
        analysis.singersToDelete.map((s) => s.id),
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('singers.mergeFailed'));
    } finally {
      setIsMerging(false);
    }
  }

  return (
    <Modal animationType="fade" onRequestClose={() => { if (!isMerging) onClose(); }} presentationStyle="overFullScreen" transparent visible>
      <View style={styles.backdrop}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('common.close')}
          disabled={isMerging}
          onPress={onClose}
          style={styles.scrim}
        />
        <View style={styles.dialog}>
          <View style={styles.header}>
            <View style={styles.titleRow}>
              <GitMerge color={colors.forest} size={20} strokeWidth={2} />
              <Text accessibilityRole="header" style={styles.title}>{t('singers.mergeTitle')}</Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('common.close')}
              disabled={isMerging}
              onPress={onClose}
              style={styles.closeButton}
            >
              <X color={colors.ink} size={19} />
            </Pressable>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
            <View style={styles.warningBox}>
              <AlertTriangle color={colors.rose} size={16} strokeWidth={2} />
              <Text style={styles.warningText}>{t('singers.mergeWarning')}</Text>
            </View>

            <Text style={styles.sectionLabel}>{t('singers.mergeSelectPrimary')}</Text>
            <View style={styles.candidateList}>
              {selectedSingers.map((singer) => {
                const selected = targetId === singer.id;
                const songCount = pitchCounts.get(singer.id) || 0;
                const hasEmail = Boolean(singer.email?.trim());
                const singerCenters = singer.centerIds
                  .map((id) => centerById.get(id))
                  .filter((center): center is AccountCenter => Boolean(center));
                return (
                  <Pressable
                    key={singer.id}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                    onPress={() => setTargetId(singer.id)}
                    style={[styles.candidateCard, selected && styles.candidateCardSelected]}
                  >
                    <View style={[styles.radioOuter, selected && styles.radioOuterSelected]}>
                      {selected ? <View style={styles.radioInner} /> : null}
                    </View>
                    <View style={styles.candidateCopy}>
                      <View style={styles.candidateHeader}>
                        <Text numberOfLines={1} style={[styles.candidateName, { color: singerNameColor(singer.gender) }]}>
                          {singer.name}
                        </Text>
                        <Text style={styles.pitchPill}>
                          {t(songCount === 1 ? 'common.songCountOne' : 'common.songCountMany', { count: songCount })}
                        </Text>
                      </View>
                      <View style={styles.metaRow}>
                        {hasEmail ? (
                          <Text numberOfLines={1} style={styles.candidateEmail}>{singer.email}</Text>
                        ) : (
                          <View style={styles.noEmailBadge}>
                            <MailX color={colors.error} size={11} strokeWidth={2} />
                            <Text style={styles.noEmailText}>{t('singers.noEmail')}</Text>
                          </View>
                        )}
                      </View>
                      {singerCenters.length > 0 ? (
                        <View style={styles.centerBadges}>
                          {singerCenters.map((center) => (
                            <CenterBadge key={center.id} name={center.name} color={center.badgeTextColor} />
                          ))}
                        </View>
                      ) : null}
                    </View>
                  </Pressable>
                );
              })}
            </View>

            {selfAdminBlocked ? (
              <View style={styles.errorBox}>
                <Text style={styles.errorText}>{t('singers.mergeCannotDeleteSelfAdmin')}</Text>
              </View>
            ) : null}

            {analysis.targetSinger && !selfAdminBlocked ? (
              <View style={styles.previewBox}>
                <Text style={styles.previewSectionTitle}>
                  {t('singers.mergeToDeleteTitle', { count: analysis.singersToDelete.length })}
                </Text>
                <Text style={styles.deleteNames}>
                  {analysis.singersToDelete.map((s) => s.name).join(', ')}
                </Text>

                {analysis.addedCenterIds.length > 0 ? (
                  <View style={styles.previewBlock}>
                    <Text style={styles.previewSectionTitle}>{t('singers.mergeCentersAdded')}</Text>
                    <View style={styles.centerBadges}>
                      {analysis.addedCenterIds.map((centerId) => {
                        const center = centerById.get(centerId);
                        return center ? (
                          <CenterBadge key={centerId} name={center.name} color={center.badgeTextColor} />
                        ) : (
                          <CenterBadge key={centerId} name={t('singers.centerFallback', { id: centerId })} />
                        );
                      })}
                    </View>
                  </View>
                ) : null}

                <View style={styles.previewBlock}>
                  <Text style={styles.previewSectionTitle}>
                    {t('singers.mergePitchesToTransfer', { count: analysis.toTransfer.length })}
                  </Text>
                  {analysis.toTransfer.length > 0 ? (
                    <View style={styles.transferList}>
                      {analysis.toTransfer.slice(0, 12).map((item, idx) => (
                        <Text key={item.pitchId || `${item.songId}-${idx}`} numberOfLines={1} style={styles.transferItem}>
                          • {item.songName} ({item.pitch}) ← {item.singerName}
                        </Text>
                      ))}
                      {analysis.toTransfer.length > 12 ? (
                        <Text style={styles.moreText}>
                          +{analysis.toTransfer.length - 12} more
                        </Text>
                      ) : null}
                    </View>
                  ) : (
                    <Text style={styles.mutedText}>{t('singers.mergeNoPitchesToTransfer')}</Text>
                  )}
                </View>

                {analysis.conflicts.length > 0 ? (
                  <View style={styles.conflictBox}>
                    <Text style={styles.conflictTitle}>
                      {t('singers.mergeConflictsTitle', { count: analysis.conflicts.length })}
                    </Text>
                    {analysis.conflicts.slice(0, 10).map((conflict, idx) => (
                      <Text key={`${conflict.songId}-${idx}`} style={styles.conflictItem}>
                        • {t('singers.mergeConflictItem', {
                          song: conflict.songName,
                          keptPitch: conflict.keptPitch,
                          deletedPitch: conflict.deletedPitch,
                          singer: conflict.deletedSingerName,
                        })}
                      </Text>
                    ))}
                    {analysis.conflicts.length > 10 ? (
                      <Text style={styles.conflictMore}>
                        +{analysis.conflicts.length - 10} more
                      </Text>
                    ) : null}
                  </View>
                ) : null}

                {analysis.toDelete.length > 0 ? (
                  <Text style={styles.deleteSummary}>
                    {t('singers.mergeDuplicatesDeleted', { count: analysis.toDelete.length })}
                  </Text>
                ) : null}

                <Text style={styles.sessionNote}>{t('singers.mergeSessionsNote')}</Text>
              </View>
            ) : null}

            {error ? (
              <View style={styles.errorBox}>
                <Text style={styles.errorText}>{error}</Text>
              </View>
            ) : null}
          </ScrollView>

          <View style={styles.footer}>
            <Pressable
              accessibilityRole="button"
              disabled={isMerging}
              onPress={onClose}
              style={[styles.secondaryBtn, isMerging && styles.disabled]}
            >
              <Text style={styles.secondaryBtnText}>{t('common.cancel')}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              disabled={!analysis.targetSinger || selfAdminBlocked || isMerging}
              onPress={() => void handleConfirm()}
              style={[
                styles.confirmBtn,
                (!analysis.targetSinger || selfAdminBlocked || isMerging) && styles.disabled,
              ]}
            >
              {isMerging ? (
                <ActivityIndicator color={colors.white} size="small" />
              ) : (
                <GitMerge color={colors.white} size={16} />
              )}
              <Text style={styles.confirmBtnText}>
                {isMerging ? t('singers.merging') : t('singers.mergeConfirm')}
              </Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
    backgroundColor: 'rgba(16, 29, 23, 0.54)',
  },
  scrim: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  dialog: {
    width: '100%',
    maxWidth: 560,
    maxHeight: '88%',
    backgroundColor: colors.paper,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.line,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
    backgroundColor: colors.surface,
  },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { color: colors.ink, fontSize: 19, fontWeight: '700' },
  closeButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.paper,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: { padding: 18, gap: 10 },
  warningBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    padding: 11,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E5B4AE',
    backgroundColor: '#FDF2F0',
  },
  warningText: { flex: 1, color: colors.rose, fontSize: 12, lineHeight: 17, fontWeight: '500' },
  sectionLabel: { color: colors.muted, fontSize: 10, fontWeight: '700', letterSpacing: 0.8, marginTop: 4 },
  candidateList: { gap: 8 },
  candidateCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: 11,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
  candidateCardSelected: {
    borderColor: colors.forest,
    backgroundColor: colors.sage,
  },
  radioOuter: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    borderColor: colors.muted,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  radioOuterSelected: { borderColor: colors.forest },
  radioInner: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.forest },
  candidateCopy: { flex: 1, minWidth: 0, gap: 3 },
  candidateHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  candidateName: { fontSize: 14, fontWeight: '600', flexShrink: 1 },
  pitchPill: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.forestDeep,
    backgroundColor: '#DCE8DF',
    borderRadius: 10,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  metaRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  candidateEmail: { color: colors.muted, fontSize: 11 },
  noEmailBadge: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  noEmailText: { color: colors.error, fontSize: 10, fontWeight: '600' },
  centerBadges: { flexDirection: 'row', flexWrap: 'wrap', gap: 5, marginTop: 3 },
  previewBox: {
    padding: 12,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    gap: 4,
    marginTop: 4,
  },
  previewBlock: { marginTop: 8 },
  previewSectionTitle: { color: colors.ink, fontSize: 12, fontWeight: '700' },
  deleteNames: { color: colors.rose, fontSize: 12, lineHeight: 17 },
  transferList: { marginTop: 3, gap: 2 },
  transferItem: { color: colors.forestDeep, fontSize: 11, lineHeight: 16 },
  moreText: { color: colors.muted, fontSize: 11, fontStyle: 'italic', marginTop: 2 },
  mutedText: { color: colors.muted, fontSize: 11, marginTop: 2 },
  conflictBox: {
    marginTop: 8,
    padding: 9,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: '#E5C38A',
    backgroundColor: '#FDF7EA',
    gap: 2,
  },
  conflictTitle: { color: '#8F5C17', fontSize: 11, fontWeight: '700', marginBottom: 2 },
  conflictItem: { color: '#784C12', fontSize: 11, lineHeight: 16 },
  conflictMore: { color: '#8F5C17', fontSize: 11, fontStyle: 'italic' },
  deleteSummary: { color: colors.rose, fontSize: 11, fontWeight: '600', marginTop: 6 },
  sessionNote: { color: colors.muted, fontSize: 11, fontStyle: 'italic', marginTop: 6 },
  errorBox: {
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E5B4AE',
    backgroundColor: '#FDF2F0',
  },
  errorText: { color: colors.rose, fontSize: 12, lineHeight: 17 },
  footer: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    backgroundColor: colors.surface,
  },
  secondaryBtn: {
    flex: 1,
    minHeight: 42,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.paper,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: { color: colors.ink, fontSize: 13, fontWeight: '600' },
  confirmBtn: {
    flex: 1,
    minHeight: 42,
    borderRadius: 8,
    backgroundColor: colors.rose,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  confirmBtnText: { color: colors.white, fontSize: 13, fontWeight: '700' },
  disabled: { opacity: 0.45 },
});
