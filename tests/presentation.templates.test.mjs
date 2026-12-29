import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { nativeHtml, sanitizeSlideHtml } from '../src/web/lib/presentationHtml.ts';
import {
  applyColorToSelection,
  clearFormattingInSelection,
  normalizeSelectionHex,
  toggleInlineTagOnSelection,
} from '../src/web/lib/richTextSelection.ts';
import { cssColorToHex6, normalizeWysiwygHtml } from '../src/web/lib/wysiwygHtml.ts';
import {
  canUserEditSession,
  filterSessionsForUser,
  resolveDefaultSessionCenterIds,
  toggleSessionCenterSelection,
} from '../src/web/lib/sessionAccess.ts';
import {
  SLIDE_LYRICS_LINE_HEIGHT_RATIO,
  SLIDE_MEANING_LINE_HEIGHT_RATIO,
  SLIDE_OVERLAY_TEXT_LINE_HEIGHT_RATIO,
  SLIDE_TITLE_LINE_HEIGHT_RATIO,
  canUserEditTemplate,
  computeSlideCanvasScale,
  createEmptyTemplateDraft,
  draftFromTemplate,
  duplicateSlideWithFreshIds,
  ensureSongContentStyles,
  filterTemplatesForUser,
  getSlideDimensions,
  parseTemplateLayoutJson,
  scaledBottomTagPadding,
  serializeTemplateLayout,
  templateTextStyle,
  templateVerticalJustify,
} from '../src/web/lib/templateLayout.ts';
import {
  TEMPLATE_FONT_GROUPS,
  resolveTemplateFontFamily,
  resolveTemplateFontValue,
} from '../src/web/lib/templateFonts.ts';
import {
  adjustElementZIndex,
  applyElementAlignment,
  applyGroupAlignment,
  applySameDimension,
  centerElementsInSlide,
  buildImportedSongOverlays,
  cloneClipboardItems,
  computeResizedBounds,
  deleteSelectedElements,
  estimateTextOverlaySize,
  getCanvasElementBox,
  insertBlankSlideAfter,
  isElementLocked,
  moveElementsByDelta,
  pasteClipboardItems,
  reorderSlidesKeepRef,
  setElementsLocked,
  trimAndCenterTextOverlays,
  trimTextOverlaysToContent,
  updateElementBounds,
} from '../src/web/lib/templateEditorOps.ts';
import {
  clampSeekTime,
  extractAudioTrackLabel,
  formatAudioTime,
  pickPrimaryActiveAudioTrack,
  resolveSlideAudioTracks,
} from '../src/web/lib/slideAudio.ts';
import {
  buildYouTubeEmbedUrl,
  extractYouTubeVideoId,
  getYouTubeThumbnailUrl,
  isYouTubeUrl,
} from '../src/web/lib/slideVideo.ts';
import {
  buildTemplateMediaFolder,
  collectTemplateMediaUrls,
  isDownloadableMediaUrl,
  isLargeMediaUrl,
  mediaStorageFilename,
  normalizeDownloadableMediaUrl,
  rewriteTemplateMediaUrls,
} from '../src/web/lib/offlineMediaUtils.ts';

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
      images: [
        { id: 'img-bg', url: 'https://example.com/card.png', x: '0px', y: '0px', width: '400px', height: '400px', zIndex: 0 },
      ],
      text: [
        { id: 'txt-a', content: 'A', x: '10px', y: '20px', width: '320px', height: '100px', zIndex: 5 },
        { id: 'txt-b', content: 'B', x: '0px', y: '0px', width: '100px', height: '100px', zIndex: 25 },
        { id: 'txt-zero', content: 'Z0', x: '20px', y: '20px', width: '120px', height: '80px', zIndex: 0 },
      ],
    }, '16:9');

    const centered = applyElementAlignment(slide, { kind: 'text', id: 'txt-a' }, 'center', '16:9');
    assert.equal(centered.text?.[0].x, '800px');

    const bottomRight = applyElementAlignment(centered, { kind: 'text', id: 'txt-a' }, 'bottom', '16:9');
    assert.equal(bottomRight.text?.[0].y, '980px');

    // Front moves element strictly above all other layers (including txt-b at 25)
    const front = adjustElementZIndex(bottomRight, { kind: 'text', id: 'txt-a' }, 'front', true, '16:9');
    const frontBoxA = getCanvasElementBox(front, { kind: 'text', id: 'txt-a' }, '16:9');
    const frontBoxB = getCanvasElementBox(front, { kind: 'text', id: 'txt-b' }, '16:9');
    assert.ok(frontBoxA && frontBoxB && frontBoxA.zIndex > frontBoxB.zIndex);

    // Back resolves ties at 0 so text at zIndex 0 moves strictly behind image at zIndex 0 (both >= 1)
    const sentBack = adjustElementZIndex(slide, { kind: 'text', id: 'txt-zero' }, 'back', false, '16:9');
    const backZero = getCanvasElementBox(sentBack, { kind: 'text', id: 'txt-zero' }, '16:9');
    const backImg = getCanvasElementBox(sentBack, { kind: 'image', id: 'img-bg' }, '16:9');
    assert.ok(backZero && backImg && backZero.zIndex >= 1 && backZero.zIndex < backImg.zIndex);

    // Forward steps cleanly past the next layer in a single click even across a gap (5 -> past songTitleStyle at 20)
    const forward = adjustElementZIndex(slide, { kind: 'text', id: 'txt-a' }, 'forward', true, '16:9');
    const fwdA = getCanvasElementBox(forward, { kind: 'text', id: 'txt-a' }, '16:9');
    const fwdTitle = getCanvasElementBox(forward, { kind: 'songStyle', key: 'songTitleStyle' }, '16:9');
    assert.ok(fwdA && fwdTitle && fwdA.zIndex > fwdTitle.zIndex);

    // Backward steps cleanly behind the immediately lower layer in one click
    const backward = adjustElementZIndex(forward, { kind: 'text', id: 'txt-a' }, 'backward', true, '16:9');
    const bwdA = getCanvasElementBox(backward, { kind: 'text', id: 'txt-a' }, '16:9');
    const bwdTitle = getCanvasElementBox(backward, { kind: 'songStyle', key: 'songTitleStyle' }, '16:9');
    assert.ok(bwdA && bwdTitle && bwdA.zIndex < bwdTitle.zIndex);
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
      {
        audios: [
          { id: 'far-future', url: 'https://example.com/outro.mp3', autoPlay: true, loop: false, startSlide: 3, endSlide: 3 },
        ],
      },
    ];
    const backgroundAudio = { id: 'bg-drone', url: 'https://example.com/bg.mp3', autoPlay: true, loop: true, volume: 0.4 };

    // Preview on slide 1 (index 0): background + slide-1 audios active; next slide (ref-audio) preloaded, far-future NOT loaded
    const slide1Tracks = resolveSlideAudioTracks({ slides, currentSlideIndex: 0, backgroundAudio });
    assert.equal(slide1Tracks.find((t) => t.key === 'bg:bg-drone')?.shouldPlay, true);
    assert.equal(slide1Tracks.find((t) => t.key === 'bg:bg-drone')?.shouldLoad, true);
    assert.equal(slide1Tracks.find((t) => t.key === '0_intro-only')?.shouldPlay, true);
    assert.equal(slide1Tracks.find((t) => t.key === '0_span')?.shouldPlay, true);
    assert.equal(slide1Tracks.find((t) => t.key === '0_all')?.shouldPlay, true);
    assert.equal(slide1Tracks.find((t) => t.key === '1_ref-audio')?.shouldPlay, false);
    assert.equal(slide1Tracks.find((t) => t.key === '1_ref-audio')?.shouldLoad, true);
    assert.equal(slide1Tracks.find((t) => t.key === '2_far-future')?.shouldPlay, false);
    assert.equal(slide1Tracks.find((t) => t.key === '2_far-future')?.shouldLoad, false);

    // With preloadLeadSlides: 0, only active slide / background / playAcrossAllSlides load
    const zeroLeadTracks = resolveSlideAudioTracks({ slides, currentSlideIndex: 0, backgroundAudio, preloadLeadSlides: 0 });
    assert.equal(zeroLeadTracks.find((t) => t.key === '1_ref-audio')?.shouldLoad, false);

    // Preview on slide 2 (index 1): intro-only passed (unloaded), span & all keep playing, ref-audio plays, far-future preloads
    const slide2Tracks = resolveSlideAudioTracks({ slides, currentSlideIndex: 1, backgroundAudio });
    assert.equal(slide2Tracks.find((t) => t.key === '0_intro-only')?.shouldPlay, false);
    assert.equal(slide2Tracks.find((t) => t.key === '0_intro-only')?.shouldLoad, false);
    assert.equal(slide2Tracks.find((t) => t.key === '0_span')?.shouldPlay, true);
    assert.equal(slide2Tracks.find((t) => t.key === '0_all')?.shouldPlay, true);
    assert.equal(slide2Tracks.find((t) => t.key === '1_ref-audio')?.shouldPlay, true);
    assert.equal(slide2Tracks.find((t) => t.key === '2_far-future')?.shouldLoad, true);

    // Preview on slide 3 (index 2): span passed (unloaded), only backgroundAudio, playAcrossAllSlides, and far-future load/play
    const slide3Tracks = resolveSlideAudioTracks({ slides, currentSlideIndex: 2, backgroundAudio });
    assert.equal(slide3Tracks.find((t) => t.key === '0_span')?.shouldPlay, false);
    assert.equal(slide3Tracks.find((t) => t.key === '0_span')?.shouldLoad, false);
    assert.equal(slide3Tracks.find((t) => t.key === '0_all')?.shouldPlay, true);
    assert.equal(slide3Tracks.find((t) => t.key === 'bg:bg-drone')?.shouldPlay, true);
    assert.equal(slide3Tracks.find((t) => t.key === '2_far-future')?.shouldLoad, true);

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

  it('syncs maxWidth on text resize, aligns groups to first-selected reference, clears pasted position, and inherits reference background on insert', () => {
    const slide = {
      text: [
        { id: 'ref-txt', content: 'Ref', x: '100px', y: '200px', width: '400px', height: '100px', maxWidth: '400px', zIndex: 1 },
        { id: 'other-txt', content: 'Other', x: '600px', y: '500px', width: '200px', height: '60px', zIndex: 2 },
      ],
      images: [
        { id: 'pos-img', url: 'https://example.com/logo.png', position: 'bottom-right', width: '200px', height: '100px', zIndex: 3 },
      ],
    };

    // 1. Text resize updates both width and maxWidth
    const resizedText = updateElementBounds(slide, { kind: 'text', id: 'ref-txt' }, { width: 520 }, '16:9');
    assert.equal(resizedText.text?.[0].width, '520px');
    assert.equal(resizedText.text?.[0].maxWidth, '520px');

    // 2. Group alignment aligns subsequent elements against the first-selected reference element
    const groupRefs = [{ kind: 'text', id: 'ref-txt' }, { kind: 'text', id: 'other-txt' }];
    const alignedLeft = applyGroupAlignment(slide, groupRefs, 'left', '16:9');
    assert.equal(alignedLeft.text?.[0].x, '100px');
    assert.equal(alignedLeft.text?.[1].x, '100px');

    const alignedCenter = applyGroupAlignment(slide, groupRefs, 'center', '16:9');
    assert.equal(alignedCenter.text?.[0].x, '100px');
    assert.equal(alignedCenter.text?.[1].x, '200px'); // 100 + 400/2 - 200/2

    const alignedRight = applyGroupAlignment(slide, groupRefs, 'right', '16:9');
    assert.equal(alignedRight.text?.[0].x, '100px');
    assert.equal(alignedRight.text?.[1].x, '300px'); // 100 + 400 - 200

    const alignedTop = applyGroupAlignment(slide, groupRefs, 'top', '16:9');
    assert.equal(alignedTop.text?.[0].y, '200px');
    assert.equal(alignedTop.text?.[1].y, '200px');

    const alignedMiddle = applyGroupAlignment(slide, groupRefs, 'middle', '16:9');
    assert.equal(alignedMiddle.text?.[0].y, '200px');
    assert.equal(alignedMiddle.text?.[1].y, '220px'); // 200 + 100/2 - 60/2

    const alignedBottom = applyGroupAlignment(slide, groupRefs, 'bottom', '16:9');
    assert.equal(alignedBottom.text?.[0].y, '200px');
    assert.equal(alignedBottom.text?.[1].y, '240px'); // 200 + 100 - 60

    // 3. Pasting clears inherited position property
    const copiedPosImg = cloneClipboardItems(slide, [{ kind: 'image', id: 'pos-img' }]);
    const pastedPosImg = pasteClipboardItems(slide, copiedPosImg, '16:9', 'pos1');
    assert.equal(pastedPosImg.slide.images?.[1].position, undefined);
    assert.equal(pastedPosImg.slide.images?.[1].x, '60px');
    assert.equal(pastedPosImg.slide.images?.[1].y, '60px');

    // 4. insertBlankSlideAfter inherits reference background and tracks referenceSlideIndex
    const slides = [
      { background: { type: 'color', value: '#111111', opacity: 1 } },
      { background: { type: 'image', value: 'https://example.com/ref-bg.jpg', opacity: 0.9 } },
    ];
    const beforeRef = insertBlankSlideAfter(slides, 0, 1);
    assert.equal(beforeRef.newSlideIndex, 1);
    assert.equal(beforeRef.referenceSlideIndex, 2);
    assert.deepEqual(beforeRef.slides[1].background, {
      type: 'image',
      value: 'https://example.com/ref-bg.jpg',
      opacity: 0.9,
    });

    const afterRef = insertBlankSlideAfter(slides, 1, 1);
    assert.equal(afterRef.newSlideIndex, 2);
    assert.equal(afterRef.referenceSlideIndex, 1);
    assert.deepEqual(afterRef.slides[2].background, {
      type: 'image',
      value: 'https://example.com/ref-bg.jpg',
      opacity: 0.9,
    });
  });

  it('groups bundled template fonts by category and resolves stored font families to loaded fonts', () => {
    const categories = TEMPLATE_FONT_GROUPS.map((group) => group.label);
    assert.deepEqual(categories, [
      'Default',
      'Sans-Serif',
      'Serif',
      'Display',
      'Handwriting',
    ]);

    const bundledLabels = TEMPLATE_FONT_GROUPS
      .flatMap((group) => group.options)
      .map((opt) => opt.label);
    for (const label of [
      'Inter',
      'Lato',
      'Montserrat',
      'Poppins',
      'Roboto',
      'Playfair Display',
      'Lora',
      'Merriweather',
      'Oswald',
      'Bebas Neue',
      'Pacifico',
      'Dancing Script',
    ]) {
      assert.ok(bundledLabels.includes(label), `${label} should be offered`);
    }

    assert.equal(resolveTemplateFontValue(undefined), '');
    assert.equal(resolveTemplateFontValue(''), '');
    assert.equal(resolveTemplateFontValue('Inter, sans-serif'), 'Inter, sans-serif');
    assert.equal(resolveTemplateFontValue('Montserrat'), 'Montserrat, sans-serif');
    assert.equal(
      resolveTemplateFontValue('"Playfair Display", serif'),
      '"Playfair Display", serif',
    );
    // Legacy system and unavailable fonts fall back to Inter.
    assert.equal(resolveTemplateFontValue('Arial, sans-serif'), 'Inter, sans-serif');
    assert.equal(resolveTemplateFontValue('Arial'), 'Inter, sans-serif');
    assert.equal(resolveTemplateFontValue('"Times New Roman", serif'), 'Inter, sans-serif');
    assert.equal(resolveTemplateFontValue('Noto Sans Devanagari'), 'Inter, sans-serif');
    assert.equal(resolveTemplateFontValue('CustomFont, sans-serif'), 'Inter, sans-serif');

    assert.equal(resolveTemplateFontFamily(undefined), 'Inter');
    assert.equal(resolveTemplateFontFamily(''), 'Inter');
    assert.equal(resolveTemplateFontFamily('Inter, sans-serif'), 'Inter');
    assert.equal(resolveTemplateFontFamily('Montserrat, sans-serif'), 'Montserrat');
    assert.equal(resolveTemplateFontFamily('Dancing Script'), 'Dancing Script');
    assert.equal(resolveTemplateFontFamily('Georgia, serif'), 'Inter');
    assert.equal(resolveTemplateFontFamily('Noto Sans Telugu, sans-serif'), 'Inter');

    const resolved = templateTextStyle(
      { fontFamily: '"Playfair Display", serif', fontWeight: 'bold', fontSize: '36px', color: '#ffffff' },
      { fontSize: 24, color: '#ffffff' },
      2,
    );
    assert.equal(resolved.fontFamily, 'Playfair Display');
    assert.equal(resolved.fontWeight, '700');
    assert.equal(resolved.fontSize, 72);

    const fallback = templateTextStyle(
      { fontFamily: 'Calibri, Arial, sans-serif' },
      { fontSize: 24, color: '#ffffff' },
      1,
    );
    assert.equal(fallback.fontFamily, 'Inter');
  });

  it('maps verticalAlign values to flex justifyContent and preserves them across layout JSON round-trips', () => {
    assert.equal(templateVerticalJustify(undefined), 'flex-start');
    assert.equal(templateVerticalJustify('top'), 'flex-start');
    assert.equal(templateVerticalJustify('middle'), 'center');
    assert.equal(templateVerticalJustify('bottom'), 'flex-end');

    const draft = createEmptyTemplateDraft('16:9');
    draft.slides[0].songTitleStyle = {
      ...draft.slides[0].songTitleStyle,
      textAlign: 'left',
      verticalAlign: 'bottom',
    };
    draft.slides[0].text = [
      {
        id: 'text-va-1',
        content: 'Om Sai Ram',
        x: '100px',
        y: '100px',
        width: '400px',
        height: '160px',
        textAlign: 'right',
        verticalAlign: 'middle',
      },
    ];

    const roundTripped = parseTemplateLayoutJson(serializeTemplateLayout(draft));
    assert.equal(roundTripped.slides[0].songTitleStyle?.textAlign, 'left');
    assert.equal(roundTripped.slides[0].songTitleStyle?.verticalAlign, 'bottom');
    assert.equal(roundTripped.slides[0].text?.[0].textAlign, 'right');
    assert.equal(roundTripped.slides[0].text?.[0].verticalAlign, 'middle');
  });

  it('preserves centerIds across draft/layout serialization and enforces center-scoped template access', () => {
    const draft = draftFromTemplate({
      id: 'tpl-centers',
      name: 'Center Template',
      isDefault: false,
      centerIds: [2, 5],
      slides: [{}],
    });
    assert.deepEqual(draft.centerIds, [2, 5]);

    const serialized = serializeTemplateLayout(draft);
    const parsed = parseTemplateLayoutJson(serialized);
    assert.deepEqual(parsed.centerIds, [2, 5]);

    const templates = [
      { id: 'pub', name: 'Global', isDefault: true, centerIds: [] },
      { id: 'c1', name: 'Center 1', isDefault: false, centerIds: [1] },
      { id: 'c2', name: 'Center 2 & 3', isDefault: false, centerIds: [2, 3] },
    ];

    assert.deepEqual(filterTemplatesForUser(templates, null).map((t) => t.id), ['pub']);
    assert.deepEqual(
      filterTemplatesForUser(templates, { role: 'viewer', centerIds: [2], editorFor: [] }).map((t) => t.id),
      ['pub', 'c2'],
    );
    assert.deepEqual(
      filterTemplatesForUser(templates, { role: 'admin', centerIds: [], editorFor: [] }).map((t) => t.id),
      ['pub', 'c1', 'c2'],
    );

    const editorUser = { role: 'editor', editorFor: [2] };
    assert.equal(canUserEditTemplate(templates[0], editorUser), true);
    assert.equal(canUserEditTemplate(templates[1], editorUser), false);
    assert.equal(canUserEditTemplate(templates[2], editorUser), true);
    assert.equal(canUserEditTemplate(templates[1], { role: 'viewer', editorFor: [1] }), false);
  });

  it('collects and rewrites template media URLs for offline playback', () => {
    assert.equal(isDownloadableMediaUrl('https://cdn.test/bg.png'), true);
    assert.equal(isDownloadableMediaUrl('/media/templates/lotus.png'), true);
    assert.equal(isDownloadableMediaUrl('data:image/png;base64,AAA'), false);
    assert.equal(isDownloadableMediaUrl('#152D33'), false);
    assert.equal(isDownloadableMediaUrl('https://www.youtube.com/watch?v=qh00BbwYJ44'), false);
    assert.equal(isDownloadableMediaUrl('https://www.youtube.com/shorts/laQcLg9QwQw'), false);
    assert.equal(isDownloadableMediaUrl('https://youtu.be/qh00BbwYJ44'), false);
    assert.deepEqual(
      collectTemplateMediaUrls([{
        id: 'yt', name: 'YT', isDefault: false,
        slides: [{ videos: [{ id: 'v', url: 'https://www.youtube.com/watch?v=qh00BbwYJ44' }], images: [{ id: 'i', url: 'https://cdn.test/a.png' }] }],
      }]),
      ['https://cdn.test/a.png'],
    );

    assert.equal(
      mediaStorageFilename('https://api.test/media/templates/lotus.png?v=1'),
      mediaStorageFilename('https://api.test/media/templates/lotus.png?v=1'),
    );
    assert.notEqual(
      mediaStorageFilename('https://api.test/media/a.png'),
      mediaStorageFilename('https://api.test/media/b.png'),
    );
    assert.match(mediaStorageFilename('https://api.test/media/lotus.png'), /^m_[0-9a-f]+\.png$/);

    const template = {
      id: 'tpl-offline',
      name: 'Offline Test',
      isDefault: false,
      backgroundAudio: { id: 'bg-a', url: '/media/audio/om.mp3' },
      slides: [
        {
          background: { type: 'image', value: 'https://cdn.test/bg.jpg' },
          images: [{ id: 'i1', url: '/media/templates/diya.png' }],
          videos: [{ id: 'v1', url: 'https://cdn.test/intro.mp4' }],
          audios: [{ id: 'a1', url: 'data:audio/mp3;base64,SKIP' }],
        },
      ],
    };

    const collected = collectTemplateMediaUrls([template], 'https://api.test');
    assert.deepEqual(collected, [
      'https://api.test/media/audio/om.mp3',
      'https://cdn.test/bg.jpg',
      'https://api.test/media/templates/diya.png',
      'https://cdn.test/intro.mp4',
    ]);

    const urlMap = new Map([
      ['https://api.test/media/audio/om.mp3', 'file:///offline/om.mp3'],
      ['https://cdn.test/bg.jpg', 'file:///offline/bg.jpg'],
      ['https://api.test/media/templates/diya.png', 'file:///offline/diya.png'],
    ]);
    const rewritten = rewriteTemplateMediaUrls(template, urlMap, 'https://api.test');
    assert.equal(rewritten.backgroundAudio?.url, 'file:///offline/om.mp3');
    assert.equal(rewritten.slides[0].background?.value, 'file:///offline/bg.jpg');
    assert.equal(rewritten.slides[0].images?.[0].url, 'file:///offline/diya.png');
    assert.equal(rewritten.slides[0].videos?.[0].url, 'https://cdn.test/intro.mp4');
    assert.equal(rewritten.slides[0].audios?.[0].url, 'data:audio/mp3;base64,SKIP');

    assert.equal(rewriteTemplateMediaUrls(template, new Map(), 'https://api.test'), template);

    assert.equal(buildTemplateMediaFolder('tpl-123', 'abc', 'Diwali'), 'templates/tpl-123');
    assert.equal(buildTemplateMediaFolder(null, 'xyz9', 'Sunday Sai Bhajans'), 'templates/sunday-sai-bhajans-xyz9');
    assert.equal(buildTemplateMediaFolder(undefined, 'k12', ''), 'templates/draft-k12');

    assert.equal(isDownloadableMediaUrl('/pptx-media/b9cbsp/image1.jpeg'), true);
    const pptxTemplate = {
      id: 'karaloke',
      name: 'A Karaloke Christmas Dec 2024',
      isDefault: false,
      slides: [
        {
          background: { type: 'image', value: '/pptx-media/b9cbsp/bg1.jpg' },
          images: [{ id: 'p1', url: '/pptx-media/b9cbsp/image1.jpeg' }],
        },
      ],
    };
    assert.deepEqual(collectTemplateMediaUrls([pptxTemplate], 'https://api.test'), [
      'https://api.test/pptx-media/b9cbsp/bg1.jpg',
      'https://api.test/pptx-media/b9cbsp/image1.jpeg',
    ]);
    const rewrittenPptx = rewriteTemplateMediaUrls(
      pptxTemplate,
      new Map([['https://api.test/pptx-media/b9cbsp/image1.jpeg', 'file:///offline/image1.jpeg']]),
      'https://api.test',
    );
    assert.equal(rewrittenPptx.slides[0].images?.[0].url, 'file:///offline/image1.jpeg');

    assert.equal(
      normalizeDownloadableMediaUrl('/pptx-media/b9cbsp/image1.jpeg', 'https://api.test'),
      'https://api.test/pptx-media/b9cbsp/image1.jpeg',
    );
    assert.equal(
      normalizeDownloadableMediaUrl('/media/templates/lotus.png', 'https://api.test/'),
      'https://api.test/media/templates/lotus.png',
    );
    assert.equal(
      normalizeDownloadableMediaUrl('/custom-assets/banner.jpg', 'https://api.test'),
      'https://api.test/custom-assets/banner.jpg',
    );
    assert.equal(
      normalizeDownloadableMediaUrl('//cdn.test/img.png', 'https://api.test'),
      'https://cdn.test/img.png',
    );
    assert.equal(
      normalizeDownloadableMediaUrl('file:///offline/a.png', 'https://api.test'),
      'file:///offline/a.png',
    );
    assert.equal(
      normalizeDownloadableMediaUrl('blob:https://app/1', 'https://api.test'),
      'blob:https://app/1',
    );
    assert.equal(
      normalizeDownloadableMediaUrl('data:image/png;base64,AA', 'https://api.test'),
      'data:image/png;base64,AA',
    );

    const cdnBase = 'https://saibhajanstudio-media.s9veda.org';
    assert.equal(
      normalizeDownloadableMediaUrl('/pptx-media/b9cbsp/media10.mp3', 'https://api.test', cdnBase),
      'https://saibhajanstudio-media.s9veda.org/pptx-media/b9cbsp/media10.mp3',
    );
    assert.equal(
      normalizeDownloadableMediaUrl('/media/templates/tpl-1/song.mp3', 'https://api.test', cdnBase),
      'https://saibhajanstudio-media.s9veda.org/templates/tpl-1/song.mp3',
    );
    assert.equal(
      normalizeDownloadableMediaUrl('https://api.test/pptx-media/b9cbsp/media10.mp3', 'https://api.test', cdnBase),
      'https://saibhajanstudio-media.s9veda.org/pptx-media/b9cbsp/media10.mp3',
    );
    assert.equal(
      normalizeDownloadableMediaUrl('https://api.test/media/templates/tpl-1/song.mp3', 'https://api.test', cdnBase),
      'https://saibhajanstudio-media.s9veda.org/templates/tpl-1/song.mp3',
    );
    assert.deepEqual(
      collectTemplateMediaUrls([pptxTemplate], 'https://api.test', cdnBase),
      [
        'https://saibhajanstudio-media.s9veda.org/pptx-media/b9cbsp/bg1.jpg',
        'https://saibhajanstudio-media.s9veda.org/pptx-media/b9cbsp/image1.jpeg',
      ],
    );
    const rewrittenCdn = rewriteTemplateMediaUrls(
      pptxTemplate,
      new Map([['https://saibhajanstudio-media.s9veda.org/pptx-media/b9cbsp/image1.jpeg', 'blob:https://app/img1']]),
      'https://api.test',
      cdnBase,
    );
    assert.equal(rewrittenCdn.slides[0].images?.[0].url, 'blob:https://app/img1');

    assert.equal(isLargeMediaUrl('https://api.test/pptx-media/b9cbsp/media10.mp3?v=1'), true);
    assert.equal(isLargeMediaUrl('/pptx-media/b9cbsp/media10.WAV'), true);
    assert.equal(isLargeMediaUrl('/pptx-media/b9cbsp/media1.mp4'), true);
    assert.equal(isLargeMediaUrl('/pptx-media/b9cbsp/image1.jpeg'), false);
    assert.equal(isLargeMediaUrl(''), false);
  });

  it('parses YouTube URLs and builds autoplay embed URLs for slide video overlays', () => {
    assert.equal(extractYouTubeVideoId('https://www.youtube.com/watch?v=qh00BbwYJ44'), 'qh00BbwYJ44');
    assert.equal(extractYouTubeVideoId('https://www.youtube.com/shorts/laQcLg9QwQw'), 'laQcLg9QwQw');
    assert.equal(extractYouTubeVideoId('https://youtu.be/g7faFomtn9o?si=abc'), 'g7faFomtn9o');
    assert.equal(extractYouTubeVideoId('https://www.youtube.com/embed/061EBr3N1WQ'), '061EBr3N1WQ');
    assert.equal(extractYouTubeVideoId('https://api.test/media/intro.mp4'), null);

    assert.equal(isYouTubeUrl('https://www.youtube.com/shorts/laQcLg9QwQw'), true);
    assert.equal(isYouTubeUrl('/pptx-media/b9cbsp/media1.mp4'), false);

    assert.equal(
      getYouTubeThumbnailUrl('https://youtu.be/g7faFomtn9o'),
      'https://img.youtube.com/vi/g7faFomtn9o/hqdefault.jpg',
    );
    assert.equal(getYouTubeThumbnailUrl('https://api.test/video.mp4'), null);

    const embedAutoLoop = new URL(
      buildYouTubeEmbedUrl('https://www.youtube.com/watch?v=qh00BbwYJ44', {
        autoPlay: true,
        loop: true,
        muted: false,
      }),
    );
    assert.equal(embedAutoLoop.pathname, '/embed/qh00BbwYJ44');
    assert.equal(embedAutoLoop.searchParams.get('autoplay'), '1');
    assert.equal(embedAutoLoop.searchParams.get('mute'), '0');
    assert.equal(embedAutoLoop.searchParams.get('loop'), '1');
    assert.equal(embedAutoLoop.searchParams.get('playlist'), 'qh00BbwYJ44');
    assert.equal(embedAutoLoop.searchParams.get('playsinline'), '1');

    const embedManual = new URL(
      buildYouTubeEmbedUrl('https://www.youtube.com/shorts/laQcLg9QwQw', {
        autoPlay: false,
        loop: false,
        muted: true,
      }),
    );
    assert.equal(embedManual.pathname, '/embed/laQcLg9QwQw');
    assert.equal(embedManual.searchParams.get('autoplay'), '0');
    assert.equal(embedManual.searchParams.get('mute'), '1');
    assert.equal(embedManual.searchParams.get('loop'), '0');
    assert.equal(embedManual.searchParams.get('playlist'), null);
  });

  it('computes capped canvas scale, shared line-height ratios, and scaled bottom tag padding', () => {
    const dims = getSlideDimensions('16:9');
    assert.equal(computeSlideCanvasScale(3840, 2160, dims), 1);
    assert.equal(computeSlideCanvasScale(960, 540, dims), 0.5);
    assert.equal(computeSlideCanvasScale(0, 540, dims), 0);

    assert.deepEqual(scaledBottomTagPadding(1), { paddingHorizontal: 8, paddingVertical: 4 });
    assert.deepEqual(scaledBottomTagPadding(0.5), { paddingHorizontal: 4, paddingVertical: 2 });
    assert.deepEqual(scaledBottomTagPadding(0.1), { paddingHorizontal: 2, paddingVertical: 1 });

    assert.equal(SLIDE_OVERLAY_TEXT_LINE_HEIGHT_RATIO, 1.15);
    assert.equal(SLIDE_TITLE_LINE_HEIGHT_RATIO, 1.1);
    assert.equal(SLIDE_LYRICS_LINE_HEIGHT_RATIO, 1.25);
    assert.equal(SLIDE_MEANING_LINE_HEIGHT_RATIO, 1.25);
  });

  it('formats audio timestamps, clamps seek positions, extracts track labels, and selects primary active track', () => {
    assert.equal(formatAudioTime(-5), '0:00');
    assert.equal(formatAudioTime(Number.NaN), '0:00');
    assert.equal(formatAudioTime(0), '0:00');
    assert.equal(formatAudioTime(65), '1:05');
    assert.equal(formatAudioTime(3661), '1:01:01');

    assert.equal(clampSeekTime(-4, 120), 0);
    assert.equal(clampSeekTime(45, 120), 45);
    assert.equal(clampSeekTime(150, 120), 120);
    assert.equal(clampSeekTime(25, 0), 25);
    assert.equal(clampSeekTime(Number.NaN, 120), 0);

    assert.equal(extractAudioTrackLabel('/pptx-media/b9cbsp/media10.mp3?v=2#frag'), 'media10.mp3');
    assert.equal(extractAudioTrackLabel('/media/templates/tpl-1/1766010000000-ab12cd34-Christmas_Carol.mp3'), 'Christmas_Carol.mp3');
    assert.equal(extractAudioTrackLabel(''), 'Audio');

    const bgTrack = {
      key: 'bg:drone',
      url: '/media/bg.mp3',
      autoPlay: true,
      loop: true,
      volume: 0.5,
      inRange: true,
      shouldLoad: true,
      shouldPlay: true,
    };
    const slideTrack = {
      key: '2_aud1',
      url: '/pptx-media/b9cbsp/media10.mp3',
      autoPlay: true,
      loop: false,
      volume: 1,
      inRange: true,
      shouldLoad: true,
      shouldPlay: true,
    };
    const inactiveTrack = {
      key: '5_aud2',
      url: '/pptx-media/b9cbsp/media11.mp3',
      autoPlay: true,
      loop: false,
      volume: 1,
      inRange: false,
      shouldLoad: false,
      shouldPlay: false,
    };

    assert.equal(pickPrimaryActiveAudioTrack([bgTrack, slideTrack, inactiveTrack])?.key, '2_aud1');
    assert.equal(pickPrimaryActiveAudioTrack([bgTrack, inactiveTrack])?.key, 'bg:drone');
    assert.equal(pickPrimaryActiveAudioTrack([inactiveTrack]), null);
  });

  it('auto-tags, filters by center, and restricts center editing for presentations', () => {
    assert.deepEqual(
      resolveDefaultSessionCenterIds({ role: 'viewer', centerIds: [2, 2], editorFor: [] }),
      [2],
    );
    assert.deepEqual(
      resolveDefaultSessionCenterIds({ role: 'editor', centerIds: [3], editorFor: [1, 3] }),
      [1, 3],
    );
    assert.deepEqual(
      resolveDefaultSessionCenterIds({ role: 'admin', centerIds: [1], editorFor: [1] }),
      [],
    );
    assert.deepEqual(resolveDefaultSessionCenterIds(null), []);

    const sessions = [
      { id: 'all', centerIds: [] },
      { id: 'c1', centerIds: [1] },
      { id: 'c2', centerIds: [2] },
      { id: 'c12', centerIds: [1, 2] },
    ];

    assert.deepEqual(filterSessionsForUser(sessions, null).map((s) => s.id), ['all']);
    assert.deepEqual(
      filterSessionsForUser(sessions, { role: 'viewer', centerIds: [1], editorFor: [] }).map((s) => s.id),
      ['all', 'c1', 'c12'],
    );
    assert.deepEqual(
      filterSessionsForUser(sessions, { role: 'editor', centerIds: [], editorFor: [2] }).map((s) => s.id),
      ['all', 'c2', 'c12'],
    );
    assert.deepEqual(
      filterSessionsForUser(sessions, { role: 'admin', centerIds: [], editorFor: [] }).map((s) => s.id),
      ['all', 'c1', 'c2', 'c12'],
    );

    const viewer = { role: 'viewer', centerIds: [1], editorFor: [] };
    const editorCenter1 = { role: 'editor', centerIds: [1], editorFor: [1] };
    const admin = { role: 'admin', centerIds: [], editorFor: [] };

    assert.equal(canUserEditSession(sessions[0], viewer), false);
    assert.equal(canUserEditSession(sessions[1], viewer), false);
    assert.equal(canUserEditSession(sessions[0], editorCenter1), true);
    assert.equal(canUserEditSession(sessions[1], editorCenter1), true);
    assert.equal(canUserEditSession(sessions[2], editorCenter1), false);
    assert.equal(canUserEditSession(sessions[3], editorCenter1), true);
    assert.equal(canUserEditSession(sessions[2], admin), true);

    // Editor of center 1 can toggle center 1 while preserving center 2, and ignores unauthorized center 3
    assert.deepEqual(toggleSessionCenterSelection([1, 2], 1, [1]), [2]);
    assert.deepEqual(toggleSessionCenterSelection([2], 1, [1]), [2, 1]);
    assert.deepEqual(toggleSessionCenterSelection([2], 3, [1]), [2]);
    // Admin (allowedCenterIds = null) can toggle any center
    assert.deepEqual(toggleSessionCenterSelection([2], 3, null), [2, 3]);
  });

  it('trims text overlays tightly around text content while preserving alignment anchors', () => {
    const slide = {
      text: [
        {
          id: 't-center',
          content: 'Om',
          x: '100px',
          y: '50px',
          width: '600px',
          height: '200px',
          fontSize: '40px',
          textAlign: 'center',
          verticalAlign: 'top',
        },
        {
          id: 't-left-mid',
          content: 'Sai Ram',
          x: '40px',
          y: '200px',
          width: '500px',
          height: '200px',
          fontSize: '30px',
          textAlign: 'left',
          verticalAlign: 'middle',
        },
        {
          id: 't-right-bot',
          content: 'Peace',
          x: '300px',
          y: '400px',
          width: '400px',
          height: '180px',
          fontSize: '30px',
          textAlign: 'right',
          verticalAlign: 'bottom',
        },
        {
          id: 't-empty',
          content: '   ',
          x: '10px',
          y: '10px',
          width: '300px',
          height: '100px',
        },
      ],
      images: [
        { id: 'img-1', url: 'https://example.com/a.png', x: '20px', y: '20px', width: '300px', height: '200px' },
      ],
    };

    const trimmed = trimTextOverlaysToContent(
      slide,
      [
        { kind: 'text', id: 't-center' },
        { kind: 'text', id: 't-left-mid' },
        { kind: 'text', id: 't-right-bot' },
        { kind: 'text', id: 't-empty' },
        { kind: 'image', id: 'img-1' },
      ],
      '16:9',
      (overlay) => {
        if (overlay.id === 't-center') return { width: 100, height: 60 };
        if (overlay.id === 't-left-mid') return { width: 180, height: 50 };
        if (overlay.id === 't-right-bot') return { width: 120, height: 40 };
        return null;
      },
    );

    // Center/top keeps horizontal center (100 + 600/2 = 400 -> x = 350) and top y = 50
    assert.equal(trimmed.text?.[0].x, '350px');
    assert.equal(trimmed.text?.[0].y, '50px');
    assert.equal(trimmed.text?.[0].width, '100px');
    assert.equal(trimmed.text?.[0].maxWidth, '100px');
    assert.equal(trimmed.text?.[0].height, '60px');

    // Left/middle keeps left x = 40 and vertical center (200 + 200/2 = 300 -> y = 275)
    assert.equal(trimmed.text?.[1].x, '40px');
    assert.equal(trimmed.text?.[1].y, '275px');
    assert.equal(trimmed.text?.[1].width, '180px');
    assert.equal(trimmed.text?.[1].height, '50px');

    // Right/bottom keeps right edge (300 + 400 = 700 -> x = 580) and bottom edge (400 + 180 = 580 -> y = 540)
    assert.equal(trimmed.text?.[2].x, '580px');
    assert.equal(trimmed.text?.[2].y, '540px');
    assert.equal(trimmed.text?.[2].width, '120px');
    assert.equal(trimmed.text?.[2].height, '40px');

    // Empty text overlay and image are untouched
    assert.equal(trimmed.text?.[3].width, '300px');
    assert.equal(trimmed.text?.[3].height, '100px');
    assert.equal(trimmed.images?.[0].width, '300px');

    // Fallback estimator shrinks single-line and multi-line HTML overlays reasonably
    const single = estimateTextOverlaySize({ id: 's', content: '<b>Hi</b>', fontSize: '32px', fontWeight: 'bold' }, 800);
    const multi = estimateTextOverlaySize({ id: 'm', content: '<p>Line one</p><p>Line two</p>', fontSize: '32px' }, 800);
    assert.ok(single && single.width >= 40 && single.width < 200 && single.height >= 24 && single.height < 80);
    assert.ok(multi && multi.height > single.height);
  });

  it('sanitizes dangerous slide HTML while preserving benign formatting tags', () => {
    const safe = '<p><b>Om</b> <i>Sai</i> <span style="color: #fff">Ram</span><br />Peace</p>';
    assert.equal(sanitizeSlideHtml(safe), safe);

    const dirty = '<div><b>Hello</b><script>alert(1)</script><iframe src="https://evil.test"></iframe><span onclick="alert(2)" style="color: #f00">World</span><a href="javascript:alert(3)">x</a></div>';
    const cleaned = sanitizeSlideHtml(dirty);
    assert.ok(cleaned.includes('<b>Hello</b>'));
    assert.ok(cleaned.includes('<span style="color: #f00">World</span>'));
    assert.ok(!/script|iframe|onclick|javascript:/i.test(cleaned));
  });

  it('lets no script or event handler through, however the markup is written', () => {
    const attacks = [
      '<img src=x onerror=alert(1)>', '<img/src=x/onerror=alert(1)>', '<img src="x"onerror=alert(1)>',
      '<details/open/ontoggle=alert(1)>', '<b/onmouseover=alert(1)>x</b>', '<span style="color:red" onclick=alert(1)>x</span>',
      '<scr<script></script>ipt>alert(1)</script>', '<img src=x onerror=alert(1)', '<a href="jav&#x61;script:alert(1)">x</a>',
      '<div style="background-image:url(https://evil.test/x)">x</div>', '<svg><g onload=alert(1)></svg>',
    ];
    for (const attack of attacks) {
      const cleaned = sanitizeSlideHtml(attack);
      // Whatever still looks like a tag must be bare formatting, with at most a style.
      for (const tag of cleaned.match(/<[^>]*>?/g) ?? []) {
        assert.match(tag, /^<\/?(b|span|div)( style="color:red")?>$/, `${attack} -> ${cleaned}`);
      }
    }
    assert.equal(sanitizeSlideHtml('1 < 2 and <3'), '1 &lt; 2 and &lt;3');
    assert.equal(sanitizeSlideHtml('<c:FF0000>Om</c>'), 'Om');
  });

  it('computes 8-direction resized bounds with opposite-edge pinning and clamping', () => {
    const start = { x: 200, y: 150, width: 400, height: 200 };
    const W = 1920;
    const H = 1080;

    // Cardinal handles keep the opposite edge fixed and leave the orthogonal axis untouched
    assert.deepEqual(computeResizedBounds(start, 'e', 50, 30, W, H), { x: 200, y: 150, width: 450, height: 200 });
    assert.deepEqual(computeResizedBounds(start, 'w', -50, 30, W, H), { x: 150, y: 150, width: 450, height: 200 });
    assert.deepEqual(computeResizedBounds(start, 's', 30, 80, W, H), { x: 200, y: 150, width: 400, height: 280 });
    assert.deepEqual(computeResizedBounds(start, 'n', 30, -50, W, H), { x: 200, y: 100, width: 400, height: 250 });

    // Corner handles adjust both axes while pinning the opposite corner
    assert.deepEqual(computeResizedBounds(start, 'nw', 40, 20, W, H), { x: 240, y: 170, width: 360, height: 180 });
    assert.deepEqual(computeResizedBounds(start, 'ne', 60, -25, W, H), { x: 200, y: 125, width: 460, height: 225 });
    assert.deepEqual(computeResizedBounds(start, 'sw', -30, 40, W, H), { x: 170, y: 150, width: 430, height: 240 });
    assert.deepEqual(computeResizedBounds(start, 'se', 80, 60, W, H), { x: 200, y: 150, width: 480, height: 260 });

    // Minimum size clamping keeps opposite edge anchored
    assert.deepEqual(computeResizedBounds(start, 'nw', 500, 500, W, H), { x: 560, y: 326, width: 40, height: 24 });
    // Slide boundary clamping
    assert.deepEqual(computeResizedBounds(start, 'nw', -500, -500, W, H), { x: 0, y: 0, width: 600, height: 350 });
    assert.deepEqual(computeResizedBounds(start, 'se', 5000, 5000, W, H), { x: 200, y: 150, width: 1720, height: 930 });
  });

  it('locks and unlocks overlays and song styles and guards all geometry mutations', () => {
    const baseSlide = {
      songTitleStyle: { x: 100, y: 50, width: 600, height: 80, zIndex: 20 },
      text: [
        { id: 't1', content: 'Locked text', x: '120px', y: '200px', width: '400px', height: '120px', zIndex: 5 },
        { id: 't2', content: 'Free text', x: '300px', y: '400px', width: '240px', height: '90px', zIndex: 6 },
      ],
      images: [
        { id: 'i1', url: 'https://example.com/a.png', x: '50px', y: '60px', width: '200px', height: '150px', zIndex: 2 },
      ],
    };
    const t1 = { kind: 'text', id: 't1' };
    const t2 = { kind: 'text', id: 't2' };
    const i1 = { kind: 'image', id: 'i1' };
    const titleRef = { kind: 'songStyle', key: 'songTitleStyle' };

    assert.equal(isElementLocked(baseSlide, t1), false);
    assert.equal(isElementLocked(baseSlide, titleRef), false);

    // Lock text, image, and song style
    const locked = setElementsLocked(baseSlide, [t1, i1, titleRef], true, '16:9');
    assert.equal(isElementLocked(locked, t1), true);
    assert.equal(isElementLocked(locked, i1), true);
    assert.equal(isElementLocked(locked, titleRef), true);
    assert.equal(isElementLocked(locked, t2), false);

    // Direct geometry updates are blocked for locked elements, while zIndex-only updates still apply
    assert.equal(updateElementBounds(locked, t1, { x: 500, y: 500 }, '16:9'), locked);
    assert.equal(updateElementBounds(locked, i1, { width: 400, height: 300 }, '16:9'), locked);
    assert.equal(updateElementBounds(locked, titleRef, { x: 0 }, '16:9'), locked);
    const zOnly = updateElementBounds(locked, t1, { zIndex: 9 }, '16:9');
    assert.equal(zOnly.text?.[0].zIndex, 9);
    assert.equal(zOnly.text?.[0].x, '120px');

    // Delta move skips locked elements and moves unlocked elements
    const moved = moveElementsByDelta(locked, [t1, t2, i1, titleRef], 40, 20, '16:9');
    assert.equal(moved.text?.[0].x, '120px');
    assert.equal(moved.text?.[0].y, '200px');
    assert.equal(moved.images?.[0].x, '50px');
    assert.equal(moved.songTitleStyle?.x, 100);
    assert.equal(moved.text?.[1].x, '340px');
    assert.equal(moved.text?.[1].y, '420px');

    // Single alignment is blocked on locked elements
    assert.equal(applyElementAlignment(locked, t1, 'left', '16:9'), locked);

    // Group alignment keeps locked anchor fixed, aligns unlocked sibling, and skips locked sibling
    const grouped = applyGroupAlignment(locked, [t1, t2, i1], 'left', '16:9');
    assert.equal(grouped.text?.[0].x, '120px');
    assert.equal(grouped.text?.[1].x, '120px');
    assert.equal(grouped.images?.[0].x, '50px');

    // Same dimension keeps locked reference width, resizes unlocked sibling, skips locked sibling
    const resized = applySameDimension(locked, [t1, t2, i1], 'width', '16:9');
    assert.equal(resized.text?.[0].width, '400px');
    assert.equal(resized.text?.[1].width, '400px');
    assert.equal(resized.images?.[0].width, '200px');

    // Trim to text skips locked text overlays and trims unlocked ones
    const trimmed = trimTextOverlaysToContent(
      locked,
      [t1, t2],
      '16:9',
      () => ({ width: 100, height: 40 }),
    );
    assert.equal(trimmed.text?.[0].width, '400px');
    assert.equal(trimmed.text?.[0].height, '120px');
    assert.equal(trimmed.text?.[1].width, '100px');
    assert.equal(trimmed.text?.[1].height, '40px');

    // Pasting a locked overlay strips locked so the copy starts unlocked
    const clipboard = cloneClipboardItems(locked, [t1, i1]);
    const { slide: pastedSlide, pastedRefs } = pasteClipboardItems(locked, clipboard, '16:9', 'copy');
    assert.equal(pastedRefs.length, 2);
    assert.equal(isElementLocked(pastedSlide, pastedRefs[0]), false);
    assert.equal('locked' in pastedSlide.text[pastedSlide.text.length - 1], false);
    assert.equal(isElementLocked(pastedSlide, pastedRefs[1]), false);
    assert.equal('locked' in pastedSlide.images[pastedSlide.images.length - 1], false);

    // Unlocking deletes the locked property cleanly
    const unlocked = setElementsLocked(locked, [t1, i1, titleRef], false, '16:9');
    assert.equal(isElementLocked(unlocked, t1), false);
    assert.equal('locked' in unlocked.text[0], false);
    assert.equal('locked' in unlocked.images[0], false);
    assert.equal('locked' in unlocked.songTitleStyle, false);
  });

  it('centers single elements, song styles, and multi-select groups in the slide while skipping locked elements', () => {
    const baseSlide = {
      background: { type: 'color', value: '#152D33', opacity: 1 },
      text: [
        { id: 't1', content: 'One', x: '100px', y: '80px', width: '300px', height: '100px', zIndex: 5 },
        { id: 't2', content: 'Two', x: '500px', y: '260px', width: '200px', height: '120px', zIndex: 6 },
      ],
      images: [
        { id: 'i1', url: 'https://example.com/a.png', x: '40px', y: '50px', width: '400px', height: '200px', zIndex: 4, locked: true },
      ],
      songTitleStyle: { x: '60px', y: '40px', width: '1000px', height: '80px' },
    };

    const t1 = { kind: 'text', id: 't1' };
    const t2 = { kind: 'text', id: 't2' };
    const i1 = { kind: 'image', id: 'i1' };
    const titleRef = { kind: 'songStyle', key: 'songTitleStyle' };

    // Single overlay in 16:9 (1920x1080)
    const hSingle = centerElementsInSlide(baseSlide, [t1], 'horizontal', '16:9');
    assert.equal(hSingle.text?.[0].x, '810px'); // (1920 - 300) / 2
    assert.equal(hSingle.text?.[0].y, '80px');
    const vSingle = centerElementsInSlide(hSingle, [t1], 'vertical', '16:9');
    assert.equal(vSingle.text?.[0].x, '810px');
    assert.equal(vSingle.text?.[0].y, '490px'); // (1080 - 100) / 2

    // Single song-style element in 4:3 (1600x1200) — updated song style coords are numeric
    const hSong = centerElementsInSlide(baseSlide, [titleRef], 'horizontal', '4:3');
    assert.equal(hSong.songTitleStyle?.x, 300); // (1600 - 1000) / 2
    assert.equal(hSong.songTitleStyle?.y, '40px');
    const vSong = centerElementsInSlide(hSong, [titleRef], 'vertical', '4:3');
    assert.equal(vSong.songTitleStyle?.x, 300);
    assert.equal(vSong.songTitleStyle?.y, 560); // (1200 - 80) / 2

    // Multi-select group centers combined bounding box while preserving relative offsets
    // Group X bounds: [100, 700] (width 600) -> targetMinX = (1920 - 600)/2 = 660 (dx = +560)
    const hGroup = centerElementsInSlide(baseSlide, [t1, t2], 'horizontal', '16:9');
    assert.equal(hGroup.text?.[0].x, '660px');
    assert.equal(hGroup.text?.[1].x, '1060px');
    assert.equal(hGroup.text?.[0].y, '80px');
    assert.equal(hGroup.text?.[1].y, '260px');

    // Group Y bounds: [80, 380] (height 300) -> targetMinY = (1080 - 300)/2 = 390 (dy = +310)
    const vGroup = centerElementsInSlide(hGroup, [t1, t2], 'vertical', '16:9');
    assert.equal(vGroup.text?.[0].y, '390px');
    assert.equal(vGroup.text?.[1].y, '570px');

    // Locked element is untouched when selected alone or alongside unlocked elements
    assert.equal(centerElementsInSlide(baseSlide, [i1], 'horizontal', '16:9'), baseSlide);
    const mixedGroup = centerElementsInSlide(baseSlide, [i1, t1], 'horizontal', '16:9');
    assert.equal(mixedGroup.images?.[0].x, '40px');
    assert.equal(mixedGroup.text?.[0].x, '810px');
  });

  it('applies, replaces, toggles, and clears inline rich-text formatting on selected ranges', () => {
    assert.equal(normalizeSelectionHex('#f7a'), 'FF77AA');
    assert.equal(normalizeSelectionHex('fb7832'), 'FB7832');
    assert.equal(normalizeSelectionHex('not-a-color'), null);

    // Collapsed/empty selection is a no-op
    const untouched = applyColorToSelection('Om Sai Ram', { start: 3, end: 3 }, '#FB7832');
    assert.equal(untouched.content, 'Om Sai Ram');

    // Color a substring ("Sai") and verify inner selection stays on "Sai"
    const colored = applyColorToSelection('Om Sai Ram', { start: 3, end: 6 }, '#fb7832');
    assert.equal(colored.content, 'Om <c:FB7832>Sai</c> Ram');
    assert.deepEqual(colored.selection, { start: 13, end: 16 });
    assert.equal(
      colored.content.slice(colored.selection.start, colored.selection.end),
      'Sai',
    );

    // Re-coloring the same selection replaces the enclosing tag instead of nesting
    const recolored = applyColorToSelection(colored.content, colored.selection, '#E6C08B');
    assert.equal(recolored.content, 'Om <c:E6C08B>Sai</c> Ram');
    assert.deepEqual(recolored.selection, { start: 13, end: 16 });

    // Formatted markup converts cleanly to HTML spans for rendering
    assert.equal(nativeHtml(recolored.content), 'Om <span style="color: #E6C08B">Sai</span> Ram');
    assert.equal(sanitizeSlideHtml(nativeHtml(recolored.content)), 'Om <span style="color: #E6C08B">Sai</span> Ram');

    // Toggle bold and italic on/off cleanly
    const bolded = toggleInlineTagOnSelection(recolored.content, recolored.selection, 'b');
    assert.equal(bolded.content, 'Om <c:E6C08B><b>Sai</b></c> Ram');
    const unbolded = toggleInlineTagOnSelection(bolded.content, bolded.selection, 'b');
    assert.equal(unbolded.content, 'Om <c:E6C08B>Sai</c> Ram');

    const italicized = toggleInlineTagOnSelection(unbolded.content, unbolded.selection, 'i');
    assert.equal(italicized.content, 'Om <c:E6C08B><i>Sai</i></c> Ram');

    // Clear formatting strips tags both inside and immediately enclosing selection
    const cleared = clearFormattingInSelection(italicized.content, italicized.selection);
    assert.equal(cleared.content, 'Om Sai Ram');
    assert.deepEqual(cleared.selection, { start: 3, end: 6 });

    const clearedSpan = clearFormattingInSelection(
      'Om <span style="color: #FB7832"><b>Sai</b></span> Ram',
      { start: 3, end: 49 },
    );
    assert.equal(clearedSpan.content, 'Om Sai Ram');
  });

  it('normalizes contentEditable WYSIWYG HTML and CSS colors into canonical slide markup', () => {
    assert.equal(cssColorToHex6('#abc'), 'AABBCC');
    assert.equal(cssColorToHex6('#fb7832'), 'FB7832');
    assert.equal(cssColorToHex6('rgb(251, 120, 50)'), 'FB7832');
    assert.equal(cssColorToHex6('rgba(230, 192, 139, 1)'), 'E6C08B');
    assert.equal(cssColorToHex6('rgba(0, 0, 0, 0)'), null);
    assert.equal(cssColorToHex6('transparent'), null);

    // Converts browser font/span colors, strong/em, underline, div blocks, nbsp, and strips scripts
    const raw =
      '<div>Om <font color="#fb7832"><strong>Sai</strong></font></div>' +
      '<div><span style="color: rgb(230, 192, 139)"><em><u>Ram</u></em></span>&nbsp;!</div>' +
      '<script>alert(1)</script>' +
      '<div><br></div>';
    const normalized = normalizeWysiwygHtml(raw);
    assert.equal(
      normalized,
      'Om <c:FB7832><b>Sai</b></c>\n<c:E6C08B><i><u>Ram</u></i></c> !',
    );

    // Round-trips cleanly through nativeHtml for rendering
    assert.equal(
      nativeHtml(normalized),
      'Om <span style="color: #FB7832"><b>Sai</b></span><br /><span style="color: #E6C08B"><i><u>Ram</u></i></span> !',
    );
  });
});

describe('trim and center all text', () => {
  it('measures at full slide width before trimming, then centers', () => {
    const slide = {
      text: [
        { id: 'title', content: 'A long welcome line', x: 100, y: 200, width: 120, height: 300 },
        { id: 'empty', content: '  ', x: 10, y: 10, width: 120, height: 40 },
      ],
    };
    const widths = [];
    const result = trimAndCenterTextOverlays(
      slide,
      [{ kind: 'text', id: 'title' }, { kind: 'text', id: 'empty' }],
      '16:9',
      (_overlay, maxWidth) => {
        widths.push(maxWidth);
        return { width: 600, height: 80 };
      },
    );
    assert.deepEqual(widths, [1920]);
    const [title, empty] = result.text;
    assert.deepEqual([title.x, title.y, title.width, title.height], ['660px', '200px', '600px', '80px']);
    assert.deepEqual([empty.x, empty.width], [10, 120]);
  });
});
