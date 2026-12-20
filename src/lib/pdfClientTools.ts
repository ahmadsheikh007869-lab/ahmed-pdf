import * as pdfjsLib from 'pdfjs-dist';
import JSZip from 'jszip';
import {
  PDFDocument,
  PDFName,
  PDFNumber,
  PDFString,
  StandardFonts,
  concatTransformationMatrix,
  degrees,
  drawObject,
  popGraphicsState,
  pushGraphicsState,
  rgb,
} from 'pdf-lib';
import { createWorker } from 'tesseract.js';
import type { ExtractedTextBlock, PdfOutlineItem } from './pdfCore';

export function parsePageRanges(input: string, maxPages: number): number[] {
  const cleaned = input.trim();
  if (!cleaned) {
    return Array.from({ length: maxPages }, (_, i) => i + 1);
  }
  const result: number[] = [];
  const parts = cleaned.split(',').map((s) => s.trim()).filter(Boolean);
  for (const part of parts) {
    if (part.includes('-')) {
      const [aRaw, bRaw] = part.split('-').map((s) => parseInt(s.trim(), 10));
      if (!Number.isFinite(aRaw) || !Number.isFinite(bRaw)) continue;
      const start = Math.max(1, Math.min(aRaw, bRaw));
      const end = Math.min(maxPages, Math.max(aRaw, bRaw));
      for (let p = start; p <= end; p++) result.push(p);
    } else {
      const n = parseInt(part, 10);
      if (Number.isFinite(n) && n >= 1 && n <= maxPages) {
        result.push(n);
      }
    }
  }
  return result;
}

export async function bundleFilesAsZip(files: { name: string; bytes: Uint8Array | Blob }[]): Promise<Blob> {
  const zip = new JSZip();
  for (const f of files) {
    zip.file(f.name, f.bytes);
  }
  return zip.generateAsync({ type: 'blob' });
}

export async function mergePdfs(
  docs: { bytes: Uint8Array; pages?: number[] }[]
): Promise<Uint8Array> {
  const out = await PDFDocument.create();
  for (const item of docs) {
    const src = await PDFDocument.load(item.bytes);
    const total = src.getPageCount();
    const indices =
      item.pages && item.pages.length > 0
        ? item.pages.filter((p) => p >= 1 && p <= total).map((p) => p - 1)
        : Array.from({ length: total }, (_, i) => i);
    const copied = await out.copyPages(src, indices);
    copied.forEach((p) => out.addPage(p));
  }
  return out.save();
}

export async function alternateMixPdfs(
  docs: { bytes: Uint8Array; reverse?: boolean }[],
  step = 1
): Promise<Uint8Array> {
  const loaded = await Promise.all(docs.map((d) => PDFDocument.load(d.bytes)));
  const queues = loaded.map((doc, idx) => {
    const indices = Array.from({ length: doc.getPageCount() }, (_, i) => i);
    return docs[idx].reverse ? indices.reverse() : indices;
  });

  const out = await PDFDocument.create();
  const safeStep = Math.max(1, step);
  let remaining = true;
  while (remaining) {
    remaining = false;
    for (let d = 0; d < loaded.length; d++) {
      const q = queues[d];
      if (q.length > 0) {
        remaining = true;
        const take = q.splice(0, safeStep);
        const copied = await out.copyPages(loaded[d], take);
        copied.forEach((p) => out.addPage(p));
      }
    }
  }
  return out.save();
}

export async function organizePdf(
  bytes: Uint8Array,
  plan: { sourcePage: number; rotationDelta: number }[]
): Promise<Uint8Array> {
  const src = await PDFDocument.load(bytes);
  const out = await PDFDocument.create();
  for (const item of plan) {
    const [copied] = await out.copyPages(src, [item.sourcePage - 1]);
    const currentRot = copied.getRotation().angle;
    copied.setRotation(degrees((currentRot + item.rotationDelta) % 360));
    out.addPage(copied);
  }
  return out.save();
}

export async function deletePages(bytes: Uint8Array, pagesToDelete: number[]): Promise<Uint8Array> {
  const src = await PDFDocument.load(bytes);
  const delSet = new Set(pagesToDelete);
  const keepIndices: number[] = [];
  for (let i = 0; i < src.getPageCount(); i++) {
    if (!delSet.has(i + 1)) keepIndices.push(i);
  }
  if (keepIndices.length === 0) {
    throw new Error('Cannot delete every page in the document.');
  }
  const out = await PDFDocument.create();
  const copied = await out.copyPages(src, keepIndices);
  copied.forEach((p) => out.addPage(p));
  return out.save();
}

export async function extractPages(bytes: Uint8Array, pagesToKeep: number[]): Promise<Uint8Array> {
  const src = await PDFDocument.load(bytes);
  const total = src.getPageCount();
  const indices = pagesToKeep.filter((p) => p >= 1 && p <= total).map((p) => p - 1);
  if (indices.length === 0) {
    throw new Error('Select at least one valid page to extract.');
  }
  const out = await PDFDocument.create();
  const copied = await out.copyPages(src, indices);
  copied.forEach((p) => out.addPage(p));
  return out.save();
}

export async function splitByPages(
  bytes: Uint8Array,
  mode: 'every' | 'everyN' | 'ranges',
  rangesStr: string,
  everyN: number,
  baseName: string
): Promise<{ name: string; bytes: Uint8Array }[]> {
  const src = await PDFDocument.load(bytes);
  const total = src.getPageCount();
  const groups: number[][] = [];

  if (mode === 'every') {
    for (let i = 1; i <= total; i++) groups.push([i]);
  } else if (mode === 'everyN') {
    const n = Math.max(1, everyN);
    for (let i = 1; i <= total; i += n) {
      const chunk: number[] = [];
      for (let j = i; j < i + n && j <= total; j++) chunk.push(j);
      groups.push(chunk);
    }
  } else {
    const segments = rangesStr.split(';').map((s) => s.trim()).filter(Boolean);
    for (const seg of segments) {
      const pages = parsePageRanges(seg, total);
      if (pages.length > 0) groups.push(pages);
    }
    if (groups.length === 0) {
      const pages = parsePageRanges(rangesStr, total);
      if (pages.length > 0) groups.push(pages);
    }
  }

  const results: { name: string; bytes: Uint8Array }[] = [];
  for (let idx = 0; idx < groups.length; idx++) {
    const out = await PDFDocument.create();
    const copied = await out.copyPages(src, groups[idx].map((p) => p - 1));
    copied.forEach((p) => out.addPage(p));
    results.push({
      name: `${baseName}-part-${idx + 1}.pdf`,
      bytes: await out.save(),
    });
  }
  return results;
}

