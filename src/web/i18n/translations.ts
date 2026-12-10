import en, { type AppTranslations } from './translations/en/app';
import es from './translations/es/app';
import hi from './translations/hi/app';
import fr from './translations/fr/app';
import it from './translations/it/app';
import ru from './translations/ru/app';
import te from './translations/te/app';
import ta from './translations/ta/app';

export const translations = { en, es, hi, fr, it, ru, te, ta } satisfies Record<string, AppTranslations>;

export type Locale = keyof typeof translations;
export type TranslationParams = Record<string, string | number>;
export type TranslateFn = (key: string, params?: TranslationParams) => string;

function lookupKey(dictionary: Record<string, unknown>, keys: string[]): string | undefined {
  let current: unknown = dictionary;
  for (const k of keys) {
    if (current && typeof current === 'object' && k in (current as Record<string, unknown>)) {
      current = (current as Record<string, unknown>)[k];
    } else {
      return undefined;
    }
  }
  return typeof current === 'string' ? current : undefined;
}

export function t(locale: Locale, key: string, params?: TranslationParams): string {
  const keys = key.split('.');
  const dictionary = (translations[locale] ?? translations.en) as unknown as Record<string, unknown>;
  const template = lookupKey(dictionary, keys)
    ?? lookupKey(translations.en as unknown as Record<string, unknown>, keys)
    ?? key;

  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = params[name];
    return value === undefined ? match : String(value);
  });
}
