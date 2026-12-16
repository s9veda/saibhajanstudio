import assert from 'node:assert/strict';
import test from 'node:test';
import {
  countAccessiblePitchesBySong,
  getAccessibleSingerIds,
  resolveInitialPitchFilters,
} from '../src/web/lib/pitchFilters.ts';

test('resolveInitialPitchFilters switches to all/song when navigating with a songId', () => {
  assert.deepEqual(resolveInitialPitchFilters('song-42'), {
    songId: 'song-42',
    singerId: '',
    scope: 'all',
    sortBy: 'song',
  });
  assert.deepEqual(resolveInitialPitchFilters('  song-9  '), {
    songId: 'song-9',
    singerId: '',
    scope: 'all',
    sortBy: 'song',
  });
});

test('resolveInitialPitchFilters switches to all/singer when navigating with a singerId', () => {
  assert.deepEqual(resolveInitialPitchFilters(undefined, 'singer-7'), {
    songId: '',
    singerId: 'singer-7',
    scope: 'all',
    sortBy: 'singer',
  });
  assert.deepEqual(resolveInitialPitchFilters('', '  singer-3  '), {
    songId: '',
    singerId: 'singer-3',
    scope: 'all',
    sortBy: 'singer',
  });
});

test('resolveInitialPitchFilters defaults to mine/singer without a songId or singerId', () => {
  assert.deepEqual(resolveInitialPitchFilters(undefined), {
    songId: '',
    singerId: '',
    scope: 'mine',
    sortBy: 'singer',
  });
  assert.deepEqual(resolveInitialPitchFilters('   ', '   '), {
    songId: '',
    singerId: '',
    scope: 'mine',
    sortBy: 'singer',
  });
});

test('getAccessibleSingerIds and countAccessiblePitchesBySong respect user center scope', () => {
  const singers = [
    { id: 's1', centerIds: [1] },
    { id: 's2', centerIds: [2] },
    { id: 's3', centerIds: [1, 2] },
  ];
  const pitches = [
    { songId: 'song-a', singerId: 's1' },
    { songId: 'song-a', singerId: 's2' },
    { songId: 'song-a', singerId: 's3' },
    { songId: 'song-b', singerId: 's2' },
  ];

  const viewer = { id: 's1', role: 'viewer', centerIds: [1], editorFor: [] };
  assert.deepEqual([...getAccessibleSingerIds(singers, viewer)], ['s1', 's3']);
  assert.equal(countAccessiblePitchesBySong(pitches, singers, viewer).get('song-a'), 2);
  assert.equal(countAccessiblePitchesBySong(pitches, singers, viewer).get('song-b'), undefined);

  const editor = { id: 'e1', role: 'editor', centerIds: [1, 2], editorFor: [2] };
  assert.deepEqual([...getAccessibleSingerIds(singers, editor)], ['s2', 's3']);
  assert.equal(countAccessiblePitchesBySong(pitches, singers, editor).get('song-a'), 2);
  assert.equal(countAccessiblePitchesBySong(pitches, singers, editor).get('song-b'), 1);

  const admin = { id: 'a1', role: 'admin', centerIds: [], editorFor: [] };
  assert.equal(countAccessiblePitchesBySong(pitches, singers, admin).get('song-a'), 3);
  assert.equal(countAccessiblePitchesBySong(pitches, singers, admin).get('song-b'), 1);

  assert.equal(countAccessiblePitchesBySong(pitches, singers, null).size, 0);
});