export async function splitByBookmarks(
  bytes: Uint8Array,
  outline: PdfOutlineItem[],
  maxLevel: number,
  baseName: string
): Promise<{ name: string; bytes: Uint8Array }[]> {
  const src = await PDFDocument.load(bytes);
  const total = src.getPageCount();
  const filtered = outline
    .filter((item) => item.level <= maxLevel && item.pageNumber >= 1 && item.pageNumber <= total)
    .sort((a, b) => a.pageNumber - b.pageNumber);

  // Deduplicate by start page
  const markers: { title: string; start: number }[] = [];
  for (const item of filtered) {
    if (markers.length === 0 || markers[markers.length - 1].start < item.pageNumber) {
      markers.push({ title: item.title, start: item.pageNumber });
    }
  }

  if (markers.length === 0) {
    throw new Error('No bookmarks found in this PDF. Try Split By Pages or Split By Text instead.');
  }

  const results: { name: string; bytes: Uint8Array }[] = [];
  for (let i = 0; i < markers.length; i++) {
    const start = markers[i].start;
    const end = i + 1 < markers.length ? markers[i + 1].start - 1 : total;
    if (end < start) continue;
    const out = await PDFDocument.create();
    const indices = Array.from({ length: end - start + 1 }, (_, k) => start - 1 + k);
    const copied = await out.copyPages(src, indices);
    copied.forEach((p) => out.addPage(p));
    const safeTitle = markers[i].title.replace(/[^a-z0-9-_ ]/gi, '_').slice(0, 40) || `chapter-${i + 1}`;
    results.push({
      name: `${String(i + 1).padStart(2, '0')}-${safeTitle}.pdf`,
      bytes: await out.save(),
    });
  }
  return results.length > 0
    ? results
    : [{ name: `${baseName}-full.pdf`, bytes }];
}

export async function splitInHalf(
  bytes: Uint8Array,
  direction: 'vertical' | 'horizontal',
  readingOrder: 'ltr' | 'rtl'
): Promise<Uint8Array> {
  const src = await PDFDocument.load(bytes);
  const out = await PDFDocument.create();
  const count = src.getPageCount();

  for (let i = 0; i < count; i++) {
    const [p1] = await out.copyPages(src, [i]);
    const [p2] = await out.copyPages(src, [i]);
    const { width, height } = p1.getSize();

    if (direction === 'vertical') {
      const halfW = width / 2;
      const leftBox = { x: 0, y: 0, width: halfW, height };
      const rightBox = { x: halfW, y: 0, width: halfW, height };
      const firstBox = readingOrder === 'ltr' ? leftBox : rightBox;
      const secondBox = readingOrder === 'ltr' ? rightBox : leftBox;

      p1.setMediaBox(firstBox.x, firstBox.y, firstBox.width, firstBox.height);
      p1.setCropBox(firstBox.x, firstBox.y, firstBox.width, firstBox.height);
      p2.setMediaBox(secondBox.x, secondBox.y, secondBox.width, secondBox.height);
      p2.setCropBox(secondBox.x, secondBox.y, secondBox.width, secondBox.height);
    } else {
      const halfH = height / 2;
      const topBox = { x: 0, y: halfH, width, height: halfH };
      const bottomBox = { x: 0, y: 0, width, height: halfH };
      p1.setMediaBox(topBox.x, topBox.y, topBox.width, topBox.height);
      p1.setCropBox(topBox.x, topBox.y, topBox.width, topBox.height);
      p2.setMediaBox(bottomBox.x, bottomBox.y, bottomBox.width, bottomBox.height);
      p2.setCropBox(bottomBox.x, bottomBox.y, bottomBox.width, bottomBox.height);
    }

    out.addPage(p1);
    out.addPage(p2);
  }
  return out.save();
}

export async function splitBySize(
  bytes: Uint8Array,
  maxBytes: number,
  baseName: string
): Promise<{ name: string; bytes: Uint8Array }[]> {
  const src = await PDFDocument.load(bytes);
  const total = src.getPageCount();
  const results: { name: string; bytes: Uint8Array }[] = [];

  let currentPages: number[] = [];
  for (let i = 0; i < total; i++) {
    const candidate = [...currentPages, i];
    const testDoc = await PDFDocument.create();
    const copied = await testDoc.copyPages(src, candidate);
    copied.forEach((p) => testDoc.addPage(p));
    const saved = await testDoc.save();

    if (saved.byteLength > maxBytes && currentPages.length > 0) {
      const flushDoc = await PDFDocument.create();
      const flushCopied = await flushDoc.copyPages(src, currentPages);
      flushCopied.forEach((p) => flushDoc.addPage(p));
      results.push({
        name: `${baseName}-size-part-${results.length + 1}.pdf`,
        bytes: await flushDoc.save(),
      });
      currentPages = [i];
    } else {
      currentPages = candidate;
    }
  }

  if (currentPages.length > 0) {
    const flushDoc = await PDFDocument.create();
    const flushCopied = await flushDoc.copyPages(src, currentPages);
    flushCopied.forEach((p) => flushDoc.addPage(p));
    results.push({
      name: `${baseName}-size-part-${results.length + 1}.pdf`,
      bytes: await flushDoc.save(),
    });
  }
  return results;
}

export async function splitByText(
  bytes: Uint8Array,
  pattern: string,
  isRegex: boolean,
  baseName: string
): Promise<{ name: string; bytes: Uint8Array }[]> {
  const pdfJsDoc = await pdfjsLib.getDocument({ data: bytes.slice() }).promise;
  const matcher = isRegex ? new RegExp(pattern, 'i') : null;
  const groups: { label: string; pages: number[] }[] = [];

  let currentLabel = '';
  for (let p = 1; p <= pdfJsDoc.numPages; p++) {
    const page = await pdfJsDoc.getPage(p);
    const content = await page.getTextContent();
    const pageText = content.items
      .map((item) => ('str' in item ? item.str : ''))
      .join(' ');

    let matched = '';
    if (matcher) {
      const m = pageText.match(matcher);
      matched = m ? m[0].trim() : currentLabel;
    } else if (pattern.trim()) {
      const idx = pageText.toLowerCase().indexOf(pattern.trim().toLowerCase());
      if (idx >= 0) {
        matched = pageText.slice(idx, idx + pattern.trim().length + 20).trim();
      } else {
        matched = currentLabel;
      }
    }

    if (groups.length === 0 || (matched && matched !== currentLabel)) {
      currentLabel = matched || `section-${groups.length + 1}`;
      groups.push({ label: currentLabel, pages: [p] });
    } else {
      groups[groups.length - 1].pages.push(p);
    }
  }

  const src = await PDFDocument.load(bytes);
  const results: { name: string; bytes: Uint8Array }[] = [];
  for (let i = 0; i < groups.length; i++) {
    const out = await PDFDocument.create();
    const copied = await out.copyPages(src, groups[i].pages.map((p) => p - 1));
    copied.forEach((pg) => out.addPage(pg));
    const safe = groups[i].label.replace(/[^a-z0-9-_]/gi, '_').slice(0, 32) || `part-${i + 1}`;
    results.push({
      name: `${baseName}-${i + 1}-${safe}.pdf`,
      bytes: await out.save(),
    });
  }
  return results;
}

