import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import JSZip from '../src/node_modules/jszip/lib/index.js';
import {
  base64ToUint8Array,
  buildPresentationPptxBytes,
  buildTemplateDraftFromPptx,
  buildTemplatePptxBytes,
  escapeXml,
  parsePptxBytes,
  parseRichTextParagraphs,
  parseXml,
  uint8ArrayToBase64,
} from '../src/web/lib/pptxCodec.ts';

const TINY_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=';

describe('PPTX XML codec, template import/export, and presentation export', () => {
  it('parses namespaces, attributes, entities, CDATA, and strips invalid XML chars', () => {
    assert.equal(escapeXml('A & B <"C"> \'D\'\x00\x07'), 'A &amp; B &lt;&quot;C&quot;&gt; &apos;D&apos;');

    const doc = parseXml(
      '<?xml version="1.0" encoding="UTF-8"?>' +
        '<!-- comment -->' +
        '<p:sld xmlns:p="urn:p"><p:cSld name="Om &amp; Sai"><a:t><![CDATA[Raw <text>]]></a:t><a:br/></p:cSld></p:sld>',
    );
    assert.equal(doc.tag, 'p:sld');
    assert.equal(doc.localName, 'sld');
    assert.equal(doc.children[0].attrs.name, 'Om & Sai');
    assert.equal(doc.children[0].children[0].text, 'Raw <text>');
    assert.equal(doc.children[0].children[1].localName, 'br');
  });

  it('parses rich HTML/tag formatting into styled text runs', () => {
    const paragraphs = parseRichTextParagraphs(
      '<b>Om</b> <c:FF0000><i>Sai</i></c:FF0000><br><span style="color: #00ff00">Ram</span>',
      '#FFFFFF',
    );
    assert.equal(paragraphs.length, 2);
    assert.deepEqual(paragraphs[0], [
      { text: 'Om', bold: true, italic: false, color: 'FFFFFF' },
      { text: ' ', bold: false, italic: false, color: 'FFFFFF' },
      { text: 'Sai', bold: false, italic: true, color: 'FF0000' },
    ]);
    assert.deepEqual(paragraphs[1], [
      { text: 'Ram', bold: false, italic: false, color: '00FF00' },
    ]);
  });

  it('round-trips a multi-slide template through PPTX export and import', async () => {
    const pngBytes = base64ToUint8Array(TINY_PNG_BASE64);
    const template = {
      id: 'tpl-1',
      name: 'Roundtrip Template',
      description: 'Test deck',
      aspectRatio: '16:9',
      referenceSlideIndex: 0,
      isDefault: false,
      slides: [
        {
          background: { type: 'color', value: '#152D33' },
          images: [],
          videos: [],
          audios: [],
          text: [],
          songTitleStyle: { x: 40, y: 54, width: 1840, height: 100, fontSize: '48px', fontWeight: 'bold', textAlign: 'center', color: '#ffffff' },
          songLyricsStyle: { x: 40, y: 216, width: 1840, height: 500, fontSize: '36px', fontWeight: 'bold', textAlign: 'center', color: '#ffffff' },
          songTranslationStyle: { x: 40, y: 810, width: 1840, height: 200, fontSize: '24px', fontWeight: 'normal', textAlign: 'center', color: '#cccccc' },
        },
        {
          background: { type: 'image', value: 'https://media.test/bg.png', opacity: 0.9 },
          images: [
            { id: 'img-1', url: 'https://media.test/logo.png', x: '100px', y: '80px', width: '320px', height: '180px', rotation: 15, zIndex: 2 },
          ],
          videos: [],
          audios: [],
          text: [
            {
              id: 'txt-1',
              content: 'Welcome <b>Sai</b> <c:FFD700>Family</c:FFD700>',
              x: '200px',
              y: '300px',
              width: '1200px',
              height: '200px',
              fontSize: '42px',
              fontFamily: 'Georgia',
              color: '#FFFFFF',
              textAlign: 'center',
              verticalAlign: 'middle',
              zIndex: 3,
            },
          ],
        },
      ],
    };

    const pptxBytes = await buildTemplatePptxBytes(template, {
      loadMedia: async (url) => ({
        bytes: pngBytes,
        mimeType: 'image/png',
        ext: url.endsWith('.png') ? 'png' : 'bin',
      }),
    });
    assert.ok(pptxBytes.length > 500);

    const parsed = await parsePptxBytes(pptxBytes);
    assert.equal(parsed.aspectRatio, '16:9');
    assert.equal(parsed.slides.length, 2);
    assert.equal(parsed.media.size, 2);
    assert.equal(parsed.slides[0].background?.type, 'color');
    assert.equal(parsed.slides[0].background?.value.toLowerCase(), '#152d33');
    assert.equal(parsed.slides[1].background?.type, 'image');
    assert.equal(parsed.slides[1].images.length, 1);
    assert.equal(Math.round(parsed.slides[1].images[0].rotation || 0), 15);
    assert.equal(parsed.slides[1].textBoxes.length, 1);
    assert.equal(parsed.slides[1].textBoxes[0].align, 'center');
    assert.equal(parsed.slides[1].textBoxes[0].verticalAlign, 'middle');
    assert.ok(parsed.slides[1].textBoxes[0].content.includes('<b>Sai</b>'));
    assert.ok(parsed.slides[1].textBoxes[0].content.includes('<c:FFD700>Family</c:FFD700>'));

    const draft = buildTemplateDraftFromPptx(parsed, {
      templateName: 'Imported Roundtrip',
      fileName: 'Roundtrip.pptx',
      centerIds: [3],
    });
    assert.equal(draft.name, 'Imported Roundtrip');
    assert.equal(draft.aspectRatio, '16:9');
    assert.equal(draft.referenceSlideIndex, 0);
    assert.deepEqual(draft.centerIds, [3]);
    // Reference slide prepended + 2 imported slides
    assert.equal(draft.slides.length, 3);
    assert.equal(draft.slides[2].images?.[0].x, '100px');
    assert.equal(draft.slides[2].images?.[0].y, '80px');
    assert.ok(draft.slides[2].images?.[0].url.startsWith('data:image/png;base64,'));
    assert.equal(uint8ArrayToBase64(pngBytes), TINY_PNG_BASE64);
  });

  it('exports a presentation with intro, song slides, and outro into a valid PPTX zip', async () => {
    const template = {
      id: 'tpl-pres',
      name: 'Bhajan Deck',
      aspectRatio: '4:3',
      referenceSlideIndex: 1,
      isDefault: false,
      slides: [
        {
          background: { type: 'color', value: '#102028' },
          text: [{ id: 'intro', content: 'Intro Slide', x: '100px', y: '200px', width: '1400px', height: '200px', fontSize: '48px', color: '#FFFFFF' }],
        },
        {
          background: { type: 'color', value: '#152D33' },
          songTitleStyle: { x: 40, y: 54, width: 1520, height: 100, fontSize: '44px', fontWeight: 'bold', textAlign: 'center', color: '#E6C08B' },
          songLyricsStyle: { x: 40, y: 200, width: 1520, height: 600, fontSize: '34px', fontWeight: 'bold', textAlign: 'center', color: '#FFFFFF' },
          songTranslationStyle: { x: 40, y: 840, width: 1520, height: 180, fontSize: '24px', textAlign: 'center', color: '#D1D5DB' },
          bottomLeftTextStyle: { x: 40, y: 1100, width: 700, height: 54, fontSize: '20px', textAlign: 'left', color: '#FFFFFF' },
          bottomRightTextStyle: { x: 820, y: 1100, width: 740, height: 54, fontSize: '20px', textAlign: 'right', color: '#FFFFFF' },
        },
        {
          background: { type: 'color', value: '#201528' },
          text: [{ id: 'outro', content: 'Outro Slide', x: '100px', y: '200px', width: '1400px', height: '200px', fontSize: '48px', color: '#FFFFFF' }],
        },
      ],
    };

    const bytes = await buildPresentationPptxBytes({
      sessionName: 'Thursday Bhajans',
      template,
      openingText: 'Next: Ganesha Sharanam - Ravi - C',
      songs: [
        {
          title: 'Ganesha Sharanam',
          lyrics: '<b>Ganesha</b> Sharanam<br>Sharanam Ganesha',
          meaning: 'Surrender to Lord Ganesha.',
          bottomLeftText: 'Current: Ravi - C',
          bottomRightText: 'Next: Om Sai Ram - Meera - G',
        },
        {
          title: 'Om Sai Ram',
          lyrics: 'Om Sai Ram\nJai Sai Ram',
          meaning: 'Salutations to Lord Sai.',
          bottomLeftText: 'Current: Meera - G',
        },
      ],
    });

    const zip = await JSZip.loadAsync(bytes);
    assert.ok(zip.file('[Content_Types].xml'));
    const presXml = await zip.file('ppt/presentation.xml').async('string');
    assert.ok(presXml.includes('cy="6858000"')); // 4:3 EMU height
    const s1 = await zip.file('ppt/slides/slide1.xml').async('string');
    const s2 = await zip.file('ppt/slides/slide2.xml').async('string');
    const s3 = await zip.file('ppt/slides/slide3.xml').async('string');
    const s4 = await zip.file('ppt/slides/slide4.xml').async('string');
    assert.equal(zip.file('ppt/slides/slide5.xml'), null);
    assert.ok(s1.includes('Intro Slide'));
    assert.ok(s1.includes('Next: Ganesha Sharanam - Ravi - C'));
    assert.ok(!s4.includes('Next:'));
    assert.ok(s2.includes('Ganesha Sharanam'));
    assert.ok(s2.includes('Surrender to Lord Ganesha.'));
    assert.ok(s2.includes('Current: Ravi - C'));
    assert.ok(s2.includes('Next: Om Sai Ram - Meera - G'));
    assert.ok(s3.includes('Om Sai Ram'));
    assert.ok(s3.includes('Current: Meera - G'));
    assert.ok(s4.includes('Outro Slide'));
  });
});
