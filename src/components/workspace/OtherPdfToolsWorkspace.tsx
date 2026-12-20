import { useEffect, useState } from 'react';
import { Copy, Download, Play, Plus, ShieldAlert, Trash2 } from 'lucide-react';
import type { ToolId } from '../../data/tools';
import { formatBytes, toPdfBlob, triggerBlobDownload, type LoadedPdf } from '../../lib/pdfCore';
import { pdfToText } from '../../lib/pdfClientTools';
import { createBookmarksApi, extractImagesApi, repairPdfApi } from '../../lib/pdfApiClient';
import {
  batesNumberingPdf,
  extractImagesClientFallback,
  getPdfMetadata,
  grayscalePdf,
  headerFooterPdf,
  nUpPdf,
  pageNumbersPdf,
  removeAnnotationsPdf,
  repairPdfClient,
  resizePdf,
  rotatePdf,
  updatePdfMetadata,
  type PaperSizePreset,
  type PdfMetadataValues,
  type StampPosition,
} from '../../lib/pdfExtraTools';

interface OtherPdfToolsWorkspaceProps {
  toolId: ToolId;
  doc: LoadedPdf;
}

export function OtherPdfToolsWorkspace({ toolId, doc }: OtherPdfToolsWorkspaceProps) {
  const baseName = doc.name.replace(/\.pdf$/i, '');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ blob: Blob; filename: string; detail: string } | null>(null);

  // Bates Numbering
  const [batesPrefix, setBatesPrefix] = useState('DOC-');
  const [batesSuffix, setBatesSuffix] = useState('');
  const [batesStart, setBatesStart] = useState(1);
  const [batesDigits, setBatesDigits] = useState(6);
  const [batesPos, setBatesPos] = useState<StampPosition>('bottom-right');

  // Bookmarks
  const [bookmarks, setBookmarks] = useState<{ level: number; title: string; page: number }[]>(() =>
    doc.outline.length > 0
      ? doc.outline.map((o) => ({ level: o.level, title: o.title, page: o.pageNumber }))
      : [{ level: 1, title: 'Chapter 1', page: 1 }]
  );

  // Metadata
  const [meta, setMeta] = useState<PdfMetadataValues>({
    title: baseName,
    author: '',
    subject: '',
    keywords: '',
    creator: 'ahmed.pdf Local PDF Suite',
    producer: '',
  });
  useEffect(() => {
    if (toolId === 'edit-metadata') {
      getPdfMetadata(doc.bytes)
        .then((loaded) => setMeta(loaded))
        .catch(() => undefined);
    }
  }, [toolId, doc.bytes]);

  // Extract Text
  const [includeHeaders, setIncludeHeaders] = useState(true);
  const [extractedText, setExtractedText] = useState('');
  const [copied, setCopied] = useState(false);

  // Grayscale
  const [grayDpi, setGrayDpi] = useState(150);

  // Header & Footer
  const [headerText, setHeaderText] = useState(baseName);
  const [footerText, setFooterText] = useState('Page {page} of {total}');
  const [hfAlign, setHfAlign] = useState<'left' | 'center' | 'right'>('center');

  // N-up
  const [nUpCount, setNUpCount] = useState<2 | 4 | 6 | 9>(2);
  const [nUpBorders, setNUpBorders] = useState(true);

  // Page Numbers
  const [pnPos, setPnPos] = useState<StampPosition>('bottom-center');
  const [pnFormat, setPnFormat] = useState<'number' | 'page-n' | 'n-of-total' | 'page-n-of-total'>(
    'page-n-of-total'
  );
  const [pnStartPage, setPnStartPage] = useState(1);
  const [pnStartNum, setPnStartNum] = useState(1);

  // Rename
  const [newFilename, setNewFilename] = useState(`${baseName}-renamed`);
  const [syncTitleMeta, setSyncTitleMeta] = useState(true);

  // Resize
  const [targetPaper, setTargetPaper] = useState<Exclude<PaperSizePreset, 'fit'>>('a4');

  // Rotate
  const [rotateAngle, setRotateAngle] = useState<90 | 180 | 270>(90);

  const handleRun = async () => {
    setBusy(true);
    setError(null);
    setResult(null);

    try {
      if (toolId === 'bates-numbering') {
        const out = await batesNumberingPdf(doc.bytes, {
          prefix: batesPrefix,
          suffix: batesSuffix,
          startNumber: batesStart,
          digits: batesDigits,
          position: batesPos,
          fontSize: 10,
        });
        const blob = toPdfBlob(out);
        const filename = `${baseName}-bates.pdf`;
        setResult({ blob, filename, detail: `Stamped ${doc.pageCount} page(s) (${formatBytes(blob.size)})` });
        triggerBlobDownload(blob, filename);
      } else if (toolId === 'create-bookmarks') {
        const blob = await createBookmarksApi(doc.file, bookmarks);
        const filename = `${baseName}-bookmarked.pdf`;
        setResult({ blob, filename, detail: `Added ${bookmarks.length} bookmark(s) (${formatBytes(blob.size)})` });
        triggerBlobDownload(blob, filename);
      } else if (toolId === 'edit-metadata') {
        const out = await updatePdfMetadata(doc.bytes, meta);
        const blob = toPdfBlob(out);
        const filename = `${baseName}-metadata.pdf`;
        setResult({ blob, filename, detail: `Updated PDF metadata (${formatBytes(blob.size)})` });
        triggerBlobDownload(blob, filename);
      } else if (toolId === 'extract-images') {
        let outRes: { blob: Blob; count: number };
        try {
          outRes = await extractImagesApi(doc.file);
          if (outRes.count === 0) {
            outRes = await extractImagesClientFallback(doc.bytes, baseName);
          }
        } catch {
          outRes = await extractImagesClientFallback(doc.bytes, baseName);
        }
        const filename = `${baseName}-images.zip`;
        setResult({
          blob: outRes.blob,
          filename,
          detail: `Packaged ${outRes.count} image(s) into ZIP (${formatBytes(outRes.blob.size)})`,
        });
        triggerBlobDownload(outRes.blob, filename);
      } else if (toolId === 'extract-text') {
        const txt = await pdfToText(doc.bytes, includeHeaders);
        setExtractedText(txt);
        const blob = new Blob([txt], { type: 'text/plain;charset=utf-8' });
        const filename = `${baseName}.txt`;
        setResult({ blob, filename, detail: `Extracted ${txt.length} characters (${formatBytes(blob.size)})` });
        triggerBlobDownload(blob, filename);
      } else if (toolId === 'grayscale') {
        const out = await grayscalePdf(doc.bytes, grayDpi);
        const blob = toPdfBlob(out);
        const filename = `${baseName}-grayscale.pdf`;
        setResult({ blob, filename, detail: `Converted ${doc.pageCount} page(s) to grayscale (${formatBytes(blob.size)})` });
        triggerBlobDownload(blob, filename);
      } else if (toolId === 'header-footer') {
        const out = await headerFooterPdf(doc.bytes, {
          headerText,
          footerText,
          align: hfAlign,
          fontSize: 10,
          margin: 24,
        });
        const blob = toPdfBlob(out);
        const filename = `${baseName}-header-footer.pdf`;
        setResult({ blob, filename, detail: `Applied to ${doc.pageCount} page(s) (${formatBytes(blob.size)})` });
        triggerBlobDownload(blob, filename);
      } else if (toolId === 'n-up') {
        const out = await nUpPdf(doc.bytes, { perSheet: nUpCount, drawBorders: nUpBorders });
        const blob = toPdfBlob(out);
        const filename = `${baseName}-${nUpCount}up.pdf`;
        setResult({ blob, filename, detail: `Arranged ${nUpCount} pages per sheet (${formatBytes(blob.size)})` });
        triggerBlobDownload(blob, filename);
      } else if (toolId === 'page-numbers') {
        const out = await pageNumbersPdf(doc.bytes, {
          position: pnPos,
          format: pnFormat,
          startPage: pnStartPage,
          startNumber: pnStartNum,
          fontSize: 10,
        });
        const blob = toPdfBlob(out);
        const filename = `${baseName}-numbered.pdf`;
        setResult({ blob, filename, detail: `Numbered pages cleanly (${formatBytes(blob.size)})` });
        triggerBlobDownload(blob, filename);
      } else if (toolId === 'rename') {
        const cleanName = (newFilename.trim() || baseName).replace(/\.pdf$/i, '') + '.pdf';
        const out = syncTitleMeta
          ? await updatePdfMetadata(doc.bytes, {
              ...(await getPdfMetadata(doc.bytes)),
              title: cleanName.replace(/\.pdf$/i, ''),
            })
          : doc.bytes;
        const blob = toPdfBlob(out);
        setResult({ blob, filename: cleanName, detail: `Renamed PDF ready (${formatBytes(blob.size)})` });
        triggerBlobDownload(blob, cleanName);
      } else if (toolId === 'repair') {
        let blob: Blob;
        try {
          blob = await repairPdfApi(doc.file);
        } catch {
          blob = toPdfBlob(await repairPdfClient(doc.bytes));
        }
        const filename = `${baseName}-repaired.pdf`;
        setResult({ blob, filename, detail: `Rebuilt PDF xref & streams (${formatBytes(blob.size)})` });
        triggerBlobDownload(blob, filename);
      } else if (toolId === 'resize') {
        const out = await resizePdf(doc.bytes, targetPaper);
        const blob = toPdfBlob(out);
        const filename = `${baseName}-${targetPaper}.pdf`;
        setResult({ blob, filename, detail: `Resized to ${targetPaper.toUpperCase()} (${formatBytes(blob.size)})` });
        triggerBlobDownload(blob, filename);
      } else if (toolId === 'rotate') {
        const out = await rotatePdf(doc.bytes, rotateAngle);
        const blob = toPdfBlob(out);
        const filename = `${baseName}-rotated.pdf`;
        setResult({ blob, filename, detail: `Rotated ${doc.pageCount} page(s) by ${rotateAngle}° (${formatBytes(blob.size)})` });
        triggerBlobDownload(blob, filename);
      } else if (toolId === 'remove-annotations') {
        const out = await removeAnnotationsPdf(doc.bytes);
        const blob = toPdfBlob(out);
        const filename = `${baseName}-clean.pdf`;
        setResult({ blob, filename, detail: `Removed annotations from ${doc.pageCount} page(s) (${formatBytes(blob.size)})` });
        triggerBlobDownload(blob, filename);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Processing failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-[12px] border border-[#e6e0d6] p-4 shadow-xs flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-[15px] font-bold text-[#2c2f34]">{doc.name}</h3>
          <p className="text-[12.5px] text-[#5c626b] tabular-nums">
            {doc.pageCount} page(s) · {formatBytes(doc.byteSize)}
          </p>
        </div>
      </div>

      <div className="bg-white rounded-[12px] border border-[#e6e0d6] p-5 shadow-xs space-y-4">
        {toolId === 'bates-numbering' && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-[13.5px]">
            <label className="space-y-1">
              <span className="font-bold block">Prefix</span>
              <input value={batesPrefix} onChange={(e) => setBatesPrefix(e.target.value)} className="w-full px-3 py-1.5 rounded border border-[#cfc8bc]" />
            </label>
            <label className="space-y-1">
              <span className="font-bold block">Start Number</span>
              <input type="number" min={1} value={batesStart} onChange={(e) => setBatesStart(Number(e.target.value))} className="w-full px-3 py-1.5 rounded border border-[#cfc8bc]" />
            </label>
            <label className="space-y-1">
              <span className="font-bold block">Digits</span>
              <input type="number" min={1} max={10} value={batesDigits} onChange={(e) => setBatesDigits(Number(e.target.value))} className="w-full px-3 py-1.5 rounded border border-[#cfc8bc]" />
            </label>
            <label className="space-y-1">
              <span className="font-bold block">Suffix</span>
              <input value={batesSuffix} onChange={(e) => setBatesSuffix(e.target.value)} className="w-full px-3 py-1.5 rounded border border-[#cfc8bc]" />
            </label>
            <label className="space-y-1">
              <span className="font-bold block">Position</span>
              <select value={batesPos} onChange={(e) => setBatesPos(e.target.value as StampPosition)} className="w-full px-3 py-1.5 rounded border border-[#cfc8bc] bg-white">
                <option value="bottom-right">Bottom Right</option>
                <option value="bottom-center">Bottom Center</option>
                <option value="bottom-left">Bottom Left</option>
                <option value="top-right">Top Right</option>
                <option value="top-left">Top Left</option>
              </select>
            </label>
          </div>
        )}

        {toolId === 'create-bookmarks' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-[16px] font-bold text-[#2c2f34]">PDF Table of Contents Bookmarks</h3>
              <button
                type="button"
                onClick={() => setBookmarks((prev) => [...prev, { level: 1, title: `Section ${prev.length + 1}`, page: Math.min(doc.pageCount, prev.length + 1) }])}
                className="inline-flex items-center gap-1 px-3 py-1 rounded bg-[#eaf7f0] text-[#1f7a4d] text-[13px] font-bold"
              >
                <Plus className="size-3.5" /> Add bookmark
              </button>
            </div>
            <div className="space-y-2">
              {bookmarks.map((bm, i) => (
                <div key={i} className="flex flex-wrap items-center gap-2 text-[13.5px]">
                  <input
                    value={bm.title}
                    onChange={(e) => setBookmarks((prev) => prev.map((it, idx) => idx === i ? { ...it, title: e.target.value } : it))}
                    placeholder="Bookmark title"
                    className="flex-1 min-w-44 px-3 py-1.5 rounded border border-[#cfc8bc]"
                  />
                  <label className="flex items-center gap-1.5">
                    <span>Page:</span>
                    <input
                      type="number"
                      min={1}
                      max={doc.pageCount}
                      value={bm.page}
                      onChange={(e) => setBookmarks((prev) => prev.map((it, idx) => idx === i ? { ...it, page: Number(e.target.value) } : it))}
                      className="w-16 px-2 py-1.5 rounded border border-[#cfc8bc]"
                    />
                  </label>
                  <button
                    type="button"
                    aria-label="Remove bookmark"
                    onClick={() => setBookmarks((prev) => prev.filter((_, idx) => idx !== i))}
                    className="p-1.5 text-[#c62f2f] hover:bg-red-50 rounded"
                  >
                    <Trash2 className="size-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {toolId === 'edit-metadata' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-[13.5px]">
            {(
              [
                ['title', 'Title'],
                ['author', 'Author'],
                ['subject', 'Subject'],
                ['keywords', 'Keywords (comma separated)'],
                ['creator', 'Creator App'],
                ['producer', 'Producer'],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="space-y-1">
                <span className="font-bold block">{label}</span>
                <input
                  value={meta[key]}
                  onChange={(e) => setMeta((prev) => ({ ...prev, [key]: e.target.value }))}
                  className="w-full px-3 py-1.5 rounded border border-[#cfc8bc]"
                />
              </label>
            ))}
          </div>
        )}

        {toolId === 'extract-images' && (
          <p className="text-[14px] text-[#5c626b]">
            Extracts all embedded raster images from <strong>{doc.name}</strong> into a downloadable ZIP archive.
          </p>
        )}

        {toolId === 'extract-text' && (
          <label className="flex items-center gap-2 text-[13.5px] cursor-pointer">
            <input type="checkbox" checked={includeHeaders} onChange={(e) => setIncludeHeaders(e.target.checked)} />
            <span>Include page separator headers (=== Page N ===)</span>
          </label>
        )}

        {toolId === 'grayscale' && (
          <label className="flex items-center gap-3 text-[13.5px]">
            <span className="font-bold">Render DPI:</span>
            <select value={grayDpi} onChange={(e) => setGrayDpi(Number(e.target.value))} className="px-2.5 py-1.5 rounded border border-[#cfc8bc] bg-white">
              <option value={100}>100 DPI (Smaller)</option>
              <option value={150}>150 DPI (Balanced)</option>
              <option value={220}>220 DPI (Sharp)</option>
            </select>
          </label>
        )}

        {toolId === 'header-footer' && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-[13.5px]">
            <label className="space-y-1">
              <span className="font-bold block">Header Text</span>
              <input value={headerText} onChange={(e) => setHeaderText(e.target.value)} className="w-full px-3 py-1.5 rounded border border-[#cfc8bc]" />
            </label>
            <label className="space-y-1">
              <span className="font-bold block">Footer Text ({'{page}'}, {'{total}'})</span>
              <input value={footerText} onChange={(e) => setFooterText(e.target.value)} className="w-full px-3 py-1.5 rounded border border-[#cfc8bc]" />
            </label>
            <label className="space-y-1">
              <span className="font-bold block">Alignment</span>
              <select value={hfAlign} onChange={(e) => setHfAlign(e.target.value as 'left' | 'center' | 'right')} className="w-full px-3 py-1.5 rounded border border-[#cfc8bc] bg-white">
                <option value="left">Left</option>
                <option value="center">Center</option>
                <option value="right">Right</option>
              </select>
            </label>
          </div>
        )}

        {toolId === 'n-up' && (
          <div className="flex flex-wrap items-center gap-5 text-[13.5px]">
            <label className="flex items-center gap-2">
              <span className="font-bold">Pages per sheet:</span>
              <select value={nUpCount} onChange={(e) => setNUpCount(Number(e.target.value) as 2 | 4 | 6 | 9)} className="px-2.5 py-1.5 rounded border border-[#cfc8bc] bg-white">
                <option value={2}>2-up</option>
                <option value={4}>4-up</option>
                <option value={6}>6-up</option>
                <option value={9}>9-up</option>
              </select>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={nUpBorders} onChange={(e) => setNUpBorders(e.target.checked)} />
              <span>Draw page borders</span>
            </label>
          </div>
        )}

        {toolId === 'page-numbers' && (
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 text-[13.5px]">
            <label className="space-y-1">
              <span className="font-bold block">Position</span>
              <select value={pnPos} onChange={(e) => setPnPos(e.target.value as StampPosition)} className="w-full px-3 py-1.5 rounded border border-[#cfc8bc] bg-white">
                <option value="bottom-center">Bottom Center</option>
                <option value="bottom-right">Bottom Right</option>
                <option value="bottom-left">Bottom Left</option>
                <option value="top-center">Top Center</option>
                <option value="top-right">Top Right</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="font-bold block">Format</span>
              <select value={pnFormat} onChange={(e) => setPnFormat(e.target.value as typeof pnFormat)} className="w-full px-3 py-1.5 rounded border border-[#cfc8bc] bg-white">
                <option value="page-n-of-total">Page 1 of N</option>
                <option value="n-of-total">1 / N</option>
                <option value="page-n">Page 1</option>
                <option value="number">1, 2, 3...</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="font-bold block">Start on page</span>
              <input type="number" min={1} max={doc.pageCount} value={pnStartPage} onChange={(e) => setPnStartPage(Number(e.target.value))} className="w-full px-3 py-1.5 rounded border border-[#cfc8bc]" />
            </label>
            <label className="space-y-1">
              <span className="font-bold block">First number</span>
              <input type="number" min={1} value={pnStartNum} onChange={(e) => setPnStartNum(Number(e.target.value))} className="w-full px-3 py-1.5 rounded border border-[#cfc8bc]" />
            </label>
          </div>
        )}

        {toolId === 'rename' && (
          <div className="space-y-3 text-[13.5px]">
            <label className="block space-y-1 max-w-md">
              <span className="font-bold block">New PDF Filename</span>
              <input value={newFilename} onChange={(e) => setNewFilename(e.target.value)} className="w-full px-3 py-2 rounded border border-[#cfc8bc]" />
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={syncTitleMeta} onChange={(e) => setSyncTitleMeta(e.target.checked)} />
              <span>Also update embedded PDF Title metadata</span>
            </label>
          </div>
        )}

        {toolId === 'repair' && (
          <p className="text-[14px] text-[#5c626b]">
            Rebuilds PDF cross-reference tables, removes corrupted orphaned objects, and writes a clean repaired PDF.
          </p>
        )}

        {toolId === 'resize' && (
          <label className="flex items-center gap-3 text-[13.5px]">
            <span className="font-bold">Target Paper Size:</span>
            <select value={targetPaper} onChange={(e) => setTargetPaper(e.target.value as Exclude<PaperSizePreset, 'fit'>)} className="px-3 py-1.5 rounded border border-[#cfc8bc] bg-white">
              <option value="a4">A4 (210 × 297 mm)</option>
              <option value="letter">US Letter (8.5 × 11 in)</option>
              <option value="legal">US Legal (8.5 × 14 in)</option>
              <option value="a3">A3 (297 × 420 mm)</option>
              <option value="a5">A5 (148 × 210 mm)</option>
            </select>
          </label>
        )}

        {toolId === 'rotate' && (
          <div className="flex flex-wrap gap-3 text-[13.5px]">
            {([90, 180, 270] as const).map((deg) => (
              <label key={deg} className={`px-4 py-2 rounded-[8px] border cursor-pointer flex items-center gap-2 ${rotateAngle === deg ? 'border-[#2e9e66] bg-[#eaf7f0] font-bold' : 'border-[#e6e0d6] bg-[#f8f5ef]'}`}>
                <input type="radio" name="rotateAngle" checked={rotateAngle === deg} onChange={() => setRotateAngle(deg)} className="accent-[#2e9e66]" />
                <span>{deg === 90 ? '90° Clockwise' : deg === 180 ? '180° Flip' : '90° Counter-Clockwise'}</span>
              </label>
            ))}
          </div>
        )}

        {toolId === 'remove-annotations' && (
          <p className="text-[14px] text-[#5c626b]">
            Strips all comments, sticky notes, highlights, links, and annotation widgets from every page.
          </p>
        )}
      </div>

      {extractedText && (
        <div className="bg-white rounded-[12px] border border-[#e6e0d6] p-4 shadow-xs space-y-2">
          <div className="flex items-center justify-between">
            <h4 className="text-[14px] font-bold text-[#2c2f34]">Extracted Text Preview</h4>
            <button
              type="button"
              onClick={async () => {
                await navigator.clipboard.writeText(extractedText);
                setCopied(true);
                setTimeout(() => setCopied(false), 1800);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded border border-[#cfc8bc] text-[12.5px] font-bold hover:bg-[#f8f5ef]"
            >
              <Copy className="size-3.5" />
              {copied ? 'Copied!' : 'Copy text'}
            </button>
          </div>
          <textarea readOnly value={extractedText} rows={8} className="w-full p-3 rounded-lg bg-[#f8f5ef] border border-[#e6e0d6] font-mono text-[12.5px]" />
        </div>
      )}

      {error && (
        <div className="p-3.5 rounded-[8px] bg-red-50 border border-red-200 text-[#c62f2f] text-[13.5px] flex items-center gap-2">
          <ShieldAlert className="size-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {result && (
        <div className="p-4 rounded-[10px] bg-[#eaf7f0] border border-[#b7e4cb] flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[14.5px] font-bold text-[#1f7a4d]">Ready! {result.filename}</p>
            <p className="text-[13px] text-[#2c2f34]">{result.detail}</p>
          </div>
          <button
            type="button"
            onClick={() => triggerBlobDownload(result.blob, result.filename)}
            className="sejda-cta px-4 py-2 rounded-[6px] text-[13.5px] font-bold inline-flex items-center gap-1.5"
          >
            <Download className="size-4" /> Download
          </button>
        </div>
      )}

      <div className="flex justify-center pt-1">
        <button
          type="button"
          disabled={busy}
          onClick={handleRun}
          className="sejda-cta px-8 py-3 rounded-[6px] text-[16px] font-bold inline-flex items-center gap-2 disabled:opacity-60"
        >
          <Play className="size-4" />
          {busy ? 'Processing locally...' : 'Process & Download'}
        </button>
      </div>
    </div>
  );
}
