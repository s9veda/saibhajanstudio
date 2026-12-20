export interface MergeCandidateSinger {
  id: string;
  name: string;
  email?: string;
  gender?: string;
  centerIds: number[];
  isAdmin?: boolean;
}

export interface MergeCandidatePitch {
  id?: string;
  singerId: string;
  songId: string;
  songName?: string;
  pitch: string;
}

export interface MergeActor {
  id: string;
  role: 'viewer' | 'editor' | 'admin';
  editorFor: number[];
}

export interface MergeTransferPreview {
  pitchId?: string;
  songId: string;
  songName: string;
  singerId: string;
  singerName: string;
  pitch: string;
}

export interface MergeConflictPreview {
  songId: string;
  songName: string;
  keptPitch: string;
  keptSourceName: string;
  deletedPitch: string;
  deletedSingerName: string;
}

export interface SingerMergeAnalysis<TSinger extends MergeCandidateSinger = MergeCandidateSinger> {
  targetSinger: TSinger | null;
  singersToDelete: TSinger[];
  addedCenterIds: number[];
  toTransfer: MergeTransferPreview[];
  conflicts: MergeConflictPreview[];
  toDelete: MergeTransferPreview[];
}

export function canSelectSingerForMerge(singer: MergeCandidateSinger, actor: MergeActor): boolean {
  if (actor.role === 'admin') return true;
  if (actor.role === 'editor') {
    return (
      !singer.isAdmin &&
      singer.centerIds.length > 0 &&
      singer.centerIds.every((id) => actor.editorFor.includes(id))
    );
  }
  return false;
}

export function isSelfAdminDeleted(targetId: string, selectedIds: string[], actor: MergeActor): boolean {
  return actor.role === 'admin' && selectedIds.includes(actor.id) && targetId !== actor.id;
}

export function analyzeSingerMerge<TSinger extends MergeCandidateSinger>({
  targetId,
  selectedIds,
  singers,
  pitches,
}: {
  targetId: string;
  selectedIds: string[];
  singers: TSinger[];
  pitches: MergeCandidatePitch[];
}): SingerMergeAnalysis<TSinger> {
  const selectedSet = new Set(selectedIds);
  const selectedSingers = singers.filter((singer) => selectedSet.has(singer.id));
  const targetSinger = selectedSingers.find((singer) => singer.id === targetId) ?? null;
  if (!targetSinger) {
    return {
      targetSinger: null,
      singersToDelete: [],
      addedCenterIds: [],
      toTransfer: [],
      conflicts: [],
      toDelete: [],
    };
  }

  const singersToDelete = selectedSingers.filter((singer) => singer.id !== targetSinger.id);
  const existingCenters = new Set(targetSinger.centerIds);
  const addedCenterSet = new Set<number>();
  for (const source of singersToDelete) {
    for (const centerId of source.centerIds) {
      if (!existingCenters.has(centerId)) {
        addedCenterSet.add(centerId);
      }
    }
  }

  const keptBySongId = new Map<string, { pitch: string; sourceName: string; isTarget: boolean }>();
  for (const pitch of pitches) {
    if (pitch.singerId === targetSinger.id) {
      keptBySongId.set(pitch.songId, {
        pitch: pitch.pitch,
        sourceName: targetSinger.name,
        isTarget: true,
      });
    }
  }

  const toTransfer: MergeTransferPreview[] = [];
  const conflicts: MergeConflictPreview[] = [];
  const toDelete: MergeTransferPreview[] = [];

  for (const source of singersToDelete) {
    const sourcePitches = pitches.filter((pitch) => pitch.singerId === source.id);
    for (const pitch of sourcePitches) {
      const songName = pitch.songName?.trim() || pitch.songId;
      const item: MergeTransferPreview = {
        pitchId: pitch.id,
        songId: pitch.songId,
        songName,
        singerId: source.id,
        singerName: source.name,
        pitch: pitch.pitch,
      };
      const existing = keptBySongId.get(pitch.songId);
      if (existing) {
        toDelete.push(item);
        conflicts.push({
          songId: pitch.songId,
          songName,
          keptPitch: existing.pitch,
          keptSourceName: existing.sourceName,
          deletedPitch: pitch.pitch,
          deletedSingerName: source.name,
        });
      } else {
        toTransfer.push(item);
        keptBySongId.set(pitch.songId, {
          pitch: pitch.pitch,
          sourceName: source.name,
          isTarget: false,
        });
      }
    }
  }

  return {
    targetSinger,
    singersToDelete,
    addedCenterIds: [...addedCenterSet],
    toTransfer,
    conflicts,
    toDelete,
  };
}
