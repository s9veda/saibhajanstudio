import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  adjustLyricsZoom,
  clampSlideIndex,
  isEditableEventTarget,
  isPickerEventTarget,
  nextSlideIndex,
  previousSlideIndex,
  resolveSwipeDirection,
  resolveWebPresentationKeyAction,
  resolveZoomedSlideBoxes,
  shouldCaptureHorizontalSwipe,
} from '../src/web/lib/presentationNavigation.ts';

describe('presentation keyboard and swipe navigation', () => {
  it('maps web keyboard shortcuts to slide navigation and zoom actions', () => {
    for (const key of ['ArrowRight', 'ArrowDown', 'PageDown', ' ']) {
      assert.equal(resolveWebPresentationKeyAction({ key }), 'next');
    }
    for (const key of ['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace']) {
      assert.equal(resolveWebPresentationKeyAction({ key }), 'previous');
    }
    assert.equal(resolveWebPresentationKeyAction({ key: 'Home' }), 'first');
    assert.equal(resolveWebPresentationKeyAction({ key: 'End' }), 'last');
    assert.equal(resolveWebPresentationKeyAction({ key: 'f' }), 'toggleFullscreen');
    assert.equal(resolveWebPresentationKeyAction({ key: 'F' }), 'toggleFullscreen');

    assert.equal(resolveWebPresentationKeyAction({ key: '+', isSongSlide: true }), 'zoomIn');
    assert.equal(resolveWebPresentationKeyAction({ key: '=', isSongSlide: true }), 'zoomIn');
    assert.equal(resolveWebPresentationKeyAction({ key: '-', isSongSlide: true }), 'zoomOut');
    assert.equal(resolveWebPresentationKeyAction({ key: '_', isSongSlide: true }), 'zoomOut');
    assert.equal(resolveWebPresentationKeyAction({ key: '0', isSongSlide: true }), 'zoomReset');
    assert.equal(resolveWebPresentationKeyAction({ key: '+', isSongSlide: false }), null);
  });

  it('closes template picker first or exits slideshow on Escape, and respects modifiers/inputs', () => {
    assert.equal(
      resolveWebPresentationKeyAction({ key: 'Escape', showTemplatePicker: true }),
      'closeTemplatePicker',
    );
    assert.equal(
      resolveWebPresentationKeyAction({ key: 'Escape', showTemplatePicker: false }),
      'exitPresentation',
    );
    assert.equal(
      resolveWebPresentationKeyAction({ key: 'Esc', showTemplatePicker: false }),
      'exitPresentation',
    );
    assert.equal(
      resolveWebPresentationKeyAction({ key: '', code: 'Escape', keyCode: 27, showTemplatePicker: false }),
      'exitPresentation',
    );
    assert.equal(
      resolveWebPresentationKeyAction({ key: 'ArrowRight', showTemplatePicker: true }),
      null,
    );
    assert.equal(
      resolveWebPresentationKeyAction({ key: 'ArrowRight', metaKey: true }),
      null,
    );
    assert.equal(
      resolveWebPresentationKeyAction({ key: 'ArrowRight', ctrlKey: true }),
      null,
    );
    assert.equal(
      resolveWebPresentationKeyAction({ key: 'ArrowRight', isEditableTarget: true }),
      null,
    );

    assert.equal(isEditableEventTarget({ tagName: 'INPUT' }), true);
    assert.equal(isEditableEventTarget({ tagName: 'TEXTAREA' }), true);
    assert.equal(isEditableEventTarget({ isContentEditable: true }), true);
    assert.equal(isEditableEventTarget({ tagName: 'DIV', getAttribute: () => 'button' }), false);
  });

  it('tells pickers, which should not swallow Escape, apart from text fields', () => {
    assert.equal(isPickerEventTarget({ tagName: 'SELECT' }), true);
    assert.equal(isPickerEventTarget({ tagName: 'INPUT', type: 'color' }), true);
    assert.equal(isPickerEventTarget({ tagName: 'INPUT', type: 'text' }), false);
    assert.equal(isPickerEventTarget({ tagName: 'INPUT', type: 'number' }), false);
    assert.equal(isPickerEventTarget({ tagName: 'TEXTAREA' }), false);
    assert.equal(isPickerEventTarget(null), false);
  });

  it('captures horizontal mobile swipes without interfering with vertical scroll', () => {
    assert.equal(shouldCaptureHorizontalSwipe(18, 4), true);
    assert.equal(shouldCaptureHorizontalSwipe(-22, 6), true);
    assert.equal(shouldCaptureHorizontalSwipe(6, 2), false);
    assert.equal(shouldCaptureHorizontalSwipe(15, 25), false);

    assert.equal(resolveSwipeDirection(-55, 8, 0.1), 'next');
    assert.equal(resolveSwipeDirection(55, 8, 0.1), 'previous');
    assert.equal(resolveSwipeDirection(-20, 4, -0.4), 'next');
    assert.equal(resolveSwipeDirection(20, 4, 0.4), 'previous');
    assert.equal(resolveSwipeDirection(-12, 2, -0.1), null);
    assert.equal(resolveSwipeDirection(-40, 40, -0.5), null);
  });

  it('clamps slide indices and lyrics zoom bounds', () => {
    assert.equal(clampSlideIndex(-2, 5), 0);
    assert.equal(clampSlideIndex(9, 5), 4);
    assert.equal(clampSlideIndex(2, 0), 0);

    assert.equal(nextSlideIndex(0, 3), 1);
    assert.equal(nextSlideIndex(2, 3), 2);
    assert.equal(previousSlideIndex(2, 3), 1);
    assert.equal(previousSlideIndex(0, 3), 0);

    assert.equal(adjustLyricsZoom(1, 0.1), 1.1);
    assert.equal(adjustLyricsZoom(1.5, 0.1), 1.5);
    assert.equal(adjustLyricsZoom(0.5, -0.1), 0.5);
  });

  it('keeps lyrics top-anchored and translation bottom-anchored with independent zooms', () => {
    const base = {
      slideHeight: 1080,
      titleY: 54,
      titleFontSize: 48,
      lyrics: { x: 40, y: 216, width: 1840, height: 500, zIndex: 21 },
      lyricsFontSize: 36,
      meaning: { x: 40, y: 810, width: 1840, height: 200, zIndex: 22 },
      meaningFontSize: 24,
    };

    const neutral = resolveZoomedSlideBoxes({ ...base, lyricsZoom: 1, meaningZoom: 1, hasMeaning: true });
    assert.equal(neutral.lyrics.y, 216);
    assert.equal(neutral.lyrics.height, 500);
    assert.equal(neutral.meaning.y + neutral.meaning.height, 972);

    const zoomedIn = resolveZoomedSlideBoxes({ ...base, lyricsZoom: 1.4, meaningZoom: 0.6, hasMeaning: true });
    assert.equal(zoomedIn.lyrics.y, 216);
    assert.ok(zoomedIn.lyrics.height > 500);
    assert.ok(zoomedIn.meaning.y > 810);
    assert.ok(zoomedIn.meaning.height < 200);
    assert.equal(zoomedIn.meaning.y + zoomedIn.meaning.height, 972);
    assert.ok(zoomedIn.lyrics.y + zoomedIn.lyrics.height <= zoomedIn.meaning.y - 12);

    const zoomedOutWithMeaning = resolveZoomedSlideBoxes({ ...base, lyricsZoom: 0.7, meaningZoom: 1.3, hasMeaning: true });
    assert.equal(zoomedOutWithMeaning.lyrics.y, 216);
    assert.ok(zoomedOutWithMeaning.meaning.height > 200);
    assert.equal(zoomedOutWithMeaning.meaning.y + zoomedOutWithMeaning.meaning.height, 972);
    assert.ok(zoomedOutWithMeaning.lyrics.height >= Math.round(500 * 0.7));
    assert.ok(
      zoomedOutWithMeaning.lyrics.y + zoomedOutWithMeaning.lyrics.height <= zoomedOutWithMeaning.meaning.y - 12,
    );

    const zoomedOutNoMeaning = resolveZoomedSlideBoxes({ ...base, lyricsZoom: 0.6, meaningZoom: 1, hasMeaning: false });
    assert.equal(zoomedOutNoMeaning.lyrics.y, 216);
    assert.ok(zoomedOutNoMeaning.lyrics.height > zoomedOutWithMeaning.lyrics.height);
    assert.ok(zoomedOutNoMeaning.lyrics.y + zoomedOutNoMeaning.lyrics.height <= 972);
  });
});
