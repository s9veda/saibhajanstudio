import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import {
  analyzeSingerMerge,
  canSelectSingerForMerge,
  isSelfAdminDeleted,
} from '../src/web/lib/singerMerge.ts';

describe('singerMerge helpers', () => {
  it('enforces selection permissions by role and center coverage', () => {
    const admin = { id: 'a1', role: 'admin', editorFor: [] };
    const editor = { id: 'e1', role: 'editor', editorFor: [1, 2] };
    const viewer = { id: 'v1', role: 'viewer', editorFor: [] };

    const adminSinger = { id: 'a1', name: 'Admin', centerIds: [1], isAdmin: true };
    const inScopeSinger = { id: 's1', name: 'S1', centerIds: [1, 2], isAdmin: false };
    const partialScopeSinger = { id: 's2', name: 'S2', centerIds: [1, 3], isAdmin: false };
    const noCenterSinger = { id: 's3', name: 'S3', centerIds: [], isAdmin: false };

    assert.equal(canSelectSingerForMerge(adminSinger, admin), true);
    assert.equal(canSelectSingerForMerge(partialScopeSinger, admin), true);
    assert.equal(canSelectSingerForMerge(inScopeSinger, editor), true);
    assert.equal(canSelectSingerForMerge(partialScopeSinger, editor), false);
    assert.equal(canSelectSingerForMerge(adminSinger, editor), false);
    assert.equal(canSelectSingerForMerge(noCenterSinger, editor), false);
    assert.equal(canSelectSingerForMerge(inScopeSinger, viewer), false);
  });

  it('detects when an admin would merge themselves into another singer', () => {
    const admin = { id: 'a1', role: 'admin', editorFor: [] };
    const editor = { id: 'e1', role: 'editor', editorFor: [1] };

    assert.equal(isSelfAdminDeleted('s1', ['a1', 's1'], admin), true);
    assert.equal(isSelfAdminDeleted('a1', ['a1', 's1'], admin), false);
    assert.equal(isSelfAdminDeleted('s1', ['e1', 's1'], editor), false);
  });

  it('analyzes transfers, target conflicts, multi-source conflicts, and added centers', () => {
    const singers = [
      { id: 't', name: 'Primary', centerIds: [1] },
      { id: 's1', name: 'Dup One', centerIds: [1, 2] },
      { id: 's2', name: 'Dup Two', centerIds: [2, 3] },
    ];
    const pitches = [
      { id: 'p-t-1', singerId: 't', songId: 'song-1', songName: 'Om Sai', pitch: 'C' },
      { id: 'p-s1-1', singerId: 's1', songId: 'song-1', songName: 'Om Sai', pitch: 'D' },
      { id: 'p-s1-2', singerId: 's1', songId: 'song-2', songName: 'Ganesha', pitch: 'E' },
      { id: 'p-s2-2', singerId: 's2', songId: 'song-2', songName: 'Ganesha', pitch: 'F' },
      { id: 'p-s2-3', singerId: 's2', songId: 'song-3', songName: 'Shiva', pitch: 'G' },
    ];

    const result = analyzeSingerMerge({
      targetId: 't',
      selectedIds: ['t', 's1', 's2'],
      singers,
      pitches,
    });

    assert.equal(result.targetSinger?.id, 't');
    assert.deepEqual(result.singersToDelete.map((s) => s.id), ['s1', 's2']);
    assert.deepEqual(result.addedCenterIds.sort(), [2, 3]);
    assert.deepEqual(
      result.toTransfer.map((item) => ({ songId: item.songId, singerId: item.singerId, pitch: item.pitch })),
      [
        { songId: 'song-2', singerId: 's1', pitch: 'E' },
        { songId: 'song-3', singerId: 's2', pitch: 'G' },
      ],
    );
    assert.deepEqual(
      result.conflicts.map((c) => ({ songId: c.songId, keptPitch: c.keptPitch, deletedPitch: c.deletedPitch, deletedSingerName: c.deletedSingerName })),
      [
        { songId: 'song-1', keptPitch: 'C', deletedPitch: 'D', deletedSingerName: 'Dup One' },
        { songId: 'song-2', keptPitch: 'E', deletedPitch: 'F', deletedSingerName: 'Dup Two' },
      ],
    );
    assert.equal(result.toDelete.length, 2);
  });

  it('registers POST /singers/merge exact route before /singers/:id', () => {
    const apiIndex = readFileSync(new URL('../src/api/index.ts', import.meta.url), 'utf8');
    assert.match(apiIndex, /'\/singers\/merge':\s*\{\s*POST:\s*mergeSingers\s*\}/);
    assert.ok(apiIndex.indexOf("'/singers/merge'") < apiIndex.indexOf("'/singers/:id'"));
  });
});
