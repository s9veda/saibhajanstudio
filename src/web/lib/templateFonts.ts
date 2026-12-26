export interface TemplateFontOption {
  label: string;
  /** Stored CSS-style value. The primary family is the bundled family name. */
  value: string;
}

export interface TemplateFontGroup {
  label: string;
  options: TemplateFontOption[];
}

export const DEFAULT_TEMPLATE_FONT_FAMILY = 'Inter';
const DEFAULT_TEMPLATE_FONT_VALUE = 'Inter, sans-serif';

/**
 * Fonts bundled with the app. Each label is also the loaded family name.
 * templateFontAssets.ts loads the matching faces for each family.
 */
const BUNDLED_TEMPLATE_FONTS: TemplateFontOption[] = [
  { label: 'Inter', value: 'Inter, sans-serif' },
  { label: 'Lato', value: 'Lato, sans-serif' },
  { label: 'Montserrat', value: 'Montserrat, sans-serif' },
  { label: 'Poppins', value: 'Poppins, sans-serif' },
  { label: 'Roboto', value: 'Roboto, sans-serif' },
  { label: 'Playfair Display', value: '"Playfair Display", serif' },
  { label: 'Lora', value: 'Lora, serif' },
  { label: 'Merriweather', value: 'Merriweather, serif' },
  { label: 'Oswald', value: 'Oswald, sans-serif' },
  { label: 'Bebas Neue', value: '"Bebas Neue", sans-serif' },
  { label: 'Pacifico', value: 'Pacifico, cursive' },
  { label: 'Dancing Script', value: '"Dancing Script", cursive' },
];

function bundledFontsByLabel(labels: string[]): TemplateFontOption[] {
  return labels.map((label) => {
    const font = BUNDLED_TEMPLATE_FONTS.find((item) => item.label === label);
    if (!font) throw new Error(`Unknown bundled template font: ${label}`);
    return font;
  });
}

export const TEMPLATE_FONT_GROUPS: TemplateFontGroup[] = [
  {
    label: 'Default',
    options: [{ label: 'Default', value: '' }],
  },
  {
    label: 'Sans-Serif',
    options: bundledFontsByLabel(['Inter', 'Lato', 'Montserrat', 'Poppins', 'Roboto']),
  },
  {
    label: 'Serif',
    options: bundledFontsByLabel(['Playfair Display', 'Lora', 'Merriweather']),
  },
  {
    label: 'Display',
    options: bundledFontsByLabel(['Oswald', 'Bebas Neue']),
  },
  {
    label: 'Handwriting',
    options: bundledFontsByLabel(['Pacifico', 'Dancing Script']),
  },
];

function primaryFontToken(fontFamily?: string): string {
  return (fontFamily || '')
    .split(',')[0]
    .replace(/['\"]/g, '')
    .trim()
    .toLowerCase();
}

function findBundledFont(fontFamily?: string): TemplateFontOption | undefined {
  const token = primaryFontToken(fontFamily);
  if (!token) return undefined;
  return BUNDLED_TEMPLATE_FONTS.find((font) => font.label.toLowerCase() === token);
}

/**
 * Resolves a stored fontFamily value (CSS stack or bare name) to the loaded
 * bundled family. Unknown or legacy system fonts fall back to Inter so all
 * platforms use the same font.
 */
export function resolveTemplateFontFamily(fontFamily?: string): string {
  return findBundledFont(fontFamily)?.label || DEFAULT_TEMPLATE_FONT_FAMILY;
}

/** Normalize stored font family strings to the matching font picker option. */
export function resolveTemplateFontValue(fontFamily?: string): string {
  if (!fontFamily?.trim()) return '';
  return findBundledFont(fontFamily)?.value || DEFAULT_TEMPLATE_FONT_VALUE;
}
