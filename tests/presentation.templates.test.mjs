import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  createEmptyTemplateDraft,
  draftFromTemplate,
  duplicateSlideWithFreshIds,
  ensureSongContentStyles,
  getSlideDimensions,
  parseTemplateLayoutJson,
  serializeTemplateLayout,
} from '../src/web/lib/templateLayout.ts';
import {
  adjustElementZIndex,
  applyElementAlignment,
  applyGroupAlignment,
  applySameDimension,
  buildImportedSongOverlays,
  cloneClipboardItems,
  deleteSelectedElements,
  getCanvasElementBox,
  moveElementsByDelta,
  pasteClipboardItems,
  reorderSlidesKeepRef,
  updateElementBounds,
} from '../src/web/lib/templateEditorOps.ts';
import { resolveSlideAudioTracks } from '../src/web/lib/slideAudio.ts';

describe('presentation template layout and draft helpers', () => {
  it('scales default song content styles for 16:9 and 4:3 aspect ratios', () => {
    assert.deepEqual(getSlideDimensions('16:9'), { width: 1920, height: 1080 });
    assert.deepEqual(getSlideDimensions('4:3'), { width: 1600, height: 1200 });

    const slide16x9 = ensureSongContentStyles({}, '16:9');
    assert.equal(slide16x9.songTitleStyle?.x, 40);
    assert.equal(slide16x9.songTitleStyle?.width, 1840);
    assert.equal(slide16x9.songLyricsStyle?.y, 216);

    const slide4x3 = ensureSongContentStyles({}, '4:3');
    assert.equal(slide4x3.songTitleStyle?.x, 33);
    assert.equal(slide4x3.songTitleStyle?.width, 1533);
    assert.equal(slide4x3.songLyricsStyle?.y, 240);
  });

  it('serializes and parses template layout JSON with ensured reference slide styles', () => {
    const draft = createEmptyTemplateDraft('4:3');
    draft.name = 'Evening Session';
    const json = serializeTemplateLayout(draft);
    const parsed = parseTemplateLayoutJson(json);

    assert.equal(parsed.aspectRatio, '4:3');
    assert.equal(parsed.referenceSlideIndex, 0);
    assert.equal(parsed.slides.length, 1);
    assert.ok(parsed.slides[0].songTitleStyle);
    assert.ok(parsed.slides[0].songLyricsStyle);
    assert.ok(parsed.slides[0].songTranslationStyle);
  });

  it('rejects invalid or empty template layout JSON cleanly', () => {
    assert.throws(() => parseTemplateLayoutJson('{not json'), /valid JSON/i);
    assert.throws(() => parseTemplateLayoutJson('[]'), /must be an object/i);
    assert.throws(() => parseTemplateLayoutJson('{"slides":[]}'), /non-empty slides array/i);
  });

  it('normalizes legacy single-slide templates into multi-slide drafts and duplicates slides with fresh IDs', () => {
    const draft = draftFromTemplate({
      id: 'tpl-1',
      name: 'Legacy',
      isDefault: true,
      background: { type: 'color', value: '#21483B', opacity: 1 },
      text: [{ id: 'text-1', content: 'Om Sai', fontSize: '40px', color: '#ffffff' }],
      images: [{ id: 'img-1', url: 'https://example.com/logo.png' }],
    });

    assert.equal(draft.slides.length, 1);
    assert.equal(draft.referenceSlideIndex, 0);
    assert.equal(draft.isDefault, true);

    const cloned = duplicateSlideWithFreshIds(draft.slides[0], 'copy1');
    assert.equal(cloned.text?.[0].id, 'text-copy1-0');
    assert.equal(cloned.images?.[0].id, 'image-copy1-0');
    assert.equal(draft.slides[0].text?.[0].id, 'text-1');
  });

  it('computes element boxes and updates bounds for overlays and song content styles', () => {
    const slide = ensureSongContentStyles({
      text: [{ id: 'txt-1', content: 'Sai', x: '100px', y: '200px', width: '400px', height: '120px', zIndex: 3 }],
      images: [{ id: 'img-1', url: 'https://example.com/a.png', position: 'bottom-right', width: '200px', height: '100px', zIndex: 2 }],
    }, '16:9');

    const textBox = getCanvasElementBox(slide, { kind: 'text', id: 'txt-1' }, '16:9');
    assert.deepEqual(textBox, { x: 100, y: 200, width: 400, height: 120, zIndex: 3 });

    const imageBox = getCanvasElementBox(slide, { kind: 'image', id: 'img-1' }, '16:9');
    assert.deepEqual(imageBox, { x: 1720, y: 980, width: 200, height: 100, zIndex: 2 });

    const movedImage = updateElementBounds(slide, { kind: 'image', id: 'img-1' }, { x: 50, y: 60 }, '16:9');
    assert.equal(movedImage.images?.[0].x, '50px');
    assert.equal(movedImage.images?.[0].y, '60px');
    assert.equal(movedImage.images?.[0].position, undefined);

    const resizedSongTitle = updateElementBounds(slide, { kind: 'songStyle', key: 'songTitleStyle' }, { width: 1200, height: 15 }, '16:9');
    assert.equal(resizedSongTitle.songTitleStyle?.width, 1200);
    assert.equal(resizedSongTitle.songTitleStyle?.height, 24);
  });

  it('aligns elements and adjusts z-order relative to slide bounds', () => {
    const slide = ensureSongContentStyles({
      text: [
        { id: 'txt-a', content: 'A', x: '10px', y: '20px', width: '320px', height: '100px', zIndex: 5 },
        { id: 'txt-b', content: 'B', x: '0px', y: '0px', width: '100px', height: '100px', zIndex: 25 },
      ],
    }, '16:9');

    const centered = applyElementAlignment(slide, { kind: 'text', id: 'txt-a' }, 'center', '16:9');
    assert.equal(centered.text?.[0].x, '800px');

    const bottomRight = applyElementAlignment(centered, { kind: 'text', id: 'txt-a' }, 'bottom', '16:9');
    assert.equal(bottomRight.text?.[0].y, '980px');

    const front = adjustElementZIndex(bottomRight, { kind: 'text', id: 'txt-a' }, 'front', true, '16:9');
    assert.equal(front.text?.[0].zIndex, 26);

    const forward = adjustElementZIndex(slide, { kind: 'text', id: 'txt-a' }, 'forward', true, '16:9');
    assert.equal(forward.text?.[0].zIndex, 6);
  });

  it('reorders slides while tracking the reference slide index', () => {
    const s0 = { background: { type: 'color', value: '#000000' } };
    const s1 = { background: { type: 'color', value: '#111111' } };
    const s2 = { background: { type: 'color', value: '#222222' } };

    const movedRef = reorderSlidesKeepRef([s0, s1, s2], 1, 1, 0);
    assert.deepEqual(movedRef.slides, [s1, s0, s2]);
    assert.equal(movedRef.referenceSlideIndex, 0);

    const movedAroundRef = reorderSlidesKeepRef([s0, s1, s2], 1, 2, 0);
    assert.deepEqual(movedAroundRef.slides, [s2, s0, s1]);
    assert.equal(movedAroundRef.referenceSlideIndex, 2);
  });

  it('builds scaled song import overlays with title, lyrics, and meaning', () => {
    const overlays = buildImportedSongOverlays(
      { name: 'Sai Ram', lyrics: 'Line 1\nLine 2', meaning: 'Meaning text' },
      '4:3',
      10,
      'imp1',
    );
    assert.equal(overlays.length, 3);
    assert.equal(overlays[0].id, 'text-imp1-title');
    assert.equal(overlays[0].content, 'Sai Ram');
    assert.equal(overlays[0].zIndex, 11);
    assert.equal(overlays[1].id, 'text-imp1-lyrics');
    assert.equal(overlays[2].id, 'text-imp1-meaning');
    assert.equal(overlays[2].fontStyle, 'italic');
  });

  it('supports video and audio overlays, multi-select move/align/same-size, copy/paste, and bulk delete', () => {
    const slide = {
      text: [
        { id: 'txt-1', content: 'One', x: '100px', y: '100px', width: '300px', height: '80px', zIndex: 2 },
        { id: 'txt-2', content: 'Two', x: '250px', y: '300px', width: '180px', height: '120px', zIndex: 3 },
      ],
      videos: [{ id: 'vid-1', url: 'https://example.com/bg.mp4', x: '40px', y: '50px', width: '320px', height: '180px', zIndex: 1 }],
      audios: [{ id: 'aud-1', url: 'https://example.com/bhajan.mp3', x: '80px', y: '90px', width: '160px', height: '80px', zIndex: 4 }],
    };

    assert.deepEqual(getCanvasElementBox(slide, { kind: 'video', id: 'vid-1' }, '16:9'), {
      x: 40,
      y: 50,
      width: 320,
      height: 180,
      zIndex: 1,
    });
    assert.deepEqual(getCanvasElementBox(slide, { kind: 'audio', id: 'aud-1' }, '16:9'), {
      x: 80,
      y: 90,
      width: 160,
      height: 80,
      zIndex: 4,
    });

    const refs = [{ kind: 'text', id: 'txt-1' }, { kind: 'text', id: 'txt-2' }];
    const moved = moveElementsByDelta(slide, refs, 25, -10, '16:9');
    assert.equal(moved.text?.[0].x, '125px');
    assert.equal(moved.text?.[0].y, '90px');
    assert.equal(moved.text?.[1].x, '275px');

    const aligned = applyGroupAlignment(slide, refs, 'left', '16:9');
    assert.equal(aligned.text?.[0].x, '100px');
    assert.equal(aligned.text?.[1].x, '100px');

    const sameWidth = applySameDimension(slide, refs, 'width', '16:9');
    assert.equal(sameWidth.text?.[1].width, '300px');

    const copied = cloneClipboardItems(slide, [{ kind: 'text', id: 'txt-1' }, { kind: 'video', id: 'vid-1' }]);
    const pasted = pasteClipboardItems(slide, copied, '16:9', 'p1');
    assert.equal(pasted.pastedRefs.length, 2);
    assert.equal(pasted.slide.text?.length, 3);
    assert.equal(pasted.slide.videos?.length, 2);
    assert.equal(pasted.slide.text?.[2].x, '120px');

    const pruned = deleteSelectedElements(pasted.slide, [{ kind: 'video', id: 'vid-1' }, { kind: 'audio', id: 'aud-1' }]);
    assert.equal(pruned.videos?.length, 1);
    assert.equal(pruned.audios?.length, 0);
  });

  it('resolves cross-slide audio cues for backgroundAudio, playAcrossAllSlides, ranges, and reference song expansion', () => {
    const slides = [
      {
        audios: [
          { id: 'intro-only', url: 'https://example.com/intro.mp3', autoPlay: true, loop: false, volume: 0.8, startSlide: 1, endSlide: 1 },
          { id: 'span', url: 'https://example.com/span.mp3', autoPlay: true, loop: true, volume: 0.6, startSlide: 1, endSlide: 2 },
          { id: 'all', url: 'https://example.com/all.mp3', autoPlay: true, loop: true, playAcrossAllSlides: true },
        ],
      },
      {
        audios: [
          { id: 'ref-audio', url: 'https://example.com/tanpura.mp3', autoPlay: true, loop: true, startSlide: 2, endSlide: 2 },
        ],
      },
      { audios: [] },
    ];
    const backgroundAudio = { id: 'bg-drone', url: 'https://example.com/bg.mp3', autoPlay: true, loop: true, volume: 0.4 };

    // Preview on slide 1 (index 0): background + all three slide-1 audios active; ref-audio inactive
    const slide1Tracks = resolveSlideAudioTracks({ slides, currentSlideIndex: 0, backgroundAudio });
    assert.equal(slide1Tracks.find((t) => t.key === 'bg:bg-drone')?.shouldPlay, true);
    assert.equal(slide1Tracks.find((t) => t.key === '0_intro-only')?.shouldPlay, true);
    assert.equal(slide1Tracks.find((t) => t.key === '0_span')?.shouldPlay, true);
    assert.equal(slide1Tracks.find((t) => t.key === '0_all')?.shouldPlay, true);
    assert.equal(slide1Tracks.find((t) => t.key === '1_ref-audio')?.shouldPlay, false);

    // Preview on slide 2 (index 1): intro-only stopped, span & all keep playing, ref-audio plays
    const slide2Tracks = resolveSlideAudioTracks({ slides, currentSlideIndex: 1, backgroundAudio });
    assert.equal(slide2Tracks.find((t) => t.key === '0_intro-only')?.shouldPlay, false);
    assert.equal(slide2Tracks.find((t) => t.key === '0_span')?.shouldPlay, true);
    assert.equal(slide2Tracks.find((t) => t.key === '0_all')?.shouldPlay, true);
    assert.equal(slide2Tracks.find((t) => t.key === '1_ref-audio')?.shouldPlay, true);

    // Preview on slide 3 (index 2): only backgroundAudio and playAcrossAllSlides play
    const slide3Tracks = resolveSlideAudioTracks({ slides, currentSlideIndex: 2, backgroundAudio });
    assert.equal(slide3Tracks.find((t) => t.key === '0_span')?.shouldPlay, false);
    assert.equal(slide3Tracks.find((t) => t.key === '0_all')?.shouldPlay, true);
    assert.equal(slide3Tracks.find((t) => t.key === 'bg:bg-drone')?.shouldPlay, true);

    // Session presentation with 3 songs on reference slide index 1 (deck slides 2..4 = songs, slide 5 = outro):
    const deckSong3Tracks = resolveSlideAudioTracks({
      slides,
      currentSlideIndex: 3, // deck slide 4 (3rd song)
      backgroundAudio,
      totalDeckSlides: 5,
      referenceSlideIndex: 1,
      songCount: 3,
    });
    assert.equal(deckSong3Tracks.find((t) => t.key === '1_ref-audio')?.shouldPlay, true);

    const deckOutroTracks = resolveSlideAudioTracks({
      slides,
      currentSlideIndex: 4, // deck slide 5 (outro)
      backgroundAudio,
      totalDeckSlides: 5,
      referenceSlideIndex: 1,
      songCount: 3,
    });
    assert.equal(deckOutroTracks.find((t) => t.key === '1_ref-audio')?.shouldPlay, false);
    assert.equal(deckOutroTracks.find((t) => t.key === '0_all')?.shouldPlay, true);

    // serialize & parse preserves backgroundAudio
    const draft = createEmptyTemplateDraft('16:9');
    draft.backgroundAudio = backgroundAudio;
    const roundTripped = parseTemplateLayoutJson(serializeTemplateLayout(draft));
    assert.deepEqual(roundTripped.backgroundAudio, backgroundAudio);
  });
});
