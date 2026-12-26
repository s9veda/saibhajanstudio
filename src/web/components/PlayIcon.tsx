import { Play } from 'lucide-react-native';
import { fg } from '@saicommons/drawer';
import { colors } from '../lib/theme';

/** Marks a name that opens a presentation or preview when pressed. */
export function PlayIcon() {
  return <Play color={fg(colors.forest)} fill={fg(colors.forest)} size={10} />;
}
