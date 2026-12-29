import JSZip from 'jszip';
import type {
  PresentationAudioOverlay,
  PresentationBackground,
  PresentationImageOverlay,
  PresentationTemplate,
  PresentationTemplateSlide,
  PresentationTextOverlay,
  PresentationTextStyle,
  PresentationVideoOverlay,
} from './presentation';
import type { AspectRatio, NormalizedTemplateDraft } from './templateLayout';

const EMU_PER_PX = 9525;
const DEFAULT_EMU_WIDTH = 9144000;
const DEFAULT_EMU_HEIGHT_16_9 = 5143500;
const DEFAULT_EMU_HEIGHT_4_3 = 6858000;
const MAX_INLINE_DATA_URL_BYTES = 512 * 1024;
const DEFAULT_BG_HEX = '#152D33';

const ASPECT_DIMS: Record<AspectRatio, { width: number; height: number }> = {
  '16:9': { width: 1920, height: 1080 },
  '4:3': { width: 1600, height: 1200 },
};

const FONT_FALLBACKS: Record<string, string> = {
  Constantia: 'Constantia, Georgia, serif',
  'Monotype Corsiva': 'Monotype Corsiva, Brush Script MT, cursive',
  'Microsoft New Tai Lue': 'Microsoft New Tai Lue, Segoe UI, sans-serif',
  'Palatino Linotype': 'Palatino Linotype, Palatino, Georgia, serif',
  Calibri: 'Calibri, Arial, sans-serif',
  Arial: 'Arial, Helvetica, sans-serif',
  'Times New Roman': 'Times New Roman, Times, serif',
  Georgia: 'Georgia, serif',
};

const DEFAULT_SCHEME_COLORS: Record<string, string> = {
  dk1: '#000000',
  lt1: '#ffffff',
  dk2: '#1f2937',
  lt2: '#e5e7eb',
  accent1: '#4472c4',
  accent2: '#ed7d31',
  accent3: '#a5a5a5',
  accent4: '#ffc000',
  accent5: '#5b9bd5',
  accent6: '#70ad47',
  bg1: '#ffffff',
  bg2: '#000000',
  tx1: '#000000',
  tx2: '#ffffff',
};

const EXT_MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  bmp: 'image/bmp',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  mp4: 'video/mp4',
  mov: 'video/quicktime',
  avi: 'video/x-msvideo',
  wmv: 'video/x-ms-wmv',
  webm: 'video/webm',
  m4v: 'video/x-m4v',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  ogg: 'audio/ogg',
  wma: 'audio/x-ms-wma',
  flac: 'audio/flac',
};

const MIME_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/gif': 'gif',
  'image/bmp': 'bmp',
  'image/webp': 'webp',
  'image/svg+xml': 'svg',
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
  'video/webm': 'webm',
  'audio/mpeg': 'mp3',
  'audio/mp3': 'mp3',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
  'audio/mp4': 'm4a',
  'audio/x-m4a': 'm4a',
  'audio/aac': 'aac',
  'audio/ogg': 'ogg',
  'audio/flac': 'flac',
};

const TRANSPARENT_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

// ---------------------------------------------------------------------------
// Minimal pure-TS XML parser & serializer (no DOMParser required)
// ---------------------------------------------------------------------------

export interface XmlNode {
  tag: string;
  localName: string;
  attrs: Record<string, string>;
  children: XmlNode[];
  text: string;
}

function unescapeXmlEntities(value: string): string {
  return value.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (_match, ent: string) => {
    if (ent === 'amp') return '&';
    if (ent === 'lt') return '<';
    if (ent === 'gt') return '>';
    if (ent === 'quot') return '"';
    if (ent === 'apos') return "'";
    if (ent.startsWith('#x')) {
      const code = Number.parseInt(ent.slice(2), 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    }
    if (ent.startsWith('#')) {
      const code = Number.parseInt(ent.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    }
    return '';
  });
}

export function escapeXml(text: string): string {
  return String(text ?? '')
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function stripNamespace(name: string): string {
  const idx = name.indexOf(':');
  return idx >= 0 ? name.slice(idx + 1) : name;
}

function parseAttributes(raw: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const re = /([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(raw)) !== null) {
    attrs[match[1]] = unescapeXmlEntities(match[2] ?? match[3] ?? '');
  }
  return attrs;
}

export function parseXml(xml: string): XmlNode {
  const root: XmlNode = { tag: '#root', localName: '#root', attrs: {}, children: [], text: '' };
  const stack: XmlNode[] = [root];
  const tokenRe = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[([\s\S]*?)\]\]>|<!DOCTYPE[\s\S]*?>|<\/([^>\s]+)\s*>|<([^\s/>]+)([^>]*?)(\/?)>/g;

  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = tokenRe.exec(xml)) !== null) {
    if (match.index > lastIndex) {
      const textChunk = unescapeXmlEntities(xml.slice(lastIndex, match.index));
      if (textChunk) {
        stack[stack.length - 1].text += textChunk;
      }
    }
    lastIndex = tokenRe.lastIndex;

    if (match[1] !== undefined) {
      stack[stack.length - 1].text += match[1];
      continue;
    }

    if (match[2] !== undefined) {
      const closeName = match[2];
      for (let i = stack.length - 1; i >= 1; i -= 1) {
        if (stack[i].tag === closeName || stack[i].localName === stripNamespace(closeName)) {
          stack.length = i;
          break;
        }
      }
      continue;
    }

    if (match[3] !== undefined) {
      const tag = match[3];
      const node: XmlNode = {
        tag,
        localName: stripNamespace(tag),
        attrs: parseAttributes(match[4] || ''),
        children: [],
        text: '',
      };
      stack[stack.length - 1].children.push(node);
      if (match[5] !== '/') {
        stack.push(node);
      }
    }
  }

  return root.children[0] ?? root;
}

function directChildren(node: XmlNode | null | undefined, localName?: string): XmlNode[] {
  if (!node) return [];
  if (!localName) return node.children;
  return node.children.filter((child) => child.localName === localName);
}

function findFirst(node: XmlNode | null | undefined, localName: string): XmlNode | null {
  if (!node) return null;
  for (const child of node.children) {
    if (child.localName === localName) return child;
    const nested = findFirst(child, localName);
    if (nested) return nested;
  }
  return null;
}

function findAll(node: XmlNode | null | undefined, localName: string): XmlNode[] {
  const results: XmlNode[] = [];
  if (!node) return results;
  const walk = (curr: XmlNode) => {
    for (const child of curr.children) {
      if (child.localName === localName) results.push(child);
      walk(child);
    }
  };
  walk(node);
  return results;
}

function getAttr(node: XmlNode | null | undefined, name: string): string | undefined {
  if (!node) return undefined;
  if (name in node.attrs) return node.attrs[name];
  const local = stripNamespace(name);
  for (const [k, v] of Object.entries(node.attrs)) {
    if (stripNamespace(k) === local) return v;
  }
  return undefined;
}

function getText(node: XmlNode | null | undefined): string {
  if (!node) return '';
  let out = node.text;
  for (const child of node.children) {
    out += getText(child);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Base64 helpers (safe for large binaries on Hermes, browsers, and Node)
// ---------------------------------------------------------------------------

export function uint8ArrayToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined' && typeof Buffer.from === 'function') {
    return Buffer.from(bytes).toString('base64');
  }
  const chunkSize = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    parts.push(String.fromCharCode(...slice));
  }
  return btoa(parts.join(''));
}

