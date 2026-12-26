import type { PresentationSession } from './presentation';
import type { Singer } from './singers';

/** Saved sessions store only singer IDs, so names and genders are filled in from the singer list. */
export function withSingerDetails(session: PresentationSession, singers: Singer[]): PresentationSession {
  const singersById = new Map(singers.map((singer) => [singer.id, singer]));
  return {
    ...session,
    items: session.items.map((item) => {
      const singer = item.singerId ? singersById.get(item.singerId) : undefined;
      return singer
        ? { ...item, singerName: singer.name || item.singerName, singerGender: singer.gender || item.singerGender }
        : item;
    }),
  };
}
