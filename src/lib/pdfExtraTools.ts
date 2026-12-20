import * as pdfjsLib from 'pdfjs-dist';
import JSZip from 'jszip';
import { PDFDocument, PDFName, StandardFonts, degrees, rgb } from 'pdf-lib';

export type PaperSizePreset = 'fit' | 'a4' | 'letter' | 'legal' | 'a3' | 'a5';

const PAPER_DIMS: Record<Exclude<PaperSizePreset, 'fit'>, [number, number]> = {
  a4: [595.28, 841.89],
  letter: [612, 792],
  legal: [612, 1008],
  a3: [841.89, 1190.55],
  a5: [419.53, 595.28],
};

function sanitizeWinAnsi(text: string): string {
  return text.replace(/[^\x20-\x7E]/g, ' ');
}

function wrapTextLines(
  text: string,
  font: Awaited<ReturnType<PDFDocument['embedFont']>>,
  fontSize: number,
  maxWidth: number
): string[] {
  const out: string[] = [];
  for (const rawParagraph of text.split(/\r?\n/)) {
    const clean = sanitizeWinAnsi(rawParagraph).trimEnd();
    if (!clean) {
      out.push('');
      continue;
    }
    const words = clean.split(/\s+/);
    let line = '';
    for (const w of words) {
      const cand = line ? `${line} ${w}` : w;
      if (font.widthOfTextAtSize(cand, fontSize) <= maxWidth) {
        line = cand;
      } else {
        if (line) out.push(line);
        line = w;
      }
    }
    if (line) out.push(line);
  }
  return out;
}

async function renderPlainTextToPdfBytes(
  title: string,
  bodyText: string,
  pageSize: 'letter' | 'a4' = 'letter'
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  if (title) doc.setTitle(title);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const [pw, ph] = PAPER_DIMS[pageSize];
  const margin = 50;
  const maxWidth = pw - margin * 2;
  const fontSize = 11;
  const lineHeight = 16;

  const lines = wrapTextLines(bodyText, font, fontSize, maxWidth);
  let page = doc.addPage([pw, ph]);
  let y = ph - margin;

  if (title) {
    page.drawText(sanitizeWinAnsi(title), { x: margin, y, size: 16, font: bold, color: rgb(0.17, 0.19, 0.21) });
    y -= 28;
  }

  for (const ln of lines) {
    if (y < margin + lineHeight) {
      page = doc.addPage([pw, ph]);
      y = ph - margin;
    }
    if (ln) {
      page.drawText(ln, { x: margin, y, size: fontSize, font, color: rgb(0.17, 0.19, 0.21) });
    }
    y -= lineHeight;
  }
  return doc.save();
}

export async function htmlToPdfClient(
  htmlContent: string,
  pageSize: 'letter' | 'a4' = 'letter'
): Promise<Uint8Array> {
  const parsed = new DOMParser().parseFromString(htmlContent, 'text/html');
  const title = parsed.title?.trim() || '';
  const blocks = Array.from(parsed.body.querySelectorAll('h1,h2,h3,p,li,tr,pre'))
    .map((el) => el.textContent?.trim() || '')
    .filter(Boolean);
  const text = blocks.length > 0 ? blocks.join('\n\n') : parsed.body.textContent?.trim() || htmlContent;
  return renderPlainTextToPdfBytes(title, text, pageSize);
}

export async function wordToPdfClient(file: File): Promise<Uint8Array> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.txt') || lower.endsWith('.md')) {
    const txt = await file.text();
    return renderPlainTextToPdfBytes(file.name.replace(/\.[^.]+$/, ''), txt, 'letter');
  }
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const xmlFile = zip.file('word/document.xml');
  if (!xmlFile) {
    throw new Error('Could not find document contents in .docx archive.');
  }
  const xmlStr = await xmlFile.async('string');
  const doc = new DOMParser().parseFromString(xmlStr, 'application/xml');
  const paras = Array.from(doc.getElementsByTagName('w:p'))
    .map((p) =>
      Array.from(p.getElementsByTagName('w:t'))
        .map((t) => t.textContent || '')
        .join('')
    )
    .join('\n');
  return renderPlainTextToPdfBytes(file.name.replace(/\.docx?$/i, ''), paras || '(Empty document)', 'letter');
}

