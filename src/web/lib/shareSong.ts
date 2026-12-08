import { Share } from 'react-native';
import { formatReferencePitch } from './pitch';
import type { Song } from './songs';

export const SHARE_BASE_URL = 'https://saisongs.org';

export function shareSong(song: Song) {
  const pitches = [
    song.refGents ? `Gents: ${formatReferencePitch(song.refGents)}` : null,
    song.refLadies ? `Ladies: ${formatReferencePitch(song.refLadies)}` : null,
  ].filter(Boolean).join(' • ');
  // Custom-scheme URLs are not linkified by WhatsApp and similar apps, so share an https link.
  const link = `${SHARE_BASE_URL}/song/${encodeURIComponent(song.id)}`;
  const message = [song.name, pitches, `Open in Sai Bhajan Studio: ${link}`, song.externalSourceUrl].filter(Boolean).join('\n');
  return Share.share({ message });
}
