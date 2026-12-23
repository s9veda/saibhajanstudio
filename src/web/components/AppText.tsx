import { StyleSheet, Text as RNText, type TextProps, type TextStyle } from 'react-native';

const INTER_BY_WEIGHT: Record<string, string> = {
  '100': 'Inter_100Thin',
  '200': 'Inter_200ExtraLight',
  '300': 'Inter_300Light',
  '400': 'Inter_400Regular',
  normal: 'Inter_400Regular',
  '500': 'Inter_500Medium',
  '600': 'Inter_600SemiBold',
  '700': 'Inter_700Bold',
  bold: 'Inter_700Bold',
  '800': 'Inter_800ExtraBold',
  '900': 'Inter_900Black',
};

export function interFontFamily(fontWeight?: string | number): string {
  if (fontWeight === undefined || fontWeight === null) return 'Inter_400Regular';
  return INTER_BY_WEIGHT[String(fontWeight)] || 'Inter_400Regular';
}

/** Text with the app default Inter font. Explicit fontFamily values (such as slide fonts) win. */
export function Text({ style, ...rest }: TextProps) {
  const flat = StyleSheet.flatten(style) as TextStyle | undefined;
  if (flat?.fontFamily) {
    return <RNText {...rest} style={style} />;
  }
  const { fontWeight, ...restStyle } = flat ?? {};
  return <RNText {...rest} style={[restStyle, { fontFamily: interFontFamily(fontWeight) }]} />;
}