export async function imagesToPdf(
  files: File[],
  opts: {
    pageSize: PaperSizePreset;
    orientation: 'auto' | 'portrait' | 'landscape';
    marginPt: number;
  }
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  for (const file of files) {
    let imgBytes = new Uint8Array(await file.arrayBuffer());
    const lower = file.name.toLowerCase();
    let isPng = file.type.includes('png') || lower.endsWith('.png');
    const isJpg =
      file.type.includes('jpeg') ||
      file.type.includes('jpg') ||
      lower.endsWith('.jpg') ||
      lower.endsWith('.jpeg');

    if (!isPng && !isJpg) {
      // Convert WebP or other browser-decodable image formats to PNG via canvas
      const bitmap = await createImageBitmap(file);
      const c = document.createElement('canvas');
      c.width = bitmap.width;
      c.height = bitmap.height;
      c.getContext('2d')?.drawImage(bitmap, 0, 0);
      const blob = await new Promise<Blob>((resolve, reject) =>
        c.toBlob((b) => (b ? resolve(b) : reject(new Error('Image decode failed'))), 'image/png')
      );
      imgBytes = new Uint8Array(await blob.arrayBuffer());
      isPng = true;
    }

    const embedded = isPng ? await doc.embedPng(imgBytes) : await doc.embedJpg(imgBytes);
    let pw = embedded.width + opts.marginPt * 2;
    let ph = embedded.height + opts.marginPt * 2;

    if (opts.pageSize !== 'fit') {
      const [baseW, baseH] = PAPER_DIMS[opts.pageSize];
      const landscape =
        opts.orientation === 'landscape' ||
        (opts.orientation === 'auto' && embedded.width > embedded.height);
      pw = landscape ? Math.max(baseW, baseH) : Math.min(baseW, baseH);
      ph = landscape ? Math.min(baseW, baseH) : Math.max(baseW, baseH);
    }

    const page = doc.addPage([pw, ph]);
    const availW = Math.max(20, pw - opts.marginPt * 2);
    const availH = Math.max(20, ph - opts.marginPt * 2);
    const scale = Math.min(availW / embedded.width, availH / embedded.height);
    const drawW = embedded.width * scale;
    const drawH = embedded.height * scale;
    page.drawImage(embedded, {
      x: (pw - drawW) / 2,
      y: (ph - drawH) / 2,
      width: drawW,
      height: drawH,
    });
  }
  return doc.save();
}

export type StampPosition =
  | 'bottom-right'
  | 'bottom-center'
  | 'bottom-left'
  | 'top-right'
  | 'top-center'
  | 'top-left';

function computeStampCoords(
  position: StampPosition,
  pageW: number,
  pageH: number,
  textW: number,
  fontSize: number,
  margin: number
): { x: number; y: number } {
  const y = position.startsWith('top') ? pageH - margin - fontSize : margin;
  let x = margin;
  if (position.endsWith('center')) x = Math.max(margin, (pageW - textW) / 2);
  else if (position.endsWith('right')) x = Math.max(margin, pageW - margin - textW);
  return { x, y };
}

export async function batesNumberingPdf(
  bytes: Uint8Array,
  opts: {
    prefix: string;
    suffix: string;
    startNumber: number;
    digits: number;
    position: StampPosition;
    fontSize: number;
  }
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes);
  const font = await doc.embedFont(StandardFonts.HelveticaBold);
  const pages = doc.getPages();
  pages.forEach((page, idx) => {
    const numStr = String(opts.startNumber + idx).padStart(Math.max(1, opts.digits), '0');
    const label = sanitizeWinAnsi(`${opts.prefix}${numStr}${opts.suffix}`);
    const { width, height } = page.getSize();
    const tw = font.widthOfTextAtSize(label, opts.fontSize);
    const { x, y } = computeStampCoords(opts.position, width, height, tw, opts.fontSize, 28);
    page.drawText(label, { x, y, size: opts.fontSize, font, color: rgb(0.18, 0.2, 0.24) });
  });
  return doc.save();
}

export async function pageNumbersPdf(
  bytes: Uint8Array,
  opts: {
    position: StampPosition;
    format: 'number' | 'page-n' | 'n-of-total' | 'page-n-of-total';
    startPage: number;
    startNumber: number;
    fontSize: number;
  }
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const pages = doc.getPages();
  const total = pages.length;

  pages.forEach((page, idx) => {
    const pageNum = idx + 1;
    if (pageNum < opts.startPage) return;
    const displayNum = opts.startNumber + (pageNum - opts.startPage);
    let label = String(displayNum);
    if (opts.format === 'page-n') label = `Page ${displayNum}`;
    else if (opts.format === 'n-of-total') label = `${displayNum} / ${total}`;
    else if (opts.format === 'page-n-of-total') label = `Page ${displayNum} of ${total}`;

    const { width, height } = page.getSize();
    const tw = font.widthOfTextAtSize(label, opts.fontSize);
    const { x, y } = computeStampCoords(opts.position, width, height, tw, opts.fontSize, 26);
    page.drawText(label, { x, y, size: opts.fontSize, font, color: rgb(0.22, 0.24, 0.28) });
  });
  return doc.save();
}