export function base64ToUint8Array(base64: string): Uint8Array {
  const clean = base64.replace(/\s+/g, '');
  if (typeof Buffer !== 'undefined' && typeof Buffer.from === 'function') {
    return new Uint8Array(Buffer.from(clean, 'base64'));
  }
  const binary = atob(clean);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function hex6(color: string | undefined, fallback: string): string {
  if (!color) return fallback;
  const trimmed = color.trim();
  const rgbMatch = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(trimmed);
  if (rgbMatch) {
    return [rgbMatch[1], rgbMatch[2], rgbMatch[3]]
      .map((part) => Math.max(0, Math.min(255, Number.parseInt(part, 10))).toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase();
  }
  let hex = trimmed.replace(/^#/, '');
  if (hex.length === 3) {
    hex = hex.split('').map((ch) => ch + ch).join('');
  }
  if (/^[0-9a-fA-F]{6}$/.test(hex)) return hex.toUpperCase();
  if (/^[0-9a-fA-F]{8}$/.test(hex)) return hex.slice(0, 6).toUpperCase();
  return fallback;
}

function resolveZipTarget(basePath: string, target: string): string {
  const clean = target.replace(/\\/g, '/');
  if (clean.startsWith('/')) return clean.replace(/^\/+/, '');
  const baseParts = basePath.split('/').slice(0, -1);
  for (const part of clean.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') baseParts.pop();
    else baseParts.push(part);
  }
  return baseParts.join('/');
}

function parseCoordPx(value: number | string | undefined, axisSize: number, fallback: number): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed.endsWith('%')) {
      const pct = Number.parseFloat(trimmed);
      if (Number.isFinite(pct)) return (pct / 100) * axisSize;
    }
    const parsed = Number.parseFloat(trimmed.replace(/px$/i, ''));
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

function parseFontPt(fontSize: string | undefined, templateHeight: number, slideHeightIn: number): number {
  const raw = String(fontSize || '24px').trim().toLowerCase();
  let pt = 18;
  if (raw.endsWith('pt')) {
    pt = Number.parseFloat(raw) || 18;
  } else if (raw.endsWith('rem') || raw.endsWith('em')) {
    pt = (Number.parseFloat(raw) || 1) * 16 * 0.75;
  } else {
    const px = Number.parseFloat(raw.replace(/px$/, '')) || 24;
    pt = (px / templateHeight) * slideHeightIn * 72;
  }
  return Math.max(6, Math.min(120, Math.round(pt * 10) / 10));
}

function defaultSongStylesForAspect(aspectRatio: AspectRatio): {
  songTitleStyle: PresentationTextStyle;
  songLyricsStyle: PresentationTextStyle;
  songTranslationStyle: PresentationTextStyle;
  bottomLeftTextStyle: PresentationTextStyle;
  bottomRightTextStyle: PresentationTextStyle;
} {
  const dims = ASPECT_DIMS[aspectRatio];
  const sx = dims.width / 1920;
  const sy = dims.height / 1080;
  const sf = Math.min(sx, sy);
  return {
    songTitleStyle: {
      x: Math.round(40 * sx),
      y: Math.round(54 * sy),
      width: Math.round(1840 * sx),
      height: Math.round(100 * sy),
      zIndex: 20,
      fontSize: `${Math.round(48 * sf)}px`,
      fontWeight: 'bold',
      textAlign: 'center',
      color: '#ffffff',
    },
    songLyricsStyle: {
      x: Math.round(40 * sx),
      y: Math.round(216 * sy),
      width: Math.round(1840 * sx),
      height: Math.round(500 * sy),
      zIndex: 21,
      fontSize: `${Math.round(36 * sf)}px`,
      fontWeight: 'bold',
      textAlign: 'center',
      color: '#ffffff',
    },
    songTranslationStyle: {
      x: Math.round(40 * sx),
      y: Math.round(810 * sy),
      width: Math.round(1840 * sx),
      height: Math.round(200 * sy),
      zIndex: 22,
      fontSize: `${Math.round(24 * sf)}px`,
      fontWeight: 'normal',
      textAlign: 'center',
      color: '#ffffff',
    },
    bottomLeftTextStyle: {
      x: Math.round(40 * sx),
      y: Math.round(dims.height * 0.92),
      width: Math.round((dims.width - 120) / 2),
      height: 54,
      zIndex: 23,
      fontSize: '20px',
      fontWeight: 'normal',
      textAlign: 'left',
      color: '#ffffff',
    },
    bottomRightTextStyle: {
      x: Math.round(dims.width / 2),
      y: Math.round(dims.height * 0.92),
      width: Math.round((dims.width - 120) / 2),
      height: 54,
      zIndex: 24,
      fontSize: '20px',
      fontWeight: 'normal',
      textAlign: 'right',
      color: '#ffffff',
    },
  };
}

// ---------------------------------------------------------------------------
// Rich text parser (shared between export and tests)
// ---------------------------------------------------------------------------

export interface StyledTextRun {
  text: string;
  bold: boolean;
  italic: boolean;
  color: string;
}

export function parseRichTextParagraphs(input: string, defaultColor: string): StyledTextRun[][] {
  const baseColor = hex6(defaultColor, 'FFFFFF');
  if (!input) return [];

  const normalized = input
    .replace(/\r\n/g, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p\s*>/gi, '\n')
    .replace(/<p(?:\s[^>]*)?>/gi, '')
    .replace(/<\/div\s*>/gi, '\n')
    .replace(/<div(?:\s[^>]*)?>/gi, '');

  const paragraphs: StyledTextRun[][] = [[]];
  const stateStack: { bold: boolean; italic: boolean; color: string }[] = [
    { bold: false, italic: false, color: baseColor },
  ];

  const pushText = (raw: string) => {
    const decoded = unescapeXmlEntities(raw);
    const current = stateStack[stateStack.length - 1];
    const parts = decoded.split('\n');
    parts.forEach((part, idx) => {
      if (idx > 0) paragraphs.push([]);
      if (!part) return;
      const para = paragraphs[paragraphs.length - 1];
      const prev = para[para.length - 1];
      if (prev && prev.bold === current.bold && prev.italic === current.italic && prev.color === current.color) {
        prev.text += part;
      } else {
        para.push({ text: part, bold: current.bold, italic: current.italic, color: current.color });
      }
    });
  };

  const tagRe = /<\/?([a-zA-Z0-9:_-]+)([^>]*)>/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = tagRe.exec(normalized)) !== null) {
    if (match.index > lastIndex) {
      pushText(normalized.slice(lastIndex, match.index));
    }
    lastIndex = tagRe.lastIndex;

    const full = match[0];
    const isClose = full.startsWith('</');
    const tag = match[1].toLowerCase();
    const attrs = match[2] || '';

    if (isClose) {
      if (
        tag === 'b' || tag === 'strong' || tag === 'i' || tag === 'em' ||
        tag === 'span' || tag.startsWith('c:')
      ) {
        if (stateStack.length > 1) stateStack.pop();
      }
      continue;
    }

    const parent = stateStack[stateStack.length - 1];
    if (tag === 'b' || tag === 'strong') {
      stateStack.push({ ...parent, bold: true });
    } else if (tag === 'i' || tag === 'em') {
      stateStack.push({ ...parent, italic: true });
    } else if (tag.startsWith('c:') && /^[0-9a-f]{6}$/i.test(tag.slice(2))) {
      stateStack.push({ ...parent, color: tag.slice(2).toUpperCase() });
    } else if (tag === 'span') {
      const colorMatch = /color\s*:\s*([^;"']+)/i.exec(attrs);
      const nextColor = colorMatch ? hex6(colorMatch[1], parent.color) : parent.color;
      stateStack.push({ ...parent, color: nextColor });
    }
  }

  if (lastIndex < normalized.length) {
    pushText(normalized.slice(lastIndex));
  }

  while (paragraphs.length > 1 && paragraphs[paragraphs.length - 1].length === 0) {
    paragraphs.pop();
  }
  return paragraphs;
}

// ---------------------------------------------------------------------------
// PPTX Import
// ---------------------------------------------------------------------------

export interface ExtractedPptxMedia {
  filename: string;
  mimeType: string;
  kind: 'image' | 'video' | 'audio';
  bytes: Uint8Array;
}

export interface ParsedPptxSlide {
  background?: { type: 'color'; value: string } | { type: 'image'; filename: string; opacity?: number };
  images: {
    id: string;
    filename: string;
    x: number;
    y: number;
    width: number;
    height: number;
    rotation?: number;
    opacity?: number;
    zIndex: number;
  }[];
  textBoxes: {
    id: string;
    content: string;
    x: number;
    y: number;
    width: number;
    height: number;
    fontSize?: number;
    fontFamily?: string;
    color?: string;
    bold?: boolean;
    italic?: boolean;
    align?: 'left' | 'center' | 'right';
    verticalAlign?: 'top' | 'middle' | 'bottom';
    rotation?: number;
    zIndex: number;
  }[];
  videos: {
    id: string;
    filename: string;
    x: number;
    y: number;
    width: number;
    height: number;
    zIndex: number;
  }[];
  audios: {
    id: string;
    filename: string;
    x: number;
    y: number;
    width: number;
    height: number;
    zIndex: number;
  }[];
}

export interface ParsedPptxResult {
  slides: ParsedPptxSlide[];
  width: number;
  height: number;
  aspectRatio: AspectRatio;
  media: Map<string, ExtractedPptxMedia>;
}

function applyLuminanceModifiers(baseHex: string, colorNode: XmlNode): string {
  const lumMod = findFirst(colorNode, 'lumMod');
  const lumOff = findFirst(colorNode, 'lumOff');
  if (!lumMod && !lumOff) return baseHex;

  const clean = hex6(baseHex, '000000');
  let r = Number.parseInt(clean.slice(0, 2), 16);
  let g = Number.parseInt(clean.slice(2, 4), 16);
  let b = Number.parseInt(clean.slice(4, 6), 16);

  if (lumMod) {
    const mod = Number.parseInt(getAttr(lumMod, 'val') || '100000', 10) / 100000;
    r = Math.round(r * mod);
    g = Math.round(g * mod);
    b = Math.round(b * mod);
  }
  if (lumOff) {
    const offPct = Number.parseInt(getAttr(lumOff, 'val') || '0', 10) / 1000;
    const offset = Math.round((255 * offPct) / 100);
    r += offset;
    g += offset;
    b += offset;
  }

  const clampByte = (n: number) => Math.max(0, Math.min(255, n)).toString(16).padStart(2, '0');
  return `#${clampByte(r)}${clampByte(g)}${clampByte(b)}`;
}

function resolveColorNode(
  fillNode: XmlNode | null | undefined,
  colorMap: Map<string, string>,
  themeColors: Map<string, string>,
): string | undefined {
  if (!fillNode) return undefined;
  const srgb = findFirst(fillNode, 'srgbClr');
  if (srgb) {
    const val = getAttr(srgb, 'val');
    if (val) return applyLuminanceModifiers(`#${val}`, srgb);
  }
  const scheme = findFirst(fillNode, 'schemeClr');
  if (scheme) {
    const val = getAttr(scheme, 'val');
    if (val) {
      const mapped = colorMap.get(val) || val;
      const base = themeColors.get(mapped) || DEFAULT_SCHEME_COLORS[mapped] || '#000000';
      return applyLuminanceModifiers(base, scheme);
    }
  }
  return undefined;
}

function extractOpacityFromBlip(blipNode: XmlNode | null | undefined): number | undefined {
  const alphaMod = findFirst(blipNode, 'alphaModFix');
  const amt = getAttr(alphaMod, 'amt');
  if (!amt) return undefined;
  const parsed = Number.parseInt(amt, 10);
  if (!Number.isFinite(parsed)) return undefined;
  return Math.max(0, Math.min(1, Math.round((parsed / 100000) * 100) / 100));
}

function parseRelsMap(zip: JSZip, partPath: string): Promise<Map<string, { target: string; type: string }>> {
  const parts = partPath.split('/');
  const file = parts.pop() || '';
  const relsPath = [...parts, '_rels', `${file}.rels`].join('/');
  const entry = zip.file(relsPath);
  if (!entry) return Promise.resolve(new Map());
  return entry.async('string').then((xml) => {
    const doc = parseXml(xml);
    const map = new Map<string, { target: string; type: string }>();
    for (const rel of findAll(doc, 'Relationship')) {
      const id = getAttr(rel, 'Id');
      const target = getAttr(rel, 'Target');
      const type = getAttr(rel, 'Type') || '';
      if (id && target) {
        map.set(id, { target: resolveZipTarget(partPath, target), type });
      }
    }
    return map;
  });
}

function readXfrm(node: XmlNode): { x: number; y: number; width: number; height: number; rotation?: number } {
  const xfrm = findFirst(directChildren(node, 'spPr')[0] || node, 'xfrm');
  if (!xfrm) return { x: 0, y: 0, width: 0, height: 0 };
  const off = directChildren(xfrm, 'off')[0];
  const ext = directChildren(xfrm, 'ext')[0];
  const rotRaw = getAttr(xfrm, 'rot');
  const rotation = rotRaw ? Math.round((Number.parseInt(rotRaw, 10) / 60000) * 100) / 100 : undefined;
  return {
    x: Number.parseInt(getAttr(off, 'x') || '0', 10) || 0,
    y: Number.parseInt(getAttr(off, 'y') || '0', 10) || 0,
    width: Number.parseInt(getAttr(ext, 'cx') || '0', 10) || 0,
    height: Number.parseInt(getAttr(ext, 'cy') || '0', 10) || 0,
    rotation: rotation && Math.abs(rotation) > 0.01 ? rotation : undefined,
  };
}

function extractBackground(
  doc: XmlNode,
  rels: Map<string, { target: string; type: string }>,
  media: Map<string, ExtractedPptxMedia>,
  colorMap: Map<string, string>,
  themeColors: Map<string, string>,
): ParsedPptxSlide['background'] | undefined {
  const bg = findFirst(doc, 'bg');
  if (!bg) return undefined;
  const solid = findFirst(bg, 'solidFill');
  if (solid) {
    const color = resolveColorNode(solid, colorMap, themeColors);
    if (color) return { type: 'color', value: color };
  }
  const blipFill = findFirst(bg, 'blipFill');
  if (blipFill) {
    const blip = findFirst(blipFill, 'blip');
    const embed = getAttr(blip, 'embed');
    const rel = embed ? rels.get(embed) : undefined;
    const filename = rel?.target.split('/').pop();
    if (filename && media.has(filename)) {
      return {
        type: 'image',
        filename,
        opacity: extractOpacityFromBlip(blip),
      };
    }
  }
  return undefined;
}

export async function parsePptxBytes(data: Uint8Array | ArrayBuffer): Promise<ParsedPptxResult> {
  const zip = await JSZip.loadAsync(data);

  // Extract media files under ppt/media/
  const media = new Map<string, ExtractedPptxMedia>();
  const mediaPaths = Object.keys(zip.files).filter(
    (name) => /^ppt\/media\/.+$/i.test(name) && !zip.files[name].dir,
  );
  for (const mediaPath of mediaPaths) {
    const filename = mediaPath.split('/').pop() || '';
    const ext = filename.split('.').pop()?.toLowerCase() || '';
    if (!(ext in EXT_MIME)) continue;
    const bytes = await zip.file(mediaPath)!.async('uint8array');
    const mimeType = EXT_MIME[ext];
    const kind: ExtractedPptxMedia['kind'] = mimeType.startsWith('video/')
      ? 'video'
      : mimeType.startsWith('audio/')
        ? 'audio'
        : 'image';
    media.set(filename, { filename, mimeType, kind, bytes });
  }

  // Presentation dimensions and ordered slide paths
  let width = DEFAULT_EMU_WIDTH;
  let height = DEFAULT_EMU_HEIGHT_16_9;
  const colorMap = new Map<string, string>([
    ['bg1', 'lt1'], ['tx1', 'dk1'], ['bg2', 'lt2'], ['tx2', 'dk2'],
    ['accent1', 'accent1'], ['accent2', 'accent2'], ['accent3', 'accent3'],
    ['accent4', 'accent4'], ['accent5', 'accent5'], ['accent6', 'accent6'],
  ]);

  let slidePaths: string[] = [];
  const presEntry = zip.file('ppt/presentation.xml');
  if (presEntry) {
    const presDoc = parseXml(await presEntry.async('string'));
    const sldSz = findFirst(presDoc, 'sldSz');
    if (sldSz) {
      width = Number.parseInt(getAttr(sldSz, 'cx') || String(DEFAULT_EMU_WIDTH), 10) || DEFAULT_EMU_WIDTH;
      height = Number.parseInt(getAttr(sldSz, 'cy') || String(DEFAULT_EMU_HEIGHT_16_9), 10) || DEFAULT_EMU_HEIGHT_16_9;
    }
    const clrMap = findFirst(presDoc, 'clrMap');
    if (clrMap) {
      for (const [k, v] of Object.entries(clrMap.attrs)) {
        colorMap.set(k, v);
      }
    }
    const presRels = await parseRelsMap(zip, 'ppt/presentation.xml');
    for (const sldId of findAll(presDoc, 'sldId')) {
      const rId = getAttr(sldId, 'id');
      if (rId && presRels.has(rId)) {
        slidePaths.push(presRels.get(rId)!.target);
      }
    }
  }

  if (slidePaths.length === 0) {
    slidePaths = Object.keys(zip.files)
      .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
      .sort((a, b) => {
        const na = Number.parseInt(a.match(/slide(\d+)\.xml/i)?.[1] || '0', 10);
        const nb = Number.parseInt(b.match(/slide(\d+)\.xml/i)?.[1] || '0', 10);
        return na - nb;
      });
  }

  // Fallback clrMap from slideMaster1.xml
  const firstMaster = zip.file('ppt/slideMasters/slideMaster1.xml');
  if (firstMaster) {
    const mDoc = parseXml(await firstMaster.async('string'));
    const clrMap = findFirst(mDoc, 'clrMap');
    if (clrMap) {
      for (const [k, v] of Object.entries(clrMap.attrs)) {
        if (!colorMap.has(k)) colorMap.set(k, v);
      }
    }
  }

  // Load all themes
  const themes = new Map<string, Map<string, string>>();
  for (const path of Object.keys(zip.files).filter((n) => /^ppt\/theme\/theme\d+\.xml$/i.test(n))) {
    const doc = parseXml(await zip.file(path)!.async('string'));
    const clrScheme = findFirst(doc, 'clrScheme');
    if (!clrScheme) continue;
    const tMap = new Map<string, string>();
    for (const key of ['dk1', 'lt1', 'dk2', 'lt2', 'accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6']) {
      const node = directChildren(clrScheme, key)[0];
      if (!node) continue;
      const srgb = findFirst(node, 'srgbClr');
      const sys = findFirst(node, 'sysClr');
      const val = getAttr(srgb, 'val') || getAttr(sys, 'lastClr');
      if (val) tMap.set(key, `#${val}`);
    }
    themes.set(path, tMap);
  }
  const defaultTheme = themes.get('ppt/theme/theme1.xml') ?? themes.values().next().value ?? new Map<string, string>();

  const ratio = width / height;
  const aspectRatio: AspectRatio = Math.abs(ratio - 16 / 9) <= Math.abs(ratio - 4 / 3) ? '16:9' : '4:3';

  const slides: ParsedPptxSlide[] = [];

  for (let sIdx = 0; sIdx < slidePaths.length; sIdx += 1) {
    const slidePath = slidePaths[sIdx];
    const slideFile = zip.file(slidePath);
    if (!slideFile) continue;

    const slideDoc = parseXml(await slideFile.async('string'));
    const slideRels = await parseRelsMap(zip, slidePath);

    // Follow slide -> layout -> master -> theme for background and defaults
    let themeColors = defaultTheme;
    let background = extractBackground(slideDoc, slideRels, media, colorMap, themeColors);
    let masterDefaults: { fontSize?: number; fontFamily?: string; color?: string } = {};

    const layoutRel = Array.from(slideRels.values()).find((r) => r.type.includes('slideLayout') || r.target.includes('slideLayout'));
    if (layoutRel && zip.file(layoutRel.target)) {
      const layoutDoc = parseXml(await zip.file(layoutRel.target)!.async('string'));
      const layoutRels = await parseRelsMap(zip, layoutRel.target);
      const masterRel = Array.from(layoutRels.values()).find((r) => r.type.includes('slideMaster') || r.target.includes('slideMaster'));
      let masterDoc: XmlNode | null = null;
      let masterRels = new Map<string, { target: string; type: string }>();
      if (masterRel && zip.file(masterRel.target)) {
        masterDoc = parseXml(await zip.file(masterRel.target)!.async('string'));
        masterRels = await parseRelsMap(zip, masterRel.target);
        const themeRel = Array.from(masterRels.values()).find((r) => r.type.includes('theme') || r.target.includes('/theme/'));
        if (themeRel && themes.has(themeRel.target)) {
          themeColors = themes.get(themeRel.target)!;
        }
        const defRPr = findFirst(findFirst(findFirst(masterDoc, 'bodyStyle'), 'lvl1pPr'), 'defRPr');
        if (defRPr) {
          const sz = getAttr(defRPr, 'sz');
          if (sz) masterDefaults = { ...masterDefaults, fontSize: (Number.parseInt(sz, 10) / 100) * (4 / 3) };
          const latin = findFirst(defRPr, 'latin');
          const tf = getAttr(latin, 'typeface');
          if (tf && !tf.startsWith('+')) masterDefaults = { ...masterDefaults, fontFamily: tf };
          const sf = resolveColorNode(findFirst(defRPr, 'solidFill'), colorMap, themeColors);
          if (sf) masterDefaults = { ...masterDefaults, color: sf };
        }
      }
      if (!background) {
        background =
          extractBackground(slideDoc, slideRels, media, colorMap, themeColors) ??
          extractBackground(layoutDoc, layoutRels, media, colorMap, themeColors) ??
          (masterDoc ? extractBackground(masterDoc, masterRels, media, colorMap, themeColors) : undefined);
      }
    }

    const parsedSlide: ParsedPptxSlide = {
      background,
      images: [],
      textBoxes: [],
      videos: [],
      audios: [],
    };
    let zCursor = 1;
    let imgCount = 1;
    let txtCount = 1;
    let vidCount = 1;
    let audCount = 1;
    const seenAudioFiles = new Set<string>();

    const walkShapeTree = (container: XmlNode, offsetX = 0, offsetY = 0, scaleX = 1, scaleY = 1) => {
      for (const child of container.children) {
        if (child.localName === 'grpSp') {
          const grpSpPr = directChildren(child, 'grpSpPr')[0];
          const xfrm = grpSpPr ? findFirst(grpSpPr, 'xfrm') : null;
          const off = directChildren(xfrm, 'off')[0];
          const ext = directChildren(xfrm, 'ext')[0];
          const chOff = directChildren(xfrm, 'chOff')[0];
          const chExt = directChildren(xfrm, 'chExt')[0];
          const gx = Number.parseInt(getAttr(off, 'x') || '0', 10) || 0;
          const gy = Number.parseInt(getAttr(off, 'y') || '0', 10) || 0;
          const gw = Number.parseInt(getAttr(ext, 'cx') || '0', 10) || 0;
          const gh = Number.parseInt(getAttr(ext, 'cy') || '0', 10) || 0;
          const cx = Number.parseInt(getAttr(chOff, 'x') || '0', 10) || 0;
          const cy = Number.parseInt(getAttr(chOff, 'y') || '0', 10) || 0;
          const cw = Number.parseInt(getAttr(chExt, 'cx') || '0', 10) || 0;
          const ch = Number.parseInt(getAttr(chExt, 'cy') || '0', 10) || 0;
          const sx = cw > 0 && gw > 0 ? scaleX * (gw / cw) : scaleX;
          const sy = ch > 0 && gh > 0 ? scaleY * (gh / ch) : scaleY;
          walkShapeTree(child, offsetX + (gx - cx * sx), offsetY + (gy - cy * sy), sx, sy);
          continue;
        }

        if (child.localName === 'pic' || child.localName === 'sp') {
          const rawPos = readXfrm(child);
          const pos = {
            x: Math.round(offsetX + rawPos.x * scaleX),
            y: Math.round(offsetY + rawPos.y * scaleY),
            width: Math.round(rawPos.width * scaleX),
            height: Math.round(rawPos.height * scaleY),
            rotation: rawPos.rotation,
          };

          const videoFile = findFirst(child, 'videoFile');
          if (videoFile) {
            const linkId = getAttr(videoFile, 'link') || getAttr(videoFile, 'embed');
            const filename = linkId ? slideRels.get(linkId)?.target.split('/').pop() : undefined;
            if (filename && media.has(filename)) {
              const entry = media.get(filename)!;
              entry.kind = 'video';
              parsedSlide.videos.push({
                id: `video_${vidCount++}`,
                filename,
                x: pos.x,
                y: pos.y,
                width: pos.width || Math.round(width * 0.4),
                height: pos.height || Math.round(height * 0.4),
                zIndex: zCursor++,
              });
              continue;
            }
          }

          const audioFile = findFirst(child, 'audioFile') || findFirst(child, 'audioCD');
          if (audioFile) {
            const linkId = getAttr(audioFile, 'link') || getAttr(audioFile, 'embed');
            const filename = linkId ? slideRels.get(linkId)?.target.split('/').pop() : undefined;
            if (filename && media.has(filename)) {
              const entry = media.get(filename)!;
              entry.kind = 'audio';
              seenAudioFiles.add(filename);
              parsedSlide.audios.push({
                id: `audio_${audCount++}`,
                filename,
                x: pos.width > 0 ? pos.x : Math.round(width * 0.05),
                y: pos.height > 0 ? pos.y : Math.round(height * 0.85),
                width: pos.width > 0 ? pos.width : Math.round(width * 0.16),
                height: pos.height > 0 ? pos.height : Math.round(height * 0.08),
                zIndex: zCursor++,
              });
              continue;
            }
          }

          const blipFill = directChildren(child, 'blipFill')[0] || findFirst(directChildren(child, 'spPr')[0], 'blipFill');
          if (blipFill) {
            const blip = findFirst(blipFill, 'blip');
            const embedId = getAttr(blip, 'embed');
            const filename = embedId ? slideRels.get(embedId)?.target.split('/').pop() : undefined;
            if (filename && media.has(filename) && pos.width > 0 && pos.height > 0) {
              parsedSlide.images.push({
                id: `image_${imgCount++}`,
                filename,
                x: pos.x,
                y: pos.y,
                width: pos.width,
                height: pos.height,
                rotation: pos.rotation,
                opacity: extractOpacityFromBlip(blip),
                zIndex: zCursor++,
              });
            }
          }

          const txBody = directChildren(child, 'txBody')[0];
          if (txBody) {
            const bodyPr = directChildren(txBody, 'bodyPr')[0];
            const anchor = getAttr(bodyPr, 'anchor');
            const verticalAlign: 'top' | 'middle' | 'bottom' | undefined =
              anchor === 'ctr' ? 'middle' : anchor === 'b' ? 'bottom' : anchor === 't' ? 'top' : undefined;

            let defaultFontSize: number | undefined;
            let defaultFontFamily: string | undefined;
            let defaultColor: string | undefined;
            let defaultBold = false;
            let defaultItalic = false;
            let align: 'left' | 'center' | 'right' = 'left';
            const lines: string[] = [];

            for (const para of directChildren(txBody, 'p')) {
              const pPr = directChildren(para, 'pPr')[0];
              if (pPr) {
                const algn = getAttr(pPr, 'algn');
                if (algn === 'ctr') align = 'center';
                else if (algn === 'r') align = 'right';
                else if (algn === 'l') align = 'left';

                const defRPr = directChildren(pPr, 'defRPr')[0];
                if (defRPr) {
                  const sz = getAttr(defRPr, 'sz');
                  if (sz && !defaultFontSize) defaultFontSize = (Number.parseInt(sz, 10) / 100) * (4 / 3);
                  const tf = getAttr(findFirst(defRPr, 'latin'), 'typeface');
                  if (tf && !tf.startsWith('+') && !defaultFontFamily) defaultFontFamily = tf;
                  const c = resolveColorNode(findFirst(defRPr, 'solidFill'), colorMap, themeColors);
                  if (c && !defaultColor) defaultColor = c;
                  if (getAttr(defRPr, 'b') === '1') defaultBold = true;
                  if (getAttr(defRPr, 'i') === '1') defaultItalic = true;
                }
              }

              const runs: { text: string; bold: boolean; italic: boolean; color?: string; br?: boolean }[] = [];
              for (const pChild of para.children) {
                if (pChild.localName === 'br') {
                  runs.push({ text: '', bold: false, italic: false, br: true });
                } else if (pChild.localName === 'r') {
                  const textNode = directChildren(pChild, 't')[0];
                  const txt = textNode ? getText(textNode) : '';
                  if (!txt) continue;
                  const rPr = directChildren(pChild, 'rPr')[0];
                  let runBold = defaultBold;
                  let runItalic = defaultItalic;
                  let runColor = defaultColor;
                  if (rPr) {
                    const sz = getAttr(rPr, 'sz');
                    if (sz && !defaultFontSize) defaultFontSize = (Number.parseInt(sz, 10) / 100) * (4 / 3);
                    const tf = getAttr(findFirst(rPr, 'latin'), 'typeface');
                    if (tf && !tf.startsWith('+') && !defaultFontFamily) defaultFontFamily = tf;
                    const c = resolveColorNode(findFirst(rPr, 'solidFill'), colorMap, themeColors);
                    if (c) runColor = c;
                    if (getAttr(rPr, 'b') === '1') runBold = true;
                    else if (getAttr(rPr, 'b') === '0') runBold = false;
                    if (getAttr(rPr, 'i') === '1') runItalic = true;
                    else if (getAttr(rPr, 'i') === '0') runItalic = false;
                  }
                  if (!defaultColor && runColor) defaultColor = runColor;
                  runs.push({ text: txt, bold: runBold, italic: runItalic, color: runColor });
                }
              }

              let line = '';
              let idx = 0;
              while (idx < runs.length) {
                const run = runs[idx];
                if (run.br) {
                  line += '<br>';
                  idx += 1;
                  continue;
                }
                let merged = run.text;
                let j = idx + 1;
                while (
                  j < runs.length &&
                  !runs[j].br &&
                  runs[j].bold === run.bold &&
                  runs[j].italic === run.italic &&
                  runs[j].color === run.color
                ) {
                  merged += runs[j].text;
                  j += 1;
                }
                let styled = merged;
                if (run.bold && !defaultBold) styled = `<b>${styled}</b>`;
                if (run.italic && !defaultItalic) styled = `<i>${styled}</i>`;
                if (run.color && defaultColor && run.color.toLowerCase() !== defaultColor.toLowerCase()) {
                  styled = `<c:${hex6(run.color, '000000')}>${styled}</c:${hex6(run.color, '000000')}>`;
                }
                line += styled;
                idx = j;
              }
              lines.push(line);
            }

            const content = lines.join('\n').trimEnd();
            if (content.trim()) {
              parsedSlide.textBoxes.push({
                id: `text_${txtCount++}`,
                content,
                x: pos.x,
                y: pos.y,
                width: pos.width,
                height: pos.height,
                fontSize: defaultFontSize ?? masterDefaults.fontSize ?? 24,
                fontFamily: defaultFontFamily ?? masterDefaults.fontFamily ?? 'Arial',
                color: defaultColor ?? masterDefaults.color ?? '#000000',
                bold: defaultBold,
                italic: defaultItalic,
                align,
                verticalAlign,
                rotation: pos.rotation,
                zIndex: zCursor++,
              });
            }
          }
          continue;
        }

        if (child.localName === 'graphicFrame') {
          const xfrm = findFirst(child, 'xfrm');
          const off = directChildren(xfrm, 'off')[0];
          const ext = directChildren(xfrm, 'ext')[0];
          const pos = {
            x: Math.round(offsetX + (Number.parseInt(getAttr(off, 'x') || '0', 10) || 0) * scaleX),
            y: Math.round(offsetY + (Number.parseInt(getAttr(off, 'y') || '0', 10) || 0) * scaleY),
            width: Math.round((Number.parseInt(getAttr(ext, 'cx') || '0', 10) || 0) * scaleX),
            height: Math.round((Number.parseInt(getAttr(ext, 'cy') || '0', 10) || 0) * scaleY),
          };
          const tbl = findFirst(child, 'tbl');
          if (tbl) {
            const rows: string[] = [];
            for (const tr of directChildren(tbl, 'tr')) {
              const cells = directChildren(tr, 'tc').map((tc) =>
                findAll(tc, 't').map((t) => getText(t)).join('').trim(),
              );
              if (cells.some(Boolean)) rows.push(cells.join(' | '));
            }
            if (rows.length > 0) {
              const firstRPr = findFirst(tbl, 'rPr');
              const sz = getAttr(firstRPr, 'sz');
              parsedSlide.textBoxes.push({
                id: `table_${txtCount++}`,
                content: rows.join('\n'),
                x: pos.x,
                y: pos.y,
                width: pos.width,
                height: pos.height,
                fontSize: sz ? (Number.parseInt(sz, 10) / 100) * (4 / 3) : masterDefaults.fontSize ?? 24,
                fontFamily: getAttr(findFirst(firstRPr, 'latin'), 'typeface') || masterDefaults.fontFamily || 'Arial',
                color: resolveColorNode(findFirst(firstRPr, 'solidFill'), colorMap, themeColors) || masterDefaults.color || '#000000',
                align: 'left',
                zIndex: zCursor++,
              });
            }
          }
        }
      }
    };

    const spTree = findFirst(slideDoc, 'spTree');
    if (spTree) walkShapeTree(spTree);

    // Fallback scan for any audio relationships not anchored in a shape
    for (const rel of slideRels.values()) {
      const filename = rel.target.split('/').pop() || '';
      if (!filename || seenAudioFiles.has(filename)) continue;
      if (!/\.(mp3|wav|m4a|aac|ogg|wma|flac)$/i.test(filename)) continue;
      const entry = media.get(filename);
      if (!entry) continue;
      entry.kind = 'audio';
      seenAudioFiles.add(filename);
      parsedSlide.audios.push({
        id: `audio_${audCount++}`,
        filename,
        x: Math.round(width * 0.05),
        y: Math.round(height * 0.85),
        width: Math.round(width * 0.16),
        height: Math.round(height * 0.08),
        zIndex: zCursor++,
      });
    }

    slides.push(parsedSlide);
  }

  return { slides, width, height, aspectRatio, media };
}

export function buildTemplateDraftFromPptx(
  parsed: ParsedPptxResult,
  options: {
    templateName: string;
    fileName: string;
    mediaUrlMap?: ReadonlyMap<string, string>;
    referenceBackgroundColor?: string;
    centerIds?: number[];
  },
): NormalizedTemplateDraft {
  const aspectRatio = parsed.aspectRatio;
  const target = ASPECT_DIMS[aspectRatio];
  const scaleX = target.width / (parsed.width || DEFAULT_EMU_WIDTH);
  const scaleY = target.height / (parsed.height || DEFAULT_EMU_HEIGHT_16_9);
  const sourceHeightPx = (parsed.height || DEFAULT_EMU_HEIGHT_16_9) / EMU_PER_PX;
  const fontScale = target.height / sourceHeightPx;

  const resolveUrl = (filename: string): string => {
    const mapped = options.mediaUrlMap?.get(filename);
    if (mapped) return mapped;
    const item = parsed.media.get(filename);
    if (item && item.kind === 'image' && item.bytes.length <= MAX_INLINE_DATA_URL_BYTES) {
      return `data:${item.mimeType};base64,${uint8ArrayToBase64(item.bytes)}`;
    }
    return '';
  };

  const importedSlides: PresentationTemplateSlide[] = parsed.slides.map((src, sIdx) => {
    let background: PresentationBackground | undefined;
    if (src.background?.type === 'color') {
      background = { type: 'color', value: src.background.value };
    } else if (src.background?.type === 'image') {
      const url = resolveUrl(src.background.filename);
      if (url) {
        background = {
          type: 'image',
          value: url,
          ...(src.background.opacity !== undefined ? { opacity: src.background.opacity } : {}),
        };
      }
    }

    const images: PresentationImageOverlay[] = src.images
      .map((img): PresentationImageOverlay | null => {
        const url = resolveUrl(img.filename);
        if (!url) return null;
        return {
          id: `s${sIdx + 1}-${img.id}`,
          url,
          x: `${Math.round(img.x * scaleX)}px`,
          y: `${Math.round(img.y * scaleY)}px`,
          width: `${Math.max(10, Math.round(img.width * scaleX))}px`,
          height: `${Math.max(10, Math.round(img.height * scaleY))}px`,
          opacity: img.opacity ?? 1,
          zIndex: img.zIndex,
          ...(img.rotation !== undefined ? { rotation: img.rotation } : {}),
        };
      })
      .filter((item): item is PresentationImageOverlay => item !== null);

    const text: PresentationTextOverlay[] = src.textBoxes.map((txt) => {
      const familyKey = txt.fontFamily?.trim();
      const fontFamily = familyKey ? (FONT_FALLBACKS[familyKey] || familyKey) : undefined;
      return {
        id: `s${sIdx + 1}-${txt.id}`,
        content: txt.content,
        x: `${Math.round(txt.x * scaleX)}px`,
        y: `${Math.round(txt.y * scaleY)}px`,
        width: `${Math.max(40, Math.round(txt.width * scaleX))}px`,
        height: `${Math.max(24, Math.round(txt.height * scaleY))}px`,
        fontSize: `${Math.max(8, Math.round((txt.fontSize ?? 24) * fontScale))}px`,
        ...(fontFamily ? { fontFamily } : {}),
        color: txt.color || '#000000',
        fontWeight: txt.bold ? 'bold' : 'normal',
        fontStyle: txt.italic ? 'italic' : 'normal',
        textAlign: txt.align || 'left',
        ...(txt.verticalAlign ? { verticalAlign: txt.verticalAlign } : {}),
        ...(txt.rotation !== undefined ? { rotation: txt.rotation } : {}),
        opacity: 1,
        zIndex: txt.zIndex,
      };
    });

    const videos: PresentationVideoOverlay[] = src.videos
      .map((vid): PresentationVideoOverlay | null => {
        const url = resolveUrl(vid.filename);
        if (!url) return null;
        return {
          id: `s${sIdx + 1}-${vid.id}`,
          url,
          x: `${Math.round(vid.x * scaleX)}px`,
          y: `${Math.round(vid.y * scaleY)}px`,
          width: `${Math.max(40, Math.round(vid.width * scaleX))}px`,
          height: `${Math.max(24, Math.round(vid.height * scaleY))}px`,
          autoPlay: false,
          loop: false,
          muted: true,
          opacity: 1,
          zIndex: vid.zIndex,
        };
      })
      .filter((item): item is PresentationVideoOverlay => item !== null);

    const audios: PresentationAudioOverlay[] = src.audios
      .map((aud): PresentationAudioOverlay | null => {
        const url = resolveUrl(aud.filename);
        if (!url) return null;
        return {
          id: `s${sIdx + 1}-${aud.id}`,
          url,
          x: `${Math.round(aud.x * scaleX)}px`,
          y: `${Math.round(aud.y * scaleY)}px`,
          width: `${Math.max(40, Math.round(aud.width * scaleX))}px`,
          height: `${Math.max(24, Math.round(aud.height * scaleY))}px`,
          autoPlay: false,
          loop: false,
          volume: 1,
          opacity: 1,
          visualHidden: false,
          startSlide: sIdx + 2,
          endSlide: sIdx + 2,
          zIndex: aud.zIndex,
        };
      })
      .filter((item): item is PresentationAudioOverlay => item !== null);

    return {
      ...(background ? { background } : {}),
      images,
      videos,
      audios,
      text,
    };
  });

  const firstSolidBg = importedSlides.find((s) => s.background?.type === 'color' && s.background.value)?.background?.value;
  const refBgColor = options.referenceBackgroundColor || firstSolidBg || DEFAULT_BG_HEX;

  const referenceSlide: PresentationTemplateSlide = {
    background: { type: 'color', value: refBgColor },
    images: [],
    videos: [],
    audios: [],
    text: [],
    ...defaultSongStylesForAspect(aspectRatio),
  };

  return {
    name: options.templateName.trim() || options.fileName.replace(/\.pptx$/i, '').trim() || 'Imported Template',
    description: `Imported from PowerPoint: ${options.fileName}`,
    aspectRatio,
    referenceSlideIndex: 0,
    isDefault: false,
    centerIds: options.centerIds ?? [],
    slides: [referenceSlide, ...importedSlides],
  };
}

// ---------------------------------------------------------------------------
// PPTX Export
// ---------------------------------------------------------------------------

export interface PptxExportMedia {
  bytes: Uint8Array;
  mimeType: string;
  ext?: string;
}

export type PptxMediaLoader = (url: string) => Promise<PptxExportMedia | null>;

export interface PptxSongSlideData {
  title: string;
  titleColor?: string;
  lyrics?: string;
  meaning?: string;
  bottomLeftText?: string;
  bottomRightText?: string;
}

interface ExportRel {
  id: string;
  type: string;
  target: string;
  targetMode?: 'External';
}

class PptxWriter {
  private zip = new JSZip();
  private widthEmu: number;
  private heightEmu: number;
  private templateDims: { width: number; height: number };
  private slideHeightIn: number;
  private mediaByUrl = new Map<string, { zipPath: string; mimeType: string; ext: string }>();
  private mediaCounter = 0;
  private usedExts = new Map<string, string>();
  private slideXmls: { xml: string; rels: ExportRel[] }[] = [];
  private title: string;
  private loadMedia?: PptxMediaLoader;
  private transparentPngPath: string | null = null;

  constructor(aspectRatio: AspectRatio, title: string, loadMedia?: PptxMediaLoader) {
    this.title = title;
    this.loadMedia = loadMedia;
    this.templateDims = ASPECT_DIMS[aspectRatio];
    this.widthEmu = DEFAULT_EMU_WIDTH;
    this.heightEmu = aspectRatio === '4:3' ? DEFAULT_EMU_HEIGHT_4_3 : DEFAULT_EMU_HEIGHT_16_9;
    this.slideHeightIn = aspectRatio === '4:3' ? 7.5 : 5.625;
  }

  private pxToEmuX(px: number): number {
    return Math.round((px / this.templateDims.width) * this.widthEmu);
  }

  private pxToEmuY(px: number): number {
    return Math.round((px / this.templateDims.height) * this.heightEmu);
  }

  private ensureTransparentPng(): string {
    if (!this.transparentPngPath) {
      this.mediaCounter += 1;
      const zipPath = `ppt/media/image${this.mediaCounter}.png`;
      this.zip.file(zipPath, base64ToUint8Array(TRANSPARENT_PNG_BASE64));
      this.usedExts.set('png', 'image/png');
      this.transparentPngPath = zipPath;
    }
    return this.transparentPngPath;
  }

  private async embedUrl(url: string, kind: 'image' | 'audio' | 'video'): Promise<{ zipPath: string; ext: string } | null> {
    if (!url || !this.loadMedia) return null;
    const cached = this.mediaByUrl.get(url);
    if (cached) return cached;
    try {
      const loaded = await this.loadMedia(url);
      if (!loaded || loaded.bytes.length === 0) return null;
      const mime = loaded.mimeType.split(';')[0].trim().toLowerCase();
      const rawExt = (loaded.ext || MIME_EXT[mime] || (kind === 'audio' ? 'mp3' : kind === 'video' ? 'mp4' : 'png'))
        .replace(/^\./, '')
        .toLowerCase();
      const safeExt = /^[a-z0-9]{2,5}$/.test(rawExt) ? rawExt : 'bin';
      this.mediaCounter += 1;
      const prefix = kind === 'image' ? 'image' : 'media';
      const zipPath = `ppt/media/${prefix}${this.mediaCounter}.${safeExt}`;
      this.zip.file(zipPath, loaded.bytes);
      this.usedExts.set(safeExt, EXT_MIME[safeExt] || mime || 'application/octet-stream');
      const info = { zipPath, mimeType: mime, ext: safeExt };
      this.mediaByUrl.set(url, info);
      return info;
    } catch {
      return null;
    }
  }

  private makeTextShapeXml(opts: {
    id: number;
    name: string;
    x: number;
    y: number;
    w: number;
    h: number;
    content: string;
    color?: string;
    fontFamily?: string;
    fontSize?: string;
    fontWeight?: string;
    fontStyle?: 'normal' | 'italic';
    textAlign?: 'left' | 'center' | 'right';
    verticalAlign?: 'top' | 'middle' | 'bottom';
    rotation?: number;
    opacity?: number;
    badge?: boolean;
    hyperlinkRelId?: string;
  }): string {
    const paragraphs = parseRichTextParagraphs(opts.content, opts.color || '#FFFFFF');
    if (paragraphs.length === 0) return '';

    const defaultBold = opts.fontWeight === 'bold' || Number.parseInt(opts.fontWeight || '400', 10) >= 700;
    const defaultItalic = opts.fontStyle === 'italic';
    const fontFace = (opts.fontFamily || 'Arial').split(',')[0].trim().replace(/^["']|["']$/g, '') || 'Arial';
    const fontSizePt = parseFontPt(opts.fontSize, this.templateDims.height, this.slideHeightIn);
    const sz = Math.round(fontSizePt * 100);
    const algn = opts.textAlign === 'center' ? 'ctr' : opts.textAlign === 'right' ? 'r' : 'l';
    const anchor = opts.verticalAlign === 'middle' ? 'ctr' : opts.verticalAlign === 'bottom' ? 'b' : 't';
    const alphaVal = opts.opacity !== undefined ? Math.round(Math.max(0, Math.min(1, opts.opacity)) * 100000) : undefined;
    const rotAttr = opts.rotation ? ` rot="${Math.round(opts.rotation * 60000)}"` : '';
    const linkXml = opts.hyperlinkRelId ? `<a:hlinkClick r:id="${opts.hyperlinkRelId}"/>` : '';

    const fillXml = opts.badge
      ? '<a:prstGeom prst="roundRect"><a:avLst><a:gd name="adj" fmla="val 18000"/></a:avLst></a:prstGeom><a:solidFill><a:srgbClr val="101D17"><a:alpha val="50000"/></a:srgbClr></a:solidFill><a:ln><a:noFill/></a:ln>'
      : '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/><a:ln><a:noFill/></a:ln>';

    const insetX = opts.badge ? 91440 : 0;
    const insetY = opts.badge ? 45720 : 0;

    const pXml = paragraphs
      .map((runs) => {
        const rXml = runs
          .map((run) => {
            const bAttr = defaultBold || run.bold ? ' b="1"' : '';
            const iAttr = defaultItalic || run.italic ? ' i="1"' : '';
            const alphaXml = alphaVal !== undefined && alphaVal < 100000 ? `<a:alpha val="${alphaVal}"/>` : '';
            return (
              `<a:r><a:rPr lang="en-US" sz="${sz}"${bAttr}${iAttr} dirty="0">` +
              `<a:solidFill><a:srgbClr val="${run.color}">${alphaXml}</a:srgbClr></a:solidFill>` +
              `<a:latin typeface="${escapeXml(fontFace)}"/>` +
              `</a:rPr><a:t>${escapeXml(run.text)}</a:t></a:r>`
            );
          })
          .join('');
        return `<a:p><a:pPr algn="${algn}"/>${rXml || `<a:endParaRPr lang="en-US" sz="${sz}"/>`}</a:p>`;
      })
      .join('');

    return (
      `<p:sp>` +
      `<p:nvSpPr><p:cNvPr id="${opts.id}" name="${escapeXml(opts.name)}">${linkXml}</p:cNvPr><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>` +
      `<p:spPr><a:xfrm${rotAttr}><a:off x="${Math.max(0, opts.x)}" y="${Math.max(0, opts.y)}"/><a:ext cx="${Math.max(12700, opts.w)}" cy="${Math.max(12700, opts.h)}"/></a:xfrm>${fillXml}</p:spPr>` +
      `<p:txBody><a:bodyPr wrap="square" lIns="${insetX}" tIns="${insetY}" rIns="${insetX}" bIns="${insetY}" anchor="${anchor}"/><a:lstStyle/>${pXml}</p:txBody>` +
      `</p:sp>`
    );
  }

  private makeImageXml(opts: {
    id: number;
    name: string;
    rId: string;
    x: number;
    y: number;
    w: number;
    h: number;
    rotation?: number;
    opacity?: number;
    audioRId?: string;
    mediaRId?: string;
  }): string {
    const rotAttr = opts.rotation ? ` rot="${Math.round(opts.rotation * 60000)}"` : '';
    const alphaXml =
      opts.opacity !== undefined && opts.opacity < 1
        ? `<a:alphaModFix amt="${Math.round(Math.max(0, opts.opacity) * 100000)}"/>`
        : '';
    const nvPrInner = opts.audioRId
      ? `<a:audioFile r:link="${opts.audioRId}"/>` +
        (opts.mediaRId ? `<p:extLst><p:ext uri="{DAA4B4D4-6D71-4841-9C94-3DE7FCFB9230}"><p14:media xmlns:p14="http://schemas.microsoft.com/office/powerpoint/2010/main" r:embed="${opts.mediaRId}"/></p:ext></p:extLst>` : '')
      : '';
    return (
      `<p:pic>` +
      `<p:nvPicPr><p:cNvPr id="${opts.id}" name="${escapeXml(opts.name)}"/><p:cNvPicPr><a:picLocks noChangeAspect="0"/></p:cNvPicPr><p:nvPr>${nvPrInner}</p:nvPr></p:nvPicPr>` +
      `<p:blipFill><a:blip r:embed="${opts.rId}">${alphaXml}</a:blip><a:stretch><a:fillRect/></a:stretch></p:blipFill>` +
      `<p:spPr><a:xfrm${rotAttr}><a:off x="${Math.max(0, opts.x)}" y="${Math.max(0, opts.y)}"/><a:ext cx="${Math.max(12700, opts.w)}" cy="${Math.max(12700, opts.h)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>` +
      `</p:pic>`
    );
  }

  async addRenderedSlide(
    slideTemplate: PresentationTemplateSlide | undefined,
    options?: {
      isReferencePreview?: boolean;
      song?: PptxSongSlideData;
      extraAudio?: PresentationAudioOverlay;
      /** "Next" tag for a template slide that leads into the first bhajan. */
      nextInfo?: { text: string; style?: PresentationTextStyle };
    },
  ): Promise<void> {
    const rels: ExportRel[] = [
      {
        id: 'rId1',
        type: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout',
        target: '../slideLayouts/slideLayout1.xml',
      },
    ];
    let nextRelNum = 2;
    const addRel = (type: string, target: string, targetMode?: 'External'): string => {
      const id = `rId${nextRelNum++}`;
      rels.push({ id, type, target, targetMode });
      return id;
    };

    const shapes: string[] = [];
    let shapeId = 2;
    let bgXml = `<p:bg><p:bgPr><a:solidFill><a:srgbClr val="${hex6(DEFAULT_BG_HEX, '152D33')}"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>`;

    const bg = slideTemplate?.background;
    if (bg?.type === 'color' && bg.value) {
      bgXml = `<p:bg><p:bgPr><a:solidFill><a:srgbClr val="${hex6(bg.value, '152D33')}"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>`;
    } else if (bg?.type === 'image' && bg.value) {
      const embedded = await this.embedUrl(bg.value, 'image');
      if (embedded) {
        const rId = addRel(
          'http://schemas.openxmlformats.org/officeDocument/2006/relationships/image',
          `../${embedded.zipPath.replace(/^ppt\//, '')}`,
        );
        const alphaXml =
          bg.opacity !== undefined && bg.opacity < 1
            ? `<a:alphaModFix amt="${Math.round(Math.max(0, bg.opacity) * 100000)}"/>`
            : '';
        bgXml =
          `<p:bg><p:bgPr><a:blipFill rotWithShape="1"><a:blip r:embed="${rId}">${alphaXml}</a:blip>` +
          `<a:stretch><a:fillRect/></a:stretch></a:blipFill><a:effectLst/></p:bgPr></p:bg>`;
      }
    }

    type Layer =
      | { kind: 'image'; z: number; order: number; item: PresentationImageOverlay }
      | { kind: 'text'; z: number; order: number; item: PresentationTextOverlay }
      | { kind: 'video'; z: number; order: number; item: PresentationVideoOverlay }
      | { kind: 'audio'; z: number; order: number; item: PresentationAudioOverlay };

    const layers: Layer[] = [];
    let order = 0;
    for (const item of slideTemplate?.images || []) layers.push({ kind: 'image', z: item.zIndex ?? 0, order: order++, item });
    for (const item of slideTemplate?.text || []) layers.push({ kind: 'text', z: item.zIndex ?? 0, order: order++, item });
    for (const item of slideTemplate?.videos || []) layers.push({ kind: 'video', z: item.zIndex ?? 0, order: order++, item });
    for (const item of slideTemplate?.audios || []) layers.push({ kind: 'audio', z: item.zIndex ?? 0, order: order++, item });
    if (options?.extraAudio) {
      layers.push({ kind: 'audio', z: options.extraAudio.zIndex ?? 0, order: order++, item: options.extraAudio });
    }
    layers.sort((a, b) => a.z - b.z || a.order - b.order);

    for (const layer of layers) {
      if (layer.kind === 'image') {
        const img = layer.item;
        const embedded = await this.embedUrl(img.url, 'image');
        if (!embedded) continue;
        const rId = addRel(
          'http://schemas.openxmlformats.org/officeDocument/2006/relationships/image',
          `../${embedded.zipPath.replace(/^ppt\//, '')}`,
        );
        const x = this.pxToEmuX(parseCoordPx(img.x, this.templateDims.width, 0));
        const y = this.pxToEmuY(parseCoordPx(img.y, this.templateDims.height, 0));
        const w = this.pxToEmuX(parseCoordPx(img.width, this.templateDims.width, 320));
        const h = this.pxToEmuY(parseCoordPx(img.height, this.templateDims.height, 180));
        shapes.push(
          this.makeImageXml({
            id: shapeId++,
            name: `Image ${img.id}`,
            rId,
            x,
            y,
            w,
            h,
            rotation: img.rotation,
            opacity: img.opacity,
          }),
        );
      } else if (layer.kind === 'text') {
        const txt = layer.item;
        const x = this.pxToEmuX(parseCoordPx(txt.x, this.templateDims.width, 40));
        const y = this.pxToEmuY(parseCoordPx(txt.y, this.templateDims.height, 40));
        const w = this.pxToEmuX(parseCoordPx(txt.width, this.templateDims.width, this.templateDims.width - 80));
        const h = this.pxToEmuY(parseCoordPx(txt.height, this.templateDims.height, 120));
        const xml = this.makeTextShapeXml({
          id: shapeId++,
          name: `Text ${txt.id}`,
          x,
          y,
          w,
          h,
          content: txt.content || '',
          color: txt.color || '#FFFFFF',
          fontFamily: txt.fontFamily,
          fontSize: txt.fontSize,
          fontWeight: txt.fontWeight,
          fontStyle: txt.fontStyle,
          textAlign: txt.textAlign,
          verticalAlign: txt.verticalAlign,
          rotation: txt.rotation,
          opacity: txt.opacity,
        });
        if (xml) shapes.push(xml);
      } else if (layer.kind === 'video') {
        const vid = layer.item;
        if (!vid.url) continue;
        const x = this.pxToEmuX(parseCoordPx(vid.x, this.templateDims.width, 120));
        const y = this.pxToEmuY(parseCoordPx(vid.y, this.templateDims.height, 120));
        const w = this.pxToEmuX(parseCoordPx(vid.width, this.templateDims.width, 640));
        const h = this.pxToEmuY(parseCoordPx(vid.height, this.templateDims.height, 360));
        const linkRId = /^https?:\/\//i.test(vid.url)
          ? addRel('http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink', vid.url, 'External')
          : undefined;
        shapes.push(
          this.makeTextShapeXml({
            id: shapeId++,
            name: `Video ${vid.id}`,
            x,
            y,
            w,
            h,
            content: `▶ Video: ${vid.url}`,
            color: '#FFFFFF',
            fontSize: '20px',
            textAlign: 'center',
            verticalAlign: 'middle',
            rotation: vid.rotation,
            badge: true,
            hyperlinkRelId: linkRId,
          }),
        );
      } else if (layer.kind === 'audio') {
        const aud = layer.item;
        const embedded = await this.embedUrl(aud.url, 'audio');
        if (!embedded) continue;
        const posterPath = this.ensureTransparentPng();
        const imgRId = addRel(
          'http://schemas.openxmlformats.org/officeDocument/2006/relationships/image',
          `../${posterPath.replace(/^ppt\//, '')}`,
        );
        const relTarget = `../${embedded.zipPath.replace(/^ppt\//, '')}`;
        const audioRId = addRel('http://schemas.openxmlformats.org/officeDocument/2006/relationships/audio', relTarget);
        const mediaRId = addRel('http://schemas.microsoft.com/office/2007/relationships/media', relTarget);
        const x = this.pxToEmuX(parseCoordPx(aud.x, this.templateDims.width, 40));
        const y = this.pxToEmuY(parseCoordPx(aud.y, this.templateDims.height, this.templateDims.height - 80));
        const w = this.pxToEmuX(parseCoordPx(aud.width, this.templateDims.width, 160));
        const h = this.pxToEmuY(parseCoordPx(aud.height, this.templateDims.height, 48));
        shapes.push(
          this.makeImageXml({
            id: shapeId++,
            name: `Audio ${aud.id}`,
            rId: imgRId,
            x,
            y,
            w,
            h,
            audioRId,
            mediaRId,
          }),
        );
      }
    }

    const defaults = defaultSongStylesForAspect(
      this.templateDims.height === 1200 ? '4:3' : '16:9',
    );
    const pushStyledBox = (
      name: string,
      style: PresentationTextStyle | undefined,
      fallback: PresentationTextStyle,
      content: string | undefined,
      colorOverride?: string,
      badge?: boolean,
    ) => {
      if (!content?.trim()) return;
      const merged = { ...fallback, ...(style || {}) };
      const x = this.pxToEmuX(parseCoordPx(merged.x, this.templateDims.width, 40));
      const y = this.pxToEmuY(parseCoordPx(merged.y, this.templateDims.height, 54));
      const w = this.pxToEmuX(parseCoordPx(merged.width, this.templateDims.width, this.templateDims.width - 80));
      const h = this.pxToEmuY(parseCoordPx(merged.height, this.templateDims.height, 100));
      const xml = this.makeTextShapeXml({
        id: shapeId++,
        name,
        x,
        y,
        w,
        h,
        content,
        color: colorOverride || merged.color || '#FFFFFF',
        fontFamily: merged.fontFamily,
        fontSize: merged.fontSize,
        fontWeight: merged.fontWeight,
        fontStyle: merged.fontStyle,
        textAlign: merged.textAlign,
        verticalAlign: merged.verticalAlign,
        badge,
      });
      if (xml) shapes.push(xml);
    };

    if (options?.isReferencePreview) {
      pushStyledBox('Song Title', slideTemplate?.songTitleStyle, defaults.songTitleStyle, '[Song Title]');
      pushStyledBox('Song Lyrics', slideTemplate?.songLyricsStyle, defaults.songLyricsStyle, '[Song Lyrics Will Appear Here]');
      pushStyledBox('Translation', slideTemplate?.songTranslationStyle, defaults.songTranslationStyle, '[Translation]');
    } else if (options?.song) {
      pushStyledBox('Song Title', slideTemplate?.songTitleStyle, defaults.songTitleStyle, options.song.title, options.song.titleColor);
      pushStyledBox('Song Lyrics', slideTemplate?.songLyricsStyle, defaults.songLyricsStyle, options.song.lyrics);
      pushStyledBox('Translation', slideTemplate?.songTranslationStyle, defaults.songTranslationStyle, options.song.meaning);
      pushStyledBox('Current Info', slideTemplate?.bottomLeftTextStyle, defaults.bottomLeftTextStyle, options.song.bottomLeftText, undefined, true);
      pushStyledBox('Next Info', slideTemplate?.bottomRightTextStyle, defaults.bottomRightTextStyle, options.song.bottomRightText, undefined, true);
    } else if (options?.nextInfo) {
      pushStyledBox('Next Info', options.nextInfo.style, defaults.bottomRightTextStyle, options.nextInfo.text, undefined, true);
    }

    const xml =
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ` +
      `xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ` +
      `xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">` +
      `<p:cSld>${bgXml}<p:spTree>` +
      `<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>` +
      `<p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>` +
      `${shapes.join('')}</p:spTree></p:cSld>` +
      `<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`;

    this.slideXmls.push({ xml, rels });
  }

  async toBytes(): Promise<Uint8Array> {
    if (this.slideXmls.length === 0) {
      await this.addRenderedSlide(undefined);
    }

    const slideCount = this.slideXmls.length;
    const nowIso = new Date().toISOString();

    const defaultTypes = Array.from(this.usedExts.entries())
      .map(([ext, mime]) => `<Default Extension="${ext}" ContentType="${mime}"/>`)
      .join('');
    const slideOverrides = this.slideXmls
      .map(
        (_, i) =>
          `<Override PartName="/ppt/slides/slide${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`,
      )
      .join('');

    this.zip.file(
      '[Content_Types].xml',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
        `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
        `<Default Extension="xml" ContentType="application/xml"/>` +
        `${defaultTypes}` +
        `<Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>` +
        `<Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>` +
        `<Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>` +
        `<Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>` +
        `<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>` +
        `<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>` +
        `${slideOverrides}</Types>`,
    );

    this.zip.file(
      '_rels/.rels',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
        `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>` +
        `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>` +
        `<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>` +
        `</Relationships>`,
    );

    this.zip.file(
      'docProps/core.xml',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">` +
        `<dc:title>${escapeXml(this.title)}</dc:title>` +
        `<dc:creator>Sai Bhajan Studio</dc:creator>` +
        `<dcterms:created xsi:type="dcterms:W3CDTF">${nowIso}</dcterms:created>` +
        `<dcterms:modified xsi:type="dcterms:W3CDTF">${nowIso}</dcterms:modified>` +
        `</cp:coreProperties>`,
    );

    this.zip.file(
      'docProps/app.xml',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties">` +
        `<Application>Sai Bhajan Studio</Application><Slides>${slideCount}</Slides></Properties>`,
    );

    const sldIdEntries = this.slideXmls
      .map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 3}"/>`)
      .join('');
    const presRels = this.slideXmls
      .map(
        (_, i) =>
          `<Relationship Id="rId${i + 3}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${i + 1}.xml"/>`,
      )
      .join('');

    this.zip.file(
      'ppt/presentation.xml',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ` +
        `xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ` +
        `xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">` +
        `<p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>` +
        `<p:sldIdLst>${sldIdEntries}</p:sldIdLst>` +
        `<p:sldSz cx="${this.widthEmu}" cy="${this.heightEmu}"/>` +
        `<p:notesSz cx="${DEFAULT_EMU_HEIGHT_4_3}" cy="${DEFAULT_EMU_WIDTH}"/>` +
        `</p:presentation>`,
    );

    this.zip.file(
      'ppt/_rels/presentation.xml.rels',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
        `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>` +
        `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="theme/theme1.xml"/>` +
        `${presRels}</Relationships>`,
    );

    this.zip.file(
      'ppt/theme/theme1.xml',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="SaiBhajanTheme">` +
        `<a:themeElements>` +
        `<a:clrScheme name="SaiBhajan">` +
        `<a:dk1><a:srgbClr val="000000"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1>` +
        `<a:dk2><a:srgbClr val="152D33"/></a:dk2><a:lt2><a:srgbClr val="F4F1EA"/></a:lt2>` +
        `<a:accent1><a:srgbClr val="245946"/></a:accent1><a:accent2><a:srgbClr val="C97A2B"/></a:accent2>` +
        `<a:accent3><a:srgbClr val="64748B"/></a:accent3><a:accent4><a:srgbClr val="E6C08B"/></a:accent4>` +
        `<a:accent5><a:srgbClr val="2563EB"/></a:accent5><a:accent6><a:srgbClr val="0F766E"/></a:accent6>` +
        `<a:hlink><a:srgbClr val="2563EB"/></a:hlink><a:folHlink><a:srgbClr val="7C3AED"/></a:folHlink>` +
        `</a:clrScheme>` +
        `<a:fontScheme name="SaiBhajan"><a:majorFont><a:latin typeface="Arial"/></a:majorFont><a:minorFont><a:latin typeface="Arial"/></a:minorFont></a:fontScheme>` +
        `<a:fmtScheme name="SaiBhajan"><a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst>` +
        `<a:lnStyleLst><a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst>` +
        `<a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst>` +
        `<a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst></a:fmtScheme>` +
        `</a:themeElements></a:theme>`,
    );

    this.zip.file(
      'ppt/slideMasters/slideMaster1.xml',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<p:sldMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ` +
        `xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ` +
        `xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">` +
        `<p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg>` +
        `<p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>` +
        `<p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>` +
        `</p:spTree></p:cSld>` +
        `<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>` +
        `<p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst></p:sldMaster>`,
    );

    this.zip.file(
      'ppt/slideMasters/_rels/slideMaster1.xml.rels',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
        `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>` +
        `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/>` +
        `</Relationships>`,
    );

    this.zip.file(
      'ppt/slideLayouts/slideLayout1.xml',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<p:sldLayout xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ` +
        `xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ` +
        `xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" type="blank">` +
        `<p:cSld name="Blank"><p:spTree>` +
        `<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>` +
        `<p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>` +
        `</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`,
    );

    this.zip.file(
      'ppt/slideLayouts/_rels/slideLayout1.xml.rels',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
        `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/>` +
        `</Relationships>`,
    );

    this.slideXmls.forEach((entry, idx) => {
      const n = idx + 1;
      this.zip.file(`ppt/slides/slide${n}.xml`, entry.xml);
      const relNodes = entry.rels
        .map(
          (r) =>
            `<Relationship Id="${r.id}" Type="${r.type}" Target="${escapeXml(r.target)}"` +
            `${r.targetMode ? ` TargetMode="${r.targetMode}"` : ''}/>`,
        )
        .join('');
      this.zip.file(
        `ppt/slides/_rels/slide${n}.xml.rels`,
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
          `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${relNodes}</Relationships>`,
      );
    });

    return this.zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
  }
}

export async function buildTemplatePptxBytes(
  template: PresentationTemplate,
  options?: { loadMedia?: PptxMediaLoader },
): Promise<Uint8Array> {
  const aspectRatio: AspectRatio = template.aspectRatio === '4:3' ? '4:3' : '16:9';
  const writer = new PptxWriter(aspectRatio, template.name || 'Template', options?.loadMedia);
  const slides = template.slides && template.slides.length > 0
    ? template.slides
    : [
        {
          background: template.background,
          images: template.images,
          videos: template.videos,
          audios: template.audios,
          text: template.text,
        },
      ];
  const refIdx = Math.min(Math.max(template.referenceSlideIndex ?? 0, 0), slides.length - 1);

  for (let i = 0; i < slides.length; i += 1) {
    await writer.addRenderedSlide(slides[i], {
      isReferencePreview: i === refIdx,
      extraAudio: i === 0 ? template.backgroundAudio : undefined,
    });
  }
  return writer.toBytes();
}

export async function buildPresentationPptxBytes(options: {
  sessionName: string;
  template: PresentationTemplate | null;
  songs: PptxSongSlideData[];
  /** Shown bottom right on the slide before the first bhajan, when there is one. */
  openingText?: string;
  loadMedia?: PptxMediaLoader;
}): Promise<Uint8Array> {
  const aspectRatio: AspectRatio = options.template?.aspectRatio === '4:3' ? '4:3' : '16:9';
  const writer = new PptxWriter(aspectRatio, options.sessionName || 'Presentation', options.loadMedia);
  const templateSlides = options.template?.slides || [];
  const refIdx = templateSlides.length > 0
    ? Math.min(Math.max(options.template?.referenceSlideIndex ?? 0, 0), templateSlides.length - 1)
    : 0;
  const referenceSlide = templateSlides[refIdx];
  const introSlides = templateSlides.slice(0, refIdx);
  const outroSlides = templateSlides.slice(refIdx + 1);
  let isFirst = true;

  for (const [introIndex, intro] of introSlides.entries()) {
    const leadsIntoBhajans = introIndex === introSlides.length - 1 && options.songs.length > 0;
    await writer.addRenderedSlide(intro, {
      nextInfo: leadsIntoBhajans && options.openingText
        ? { text: options.openingText, style: referenceSlide?.bottomRightTextStyle || options.template?.bottomRightTextStyle }
        : undefined,
      extraAudio: isFirst ? options.template?.backgroundAudio : undefined,
    });
    isFirst = false;
  }

  for (const song of options.songs) {
    await writer.addRenderedSlide(referenceSlide, {
      song,
      extraAudio: isFirst ? options.template?.backgroundAudio : undefined,
    });
    isFirst = false;
  }

  for (const outro of outroSlides) {
    await writer.addRenderedSlide(outro, {
      extraAudio: isFirst ? options.template?.backgroundAudio : undefined,
    });
    isFirst = false;
  }

  return writer.toBytes();
}
