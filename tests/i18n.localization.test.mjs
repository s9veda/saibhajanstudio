import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const I18N_DIR = join(ROOT, 'src/web/i18n/translations');
const SUPPORTED_LOCALES = ['en', 'es', 'hi', 'fr', 'it', 'ru', 'te', 'ta'];

async function loadDictionary(locale) {
  const filePath = join(I18N_DIR, locale, 'app.ts');
  const source = readFileSync(filePath, 'utf8')
    .replace(/^import\s+type\s+.*?;\s*$/gm, '')
    .replace(/export\s+type\s+AppTranslations\s*=.*?;\s*$/gm, '')
    .replace(/:\s*AppTranslations\b/g, '');
  const dataUrl = `data:text/javascript;base64,${Buffer.from(source, 'utf8').toString('base64')}`;
  const mod = await import(dataUrl);
  return mod.default;
}

function flattenDictionary(obj, prefix = '') {
  const entries = new Map();
  for (const [key, value] of Object.entries(obj)) {
    const fullKey = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === 'object') {
      for (const [nestedKey, nestedVal] of flattenDictionary(value, fullKey)) {
        entries.set(nestedKey, nestedVal);
      }
    } else {
      entries.set(fullKey, value);
    }
  }
  return entries;
}

function extractPlaceholders(template) {
  return [...template.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
}

function walkTsFiles(dir) {
  const results = [];
  for (const entry of readdirSync(dir)) {
    const fullPath = join(dir, entry);
    const st = statSync(fullPath);
    if (st.isDirectory()) {
      results.push(...walkTsFiles(fullPath));
    } else if (/\.(ts|tsx)$/.test(entry)) {
      results.push(fullPath);
    }
  }
  return results;
}

describe('Web App i18n Localization', () => {
  it('supports all 8 @saicommons/drawer locales with complete key and placeholder parity', async () => {
    const dictionaries = {};
    for (const locale of SUPPORTED_LOCALES) {
      dictionaries[locale] = flattenDictionary(await loadDictionary(locale));
    }

    const enEntries = dictionaries.en;
    assert.ok(enEntries.size > 200, `Expected comprehensive dictionary, got ${enEntries.size} keys`);

    for (const locale of SUPPORTED_LOCALES) {
      const localeEntries = dictionaries[locale];
      assert.strictEqual(
        localeEntries.size,
        enEntries.size,
        `Locale "${locale}" has ${localeEntries.size} keys, expected ${enEntries.size}`,
      );

      let translatedCount = 0;
      for (const [key, enValue] of enEntries) {
        assert.ok(localeEntries.has(key), `Missing key "${key}" in locale "${locale}"`);
        const localeValue = localeEntries.get(key);
        assert.strictEqual(typeof localeValue, 'string', `Key "${key}" in "${locale}" must be a string`);
        assert.ok(localeValue.trim().length > 0, `Key "${key}" in "${locale}" must not be empty`);

        const enParams = extractPlaceholders(enValue);
        const localeParams = extractPlaceholders(localeValue);
        assert.deepStrictEqual(
          localeParams,
          enParams,
          `Placeholder mismatch for "${key}" in "${locale}": expected {${enParams.join(',')}}, got {${localeParams.join(',')}}`,
        );

        if (localeValue !== enValue) translatedCount += 1;
      }

      if (locale !== 'en') {
        assert.ok(
          translatedCount > enEntries.size * 0.85,
          `Locale "${locale}" appears untranslated (${translatedCount}/${enEntries.size} differ from English)`,
        );
      }
    }
  });

  it('resolves every static t(...) key used across src/web components and screens', async () => {
    const enEntries = flattenDictionary(await loadDictionary('en'));
    const webFiles = walkTsFiles(join(ROOT, 'src/web'));

    const referencedKeys = new Set();
    const callPattern = /(?:^|[^a-zA-Z0-9_.$])(?:t|tRef\.current)\(\s*(['"])([a-zA-Z0-9_]+\.[a-zA-Z0-9_.]+)\1/gm;
    const ternaryPattern = /(?:^|[^a-zA-Z0-9_.$])(?:t|tRef\.current)\(\s*[^?()\n]+\?\s*(['"])([a-zA-Z0-9_]+\.[a-zA-Z0-9_.]+)\1\s*:\s*(['"])([a-zA-Z0-9_]+\.[a-zA-Z0-9_.]+)\3/gm;

    for (const file of webFiles) {
      const content = readFileSync(file, 'utf8');
      for (const match of content.matchAll(callPattern)) {
        referencedKeys.add(match[2]);
      }
      for (const match of content.matchAll(ternaryPattern)) {
        referencedKeys.add(match[2]);
        referencedKeys.add(match[4]);
      }
    }

    assert.ok(referencedKeys.size > 150, `Expected >150 static t() key usages, found ${referencedKeys.size}`);
    for (const key of referencedKeys) {
      assert.ok(enEntries.has(key), `Referenced translation key "${key}" does not exist in en/app.ts`);
    }
  });
});
