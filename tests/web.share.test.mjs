import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  copyTextWithWebApis,
  executeWebShare,
  formatShareClipboardText,
} from '../src/web/lib/webShare.ts';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));

function walkFiles(dir) {
  const results = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      results.push(...walkFiles(full));
    } else if (/\.(ts|tsx)$/.test(entry)) {
      results.push(full);
    }
  }
  return results;
}

describe('web share fallback and clipboard handling', () => {
  it('uses navigator.share when supported and returns shared', async () => {
    let sharedPayload = null;
    const outcome = await executeWebShare(
      { title: 'Om Sai Ram', message: 'Lyrics link' },
      {
        navigatorObj: {
          canShare: () => true,
          share: async (data) => {
            sharedPayload = data;
          },
        },
      },
    );
    assert.equal(outcome, 'shared');
    assert.deepEqual(sharedPayload, { title: 'Om Sai Ram', text: 'Lyrics link' });
  });

  it('returns cancelled without overwriting clipboard when user aborts share sheet', async () => {
    let copiedText = null;
    const outcome = await executeWebShare(
      { title: 'Om Sai Ram', message: 'Lyrics link' },
      {
        navigatorObj: {
          share: async () => {
            const err = new Error('User cancelled');
            err.name = 'AbortError';
            throw err;
          },
          clipboard: {
            writeText: async (text) => {
              copiedText = text;
            },
          },
        },
      },
    );
    assert.equal(outcome, 'cancelled');
    assert.equal(copiedText, null);
  });

  it('falls back to navigator.clipboard.writeText when navigator.share is missing or rejected', async () => {
    let copied = '';
    assert.equal(
      await executeWebShare(
        { title: 'Live', message: 'Live session\nhttps://saibhajanstudio.s9veda.org/import-live?q=1' },
        {
          navigatorObj: {
            clipboard: {
              writeText: async (text) => {
                copied = text;
              },
            },
          },
        },
      ),
      'copied',
    );
    assert.equal(copied, 'Live session\nhttps://saibhajanstudio.s9veda.org/import-live?q=1');

    let copiedAfterReject = '';
    assert.equal(
      await executeWebShare(
        { message: 'Share me' },
        {
          navigatorObj: {
            share: async () => {
              throw new Error('Share is not supported in this browser');
            },
            clipboard: {
              writeText: async (text) => {
                copiedAfterReject = text;
              },
            },
          },
        },
      ),
      'copied',
    );
    assert.equal(copiedAfterReject, 'Share me');
  });

  it('falls back to document.execCommand copy when Clipboard API is unavailable or blocked', async () => {
    let appended = null;
    let removed = null;
    let selected = false;
    const ok = await copyTextWithWebApis(
      'Share text',
      {
        clipboard: {
          writeText: async () => {
            throw new Error('NotAllowedError');
          },
        },
      },
      {
        body: {
          appendChild: (node) => {
            appended = node;
          },
          removeChild: (node) => {
            removed = node;
          },
        },
        createElement: () => ({
          value: '',
          readOnly: false,
          style: {},
          focus: () => {},
          select: () => {
            selected = true;
          },
        }),
        execCommand: (cmd) => cmd === 'copy',
      },
    );
    assert.equal(ok, true);
    assert.equal(selected, true);
    assert.equal(appended, removed);
    assert.equal(appended.value, 'Share text');
  });

  it('returns unavailable when neither Web Share nor clipboard APIs succeed', async () => {
    const outcome = await executeWebShare(
      { message: 'Session details', url: 'https://saibhajanstudio.s9veda.org/s/123' },
      { navigatorObj: {}, documentObj: {} },
    );
    assert.equal(outcome, 'unavailable');
    assert.equal(
      formatShareClipboardText({ message: 'Session details', url: 'https://saibhajanstudio.s9veda.org/s/123' }),
      'Session details\nhttps://saibhajanstudio.s9veda.org/s/123',
    );
  });

  it('routes all UI share calls through shareSong / shareContent instead of direct Share.share', () => {
    const shareSongPath = join(ROOT, 'src/web/lib/shareSong.ts');
    const directCalls = [];
    for (const file of walkFiles(join(ROOT, 'src/web'))) {
      if (file === shareSongPath) continue;
      const content = readFileSync(file, 'utf8');
      if (content.includes('Share.share(')) {
        directCalls.push(file);
      }
    }
    assert.deepEqual(directCalls, []);
  });
});
