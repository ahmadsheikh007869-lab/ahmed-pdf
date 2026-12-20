import * as pdfjsLib from 'pdfjs-dist';
import pdfjsWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorker;

export interface PdfOutlineItem {
  title: string;
  pageNumber: number;
  level: number;
}

export interface LoadedPage {
  pageNumber: number;
  width: number;
  height: number;
  thumbnailUrl: string;
}

export interface LoadedPdf {
  id: string;
  file: File;
  name: string;
  byteSize: number;
  bytes: Uint8Array;
  pageCount: number;
  pages: LoadedPage[];
  outline: PdfOutlineItem[];
  isEncrypted: boolean;
}

export type EditorFontFamily = 'Helvetica' | 'Times' | 'Courier';

export interface ExtractedTextBlock {
  id: string;
  page: number; // 1-based page index in document
  text: string;
  originalText: string;
  x: number; // normalized 0..1
  y: number; // normalized 0..1
  w: number; // normalized 0..1
  h: number; // normalized 0..1
  origX: number;
  origY: number;
  origW: number;
  origH: number;
  fontSize: number; // PDF points (fractional precision preserved)
  fontFamily: EditorFontFamily;
  pdfFontName?: string;
  fontWeight?: number;
  bold: boolean;
  italic: boolean;
  align: 'left' | 'center' | 'right';
  color: string;
  ascentRatio?: number;
  letterSpacingEm?: number;
  inkSampled?: boolean;
  userModifiedColor?: boolean;
  userModifiedFont?: boolean;
  linkUrl?: string;
  dirty: boolean;
  deleted: boolean;
  isNew: boolean;
  isPlaceholder?: boolean;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function toPdfBlob(bytes: Uint8Array): Blob {
  return new Blob([bytes.slice().buffer as ArrayBuffer], { type: 'application/pdf' });
}

export function toPdfFile(bytes: Uint8Array, filename: string): File {
  return new File([bytes.slice().buffer as ArrayBuffer], filename, { type: 'application/pdf' });
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

async function resolveOutline(
  pdfDoc: pdfjsLib.PDFDocumentProxy,
  items: Awaited<ReturnType<pdfjsLib.PDFDocumentProxy['getOutline']>>,
  level = 1
): Promise<PdfOutlineItem[]> {
  if (!items || items.length === 0) return [];
  const out: PdfOutlineItem[] = [];
  for (const item of items) {
    let pageNumber = 1;
    try {
      if (item.dest) {
        const dest = typeof item.dest === 'string' ? await pdfDoc.getDestination(item.dest) : item.dest;
        if (Array.isArray(dest) && dest[0]) {
          const idx = await pdfDoc.getPageIndex(dest[0]);
          pageNumber = idx + 1;
        }
      }
    } catch {
      pageNumber = 1;
    }
    out.push({ title: item.title || `Section (p.${pageNumber})`, pageNumber, level });
    if (item.items && item.items.length > 0) {
      out.push(...(await resolveOutline(pdfDoc, item.items, level + 1)));
    }
  }
  return out;
}

export async function loadPdfFile(file: File, password?: string): Promise<LoadedPdf> {
  const buf = await file.arrayBuffer();
  const bytes = new Uint8Array(buf);
  const copyForPdfJs = bytes.slice();

  try {
    const loadingTask = pdfjsLib.getDocument({ data: copyForPdfJs, password });
    const pdfDoc = await loadingTask.promise;
    const pages: LoadedPage[] = [];

    for (let p = 1; p <= pdfDoc.numPages; p++) {
      const page = await pdfDoc.getPage(p);
      const viewport = page.getViewport({ scale: 0.45 });
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));
      const ctx = canvas.getContext('2d');
      if (ctx) {
        await page.render({ canvasContext: ctx, viewport }).promise;
      }
      const unscaled = page.getViewport({ scale: 1 });
      pages.push({
        pageNumber: p,
        width: unscaled.width,
        height: unscaled.height,
        thumbnailUrl: canvas.toDataURL('image/png'),
      });
    }

    const rawOutline = await pdfDoc.getOutline().catch(() => null);
    const outline = rawOutline ? await resolveOutline(pdfDoc, rawOutline) : [];

    return {
      id: `${file.name}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      file,
      name: file.name,
      byteSize: bytes.byteLength,
      bytes,
      pageCount: pdfDoc.numPages,
      pages,
      outline,
      isEncrypted: false,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.toLowerCase().includes('password')) {
      return {
        id: `${file.name}-${Date.now()}`,
        file,
        name: file.name,
        byteSize: bytes.byteLength,
        bytes,
        pageCount: 0,
        pages: [],
        outline: [],
        isEncrypted: true,
      };
    }
    throw err;
  }
}

export async function openPdfJsProxy(bytes: Uint8Array): Promise<pdfjsLib.PDFDocumentProxy> {
  return pdfjsLib.getDocument({ data: bytes.slice() }).promise;
}

/**
 * Renders a PDF page at true Retina HD resolution (`dpr >= 2`, `scale >= 1.5`).
 */
export async function renderPdfPageHd(
  pdfProxy: pdfjsLib.PDFDocumentProxy,
  pageNumber: number,
  canvas: HTMLCanvasElement,
  targetCssWidth = 920,
  rotationDelta = 0
): Promise<{ width: number; height: number; pdfWidth: number; pdfHeight: number }> {
  const page = await pdfProxy.getPage(pageNumber);
  const effectiveRotation = ((page.rotate || 0) + rotationDelta + 360) % 360;
  const unscaled = page.getViewport({ scale: 1, rotation: effectiveRotation });
  const cssScale = targetCssWidth / unscaled.width;
  const cssHeight = Math.round(unscaled.height * cssScale);

  const dpr = Math.max(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 2, 2);
  const renderScale = Math.max(cssScale, 1.5) * dpr;
  const renderViewport = page.getViewport({ scale: renderScale, rotation: effectiveRotation });

  canvas.width = Math.max(1, Math.round(renderViewport.width));
  canvas.height = Math.max(1, Math.round(renderViewport.height));
  canvas.style.width = `${targetCssWidth}px`;
  canvas.style.height = `${cssHeight}px`;

  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport: renderViewport }).promise;
  }

  return {
    width: targetCssWidth,
    height: cssHeight,
    pdfWidth: unscaled.width,
    pdfHeight: unscaled.height,
  };
}

export async function renderPdfPageToCanvas(
  bytes: Uint8Array,
  pageNumber: number,
  canvas: HTMLCanvasElement,
  scale = 1.6
): Promise<{ width: number; height: number }> {
  const pdfDoc = await pdfjsLib.getDocument({ data: bytes.slice() }).promise;
  const page = await pdfDoc.getPage(pageNumber);
  const unscaled = page.getViewport({ scale: 1 });
  const cssWidth = Math.round(unscaled.width * scale);
  const dims = await renderPdfPageHd(pdfDoc, pageNumber, canvas, cssWidth, 0);
  return { width: dims.width, height: dims.height };
}

export function getEditorCssFontFamily(family: EditorFontFamily): string {
  if (family === 'Times') return '"Times New Roman", Times, Georgia, serif';
  if (family === 'Courier') return '"Courier New", Courier, monospace';
  return 'Helvetica, Arial, "Liberation Sans", sans-serif';
}

export function getEffectiveCssFontFamily(
  family: EditorFontFamily,
  pdfFontName?: string,
  userModifiedFont?: boolean
): string {
  const fallback = getEditorCssFontFamily(family);
  if (!userModifiedFont && pdfFontName && /^[A-Za-z0-9_-]+$/.test(pdfFontName)) {
    return `"${pdfFontName}", ${fallback}`;
  }
  return fallback;
}

interface CommonPdfFontObj {
  name?: string;
  loadedName?: string;
  fallbackName?: string;
  bold?: boolean;
  italic?: boolean;
  black?: boolean;
  serif?: boolean;
  monospace?: boolean;
}

function inferFontMeta(
  rawFontName: string,
  styleFamily?: string,
  commonFont?: CommonPdfFontObj | null
): { fontFamily: EditorFontFamily; fontWeight: number; bold: boolean; italic: boolean } {
  const realName = commonFont?.name || '';
  const fallback = commonFont?.fallbackName || '';
  const combined = `${rawFontName || ''} ${realName} ${fallback} ${styleFamily || ''}`.toLowerCase();

  // Only mark bold when the original PDF font is genuinely bold (never boost regular body text)
  const isGenuineBold =
    Boolean(commonFont?.bold) ||
    Boolean(commonFont?.black) ||
    combined.includes('bold') ||
    combined.includes('heavy') ||
    combined.includes('black') ||
    combined.includes('demi') ||
    combined.includes('semibold') ||
    /[-_,](bd|bold|700|800|900)\b/.test(combined);
  const bold = isGenuineBold;
  const fontWeight = bold ? 700 : 400;

  const italic =
    Boolean(commonFont?.italic) ||
    combined.includes('italic') ||
    combined.includes('oblique') ||
    /[-_,](it|obl)\b/.test(combined);

  let fontFamily: EditorFontFamily = 'Helvetica';
  const isMono =
    Boolean(commonFont?.monospace) ||
    combined.includes('courier') ||
    combined.includes('mono') ||
    combined.includes('consolas') ||
    combined.includes('menlo') ||
    combined.includes('monaco') ||
    combined.includes('inconsolata') ||
    combined.includes('nimbusmon');

  const isSerif =
    !isMono &&
    (Boolean(commonFont?.serif) ||
      combined.includes('times') ||
      (combined.includes('serif') && !combined.includes('sans-serif') && !combined.includes('sans')) ||
      combined.includes('georgia') ||
      combined.includes('garamond') ||
      combined.includes('cambria') ||
      combined.includes('palatino') ||
      combined.includes('baskerville') ||
      combined.includes('caslon') ||
      combined.includes('bookantiqua') ||
      combined.includes('charter') ||
      combined.includes('minion') ||
      combined.includes('nimbusrom') ||
      combined.includes('century'));

  if (isMono) {
    fontFamily = 'Courier';
  } else if (isSerif) {
    fontFamily = 'Times';
  }
  return { fontFamily, fontWeight, bold, italic };
}

interface RawGlyphSpan {
  str: string;
  x: number; // px in viewport(scale=1)
  y: number; // box top px in viewport(scale=1)
  baselineY: number; // exact baseline px in viewport(scale=1)
  w: number;
  h: number;
  fontSize: number;
  fontFamily: EditorFontFamily;
  pdfFontName?: string;
  fontWeight: number;
  bold: boolean;
  italic: boolean;
  ascentRatio: number;
}

const LINE_HEIGHT_RATIO = 1.15;
const HALF_LEADING_RATIO = (LINE_HEIGHT_RATIO - 1) / 2;

let measureCanvasCtx: CanvasRenderingContext2D | null = null;
function measureTextWidthPx(
  text: string,
  fontSize: number,
  fontFamily: EditorFontFamily,
  fontWeight: number,
  italic: boolean,
  pdfFontName?: string
): number {
  if (typeof document === 'undefined') return 0;
  if (!measureCanvasCtx) {
    measureCanvasCtx = document.createElement('canvas').getContext('2d');
  }
  if (!measureCanvasCtx) return 0;
  measureCanvasCtx.font = `${italic ? 'italic ' : ''}${fontWeight} ${fontSize}px ${getEffectiveCssFontFamily(
    fontFamily,
    pdfFontName
  )}`;
  return measureCanvasCtx.measureText(text).width;
}

function measureCssBaselineOffsetRatio(
  fontSize: number,
  fontFamily: EditorFontFamily,
  fontWeight: number,
  italic: boolean,
  fallbackAscent: number,
  pdfFontName?: string
): number {
  if (typeof document === 'undefined') return fallbackAscent + HALF_LEADING_RATIO;
  if (!measureCanvasCtx) {
    measureCanvasCtx = document.createElement('canvas').getContext('2d');
  }
  if (!measureCanvasCtx) return fallbackAscent + HALF_LEADING_RATIO;
  measureCanvasCtx.font = `${italic ? 'italic ' : ''}${fontWeight} ${fontSize}px ${getEffectiveCssFontFamily(
    fontFamily,
    pdfFontName
  )}`;
  const metrics = measureCanvasCtx.measureText('Mg');
  const fAsc = metrics.fontBoundingBoxAscent;
  const fDesc = metrics.fontBoundingBoxDescent;
  if (typeof fAsc === 'number' && typeof fDesc === 'number' && fAsc > 0 && fontSize > 0) {
    const ascRatio = fAsc / fontSize;
    const descRatio = fDesc / fontSize;
    return (LINE_HEIGHT_RATIO - (ascRatio + descRatio)) / 2 + ascRatio;
  }
  return fallbackAscent + HALF_LEADING_RATIO;
}

/**
 * Samples the natural median visual ink RGB tone for each un-modified text block
 * from the rendered high-DPI PDF canvas so regular text matches neighboring strokes without harsh #000000 contrast.
 */
export function sampleBlockInkColors(
  canvas: HTMLCanvasElement,
  blocks: ExtractedTextBlock[]
): Map<string, string> {
  const result = new Map<string, string>();
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx || canvas.width <= 0 || canvas.height <= 0) return result;

  const cw = canvas.width;
  const ch = canvas.height;
  const candidates = blocks.filter(
    (b) => !b.isNew && !b.deleted && !b.inkSampled && !b.userModifiedColor
  );
  if (candidates.length === 0) return result;

  for (const b of candidates) {
    const rx = Math.max(0, Math.floor(b.origX * cw));
    const ry = Math.max(0, Math.floor(b.origY * ch));
    const rw = Math.max(2, Math.min(cw - rx, Math.ceil(b.origW * cw)));
    const rh = Math.max(2, Math.min(ch - ry, Math.ceil(b.origH * ch)));
    if (rw <= 0 || rh <= 0) continue;

    let data: Uint8ClampedArray;
    try {
      data = ctx.getImageData(rx, ry, rw, rh).data;
    } catch {
      continue;
    }

    const inkPixels: { lum: number; r: number; g: number; b: number }[] = [];
    const step = data.length > 80_000 ? 4 * 2 : 4;
    for (let i = 0; i < data.length; i += step) {
      const a = data[i + 3];
      if (a < 140) continue;
      const r = data[i];
      const g = data[i + 1];
      const bl = data[i + 2];
      // Ignore white/near-white background pixels
      if (r > 225 && g > 225 && bl > 225) continue;
      const lum = 0.299 * r + 0.587 * g + 0.114 * bl;
      if (lum < 195) {
        inkPixels.push({ lum, r, g, b: bl });
      }
    }

    if (inkPixels.length < 3) continue;
    // Sample the median visual ink band (20th..50th percentile) so black/charcoal strokes match naturally (~rgb(34,34,34))
    inkPixels.sort((p1, p2) => p1.lum - p2.lum);
    const startIdx = Math.floor(inkPixels.length * 0.2);
    const endIdx = Math.max(startIdx + 1, Math.ceil(inkPixels.length * 0.5));
    let sumR = 0;
    let sumG = 0;
    let sumB = 0;
    for (let i = startIdx; i < endIdx; i++) {
      sumR += inkPixels[i].r;
      sumG += inkPixels[i].g;
      sumB += inkPixels[i].b;
    }
    const count = endIdx - startIdx;
    const avgR = Math.round(sumR / count);
    const avgG = Math.round(sumG / count);
    const avgB = Math.round(sumB / count);

    const toHex = (v: number) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0');
    result.set(b.id, `#${toHex(avgR)}${toHex(avgG)}${toHex(avgB)}`);
  }

  return result;
}

/**
 * Extracts real line-level editable text blocks from a PDF page via `page.getTextContent()`
 * and `page.commonObjs`, matching font family, weight, italic, exact baseline, and letter-spacing.
 */
export async function extractPageTextBlocks(
  pdfProxy: pdfjsLib.PDFDocumentProxy,
  sourcePageNumber: number,
  targetPageNumber: number,
  rotationDelta = 0
): Promise<ExtractedTextBlock[]> {
  const page = await pdfProxy.getPage(sourcePageNumber);
  const effectiveRotation = ((page.rotate || 0) + rotationDelta + 360) % 360;
  const viewport = page.getViewport({ scale: 1, rotation: effectiveRotation });
  // Ensure commonObjs font objects are populated with real embedded font names & flags
  await page.getOperatorList().catch(() => null);
  const content = await page.getTextContent();
  const styles = content.styles || {};

  const spans: RawGlyphSpan[] = [];
  for (const item of content.items) {
    if (!('str' in item) || !item.str.trim()) continue;
    const tx = pdfjsLib.Util.transform(viewport.transform, item.transform);
    const fontHeight = Math.max(6, Math.hypot(tx[2], tx[3]) || Math.abs(item.height) || 12);
    const fontWidth = Math.max(4, item.width);
    const x = tx[4];
    const baselineY = tx[5];
    const styleObj = styles[item.fontName];
    const rawAscent = typeof styleObj?.ascent === 'number' && styleObj.ascent > 0 ? styleObj.ascent : 0.82;
    const ascentRatio = Math.max(0.68, Math.min(0.94, rawAscent));

    let commonFont: CommonPdfFontObj | null = null;
    try {
      if (page.commonObjs.has(item.fontName)) {
        commonFont = page.commonObjs.get(item.fontName) as CommonPdfFontObj;
      }
    } catch {
      commonFont = null;
    }

    const meta = inferFontMeta(item.fontName, styleObj?.fontFamily, commonFont);
    const pdfFontName = commonFont?.loadedName || item.fontName || undefined;
    const exactSpanSize = Math.round(fontHeight * 100) / 100;
    const cssBaselineOffsetRatio = measureCssBaselineOffsetRatio(
      exactSpanSize,
      meta.fontFamily,
      meta.fontWeight,
      meta.italic,
      ascentRatio,
      pdfFontName
    );
    const spanTopY = baselineY - cssBaselineOffsetRatio * fontHeight;

    spans.push({
      str: item.str,
      x,
      y: spanTopY,
      baselineY,
      w: fontWidth,
      h: fontHeight * LINE_HEIGHT_RATIO,
      fontSize: exactSpanSize,
      ascentRatio: cssBaselineOffsetRatio,
      pdfFontName,
      ...meta,
    });
  }

  // Sort top-to-bottom by baseline, then left-to-right
  spans.sort((a, b) => {
    if (Math.abs(a.baselineY - b.baselineY) <= Math.max(a.h, b.h) * 0.38) {
      return a.x - b.x;
    }
    return a.baselineY - b.baselineY;
  });

  // Group spans on the same horizontal baseline ONLY when contiguous and style-compatible
  const lines: RawGlyphSpan[][] = [];
  for (const span of spans) {
    const prevLine = lines[lines.length - 1];
    if (prevLine) {
      const last = prevLine[prevLine.length - 1];
      const sameBaseline = Math.abs(span.baselineY - last.baselineY) <= Math.max(span.h, last.h) * 0.38;
      const smallGap = span.x - (last.x + last.w) < Math.max(12, last.fontSize * 1.25);
      const compatibleStyle =
        span.fontFamily === last.fontFamily &&
        span.bold === last.bold &&
        span.italic === last.italic &&
        Math.abs(span.fontSize - last.fontSize) <= 0.75;
      if (sameBaseline && smallGap && compatibleStyle) {
        prevLine.push(span);
        continue;
      }
    }
    lines.push([span]);
  }

  const pageW = Math.max(1, viewport.width);
  const pageH = Math.max(1, viewport.height);

  return lines.map((line, idx) => {
    let text = '';
    for (let i = 0; i < line.length; i++) {
      const cur = line[i];
      if (i > 0) {
        const prev = line[i - 1];
        const gap = cur.x - (prev.x + prev.w);
        if (gap > cur.fontSize * 0.18 && !prev.str.endsWith(' ') && !cur.str.startsWith(' ')) {
          text += ' ';
        }
      }
      text += cur.str;
    }
    const minX = Math.min(...line.map((s) => s.x));
    const minY = Math.min(...line.map((s) => s.y));
    const maxX = Math.max(...line.map((s) => s.x + s.w));
    const maxY = Math.max(...line.map((s) => s.y + s.h));

    const nx = Math.max(0, Math.min(0.98, minX / pageW));
    const ny = Math.max(0, Math.min(0.98, minY / pageH));
    const nw = Math.max(0.04, Math.min(1 - nx, (maxX - minX) / pageW));
    const nh = Math.max(0.015, Math.min(1 - ny, (maxY - minY) / pageH));

    // Pick dominant span style (weighted by character length)
    const charCounts = new Map<string, { weight: number; span: RawGlyphSpan }>();
    for (const s of line) {
      const key = `${s.fontFamily}-${s.fontWeight}-${s.italic}-${s.fontSize}`;
      const existing = charCounts.get(key);
      if (existing) existing.weight += s.str.length;
      else charCounts.set(key, { weight: s.str.length, span: s });
    }
    let dominant = line[0];
    let bestWeight = -1;
    charCounts.forEach((entry) => {
      if (entry.weight > bestWeight) {
        bestWeight = entry.weight;
        dominant = entry.span;
      }
    });

    const exactFontSize = Math.max(6, Math.min(72, dominant.fontSize));
    const pdfWidthPts = maxX - minX;
    let letterSpacingEm = 0;
    if (text.length > 2 && pdfWidthPts > 4) {
      const browserWidthPts = measureTextWidthPx(
        text,
        exactFontSize,
        dominant.fontFamily,
        dominant.fontWeight,
        dominant.italic,
        dominant.pdfFontName
      );
      if (browserWidthPts > 4) {
        const deltaPerChar = (pdfWidthPts - browserWidthPts) / Math.max(1, text.length - 1);
        const rawEm = deltaPerChar / exactFontSize;
        letterSpacingEm = Math.round(Math.max(-0.035, Math.min(0.045, rawEm)) * 10000) / 10000;
      }
    }

    return {
      id: `txt-${targetPageNumber}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      page: targetPageNumber,
      text,
      originalText: text,
      x: nx,
      y: ny,
      w: nw,
      h: nh,
      origX: nx,
      origY: ny,
      origW: nw,
      origH: nh,
      fontSize: exactFontSize,
      fontFamily: dominant.fontFamily,
      pdfFontName: dominant.pdfFontName,
      fontWeight: dominant.fontWeight,
      bold: dominant.bold,
      italic: dominant.italic,
      align: 'left',
      color: '#222222',
      ascentRatio: dominant.ascentRatio,
      letterSpacingEm,
      dirty: false,
      deleted: false,
      isNew: false,
    };
  });
}

export async function imageFileToPdfBytes(file: File): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const imgBytes = new Uint8Array(await file.arrayBuffer());
  const isPng = file.type.includes('png') || file.name.toLowerCase().endsWith('.png');
  const embedded = isPng ? await doc.embedPng(imgBytes) : await doc.embedJpg(imgBytes);
  const page = doc.addPage([embedded.width, embedded.height]);
  page.drawImage(embedded, { x: 0, y: 0, width: embedded.width, height: embedded.height });
  return doc.save();
}

export async function createBlankPdfFile(): Promise<File> {
  const doc = await PDFDocument.create();
  doc.addPage([612, 792]);
  const bytes = await doc.save();
  return toPdfFile(bytes, 'blank-document.pdf');
}

export type SampleKind = 'standard' | 'table' | 'two-up' | 'skewed' | 'form';

export async function createSamplePdfFile(kind: SampleKind = 'standard'): Promise<File> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  if (kind === 'two-up') {
    const page = doc.addPage([842, 595]);
    page.drawRectangle({ x: 30, y: 30, width: 375, height: 535, borderColor: rgb(0.8, 0.8, 0.8), borderWidth: 1 });
    page.drawText('Left Page (Page 1)', { x: 60, y: 520, size: 20, font: bold, color: rgb(0.18, 0.62, 0.4) });
    page.drawText('Spread left column content for Split In Half demo.', { x: 60, y: 480, size: 12, font });
    page.drawRectangle({ x: 437, y: 30, width: 375, height: 535, borderColor: rgb(0.8, 0.8, 0.8), borderWidth: 1 });
    page.drawText('Right Page (Page 2)', { x: 465, y: 520, size: 20, font: bold, color: rgb(0.12, 0.52, 0.87) });
    page.drawText('Spread right column content for Split In Half demo.', { x: 465, y: 480, size: 12, font });
    const bytes = await doc.save();
    return toPdfFile(bytes, 'sample-spread.pdf');
  }

  if (kind === 'table') {
    const page = doc.addPage([612, 792]);
    page.drawText('Quarterly Revenue Report', { x: 50, y: 730, size: 20, font: bold, color: rgb(0.17, 0.19, 0.21) });
    const rows = [
      ['Quarter', 'Region', 'Units', 'Revenue'],
      ['Q1 2026', 'North America', '1,420', '$142,000'],
      ['Q2 2026', 'Europe', '1,680', '$168,500'],
      ['Q3 2026', 'Asia Pacific', '1,910', '$194,200'],
      ['Q4 2026', 'Latin America', '1,120', '$115,800'],
    ];
    let y = 670;
    for (const r of rows) {
      let x = 50;
      for (const cell of r) {
        page.drawRectangle({ x, y: y - 6, width: 125, height: 26, borderColor: rgb(0.75, 0.75, 0.75), borderWidth: 0.8 });
        page.drawText(cell, { x: x + 8, y: y + 3, size: 11, font: y === 670 ? bold : font });
        x += 125;
      }
      y -= 26;
    }
    const bytes = await doc.save();
    return toPdfFile(bytes, 'sample-table-report.pdf');
  }

  if (kind === 'form') {
    const page = doc.addPage([612, 792]);
    const form = doc.getForm();
    page.drawText('Local PDF Registration Form', { x: 50, y: 730, size: 20, font: bold, color: rgb(0.18, 0.62, 0.4) });
    page.drawText('Full Name:', { x: 50, y: 675, size: 12, font });
    const nameField = form.createTextField('full_name');
    nameField.setText('Jane Doe');
    nameField.addToPage(page, { x: 150, y: 665, width: 260, height: 24 });

    page.drawText('Agree to terms:', { x: 50, y: 625, size: 12, font });
    const checkField = form.createCheckBox('agree_terms');
    checkField.check();
    checkField.addToPage(page, { x: 150, y: 622, width: 18, height: 18 });

    const bytes = await doc.save();
    return toPdfFile(bytes, 'sample-fillable-form.pdf');
  }

  const titles = [
    'Chapter 1: Executive Summary',
    'Chapter 2: Product Roadmap',
    'Chapter 3: Financial Overview',
    'Chapter 4: Appendix & Notes',
  ];
  titles.forEach((heading, idx) => {
    const page = doc.addPage([612, 792]);
    const angle = kind === 'skewed' ? degrees(2.8) : degrees(0);
    page.drawRectangle({ x: 40, y: 710, width: 532, height: 48, color: rgb(0.95, 0.93, 0.89), rotate: angle });
    page.drawText(heading, { x: 56, y: 728, size: 18, font: bold, color: rgb(0.18, 0.62, 0.4), rotate: angle });
    page.drawText(
      `Page ${idx + 1} of ${titles.length} — Sample PDF generated locally on your machine.`,
      { x: 56, y: 675, size: 12, font, color: rgb(0.2, 0.22, 0.25), rotate: angle }
    );
    page.drawText(
      'Confidential Demo Ref: INV-2026-00' + (idx + 1),
      { x: 56, y: 645, size: 11, font, color: rgb(0.35, 0.38, 0.42), rotate: angle }
    );
    page.drawText(
      'You can edit, merge, split, crop, sign, redact, compress, encrypt, or convert this document.',
      { x: 56, y: 615, size: 11, font, color: rgb(0.35, 0.38, 0.42), rotate: angle }
    );
  });

  const bytes = await doc.save();
  return toPdfFile(bytes, kind === 'skewed' ? 'sample-skewed.pdf' : 'sample-document.pdf');
}
