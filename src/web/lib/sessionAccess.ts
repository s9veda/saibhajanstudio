export interface SessionAccessUser {
  email?: string;
  role: 'viewer' | 'editor' | 'admin';
  centerIds?: number[];
  editorFor?: number[];
}

export interface SessionAccessTarget {
  centerIds?: number[];
  createdBy?: string;
}

function normalizePositiveCenterIds(raw: readonly number[] | undefined | null): number[] {
  if (!Array.isArray(raw)) return [];
  const unique = new Set<number>();
  for (const id of raw) {
    if (Number.isInteger(id) && id > 0) {
      unique.add(id);
    }
  }
  return Array.from(unique);
}

/**
 * Computes the default `centerIds` when a user saves a new presentation from Live:
 * - Admin or signed-out -> `[]` (All Centers)
 * - Viewer -> their assigned `centerIds`
 * - Center editor -> deduplicated union of `editorFor` and `centerIds`
 */
export function resolveDefaultSessionCenterIds(user?: SessionAccessUser | null): number[] {
  if (!user || user.role === 'admin') return [];
  if (user.role === 'viewer') {
    return normalizePositiveCenterIds(user.centerIds);
  }
  return normalizePositiveCenterIds([...(user.editorFor || []), ...(user.centerIds || [])]);
}

/** Filters presentations to those visible to `user` (global `[]`, center-matching, or all for admins). */
export function filterSessionsForUser<T extends SessionAccessTarget>(
  sessions: T[],
  user?: SessionAccessUser | null,
): T[] {
  if (user?.role === 'admin') return sessions;
  if (user) {
    const accessible = new Set<number>([...(user.centerIds || []), ...(user.editorFor || [])]);
    return sessions.filter((session) => {
      const centerIds = session.centerIds || [];
      return centerIds.length === 0 || centerIds.some((centerId) => accessible.has(centerId));
    });
  }
  return sessions.filter((session) => !session.centerIds || session.centerIds.length === 0);
}

/** Returns true when `user` (admin or matching center editor) can edit a presentation's details/centers. */
export function canUserEditSession(
  session: SessionAccessTarget,
  user?: SessionAccessUser | null,
): boolean {
  if (!user) return false;
  if (user.role === 'admin') return true;
  if (user.role === 'editor') {
    const centerIds = session.centerIds || [];
    if (centerIds.length === 0) return true;
    const editorFor = user.editorFor || [];
    return centerIds.some((centerId) => editorFor.includes(centerId));
  }
  return false;
}

/**
 * Toggles `centerId` in `currentCenterIds`, restricting center editors to `allowedCenterIds`
 * while preserving any unrelated center IDs already attached to the presentation.
 */
export function toggleSessionCenterSelection(
  currentCenterIds: readonly number[],
  centerId: number,
  allowedCenterIds?: readonly number[] | null,
): number[] {
  const normalized = normalizePositiveCenterIds(currentCenterIds);
  if (allowedCenterIds && !allowedCenterIds.includes(centerId)) {
    return normalized;
  }
  if (normalized.includes(centerId)) {
    return normalized.filter((id) => id !== centerId);
  }
  return [...normalized, centerId];
}


/**
 * Resolves a presentation's template from the templates accessible to the user:
 * the presentation's own `templateId` when still available, otherwise the global
 * default template, otherwise the first accessible template. There is always a
 * default whenever at least one template is accessible.
 */
export function resolveSessionTemplate<T extends { id: string; isDefault?: boolean }>(
  templateId: string | null | undefined,
  templates: readonly T[],
): T | null {
  if (templateId) {
    const own = templates.find((template) => template.id === templateId);
    if (own) return own;
  }
  return templates.find((template) => template.isDefault) ?? templates[0] ?? null;
}