export async function cropPdf(
  bytes: Uint8Array,
  box: { x: number; y: number; w: number; h: number },
  targetPages?: number[]
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes);
  const total = doc.getPageCount();
  const targetSet = targetPages && targetPages.length > 0 ? new Set(targetPages) : null;

  for (let i = 0; i < total; i++) {
    if (targetSet && !targetSet.has(i + 1)) continue;
    const page = doc.getPage(i);
    const { width, height } = page.getSize();
    const cropX = Math.max(0, box.x * width);
    const cropW = Math.max(20, box.w * width);
    const cropH = Math.max(20, box.h * height);
    // UI y is from top; PDF origin is bottom-left
    const cropY = Math.max(0, height - (box.y + box.h) * height);
    page.setCropBox(cropX, cropY, cropW, cropH);
    page.setMediaBox(cropX, cropY, cropW, cropH);
  }
  return doc.save();
}

export interface WatermarkOptions {
  kind: 'text' | 'image';
  text: string;
  fontSize: number;
  opacity: number;
  rotation: number;
  colorHex: string;
  tiled: boolean;
  imageBytes?: Uint8Array;
  imageType?: 'png' | 'jpg';
}

function hexToRgbTuple(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const r = parseInt(full.slice(0, 2), 16) / 255;
  const g = parseInt(full.slice(2, 4), 16) / 255;
  const b = parseInt(full.slice(4, 6), 16) / 255;
  return [Number.isFinite(r) ? r : 0.4, Number.isFinite(g) ? g : 0.4, Number.isFinite(b) ? b : 0.4];
}

export async function watermarkPdf(bytes: Uint8Array, opts: WatermarkOptions): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes);
  const font = await doc.embedFont(StandardFonts.HelveticaBold);
  const [r, g, b] = hexToRgbTuple(opts.colorHex);

  let embeddedImg = null;
  if (opts.kind === 'image' && opts.imageBytes) {
    embeddedImg =
      opts.imageType === 'png'
        ? await doc.embedPng(opts.imageBytes)
        : await doc.embedJpg(opts.imageBytes);
  }

  for (const page of doc.getPages()) {
    const { width, height } = page.getSize();
    if (opts.kind === 'image' && embeddedImg) {
      const targetW = Math.min(width * 0.45, embeddedImg.width);
      const scale = targetW / embeddedImg.width;
      const targetH = embeddedImg.height * scale;
      if (opts.tiled) {
        for (let x = 40; x < width; x += targetW + 80) {
          for (let y = 40; y < height; y += targetH + 80) {
            page.drawImage(embeddedImg, {
              x,
              y,
              width: targetW,
              height: targetH,
              opacity: opts.opacity,
              rotate: degrees(opts.rotation),
            });
          }
        }
      } else {
        page.drawImage(embeddedImg, {
          x: (width - targetW) / 2,
          y: (height - targetH) / 2,
          width: targetW,
          height: targetH,
          opacity: opts.opacity,
          rotate: degrees(opts.rotation),
        });
      }
    } else {
      const text = opts.text || 'CONFIDENTIAL';
      const textWidth = font.widthOfTextAtSize(text, opts.fontSize);
      if (opts.tiled) {
        const stepX = Math.max(140, textWidth + 70);
        const stepY = Math.max(120, opts.fontSize * 3);
        for (let x = 20; x < width; x += stepX) {
          for (let y = 40; y < height; y += stepY) {
            page.drawText(text, {
              x,
              y,
              size: opts.fontSize,
              font,
              color: rgb(r, g, b),
              opacity: opts.opacity,
              rotate: degrees(opts.rotation),
            });
          }
        }
      } else {
        page.drawText(text, {
          x: Math.max(20, (width - textWidth * 0.7) / 2),
          y: height / 2,
          size: opts.fontSize,
          font,
          color: rgb(r, g, b),
          opacity: opts.opacity,
          rotate: degrees(opts.rotation),
        });
      }
    }
  }
  return doc.save();
}

export type EditorItemKind =
  | 'text'
  | 'whiteout'
  | 'highlight'
  | 'rect'
  | 'circle'
  | 'signature'
  | 'image'
  | 'draw'
  | 'checkmark';

export interface EditorAnnotation {
  id: string;
  page: number; // 1-based
  kind: EditorItemKind;
  x: number; // normalized 0..1 from left
  y: number; // normalized 0..1 from top
  w: number; // normalized 0..1
  h: number; // normalized 0..1
  text?: string;
  fontSize?: number;
  color?: string;
  dataUrl?: string; // PNG/JPG data URL for signature/image/draw
}

function dataUrlToUint8Array(dataUrl: string): { bytes: Uint8Array; isPng: boolean } {
  const [header, base64] = dataUrl.split(',');
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return { bytes, isPng: header.includes('png') };
}

