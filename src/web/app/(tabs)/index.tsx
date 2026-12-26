import { View } from 'react-native';
import { SongLibrary } from '../../components/SongLibrary';
import { colors } from '../../lib/theme';
import { bg } from '@saicommons/drawer';

export default function DiscoverScreen() {
  return (
    <View style={{ flex: 1, backgroundColor: bg(colors.forest) }}>
      <SongLibrary skipExitConfirm />
    </View>
  );
}