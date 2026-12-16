import { Redirect, useLocalSearchParams } from 'expo-router';

export default function SingerRedirectScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  if (typeof id === 'string' && id.trim()) {
    return <Redirect href={{ pathname: '/(tabs)/pitches', params: { singerId: id.trim() } }} />;
  }
  return <Redirect href="/(tabs)/pitches" />;
}