export async function applyEditorAnnotations(
  bytes: Uint8Array,
  items: EditorAnnotation[]
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  for (const item of items) {
    if (item.page < 1 || item.page > doc.getPageCount()) continue;
    const page = doc.getPage(item.page - 1);
    const { width, height } = page.getSize();
    const px = item.x * width;
    const pw = Math.max(8, item.w * width);
    const ph = Math.max(8, item.h * height);
    const pyBottom = height - (item.y + item.h) * height;
    const [r, g, b] = hexToRgbTuple(item.color || '#1f2937');

    if (item.kind === 'whiteout') {
      page.drawRectangle({ x: px, y: pyBottom, width: pw, height: ph, color: rgb(1, 1, 1) });
    } else if (item.kind === 'highlight') {
      page.drawRectangle({
        x: px,
        y: pyBottom,
        width: pw,
        height: ph,
        color: rgb(1, 0.92, 0.25),
        opacity: 0.42,
      });
    } else if (item.kind === 'rect') {
      page.drawRectangle({
        x: px,
        y: pyBottom,
        width: pw,
        height: ph,
        borderColor: rgb(r, g, b),
        borderWidth: 2,
      });
    } else if (item.kind === 'circle') {
      page.drawEllipse({
        x: px + pw / 2,
        y: pyBottom + ph / 2,
        xScale: pw / 2,
        yScale: ph / 2,
        borderColor: rgb(r, g, b),
        borderWidth: 2,
      });
    } else if (item.kind === 'checkmark') {
      page.drawText('✓', {
        x: px + 2,
        y: pyBottom + 4,
        size: Math.max(14, item.fontSize || 18),
        font: bold,
        color: rgb(0.18, 0.62, 0.4),
      });
    } else if (item.kind === 'text') {
      const size = item.fontSize || 14;
      const topY = height - item.y * height - size;
      page.drawText(item.text || 'Text', {
        x: px,
        y: topY,
        size,
        font,
        color: rgb(r, g, b),
      });
    } else if (
      (item.kind === 'signature' || item.kind === 'image' || item.kind === 'draw') &&
      item.dataUrl
    ) {
      const { bytes: imgBytes, isPng } = dataUrlToUint8Array(item.dataUrl);
      const embedded = isPng ? await doc.embedPng(imgBytes) : await doc.embedJpg(imgBytes);
      page.drawImage(embedded, { x: px, y: pyBottom, width: pw, height: ph });
    }
  }
  return doc.save();
}

export interface FormFieldSpec {
  id: string;
  page: number;
  type: 'text' | 'checkbox' | 'dropdown';
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  options?: string[];
  defaultValue?: string;
}

export async function createFormFields(
  bytes: Uint8Array,
  fields: FormFieldSpec[]
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes);
  const form = doc.getForm();

  for (let idx = 0; idx < fields.length; idx++) {
    const f = fields[idx];
    if (f.page < 1 || f.page > doc.getPageCount()) continue;
    const page = doc.getPage(f.page - 1);
    const { width, height } = page.getSize();
    const px = f.x * width;
    const pw = Math.max(16, f.w * width);
    const ph = Math.max(16, f.h * height);
    const pyBottom = height - (f.y + f.h) * height;
    const uniqueName = `${f.name || f.type}_${idx + 1}`;

    if (f.type === 'text') {
      const tf = form.createTextField(uniqueName);
      if (f.defaultValue) tf.setText(f.defaultValue);
      tf.addToPage(page, { x: px, y: pyBottom, width: pw, height: ph });
    } else if (f.type === 'checkbox') {
      const cb = form.createCheckBox(uniqueName);
      cb.addToPage(page, { x: px, y: pyBottom, width: Math.min(pw, ph), height: Math.min(pw, ph) });
    } else if (f.type === 'dropdown') {
      const dd = form.createDropdown(uniqueName);
      const opts = f.options && f.options.length > 0 ? f.options : ['Option A', 'Option B', 'Option C'];
      dd.addOptions(opts);
      dd.select(opts[0]);
      dd.addToPage(page, { x: px, y: pyBottom, width: pw, height: ph });
    }
  }
  return doc.save();
}

export interface EditorPagePlan {
  id: string;
  sourcePage: number | null; // null = blank inserted page
  rotationDelta: number;
  width: number;
  height: number;
}

export interface EditorLinkBox {
  id: string;
  page: number;
  x: number;
  y: number;
  w: number;
  h: number;
  url: string;
}

export interface SejdaEditorExportPayload {
  pages: EditorPagePlan[];
  textBlocks: ExtractedTextBlock[];
  annotations: EditorAnnotation[];
  formFields: FormFieldSpec[];
  links: EditorLinkBox[];
}

function addUriAnnotation(
  doc: PDFDocument,
  page: ReturnType<PDFDocument['getPage']>,
  x: number,
  yBottom: number,
  w: number,
  h: number,
  url: string
) {
  const safeUrl = url.startsWith('http://') || url.startsWith('https://') || url.startsWith('mailto:')
    ? url
    : `https://${url}`;
  const linkAnnot = doc.context.obj({
    Type: 'Annot',
    Subtype: 'Link',
    Rect: [x, yBottom, x + w, yBottom + h],
    Border: [0, 0, 0],
    A: {
      Type: 'Action',
      S: 'URI',
      URI: PDFString.of(safeUrl),
    },
  });
  const ref = doc.context.register(linkAnnot);
  const existing = page.node.lookup(PDFName.of('Annots'));
  if (existing && 'push' in existing && typeof existing.push === 'function') {
    existing.push(ref);
  } else {
    page.node.set(PDFName.of('Annots'), doc.context.obj([ref]));
  }
}

