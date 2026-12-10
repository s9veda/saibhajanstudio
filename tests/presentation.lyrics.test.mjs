import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { describe, it } from 'node:test';
import {
  buildSlideLyricsHtml,
  nativeHtml,
  SLIDE_HTML_TAGS_STYLES,
} from '../src/web/lib/presentationHtml.ts';
import { formatSongSlidePitchDisplay } from '../src/web/lib/pitch.ts';

const require = createRequire(import.meta.url);

describe('presentation slide HTML & lyrics formatting', () => {
  it('converts actual and escaped newlines into <br /> line breaks', () => {
    assert.equal(
      nativeHtml('Anandadayi Sai Ram\nParameshwara Partheeshwara'),
      'Anandadayi Sai Ram<br />Parameshwara Partheeshwara',
    );
    assert.equal(
      nativeHtml('Line 1\\nLine 2\\r\\nLine 3\r\nLine 4'),
      'Line 1<br />Line 2<br />Line 3<br />Line 4',
    );
  });

  it('interprets <c:HEX>, <font>, <center>, and avoids double breaks after <br> or block tags', () => {
    const sample =
      'Born the King of angels<br>\n<c:00ff00>Piano (softly)</c:00ff00>\nO come\n\n<b>Chorus</b>';
    assert.equal(
      nativeHtml(sample),
      'Born the King of angels<br><span style="color: #00ff00">Piano (softly)</span><br />O come<br /><br /><b>Chorus</b>',
    );

    assert.equal(
      nativeHtml('<c:#0f0>Soft</c>\n<font color="#ff9900">Warm</font>\n<center>Centered</center>'),
      '<span style="color: #0f0">Soft</span><br /><span style="color: #ff9900">Warm</span><div style="text-align: center">Centered</div>',
    );

    assert.equal(
      nativeHtml('<p>Line 1</p>\n<p>Line 2</p>'),
      '<p>Line 1</p><p>Line 2</p>',
    );
    assert.equal(
      nativeHtml('<p>O Sai,&nbsp;Lord of&nbsp;all</p>\\n<b>Amen</b>'),
      '<p>O Sai,&nbsp;Lord of&nbsp;all</p><b>Amen</b>',
    );
  });

  it('prepends song title as first line of slide lyrics when not already present', () => {
    const html = buildSlideLyricsHtml({
      title: 'Akhilanda Koti Brahmanda Sai',
      lyrics: 'Anandadayi Sai Ram\nParameshwara Partheeshwara',
      fallbackText: 'No lyrics yet.',
    });
    assert.equal(
      html,
      'Akhilanda Koti Brahmanda Sai<br />Anandadayi Sai Ram<br />Parameshwara Partheeshwara',
    );
  });

  it('escapes HTML characters in the prepended title and handles block-tag lyrics', () => {
    assert.equal(
      buildSlideLyricsHtml({
        title: 'Sai & <Rama>',
        lyrics: '<b>Jai Sai Ram</b>\\n<i>Jai Sai Shyam</i>',
        fallbackText: 'No lyrics yet.',
      }),
      'Sai &amp; &lt;Rama&gt;<br /><b>Jai Sai Ram</b><br /><i>Jai Sai Shyam</i>',
    );

    assert.equal(
      buildSlideLyricsHtml({
        title: 'Peace Prayer',
        lyrics: '<p>Samastha Lokah</p><p>Sukhino Bhavantu</p>',
        fallbackText: 'No lyrics yet.',
      }),
      '<div>Peace Prayer</div><p>Samastha Lokah</p><p>Sukhino Bhavantu</p>',
    );
  });

  it('does not duplicate title when first line of lyrics already matches title', () => {
    assert.equal(
      buildSlideLyricsHtml({
        title: 'O Come, all ye faithful',
        lyrics: '<b>O come, all ye faithful</b>\nJoyful and triumphant',
        fallbackText: 'No lyrics yet.',
      }),
      '<b>O come, all ye faithful</b><br />Joyful and triumphant',
    );
  });

  it('includes title on first line even when falling back to empty lyrics message', () => {
    assert.equal(
      buildSlideLyricsHtml({
        title: 'Om Sai Ram',
        lyrics: '   ',
        fallbackText: 'No lyrics yet.',
      }),
      'Om Sai Ram<br />No lyrics yet.',
    );
  });

  it('produces transient-render-engine nodes with decoration styles preserved', () => {
    const trePath = require.resolve('@native-html/transient-render-engine', {
      paths: [
        new URL('../src', import.meta.url).pathname,
        new URL('../src/node_modules/@native-html/render', import.meta.url).pathname,
      ],
    });
    const tre = require(trePath);
    const engine = new tre.TRenderEngine({
      stylesConfig: {
        baseStyle: {
          color: '#ffffff',
          fontSize: 32,
          fontWeight: '700',
          fontStyle: 'normal',
          textAlign: 'center',
        },
        tagsStyles: SLIDE_HTML_TAGS_STYLES,
      },
    });

    const html = buildSlideLyricsHtml({
      title: 'O Come, all ye faithful',
      lyrics: 'O Come, all ye faithful\\n<c:00ff00>Piano</c:00ff00>\n<i>Soft</i> <u>Hold</u>',
      fallbackText: 'No lyrics yet.',
    });
    const doc = engine.buildTTree(html);
    const serialized = doc.toString();
    assert.match(serialized, /data="O Come, all ye faithful"/);
    assert.match(serialized, /<TText tagName="span" data="Piano" \/>/);
    assert.match(serialized, /<TText tagName="i" data="Soft" \/>/);
    assert.match(serialized, /<TText tagName="u" data="Hold" \/>/);
  });

  it('displays both ref gents and ref ladies pitches when singer or singer scale is missing', () => {
    assert.deepEqual(
      formatSongSlidePitchDisplay({
        refGents: '2',
        refLadies: '5',
      }),
      {
        singerLabel: 'Gents/Ladies',
        pitchLabel: '2 (D) / 5 (G)',
      },
    );

    assert.deepEqual(
      formatSongSlidePitchDisplay({
        singerName: 'Asha',
        refGents: 'C#',
        refLadies: 'F#',
      }),
      {
        singerLabel: 'Asha',
        pitchLabel: 'Gents: 1.5 (C♯) / Ladies: 4.5 (F♯)',
      },
    );

    assert.deepEqual(
      formatSongSlidePitchDisplay({
        singerName: 'Ravi',
        pitch: '3M',
        refGents: '2',
        refLadies: '5',
      }),
      {
        singerLabel: 'Ravi',
        pitchLabel: '3M (E major)',
      },
    );

    assert.deepEqual(
      formatSongSlidePitchDisplay({
        refLadies: '6',
      }),
      {
        singerLabel: 'Ladies',
        pitchLabel: '6 (A)',
      },
    );
  });
});
