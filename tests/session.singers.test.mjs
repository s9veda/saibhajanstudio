import assert from 'node:assert/strict';
import test from 'node:test';
import { withSingerDetails } from '../src/web/lib/sessionSingers.ts';

test('withSingerDetails fills singer names and genders by singer ID', () => {
  const session = {
    id: 's1',
    name: 'Session',
    items: [{ songId: 'a', singerId: '1' }, { songId: 'b', singerId: 'unknown' }, { songId: 'c' }],
  };
  const { items } = withSingerDetails(session, [{ id: '1', name: 'Asha', gender: 'female' }]);
  assert.deepEqual(items[0], { songId: 'a', singerId: '1', singerName: 'Asha', singerGender: 'female' });
  assert.equal(items[1], session.items[1]);
  assert.equal(items[2], session.items[2]);
});