export async function exportSejdaEditorPdf(
  sourceBytes: Uint8Array,
  payload: SejdaEditorExportPayload
): Promise<Uint8Array> {
  const src = await PDFDocument.load(sourceBytes);
  const out = await PDFDocument.create();

  // Build ordered output pages
  for (const plan of payload.pages) {
    if (plan.sourcePage === null) {
      out.addPage([plan.width || 612, plan.height || 792]);
    } else if ((plan.rotationDelta % 360 + 360) % 360 === 0) {
      const [copied] = await out.copyPages(src, [plan.sourcePage - 1]);
      out.addPage(copied);
    } else {
      // Embed rotated source page upright so 0..1 overlay coordinates match visual coordinates
      const [embeddedPage] = await out.embedPdf(src, [plan.sourcePage - 1]);
      const rot = ((plan.rotationDelta % 360) + 360) % 360;
      const origW = embeddedPage.width;
      const origH = embeddedPage.height;
      const swap = rot === 90 || rot === 270;
      const page = out.addPage([swap ? origH : origW, swap ? origW : origH]);
      if (rot === 90) {
        page.drawPage(embeddedPage, { x: origH, y: 0, rotate: degrees(90) });
      } else if (rot === 180) {
        page.drawPage(embeddedPage, { x: origW, y: origH, rotate: degrees(180) });
      } else if (rot === 270) {
        page.drawPage(embeddedPage, { x: 0, y: origW, rotate: degrees(270) });
      }
    }
  }

  // Embed standard font matrix for Bold/Italic/Family combinations
  const fontCache = new Map<string, Awaited<ReturnType<PDFDocument['embedFont']>>>();
  const getFont = async (family: string, bold: boolean, italic: boolean) => {
    const key = `${family}-${bold ? 'B' : ''}${italic ? 'I' : ''}`;
    const existing = fontCache.get(key);
    if (existing) return existing;

    let std = StandardFonts.Helvetica;
    if (family === 'Times') {
      if (bold && italic) std = StandardFonts.TimesRomanBoldItalic;
      else if (bold) std = StandardFonts.TimesRomanBold;
      else if (italic) std = StandardFonts.TimesRomanItalic;
      else std = StandardFonts.TimesRoman;
    } else if (family === 'Courier') {
      if (bold && italic) std = StandardFonts.CourierBoldOblique;
      else if (bold) std = StandardFonts.CourierBold;
      else if (italic) std = StandardFonts.CourierOblique;
      else std = StandardFonts.Courier;
    } else {
      if (bold && italic) std = StandardFonts.HelveticaBoldOblique;
      else if (bold) std = StandardFonts.HelveticaBold;
      else if (italic) std = StandardFonts.HelveticaOblique;
      else std = StandardFonts.Helvetica;
    }
    const embedded = await out.embedFont(std);
    fontCache.set(key, embedded);
    return embedded;
  };

  // 1. White-out original text bounds for any modified, moved, or deleted original text block
  for (const tb of payload.textBlocks) {
    if (tb.isNew || (!tb.dirty && !tb.deleted)) continue;
    if (tb.page < 1 || tb.page > out.getPageCount()) continue;
    const page = out.getPage(tb.page - 1);
    const { width, height } = page.getSize();
    const pad = 2;
    const wx = Math.max(0, tb.origX * width - pad);
    const ww = Math.min(width - wx, tb.origW * width + pad * 2);
    const wh = tb.origH * height + pad * 2;
    const wy = Math.max(0, height - (tb.origY + tb.origH) * height - pad);
    page.drawRectangle({ x: wx, y: wy, width: ww, height: wh, color: rgb(1, 1, 1) });
  }

  // 2. Render updated or new text blocks
  for (const tb of payload.textBlocks) {
    if (tb.deleted || tb.isPlaceholder) continue;
    if (!tb.dirty && !tb.isNew) continue;
    if (!tb.text.trim()) continue;
    if (tb.page < 1 || tb.page > out.getPageCount()) continue;

    const page = out.getPage(tb.page - 1);
    const { width, height } = page.getSize();
    const font = await getFont(tb.fontFamily, tb.bold, tb.italic);
    const size = Math.max(6, Math.min(72, tb.fontSize || 14));
    const [r, g, b] = hexToRgbTuple(tb.color || '#222222');
    const baselineOffsetRatio = tb.ascentRatio ?? 0.895;

    const boxX = tb.x * width;
    const boxW = Math.max(24, tb.w * width);
    const lines = tb.text.split('\n');
    const lineHeight = size * 1.15;

    lines.forEach((lineStr, lineIdx) => {
      if (!lineStr) return;
      const safeStr = lineStr.replace(/[^\x20-\xFF]/g, ' ');
      const textW = font.widthOfTextAtSize(safeStr, size);
      let drawX = boxX;
      if (tb.align === 'center') {
        drawX = boxX + Math.max(0, (boxW - textW) / 2);
      } else if (tb.align === 'right') {
        drawX = boxX + Math.max(0, boxW - textW);
      }
      const drawY = height - (tb.y * height + baselineOffsetRatio * size) - lineIdx * lineHeight;
      page.drawText(safeStr, {
        x: drawX,
        y: drawY,
        size,
        font,
        color: rgb(r, g, b),
      });
    });

    if (tb.linkUrl && tb.linkUrl.trim()) {
      const linkY = height - (tb.y + tb.h) * height;
      addUriAnnotation(out, page, boxX, linkY, boxW, Math.max(size, tb.h * height), tb.linkUrl.trim());
    }
  }

  // 3. Render explicit link overlays
  for (const lk of payload.links) {
    if (!lk.url.trim() || lk.page < 1 || lk.page > out.getPageCount()) continue;
    const page = out.getPage(lk.page - 1);
    const { width, height } = page.getSize();
    addUriAnnotation(
      out,
      page,
      lk.x * width,
      height - (lk.y + lk.h) * height,
      Math.max(12, lk.w * width),
      Math.max(12, lk.h * height),
      lk.url.trim()
    );
  }

  // 4. Render whiteouts, highlights, shapes, freehand, images, and signatures
  const boldHelper = await getFont('Helvetica', true, false);
  for (const item of payload.annotations) {
    if (item.page < 1 || item.page > out.getPageCount()) continue;
    const page = out.getPage(item.page - 1);
    const { width, height } = page.getSize();
    const px = item.x * width;
    const pw = Math.max(8, item.w * width);
    const ph = Math.max(8, item.h * height);
    const pyBottom = height - (item.y + item.h) * height;
    const [r, g, b] = hexToRgbTuple(item.color || '#1f2937');

    if (item.kind === 'whiteout') {
      page.drawRectangle({ x: px, y: pyBottom, width: pw, height: ph, color: rgb(1, 1, 1) });
    } else if (item.kind === 'highlight') {
      page.drawRectangle({
        x: px,
        y: pyBottom,
        width: pw,
        height: ph,
        color: rgb(1, 0.92, 0.25),
        opacity: 0.42,
      });
    } else if (item.kind === 'rect') {
      page.drawRectangle({
        x: px,
        y: pyBottom,
        width: pw,
        height: ph,
        borderColor: rgb(r, g, b),
        borderWidth: 2,
      });
    } else if (item.kind === 'circle') {
      page.drawEllipse({
        x: px + pw / 2,
        y: pyBottom + ph / 2,
        xScale: pw / 2,
        yScale: ph / 2,
        borderColor: rgb(r, g, b),
        borderWidth: 2,
      });
    } else if (item.kind === 'checkmark') {
      page.drawText('✓', {
        x: px + 2,
        y: pyBottom + 4,
        size: Math.max(14, item.fontSize || 18),
        font: boldHelper,
        color: rgb(0.18, 0.62, 0.4),
      });
    } else if (
      (item.kind === 'signature' || item.kind === 'image' || item.kind === 'draw') &&
      item.dataUrl
    ) {
      const { bytes: imgBytes, isPng } = dataUrlToUint8Array(item.dataUrl);
      const embedded = isPng ? await out.embedPng(imgBytes) : await out.embedJpg(imgBytes);
      // Preserve natural aspect ratio (object-contain) inside the placed bounding box
      const imgRatio = embedded.width / Math.max(1, embedded.height);
      const boxRatio = pw / Math.max(1, ph);
      let drawW = pw;
      let drawH = ph;
      let drawX = px;
      let drawY = pyBottom;
      if (imgRatio > boxRatio) {
        drawH = pw / imgRatio;
        drawY = pyBottom + (ph - drawH) / 2;
      } else {
        drawW = ph * imgRatio;
        drawX = px + (pw - drawW) / 2;
      }
      page.drawImage(embedded, { x: drawX, y: drawY, width: drawW, height: drawH });
    }
  }

  // 5. Render interactive form fields
  if (payload.formFields.length > 0) {
    const form = out.getForm();
    for (let idx = 0; idx < payload.formFields.length; idx++) {
      const f = payload.formFields[idx];
      if (f.page < 1 || f.page > out.getPageCount()) continue;
      const page = out.getPage(f.page - 1);
      const { width, height } = page.getSize();
      const px = f.x * width;
      const pw = Math.max(16, f.w * width);
      const ph = Math.max(16, f.h * height);
      const pyBottom = height - (f.y + f.h) * height;
      const uniqueName = `${f.name || f.type}_${idx + 1}`;
      if (f.type === 'text') {
        const tf = form.createTextField(uniqueName);
        if (f.defaultValue) tf.setText(f.defaultValue);
        tf.addToPage(page, { x: px, y: pyBottom, width: pw, height: ph });
      } else if (f.type === 'checkbox') {
        const cb = form.createCheckBox(uniqueName);
        cb.addToPage(page, { x: px, y: pyBottom, width: Math.min(pw, ph), height: Math.min(pw, ph) });
      } else if (f.type === 'dropdown') {
        const dd = form.createDropdown(uniqueName);
        const opts = f.options && f.options.length > 0 ? f.options : ['Option A', 'Option B', 'Option C'];
        dd.addOptions(opts);
        dd.select(opts[0]);
        dd.addToPage(page, { x: px, y: pyBottom, width: pw, height: ph });
      }
    }
  }

  return out.save();
}

