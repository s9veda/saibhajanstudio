import { Text as RNText, type TextProps } from 'react-native';
import { DEFAULT_TEMPLATE_FONT_FAMILY } from '../lib/templateFonts';

/** Text with the app default Inter font. Explicit fontFamily values (such as slide fonts) win. */
export function Text({ style, ...rest }: TextProps) {
  return <RNText {...rest} style={[{ fontFamily: DEFAULT_TEMPLATE_FONT_FAMILY }, style]} />;
}
