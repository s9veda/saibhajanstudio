import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { emitDialogEvent, subscribeDialogs } from '../src/web/lib/alertDialogQueue.ts';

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

describe('cross-platform alert and confirmation dialogs', () => {
  it('delivers confirm and alert requests to subscribed listeners and returns false without listeners', () => {
    const idleResult = emitDialogEvent({ kind: 'alert', title: 'Error', message: 'Failed' });
    assert.equal(idleResult, false);

    const received = [];
    const unsubscribe = subscribeDialogs((req) => received.push(req));
    const delivered = emitDialogEvent({
      kind: 'confirm',
      options: {
        title: 'Delete singer',
        message: 'Remove Raju?',
        destructive: true,
        onConfirm: () => {},
      },
    });
    assert.equal(delivered, true);
    assert.equal(received.length, 1);
    assert.equal(received[0].kind, 'confirm');
    assert.equal(received[0].options.title, 'Delete singer');
    unsubscribe();
  });

  it('routes all UI alerts and confirmations through alerts helper instead of direct Alert.alert', () => {
    const webDir = join(ROOT, 'src', 'web');
    const files = walkFiles(webDir);
    const alertsHelper = resolve(webDir, 'lib', 'alerts.ts');
    const offenders = [];

    for (const file of files) {
      if (resolve(file) === alertsHelper) continue;
      const source = readFileSync(file, 'utf8');
      if (/\bAlert\.alert\s*\(/.test(source)) {
        offenders.push(file);
      }
    }

    assert.deepEqual(offenders, []);
  });
});