export async function pdfToImages(
  bytes: Uint8Array,
  format: 'jpeg' | 'png',
  dpi: number,
  baseName: string
): Promise<{ name: string; blob: Blob }[]> {
  const pdfDoc = await pdfjsLib.getDocument({ data: bytes.slice() }).promise;
  const scale = dpi / 72;
  const mime = format === 'png' ? 'image/png' : 'image/jpeg';
  const ext = format === 'png' ? 'png' : 'jpg';
  const out: { name: string; blob: Blob }[] = [];

  for (let p = 1; p <= pdfDoc.numPages; p++) {
    const page = await pdfDoc.getPage(p);
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.floor(viewport.width));
    canvas.height = Math.max(1, Math.floor(viewport.height));
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport }).promise;
    }
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Failed to encode image'))),
        mime,
        0.92
      );
    });
    out.push({ name: `${baseName}-page-${String(p).padStart(2, '0')}.${ext}`, blob });
  }
  return out;
}

export async function pdfToText(bytes: Uint8Array, includePageHeaders = true): Promise<string> {
  const pdfDoc = await pdfjsLib.getDocument({ data: bytes.slice() }).promise;
  const sections: string[] = [];

  for (let p = 1; p <= pdfDoc.numPages; p++) {
    const page = await pdfDoc.getPage(p);
    const content = await page.getTextContent();
    let lastY: number | null = null;
    const lines: string[] = [];
    let currentLine: string[] = [];

    for (const item of content.items) {
      if (!('str' in item)) continue;
      const y = item.transform[5];
      if (lastY !== null && Math.abs(y - lastY) > 4) {
        lines.push(currentLine.join(' ').trim());
        currentLine = [];
      }
      if (item.str) currentLine.push(item.str);
      lastY = y;
    }
    if (currentLine.length > 0) lines.push(currentLine.join(' ').trim());

    const pageText = lines.filter(Boolean).join('\n');
    sections.push(includePageHeaders ? `=== Page ${p} ===\n${pageText}` : pageText);
  }
  return sections.join('\n\n');
}

export async function runClientOcr(
  bytes: Uint8Array,
  lang: string,
  onProgress: (pct: number, status: string) => void
): Promise<{ text: string; searchablePdfBytes: Uint8Array }> {
  const pdfDoc = await pdfjsLib.getDocument({ data: bytes.slice() }).promise;
  const totalPages = pdfDoc.numPages;
  const outPdf = await PDFDocument.create();
  const font = await outPdf.embedFont(StandardFonts.Helvetica);

  onProgress(5, 'Initializing local Tesseract OCR engine...');
  const worker = await createWorker(lang, 1, {
    workerPath: '/tesseract/worker.min.js',
    corePath: '/tesseract',
    langPath: '/tesseract',
    logger: (m) => {
      if (m.status === 'recognizing text' && typeof m.progress === 'number') {
        onProgress(Math.min(95, Math.round(15 + m.progress * 70)), 'Recognizing text locally...');
      }
    },
  });

  const pageTexts: string[] = [];
  try {
    for (let p = 1; p <= totalPages; p++) {
      onProgress(Math.round((p - 1) / totalPages * 80) + 10, `Scanning page ${p} of ${totalPages}...`);
      const page = await pdfDoc.getPage(p);
      const viewport = page.getViewport({ scale: 2.0 });
      const canvas = document.createElement('canvas');
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvasContext: ctx, viewport }).promise;
      }

      const result = await worker.recognize(canvas, {}, { text: true, blocks: true });
      const text = result.data.text.trim();
      pageTexts.push(`=== Page ${p} ===\n${text}`);

      // Build searchable PDF page: embed rendered PNG + invisible text lines
      const pngDataUrl = canvas.toDataURL('image/png');
      const { bytes: pngBytes } = dataUrlToUint8Array(pngDataUrl);
      const embeddedPng = await outPdf.embedPng(pngBytes);
      const unscaled = page.getViewport({ scale: 1 });
      const outPage = outPdf.addPage([unscaled.width, unscaled.height]);
      outPage.drawImage(embeddedPng, { x: 0, y: 0, width: unscaled.width, height: unscaled.height });

      const scaleX = unscaled.width / canvas.width;
      const scaleY = unscaled.height / canvas.height;
      const words = (result.data.blocks || []).flatMap((b) =>
        b.paragraphs.flatMap((para) => para.lines.flatMap((ln) => ln.words))
      );
      for (const w of words) {
        if (!w.text.trim()) continue;
        const x = w.bbox.x0 * scaleX;
        const h = Math.max(6, (w.bbox.y1 - w.bbox.y0) * scaleY);
        const y = unscaled.height - w.bbox.y1 * scaleY;
        const cleanAscii = w.text.replace(/[^\x20-\x7E]/g, ' ');
        if (!cleanAscii.trim()) continue;
        outPage.drawText(cleanAscii, {
          x,
          y,
          size: Math.min(28, h * 0.85),
          font,
          color: rgb(0, 0, 0),
          opacity: 0.001,
        });
      }
    }
  } finally {
    await worker.terminate();
  }

  onProgress(100, 'OCR complete!');
  return {
    text: pageTexts.join('\n\n'),
    searchablePdfBytes: await outPdf.save(),
  };
}

