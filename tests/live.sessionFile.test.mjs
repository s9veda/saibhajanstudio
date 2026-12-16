import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildLiveSessionCsv,
  parseLiveSessionFile,
  resolveLoadedLiveItems,
} from '../src/web/lib/liveSessionFile.ts';

test('buildLiveSessionCsv and parseLiveSessionFile round-trip CSV with quoted fields', () => {
  const csv = buildLiveSessionCsv([
    {
      songId: 'song-1',
      songName: 'Om, Sri Sai Ram',
      singerId: 'singer-1',
      singerName: 'Rama "Ji"',
      pitch: 'C#4',
    },
    {
      songId: 'song-2',
      songName: 'Ganesha Sharanam',
      singerId: undefined,
      singerName: undefined,
      pitch: undefined,
    },
  ]);

  const rows = parseLiveSessionFile(`\uFEFF${csv}`);
  assert.deepEqual(rows, [
    {
      songId: 'song-1',
      songName: 'Om, Sri Sai Ram',
      singerId: 'singer-1',
      singerName: 'Rama "Ji"',
      pitch: 'C#4',
    },
    {
      songId: 'song-2',
      songName: 'Ganesha Sharanam',
      singerId: '',
      singerName: '',
      pitch: '',
    },
  ]);
});

test('parseLiveSessionFile also supports JSON live session exports', () => {
  const rows = parseLiveSessionFile(JSON.stringify({
    items: [
      { songId: 's1', songName: 'Sai Bhajan', singerName: 'Meera', pitch: 'G4' },
    ],
  }));
  assert.deepEqual(rows, [
    {
      songId: 's1',
      songName: 'Sai Bhajan',
      singerId: '',
      singerName: 'Meera',
      pitch: 'G4',
      language: undefined,
      deity: undefined,
      singerGender: undefined,
    },
  ]);
});

test('resolveLoadedLiveItems matches songs/singers by id or name, deduplicates, and counts skipped rows', () => {
  const songs = [
    { id: 'song-1', name: 'Ganesha Sharanam', language: 'sanskrit', deity: 'ganesha' },
    { id: 'song-2', name: 'Nandalala', language: 'hindi', deity: 'krishna' },
  ];
  const singers = [
    { id: 'singer-1', name: 'Asha', gender: 'Female' },
  ];

  const rows = parseLiveSessionFile([
    'songId,songName,singerId,singerName,pitch',
    'foreign-id,Ganesha Sharanam,,asha,F4',
    'song-1,Ganesha Sharanam,singer-1,Asha,F4',
    'song-2,Nandalala,,,D4',
    'unknown-id,Missing Bhajan,,,C4',
  ].join('\n'));

  const result = resolveLoadedLiveItems(rows, songs, singers);
  assert.equal(result.skippedCount, 1);
  assert.deepEqual(result.items, [
    {
      songId: 'song-1',
      songName: 'Ganesha Sharanam',
      singerId: 'singer-1',
      singerName: 'Asha',
      singerGender: 'Female',
      pitch: 'F4',
      language: 'sanskrit',
      deity: 'ganesha',
    },
    {
      songId: 'song-2',
      songName: 'Nandalala',
      singerId: undefined,
      singerName: undefined,
      singerGender: undefined,
      pitch: 'D4',
      language: 'hindi',
      deity: 'krishna',
    },
  ]);
});