export async function headerFooterPdf(
  bytes: Uint8Array,
  opts: {
    headerText: string;
    footerText: string;
    align: 'left' | 'center' | 'right';
    fontSize: number;
    margin: number;
  }
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const pages = doc.getPages();
  const total = pages.length;

  pages.forEach((page, idx) => {
    const { width, height } = page.getSize();
    const expand = (raw: string) =>
      sanitizeWinAnsi(
        raw.replace(/\{page\}/gi, String(idx + 1)).replace(/\{total\}/gi, String(total))
      );

    if (opts.headerText.trim()) {
      const hStr = expand(opts.headerText.trim());
      const tw = font.widthOfTextAtSize(hStr, opts.fontSize);
      const pos: StampPosition =
        opts.align === 'center' ? 'top-center' : opts.align === 'right' ? 'top-right' : 'top-left';
      const { x, y } = computeStampCoords(pos, width, height, tw, opts.fontSize, opts.margin);
      page.drawText(hStr, { x, y, size: opts.fontSize, font, color: rgb(0.25, 0.27, 0.3) });
    }

    if (opts.footerText.trim()) {
      const fStr = expand(opts.footerText.trim());
      const tw = font.widthOfTextAtSize(fStr, opts.fontSize);
      const pos: StampPosition =
        opts.align === 'center'
          ? 'bottom-center'
          : opts.align === 'right'
          ? 'bottom-right'
          : 'bottom-left';
      const { x, y } = computeStampCoords(pos, width, height, tw, opts.fontSize, opts.margin);
      page.drawText(fStr, { x, y, size: opts.fontSize, font, color: rgb(0.25, 0.27, 0.3) });
    }
  });
  return doc.save();
}

export interface PdfMetadataValues {
  title: string;
  author: string;
  subject: string;
  keywords: string;
  creator: string;
  producer: string;
}

export async function getPdfMetadata(bytes: Uint8Array): Promise<PdfMetadataValues> {
  const doc = await PDFDocument.load(bytes);
  return {
    title: doc.getTitle() || '',
    author: doc.getAuthor() || '',
    subject: doc.getSubject() || '',
    keywords: doc.getKeywords() || '',
    creator: doc.getCreator() || '',
    producer: doc.getProducer() || '',
  };
}

export async function updatePdfMetadata(
  bytes: Uint8Array,
  meta: PdfMetadataValues
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes);
  doc.setTitle(meta.title);
  doc.setAuthor(meta.author);
  doc.setSubject(meta.subject);
  doc.setKeywords(meta.keywords ? meta.keywords.split(',').map((k) => k.trim()).filter(Boolean) : []);
  doc.setCreator(meta.creator);
  doc.setProducer(meta.producer);
  return doc.save();
}

export async function nUpPdf(
  bytes: Uint8Array,
  opts: { perSheet: 2 | 4 | 6 | 9; drawBorders: boolean }
): Promise<Uint8Array> {
  const src = await PDFDocument.load(bytes);
  const out = await PDFDocument.create();
  const total = src.getPageCount();
  const embeddedPages = await out.embedPages(src.getPages());

  const gridMap: Record<2 | 4 | 6 | 9, { cols: number; rows: number; w: number; h: number }> = {
    2: { cols: 2, rows: 1, w: 792, h: 612 },
    4: { cols: 2, rows: 2, w: 612, h: 792 },
    6: { cols: 3, rows: 2, w: 792, h: 612 },
    9: { cols: 3, rows: 3, w: 612, h: 792 },
  };
  const { cols, rows, w: sheetW, h: sheetH } = gridMap[opts.perSheet];
  const pad = 16;
  const cellW = (sheetW - pad * (cols + 1)) / cols;
  const cellH = (sheetH - pad * (rows + 1)) / rows;

  for (let start = 0; start < total; start += opts.perSheet) {
    const sheet = out.addPage([sheetW, sheetH]);
    for (let slot = 0; slot < opts.perSheet && start + slot < total; slot++) {
      const emb = embeddedPages[start + slot];
      const col = slot % cols;
      const row = Math.floor(slot / cols);
      const cellX = pad + col * (cellW + pad);
      const cellY = sheetH - pad - (row + 1) * cellH - row * pad;

      const scale = Math.min(cellW / emb.width, cellH / emb.height);
      const drawW = emb.width * scale;
      const drawH = emb.height * scale;
      const drawX = cellX + (cellW - drawW) / 2;
      const drawY = cellY + (cellH - drawH) / 2;

      sheet.drawPage(emb, { x: drawX, y: drawY, width: drawW, height: drawH });
      if (opts.drawBorders) {
        sheet.drawRectangle({
          x: cellX,
          y: cellY,
          width: cellW,
          height: cellH,
          borderColor: rgb(0.75, 0.78, 0.82),
          borderWidth: 0.75,
        });
      }
    }
  }
  return out.save();
}

