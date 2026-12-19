import React, { createContext, useCallback, useContext, useEffect, useMemo, type ReactNode } from 'react';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Localization from 'expo-localization';
import { DrawerLanguageProvider, createTranslator, useLanguagePreference, type LanguagePreference, type LanguageSettings, type Locale } from '@saicommons/drawer';
import { t as translate, type TranslateFn, type TranslationParams } from './translations';

const LOCALE_KEY = '@saibhajanstudio_locale';
const getDeviceLanguages = () => Localization.getLocales().map((locale: { languageTag: string }) => locale.languageTag);

const readPreference = () => AsyncStorage.getItem(LOCALE_KEY);
const writePreference = (next: LanguagePreference) => AsyncStorage.setItem(LOCALE_KEY, next);

interface LocaleContextType {
  locale: Locale;
  language: LanguageSettings;
  t: TranslateFn;
}

const LocaleContext = createContext<LocaleContextType | undefined>(undefined);

export function LocaleProvider({ children }: { children: ReactNode }) {
  const { loadError, ...settings } = useLanguagePreference(getDeviceLanguages, readPreference, writePreference);
  const { locale } = settings;

  useEffect(() => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      document.documentElement.lang = locale;
      document.title = translate(locale, 'app.title');
    }
  }, [locale]);

  const t = useCallback<TranslateFn>(
    (key: string, params?: TranslationParams) => translate(locale, key, params),
    [locale],
  );

  const value = useMemo<LocaleContextType>(() => ({
    locale,
    language: { ...settings, error: loadError ? createTranslator(locale)('preferenceLoadError') : undefined },
    t,
  }), [locale, settings, loadError, t]);

  return (
    <LocaleContext.Provider value={value}>
      <DrawerLanguageProvider locale={locale}>{children}</DrawerLanguageProvider>
    </LocaleContext.Provider>
  );
}

export function useTranslation() {
  const context = useContext(LocaleContext);
  if (!context) throw new Error('useTranslation must be used within a LocaleProvider');
  return {
    t: context.t,
    locale: context.locale,
    language: context.language,
  };
}

export type { TranslateFn, TranslationParams };
