import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  adjustLyricsZoom,
  clampSlideIndex,
  isEditableEventTarget,
  nextSlideIndex,
  previousSlideIndex,
  resolveSwipeDirection,
  resolveWebPresentationKeyAction,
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
});