export async function resizePdf(
  bytes: Uint8Array,
  preset: Exclude<PaperSizePreset, 'fit'>
): Promise<Uint8Array> {
  const src = await PDFDocument.load(bytes);
  const out = await PDFDocument.create();
  const [targetW, targetH] = PAPER_DIMS[preset];
  const embeddedPages = await out.embedPages(src.getPages());

  for (const emb of embeddedPages) {
    const landscape = emb.width > emb.height;
    const pw = landscape ? Math.max(targetW, targetH) : Math.min(targetW, targetH);
    const ph = landscape ? Math.min(targetW, targetH) : Math.max(targetW, targetH);
    const page = out.addPage([pw, ph]);
    const scale = Math.min(pw / emb.width, ph / emb.height);
    const drawW = emb.width * scale;
    const drawH = emb.height * scale;
    page.drawPage(emb, {
      x: (pw - drawW) / 2,
      y: (ph - drawH) / 2,
      width: drawW,
      height: drawH,
    });
  }
  return out.save();
}

export async function rotatePdf(
  bytes: Uint8Array,
  angleDelta: 90 | 180 | 270,
  targetPages?: number[]
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes);
  const set = targetPages && targetPages.length > 0 ? new Set(targetPages) : null;
  doc.getPages().forEach((page, idx) => {
    if (set && !set.has(idx + 1)) return;
    const current = page.getRotation().angle;
    page.setRotation(degrees((current + angleDelta) % 360));
  });
  return doc.save();
}

export async function removeAnnotationsPdf(bytes: Uint8Array): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes);
  for (const page of doc.getPages()) {
    page.node.delete(PDFName.of('Annots'));
  }
  return doc.save();
}

export async function grayscalePdf(bytes: Uint8Array, dpi = 150): Promise<Uint8Array> {
  const pdfDoc = await pdfjsLib.getDocument({ data: bytes.slice() }).promise;
  const outDoc = await PDFDocument.create();
  const scale = dpi / 72;

  for (let p = 1; p <= pdfDoc.numPages; p++) {
    const page = await pdfDoc.getPage(p);
    const unscaled = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.floor(viewport.width));
    canvas.height = Math.max(1, Math.floor(viewport.height));
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport }).promise;
      const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const d = imgData.data;
      for (let i = 0; i < d.length; i += 4) {
        const lum = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
        d[i] = lum;
        d[i + 1] = lum;
        d[i + 2] = lum;
      }
      ctx.putImageData(imgData, 0, 0);
    }
    const jpgUrl = canvas.toDataURL('image/jpeg', 0.88);
    const rawBin = atob(jpgUrl.split(',')[1] || '');
    const jpgBytes = new Uint8Array(rawBin.length);
    for (let i = 0; i < rawBin.length; i++) jpgBytes[i] = rawBin.charCodeAt(i);
    const emb = await outDoc.embedJpg(jpgBytes);
    const outPage = outDoc.addPage([unscaled.width, unscaled.height]);
    outPage.drawImage(emb, { x: 0, y: 0, width: unscaled.width, height: unscaled.height });
  }
  return outDoc.save({ useObjectStreams: true });
}

export async function repairPdfClient(bytes: Uint8Array): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  return doc.save({ useObjectStreams: true });
}

export async function extractImagesClientFallback(
  bytes: Uint8Array,
  baseName: string
): Promise<{ blob: Blob; count: number }> {
  const pdfDoc = await pdfjsLib.getDocument({ data: bytes.slice() }).promise;
  const zip = new JSZip();
  let count = 0;
  for (let p = 1; p <= pdfDoc.numPages; p++) {
    const page = await pdfDoc.getPage(p);
    const viewport = page.getViewport({ scale: 2.0 });
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.floor(viewport.width));
    canvas.height = Math.max(1, Math.floor(viewport.height));
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport }).promise;
    }
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Failed to encode image'))), 'image/png')
    );
    count++;
    zip.file(`${baseName}-page-${String(p).padStart(2, '0')}.png`, blob);
  }
  return { blob: await zip.generateAsync({ type: 'blob' }), count };
}
