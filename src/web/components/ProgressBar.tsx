import { StyleSheet, View } from 'react-native';
import { Text } from './AppText';
import { themed } from '@saicommons/drawer';

interface ProgressBarProps {
  percent: number;
  label?: string;
  detail?: string;
}

export function ProgressBar({ percent, label, detail }: ProgressBarProps) {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  return (
    <View style={styles.box}>
      {label || detail ? (
        <View style={styles.header}>
          {label ? <Text style={styles.label}>{label}</Text> : <View />}
          {detail ? <Text style={styles.detail}>{detail}</Text> : null}
        </View>
      ) : null}
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${clamped}%` }]} />
      </View>
    </View>
  );
}

const styles = themed(StyleSheet.create({
  box: { borderWidth: 1, borderColor: '#B3DEDE', backgroundColor: '#EBF7F7', borderRadius: 8, padding: 12, gap: 6 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  label: { color: '#005757', fontSize: 12, fontWeight: '600', flexShrink: 1 },
  detail: { color: '#006D6D', fontSize: 11, fontWeight: '700' },
  track: { height: 8, borderRadius: 999, backgroundColor: '#B3DEDE', overflow: 'hidden' },
  fill: { height: 8, borderRadius: 999, backgroundColor: '#008B8B' },
}));
