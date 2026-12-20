import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

const helperSource = readFileSync(
  new URL('../src/node_modules/@saicommons/drawer/src/alphabetIndexHelpers.ts', import.meta.url),
  'utf8',
);
const compiled = ts.transpileModule(helperSource, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const exports = {};
vm.runInNewContext(compiled, { exports });
const {
  buildLetterStartMap,
  compareNames,
  findJumpIndexForLetter,
  INDEX_LETTERS,
  indexLetter,
  pickLetterAtOffset,
} = exports;

describe('alphabet index helpers', () => {
  it('normalizes accented Latin titles and groups digits/symbols under #', () => {
    assert.equal(indexLetter('Ānanda Sāgara'), 'A');
    assert.equal(indexLetter('  śrī Ganesha'), 'S');
    assert.equal(indexLetter('108 Names of Sai'), '#');
    assert.equal(indexLetter('ॐ Sai Ram'), '#');
  });

  it('maps vertical pointer/touch offsets safely across the A-Z rail', () => {
    assert.equal(pickLetterAtOffset(0, 270), 'A');
    assert.equal(pickLetterAtOffset(15, 270), 'B');
    assert.equal(pickLetterAtOffset(265, 270), '#');
    assert.equal(pickLetterAtOffset(-10, 270), 'A');
    assert.equal(pickLetterAtOffset(999, 270), '#');
    assert.equal(pickLetterAtOffset(Number.NaN, 270), INDEX_LETTERS[0]);
    assert.equal(pickLetterAtOffset(40, 0), INDEX_LETTERS[0]);
  });

  it('resolves A-Z jump targets without letting trailing Z fall back to leading #', () => {
    const items = [
      '108 Sai Ashtotharam',
      'Amba Bhavani',
      'Bhaja Mana',
      'Chandra Shekhara',
      ...Array.from({ length: 16 }, (_, idx) => `Mantra ${idx}`),
      'Vighneshwara',
    ].sort(compareNames);

    const starts = buildLetterStartMap(items, (s) => s);
    assert.equal(starts.get('#'), 0);
    assert.equal(findJumpIndexForLetter('A', starts, items.length), starts.get('A'));
    assert.equal(findJumpIndexForLetter('D', starts, items.length), starts.get('M'));
    assert.equal(findJumpIndexForLetter('#', starts, items.length), 0);
    // When X/Y/Z are absent and '#' was sorted at index 0, 'Z' should jump toward the list tail, not 0.
    assert.equal(findJumpIndexForLetter('Z', starts, items.length), items.length - 12);
  });
});