export type CompressionLevel = 'extreme' | 'recommended' | 'less';

export interface CompressionPreset {
  id: CompressionLevel;
  title: string;
  subtitle: string;
  dpi: number;
  scale: number;
  quality: number; // 0..1
  qualityPct: number; // 0..100
  stripMetadata: boolean;
  useObjectStreams: boolean;
  sharpenAmount: number;
}

export const COMPRESSION_PRESETS: Record<CompressionLevel, CompressionPreset> = {
  extreme: {
    id: 'extreme',
    title: 'Less Quality, High Compression',
    subtitle: 'Maximum MB-to-KB size reduction for email and portal uploads.',
    dpi: 85,
    scale: 85 / 72,
    quality: 0.4,
    qualityPct: 40,
    stripMetadata: true,
    useObjectStreams: true,
    sharpenAmount: 0.45,
  },
  recommended: {
    id: 'recommended',
    title: 'Good Quality, Good Compression',
    subtitle: 'Balanced high clarity and strong size reduction.',
    dpi: 135,
    scale: 135 / 72,
    quality: 0.64,
    qualityPct: 64,
    stripMetadata: true,
    useObjectStreams: true,
    sharpenAmount: 0.28,
  },
  less: {
    id: 'less',
    title: 'High Quality, Less Compression',
    subtitle: 'Near-lossless visual fidelity with lighter size reduction.',
    dpi: 205,
    scale: 205 / 72,
    quality: 0.88,
    qualityPct: 88,
    stripMetadata: false,
    useObjectStreams: true,
    sharpenAmount: 0.12,
  },
};

function stripUnusedPdfObjectsAndMetadata(doc: PDFDocument, stripMetadata: boolean) {
  // Drop embedded page thumbnails and private PieceInfo streams across pages
  for (const page of doc.getPages()) {
    page.node.delete(PDFName.of('Thumb'));
    page.node.delete(PDFName.of('PieceInfo'));
  }
  doc.catalog.delete(PDFName.of('Metadata'));
  doc.catalog.delete(PDFName.of('PieceInfo'));
  if (stripMetadata) {
    doc.setTitle('');
    doc.setAuthor('');
    doc.setSubject('');
    doc.setKeywords([]);
    doc.setProducer('');
    doc.setCreator('');
  }
}

function optimizePageCanvasForCompression(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  forceGrayscale: boolean,
  sharpenAmount: number
): { isMonochrome: boolean; monoLuma: Uint8Array } {
  const imgData = ctx.getImageData(0, 0, width, height);
  const d = imgData.data;
  const totalPixels = width * height;
  const luma = new Uint8Array(totalPixels);
  const sharpenedMono = new Uint8Array(totalPixels);

  let colorfulCount = 0;
  for (let i = 0, p = 0; i < d.length; i += 4, p++) {
    const r = d[i];
    const g = d[i + 1];
    const b = d[i + 2];
    luma[p] = (77 * r + 150 * g + 29 * b) >> 8;
    if ((p & 3) === 0) {
      const maxC = r > g ? (r > b ? r : b) : g > b ? g : b;
      const minC = r < g ? (r < b ? r : b) : g < b ? g : b;
      if (maxC - minC > 18) colorfulCount++;
    }
  }

  // Auto-detect monochrome / text-heavy pages to drop chroma overhead cleanly
  const checked = Math.max(1, Math.ceil(totalPixels / 4));
  const isMonochrome = forceGrayscale || colorfulCount / checked < 0.015;

  for (let y = 0; y < height; y++) {
    const rowOff = y * width;
    const upOff = (y > 0 ? y - 1 : y) * width;
    const dnOff = (y < height - 1 ? y + 1 : y) * width;

    for (let x = 0; x < width; x++) {
      const p = rowOff + x;
      const i = p * 4;
      const center = luma[p];
      const left = luma[rowOff + (x > 0 ? x - 1 : x)];
      const right = luma[rowOff + (x < width - 1 ? x + 1 : x)];
      const avg4 = (left + right + luma[upOff + x] + luma[dnOff + x]) >> 2;
      const diff = center - avg4;
      const edgeDelta = Math.abs(diff) > 6 ? Math.round(diff * sharpenAmount) : 0;

      if (isMonochrome) {
        let v = center + edgeDelta;
        if (v >= 238) {
          v = 255;
        } else if (v <= 110) {
          v = Math.max(0, Math.round(v * 0.84));
        } else {
          v = Math.max(0, Math.min(255, v));
        }
        sharpenedMono[p] = v;
        d[i] = v;
        d[i + 1] = v;
        d[i + 2] = v;
      } else {
        const r = d[i];
        const g = d[i + 1];
        const b = d[i + 2];
        if (r >= 245 && g >= 245 && b >= 245) {
          d[i] = 255;
          d[i + 1] = 255;
          d[i + 2] = 255;
        } else if (edgeDelta !== 0) {
          d[i] = Math.max(0, Math.min(255, r + edgeDelta));
          d[i + 1] = Math.max(0, Math.min(255, g + edgeDelta));
          d[i + 2] = Math.max(0, Math.min(255, b + edgeDelta));
        }
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);
  return { isMonochrome, monoLuma: sharpenedMono };
}

function encodePackedDeviceGray4Bit(
  grayPixels: Uint8Array,
  width: number,
  height: number
): Uint8Array {
  const rowBytes = Math.ceil(width / 2);
  const packed = new Uint8Array(rowBytes * height);
  for (let y = 0; y < height; y++) {
    const srcRow = y * width;
    const dstRow = y * rowBytes;
    for (let x = 0; x < width; x++) {
      const q4 = Math.min(15, (grayPixels[srcRow + x] + 8) >> 4);
      const byteIdx = dstRow + (x >> 1);
      if ((x & 1) === 0) {
        packed[byteIdx] = q4 << 4;
      } else {
        packed[byteIdx] |= q4;
      }
    }
  }
  return packed;
}

type EncodedPagePayload =
  | {
      kind: 'jpg';
      jpgBytes: Uint8Array;
      streamBytes: number;
      widthPt: number;
      heightPt: number;
    }
  | {
      kind: 'gray4';
      packedBytes: Uint8Array;
      streamBytes: number;
      pixelWidth: number;
      pixelHeight: number;
      widthPt: number;
      heightPt: number;
    };

async function renderCompressedPagePayload(
  page: pdfjsLib.PDFPageProxy,
  preset: CompressionPreset,
  forceGrayscale: boolean,
  flateProbeDoc: PDFDocument
): Promise<EncodedPagePayload> {
  const unscaled = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: preset.scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.floor(viewport.width));
  canvas.height = Math.max(1, Math.floor(viewport.height));
  const ctx = canvas.getContext('2d', { willReadFrequently: true });

  let isMonochrome = forceGrayscale;
  let monoLuma: Uint8Array | null = null;
  if (ctx) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport }).promise;
    const opt = optimizePageCanvasForCompression(
      ctx,
      canvas.width,
      canvas.height,
      forceGrayscale,
      preset.sharpenAmount
    );
    isMonochrome = opt.isMonochrome;
    monoLuma = opt.monoLuma;
  }

  const jpgDataUrl = canvas.toDataURL('image/jpeg', preset.quality);
  const { bytes: jpgBytes } = dataUrlToUint8Array(jpgDataUrl);

  // On monochrome/text pages in Low/Good tiers, compare crisp 4-bit DeviceGray FlateDecode vs JPEG
  if (isMonochrome && monoLuma && preset.id !== 'less') {
    const packedBytes = encodePackedDeviceGray4Bit(monoLuma, canvas.width, canvas.height);
    const compressedLen = flateProbeDoc.context.flateStream(packedBytes).getContents().length;
    if (compressedLen < jpgBytes.byteLength) {
      return {
        kind: 'gray4',
        packedBytes,
        streamBytes: compressedLen,
        pixelWidth: canvas.width,
        pixelHeight: canvas.height,
        widthPt: unscaled.width,
        heightPt: unscaled.height,
      };
    }
  }

  return {
    kind: 'jpg',
    jpgBytes,
    streamBytes: jpgBytes.byteLength,
    widthPt: unscaled.width,
    heightPt: unscaled.height,
  };
}

