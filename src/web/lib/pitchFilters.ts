import type { Singer, SingerSongPitch } from './singers';

export function resolveInitialPitchFilters(songId?: string, singerId?: string): {
  songId: string;
  singerId: string;
  scope: 'mine' | 'all';
  sortBy: 'song' | 'singer';
} {
  const normalizedSongId = typeof songId === 'string' ? songId.trim() : '';
  if (normalizedSongId) {
    return {
      songId: normalizedSongId,
      singerId: '',
      scope: 'all',
      sortBy: 'song',
    };
  }
  const normalizedSingerId = typeof singerId === 'string' ? singerId.trim() : '';
  if (normalizedSingerId) {
    return {
      songId: '',
      singerId: normalizedSingerId,
      scope: 'all',
      sortBy: 'singer',
    };
  }
  return {
    songId: '',
    singerId: '',
    scope: 'mine',
    sortBy: 'singer',
  };
}

export function getAccessibleSingerIds(
  singers: Pick<Singer, 'id' | 'centerIds'>[],
  user: { id: string; role: string; centerIds: number[]; editorFor: number[] } | null | undefined,
): Set<string> {
  if (!user) return new Set();
  if (user.role === 'admin') {
    return new Set(singers.map((singer) => singer.id));
  }
  const accessibleCenterIds = user.role === 'editor' ? user.editorFor : user.centerIds;
  return new Set(
    singers
      .filter((singer) => singer.centerIds.some((centerId) => accessibleCenterIds.includes(centerId)))
      .map((singer) => singer.id),
  );
}

export function countAccessiblePitchesBySong(
  pitches: Pick<SingerSongPitch, 'songId' | 'singerId'>[],
  singers: Pick<Singer, 'id' | 'centerIds'>[],
  user: { id: string; role: string; centerIds: number[]; editorFor: number[] } | null | undefined,
): Map<string, number> {
  const counts = new Map<string, number>();
  if (!user) return counts;

  const isAdmin = user.role === 'admin';
  const accessibleSingerIds = isAdmin ? null : getAccessibleSingerIds(singers, user);

  for (const pitch of pitches) {
    if (!isAdmin) {
      const canSee = singers.length > 0
        ? Boolean(accessibleSingerIds?.has(pitch.singerId))
        : pitch.singerId === user.id;
      if (!canSee) continue;
    }
    counts.set(pitch.songId, (counts.get(pitch.songId) || 0) + 1);
  }

  return counts;
}