async function appendPayloadPageToDoc(
  outDoc: PDFDocument,
  payload: EncodedPagePayload,
  imgIndex: number
) {
  const outPage = outDoc.addPage([payload.widthPt, payload.heightPt]);
  if (payload.kind === 'gray4') {
    const stream = outDoc.context.flateStream(payload.packedBytes, {
      Type: PDFName.of('XObject'),
      Subtype: PDFName.of('Image'),
      Width: PDFNumber.of(payload.pixelWidth),
      Height: PDFNumber.of(payload.pixelHeight),
      BitsPerComponent: PDFNumber.of(4),
      ColorSpace: PDFName.of('DeviceGray'),
    });
    const ref = outDoc.context.register(stream);
    const key = outPage.node.newXObject(`Im${imgIndex}`, ref);
    outPage.pushOperators(
      pushGraphicsState(),
      concatTransformationMatrix(payload.widthPt, 0, 0, payload.heightPt, 0, 0),
      drawObject(key),
      popGraphicsState()
    );
    return;
  }

  const embedded = await outDoc.embedJpg(payload.jpgBytes);
  outPage.drawImage(embedded, {
    x: 0,
    y: 0,
    width: payload.widthPt,
    height: payload.heightPt,
  });
}

async function buildStructuralOptimizedBytes(bytes: Uint8Array, stripMetadata: boolean) {
  const doc = await PDFDocument.load(bytes);
  stripUnusedPdfObjectsAndMetadata(doc, stripMetadata);
  return doc.save({ useObjectStreams: true });
}

export async function compressPdfClient(
  bytes: Uint8Array,
  level: CompressionLevel,
  grayscale = false
): Promise<Uint8Array> {
  const preset = COMPRESSION_PRESETS[level];
  const structuralBytes = await buildStructuralOptimizedBytes(bytes, preset.stripMetadata);

  const renderTierPdf = async (targetPreset: CompressionPreset): Promise<Uint8Array> => {
    const pdfDoc = await pdfjsLib.getDocument({ data: bytes.slice() }).promise;
    const outDoc = await PDFDocument.create();
    if (targetPreset.stripMetadata) {
      outDoc.setTitle('');
      outDoc.setAuthor('');
      outDoc.setProducer('');
      outDoc.setCreator('');
    }
    for (let p = 1; p <= pdfDoc.numPages; p++) {
      const page = await pdfDoc.getPage(p);
      const payload = await renderCompressedPagePayload(page, targetPreset, grayscale, outDoc);
      await appendPayloadPageToDoc(outDoc, payload, p - 1);
    }
    return outDoc.save({ useObjectStreams: targetPreset.useObjectStreams });
  };

  if (level === 'less') {
    const structuralHigh = await buildStructuralOptimizedBytes(bytes, false);
    const shouldCheckHighRaster = grayscale || structuralHigh.byteLength > bytes.byteLength * 0.85;
    if (!shouldCheckHighRaster) {
      return structuralHigh.byteLength < bytes.byteLength ? structuralHigh : bytes;
    }
    const rasterHigh = await renderTierPdf(preset);
    if (grayscale) {
      return rasterHigh.byteLength < bytes.byteLength ? rasterHigh : bytes;
    }
    const best =
      rasterHigh.byteLength < structuralHigh.byteLength * 0.9 ? rasterHigh : structuralHigh;
    return best.byteLength < bytes.byteLength ? best : bytes;
  }

  const rasterBytes = await renderTierPdf(preset);
  if (rasterBytes.byteLength < bytes.byteLength) {
    return rasterBytes;
  }
  return structuralBytes.byteLength < bytes.byteLength ? structuralBytes : bytes;
}
