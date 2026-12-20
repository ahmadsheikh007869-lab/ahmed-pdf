import { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  CopyPlus,
  Download,
  Plus,
  RotateCw,
  Scissors,
  Trash2,
} from 'lucide-react';
import type { ToolId } from '../../data/tools';
import { formatBytes, toPdfBlob, triggerBlobDownload, type LoadedPdf } from '../../lib/pdfCore';
import {
  alternateMixPdfs,
  bundleFilesAsZip,
  deletePages,
  extractPages,
  mergePdfs,
  organizePdf,
  parsePageRanges,
  splitByBookmarks,
  splitByPages,
  splitBySize,
  splitByText,
  splitInHalf,
} from '../../lib/pdfClientTools';

interface PageGridWorkspaceProps {
  toolId: ToolId;
  docs: LoadedPdf[];
  onAddMoreFiles: (files: FileList) => void;
  onRemoveDoc: (id: string) => void;
  onReorderDocs: (fromIdx: number, toIdx: number) => void;
}

interface OrganizePageItem {
  key: string;
  sourcePage: number;
  rotationDelta: number;
  thumbnailUrl: string;
}

export function PageGridWorkspace({
  toolId,
  docs,
  onAddMoreFiles,
  onRemoveDoc,
  onReorderDocs,
}: PageGridWorkspaceProps) {
  const primary = docs[0];
  const baseName = primary.name.replace(/\.pdf$/i, '');

  // Shared state
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resultInfo, setResultInfo] = useState<{
    blob: Blob;
    filename: string;
    summary: string;
  } | null>(null);

  // Merge ranges per doc
  const [docRanges, setDocRanges] = useState<Record<string, string>>({});

  // Alternate & Mix
  const [mixStep, setMixStep] = useState(1);
  const [reverseSecond, setReverseSecond] = useState(false);

  // Delete / Extract selection
  const [selectedPages, setSelectedPages] = useState<number[]>(() =>
    toolId === 'extract-pages' ? [1] : []
  );
  const [rangeText, setRangeText] = useState('');

  // Organize state
  const [orgItems, setOrgItems] = useState<OrganizePageItem[]>(() =>
    primary.pages.map((p, idx) => ({
      key: `${p.pageNumber}-${idx}`,
      sourcePage: p.pageNumber,
      rotationDelta: 0,
      thumbnailUrl: p.thumbnailUrl,
    }))
  );
  const [dragOrgIdx, setDragOrgIdx] = useState<number | null>(null);

  // Split by pages
  const [splitMode, setSplitMode] = useState<'every' | 'everyN' | 'ranges'>('every');
  const [splitEveryN, setSplitEveryN] = useState(2);
  const [splitRangesStr, setSplitRangesStr] = useState('1-2; 3-4');

  // Split by bookmarks
  const [bookmarkLevel, setBookmarkLevel] = useState(1);

  // Split in half
  const [halfDirection, setHalfDirection] = useState<'vertical' | 'horizontal'>('vertical');
  const [halfOrder, setHalfOrder] = useState<'ltr' | 'rtl'>('ltr');

  // Split by size
  const [maxSizeKb, setMaxSizeKb] = useState(100);

  // Split by text
  const [textPattern, setTextPattern] = useState('Chapter');
  const [useRegex, setUseRegex] = useState(false);

  const togglePage = (p: number) => {
    setSelectedPages((prev) =>
      prev.includes(p) ? prev.filter((x) => x !== p) : [...prev, p].sort((a, b) => a - b)
    );
  };

  const applyRangeText = (val: string) => {
    setRangeText(val);
    setSelectedPages(parsePageRanges(val, primary.pageCount));
  };

  const handleProcess = async () => {
    setBusy(true);
    setError(null);
    setResultInfo(null);
    try {
      if (toolId === 'merge') {
        const merged = await mergePdfs(
          docs.map((d) => ({
            bytes: d.bytes,
            pages: docRanges[d.id] ? parsePageRanges(docRanges[d.id], d.pageCount) : undefined,
          }))
        );
        const blob = toPdfBlob(merged);
        const filename = `${baseName}-merged.pdf`;
        setResultInfo({
          blob,
          filename,
          summary: `Merged ${docs.length} document(s) (${formatBytes(blob.size)})`,
        });
        triggerBlobDownload(blob, filename);
      } else if (toolId === 'alternate-mix') {
        if (docs.length < 2) {
          throw new Error('Add at least 2 PDF files to alternate and mix pages.');
        }
        const mixed = await alternateMixPdfs(
          docs.map((d, idx) => ({ bytes: d.bytes, reverse: idx === 1 && reverseSecond })),
          mixStep
        );
        const blob = toPdfBlob(mixed);
        const filename = `${baseName}-mixed.pdf`;
        setResultInfo({
          blob,
          filename,
          summary: `Alternated ${docs.length} documents (${formatBytes(blob.size)})`,
        });
        triggerBlobDownload(blob, filename);
      } else if (toolId === 'organize') {
        if (orgItems.length === 0) throw new Error('Document must contain at least 1 page.');
        const out = await organizePdf(
          primary.bytes,
          orgItems.map((it) => ({ sourcePage: it.sourcePage, rotationDelta: it.rotationDelta }))
        );
        const blob = toPdfBlob(out);
        const filename = `${baseName}-organized.pdf`;
        setResultInfo({
          blob,
          filename,
          summary: `Saved ${orgItems.length} arranged pages (${formatBytes(blob.size)})`,
        });
        triggerBlobDownload(blob, filename);
      } else if (toolId === 'delete-pages') {
        if (selectedPages.length === 0) throw new Error('Click at least one page to delete.');
        const out = await deletePages(primary.bytes, selectedPages);
        const blob = toPdfBlob(out);
        const filename = `${baseName}-deleted.pdf`;
        setResultInfo({
          blob,
          filename,
          summary: `Removed ${selectedPages.length} page(s), ${primary.pageCount - selectedPages.length} remaining`,
        });
        triggerBlobDownload(blob, filename);
      } else if (toolId === 'extract-pages') {
        if (selectedPages.length === 0) throw new Error('Select at least one page to extract.');
        const out = await extractPages(primary.bytes, selectedPages);
        const blob = toPdfBlob(out);
        const filename = `${baseName}-extracted.pdf`;
        setResultInfo({
          blob,
          filename,
          summary: `Extracted ${selectedPages.length} page(s) (${formatBytes(blob.size)})`,
        });
        triggerBlobDownload(blob, filename);
      } else if (toolId === 'split' || toolId === 'split-by-pages') {
        const parts = await splitByPages(
          primary.bytes,
          splitMode,
          splitRangesStr,
          splitEveryN,
          baseName
        );
        if (parts.length === 1) {
          const blob = toPdfBlob(parts[0].bytes);
          setResultInfo({
            blob,
            filename: parts[0].name,
            summary: `Created 1 PDF file (${formatBytes(blob.size)})`,
          });
          triggerBlobDownload(blob, parts[0].name);
        } else {
          const zip = await bundleFilesAsZip(parts);
          const filename = `${baseName}-split.zip`;
          setResultInfo({
            blob: zip,
            filename,
            summary: `Created ${parts.length} PDF files bundled in ZIP (${formatBytes(zip.size)})`,
          });
          triggerBlobDownload(zip, filename);
        }
      } else if (toolId === 'split-by-bookmarks') {
        const parts = await splitByBookmarks(primary.bytes, primary.outline, bookmarkLevel, baseName);
        const zip = await bundleFilesAsZip(parts);
        const filename = `${baseName}-chapters.zip`;
        setResultInfo({
          blob: zip,
          filename,
          summary: `Split into ${parts.length} chapter PDF(s) (${formatBytes(zip.size)})`,
        });
        triggerBlobDownload(zip, filename);
      } else if (toolId === 'split-in-half') {
        const out = await splitInHalf(primary.bytes, halfDirection, halfOrder);
        const blob = toPdfBlob(out);
        const filename = `${baseName}-split-half.pdf`;
        setResultInfo({
          blob,
          filename,
          summary: `Split ${primary.pageCount} spread(s) into ${primary.pageCount * 2} pages`,
        });
        triggerBlobDownload(blob, filename);
      } else if (toolId === 'split-by-size') {
        const parts = await splitBySize(primary.bytes, Math.max(5, maxSizeKb) * 1024, baseName);
        const zip = await bundleFilesAsZip(parts);
        const filename = `${baseName}-by-size.zip`;
        setResultInfo({
          blob: zip,
          filename,
          summary: `Split into ${parts.length} chunk(s) under ${maxSizeKb} KB`,
        });
        triggerBlobDownload(zip, filename);
      } else if (toolId === 'split-by-text') {
        if (!textPattern.trim()) throw new Error('Enter a text phrase or regex to detect splits.');
        const parts = await splitByText(primary.bytes, textPattern, useRegex, baseName);
        const zip = await bundleFilesAsZip(parts);
        const filename = `${baseName}-by-text.zip`;
        setResultInfo({
          blob: zip,
          filename,
          summary: `Split into ${parts.length} document(s) by "${textPattern}"`,
        });
        triggerBlobDownload(zip, filename);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Operation failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Multi-file panel for Merge and Alternate & Mix */}
      {(toolId === 'merge' || toolId === 'alternate-mix') && (
        <div className="bg-white rounded-[12px] border border-[#e6e0d6] p-5 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-[16px] font-bold text-[#2c2f34]">
                Uploaded Documents ({docs.length})
              </h3>
              <p className="text-[13px] text-[#5c626b]">
                {toolId === 'merge'
                  ? 'Reorder files or set optional page ranges (e.g. 1-3) per document.'
                  : 'Pages will alternate across these documents in order.'}
              </p>
            </div>
            <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[6px] bg-[#eaf7f0] text-[#1f7a4d] font-bold text-[13.5px] hover:bg-[#d8f1e3] cursor-pointer">
              <Plus className="size-4" />
              Add more files
              <input
                type="file"
                multiple
                accept={toolId === 'merge' ? '.pdf,image/png,image/jpeg' : '.pdf'}
                className="sr-only"
                onChange={(e) => e.target.files && onAddMoreFiles(e.target.files)}
              />
            </label>
          </div>

          <div className="space-y-2.5">
            {docs.map((doc, idx) => (
              <div
                key={doc.id}
                className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-[8px] bg-[#f8f5ef] border border-[#e6e0d6]"
              >
                <div className="flex items-center gap-3 min-w-0">
                  {doc.pages[0] && (
                    <img
                      src={doc.pages[0].thumbnailUrl}
                      alt=""
                      className="w-10 h-14 object-cover rounded border border-[#d9d2c7] bg-white shrink-0"
                    />
                  )}
                  <div className="min-w-0">
                    <p className="text-[14px] font-bold text-[#2c2f34] truncate">
                      {idx + 1}. {doc.name}
                    </p>
                    <p className="text-[12px] text-[#5c626b] tabular-nums">
                      {doc.pageCount} page(s) · {formatBytes(doc.byteSize)}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {toolId === 'merge' && (
                    <input
                      type="text"
                      placeholder="All pages (e.g. 1-3)"
                      value={docRanges[doc.id] || ''}
                      onChange={(e) =>
                        setDocRanges((prev) => ({ ...prev, [doc.id]: e.target.value }))
                      }
                      className="px-2.5 py-1.5 text-[12.5px] rounded border border-[#cfc8bc] bg-white w-36"
                    />
                  )}
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => onReorderDocs(idx, idx - 1)}
                    aria-label="Move up"
                    className="p-1.5 rounded border border-[#d9d2c7] bg-white disabled:opacity-40 hover:bg-[#f3ede3]"
                  >
                    <ArrowUp className="size-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === docs.length - 1}
                    onClick={() => onReorderDocs(idx, idx + 1)}
                    aria-label="Move down"
                    className="p-1.5 rounded border border-[#d9d2c7] bg-white disabled:opacity-40 hover:bg-[#f3ede3]"
                  >
                    <ArrowDown className="size-3.5" />
                  </button>
                  {docs.length > 1 && (
                    <button
                      type="button"
                      onClick={() => onRemoveDoc(doc.id)}
                      aria-label="Remove document"
                      className="p-1.5 rounded border border-[#d9d2c7] bg-white text-[#c62f2f] hover:bg-red-50"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          {toolId === 'alternate-mix' && (
            <div className="pt-3 border-t border-[#e6e0d6] flex flex-wrap items-center gap-6 text-[13.5px]">
              <label className="flex items-center gap-2">
                <span className="font-bold text-[#2c2f34]">Pages per step:</span>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={mixStep}
                  onChange={(e) => setMixStep(Math.max(1, Number(e.target.value)))}
                  className="w-16 px-2.5 py-1 rounded border border-[#cfc8bc]"
                />
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={reverseSecond}
                  onChange={(e) => setReverseSecond(e.target.checked)}
                />
                <span>Reverse pages of 2nd document (ideal for duplex scans)</span>
              </label>
            </div>
          )}
        </div>
      )}

      {/* Organize PDF Drag-to-Reorder Grid */}
      {toolId === 'organize' && (
        <div className="bg-white rounded-[12px] border border-[#e6e0d6] p-5 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-[16px] font-bold text-[#2c2f34]">
                Arrange &amp; Rotate Pages ({orgItems.length})
              </h3>
              <p className="text-[13px] text-[#5c626b]">
                Drag page cards to reorder, or rotate, duplicate, and delete individual pages.
              </p>
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-4">
            {orgItems.map((item, idx) => (
              <div
                key={item.key}
                draggable
                onDragStart={() => setDragOrgIdx(idx)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (dragOrgIdx === null || dragOrgIdx === idx) return;
                  const next = [...orgItems];
                  const [moved] = next.splice(dragOrgIdx, 1);
                  next.splice(idx, 0, moved);
                  setOrgItems(next);
                  setDragOrgIdx(null);
                }}
                className="p-2.5 rounded-[10px] bg-[#f8f5ef] border border-[#ded7cb] flex flex-col items-center gap-2 cursor-grab active:cursor-grabbing"
              >
                <div className="w-full aspect-[3/4] bg-white rounded border border-[#e6e0d6] flex items-center justify-center overflow-hidden">
                  <img
                    src={item.thumbnailUrl}
                    alt={`Page ${item.sourcePage}`}
                    className="max-w-full max-h-full object-contain transition-transform"
                    style={{ transform: `rotate(${item.rotationDelta}deg)` }}
                  />
                </div>
                <span className="text-[12px] font-bold text-[#2c2f34] tabular-nums">
                  Pos {idx + 1} (Src p.{item.sourcePage})
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    title="Rotate 90°"
                    onClick={() =>
                      setOrgItems((prev) =>
                        prev.map((x, i) =>
                          i === idx ? { ...x, rotationDelta: (x.rotationDelta + 90) % 360 } : x
                        )
                      )
                    }
                    className="p-1.5 rounded bg-white border border-[#d9d2c7] hover:bg-[#f3ede3]"
                  >
                    <RotateCw className="size-3.5" />
                  </button>
                  <button
                    type="button"
                    title="Duplicate page"
                    onClick={() =>
                      setOrgItems((prev) => {
                        const copy = { ...item, key: `${item.sourcePage}-${Date.now()}-${Math.random()}` };
                        const next = [...prev];
                        next.splice(idx + 1, 0, copy);
                        return next;
                      })
                    }
                    className="p-1.5 rounded bg-white border border-[#d9d2c7] hover:bg-[#f3ede3]"
                  >
                    <CopyPlus className="size-3.5" />
                  </button>
                  <button
                    type="button"
                    title="Delete page"
                    onClick={() =>
                      setOrgItems((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="p-1.5 rounded bg-white border border-[#d9d2c7] text-[#c62f2f] hover:bg-red-50"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Delete Pages / Extract Pages Visual Grid */}
      {(toolId === 'delete-pages' || toolId === 'extract-pages') && (
        <div className="bg-white rounded-[12px] border border-[#e6e0d6] p-5 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-[16px] font-bold text-[#2c2f34]">
                {toolId === 'delete-pages'
                  ? `Click pages to remove (${selectedPages.length} marked)`
                  : `Click pages to extract (${selectedPages.length} selected)`}
              </h3>
              <p className="text-[13px] text-[#5c626b]">
                Or type page ranges (e.g. 1, 3-4) below.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                placeholder="e.g. 1, 3-4"
                value={rangeText}
                onChange={(e) => applyRangeText(e.target.value)}
                className="px-3 py-1.5 text-[13px] rounded-[6px] border border-[#cfc8bc] w-36"
              />
              <button
                type="button"
                onClick={() =>
                  setSelectedPages(
                    Array.from({ length: primary.pageCount }, (_, i) => i + 1).filter((n) => n % 2 === 1)
                  )
                }
                className="px-2.5 py-1.5 text-[12.5px] rounded border border-[#cfc8bc] hover:bg-[#f3ede3]"
              >
                Odd
              </button>
              <button
                type="button"
                onClick={() =>
                  setSelectedPages(
                    Array.from({ length: primary.pageCount }, (_, i) => i + 1).filter((n) => n % 2 === 0)
                  )
                }
                className="px-2.5 py-1.5 text-[12.5px] rounded border border-[#cfc8bc] hover:bg-[#f3ede3]"
              >
                Even
              </button>
              <button
                type="button"
                onClick={() => setSelectedPages([])}
                className="px-2.5 py-1.5 text-[12.5px] rounded border border-[#cfc8bc] hover:bg-[#f3ede3]"
              >
                Clear
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-4">
            {primary.pages.map((p) => {
              const active = selectedPages.includes(p.pageNumber);
              const isDelete = toolId === 'delete-pages';
              return (
                <button
                  key={p.pageNumber}
                  type="button"
                  onClick={() => togglePage(p.pageNumber)}
                  className={`relative p-2 rounded-[10px] border-2 transition-colors text-center ${
                    active
                      ? isDelete
                        ? 'border-[#c62f2f] bg-red-50'
                        : 'border-[#2e9e66] bg-[#eaf7f0]'
                      : 'border-[#e6e0d6] bg-[#f8f5ef] hover:border-[#bfb6a8]'
                  }`}
                >
                  <img
                    src={p.thumbnailUrl}
                    alt={`Page ${p.pageNumber}`}
                    className={`w-full aspect-[3/4] object-contain bg-white rounded ${
                      active && isDelete ? 'opacity-45' : ''
                    }`}
                  />
                  <span className="mt-1.5 block text-[12px] font-bold text-[#2c2f34] tabular-nums">
                    Page {p.pageNumber}
                  </span>
                  {active && (
                    <span
                      className={`absolute top-3 right-3 size-6 rounded-full inline-flex items-center justify-center text-white ${
                        isDelete ? 'bg-[#c62f2f]' : 'bg-[#2e9e66]'
                      }`}
                    >
                      {isDelete ? <Trash2 className="size-3.5" /> : <Check className="size-3.5" />}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Split Tool Variants */}
      {(toolId === 'split' ||
        toolId === 'split-by-pages' ||
        toolId === 'split-by-bookmarks' ||
        toolId === 'split-in-half' ||
        toolId === 'split-by-size' ||
        toolId === 'split-by-text') && (
        <div className="bg-white rounded-[12px] border border-[#e6e0d6] p-5 shadow-xs space-y-5">
          {(toolId === 'split' || toolId === 'split-by-pages') && (
            <div className="space-y-4">
              <h3 className="text-[16px] font-bold text-[#2c2f34]">Split Options</h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {[
                  { id: 'every', label: 'Extract every page into a PDF' },
                  { id: 'everyN', label: 'Split every N pages' },
                  { id: 'ranges', label: 'Custom page ranges' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setSplitMode(opt.id as 'every' | 'everyN' | 'ranges')}
                    className={`p-3 rounded-[8px] border text-left text-[13.5px] font-bold ${
                      splitMode === opt.id
                        ? 'border-[#2e9e66] bg-[#eaf7f0] text-[#1f7a4d]'
                        : 'border-[#e6e0d6] bg-[#f8f5ef] text-[#2c2f34]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              {splitMode === 'everyN' && (
                <label className="flex items-center gap-3 text-[14px]">
                  <span className="font-bold">Pages per split document:</span>
                  <input
                    type="number"
                    min={1}
                    max={Math.max(1, primary.pageCount)}
                    value={splitEveryN}
                    onChange={(e) => setSplitEveryN(Math.max(1, Number(e.target.value)))}
                    className="w-20 px-3 py-1.5 rounded border border-[#cfc8bc]"
                  />
                </label>
              )}
              {splitMode === 'ranges' && (
                <label className="block text-[14px] space-y-1.5">
                  <span className="font-bold block">
                    Semicolon-separated ranges (each semicolon creates a separate PDF):
                  </span>
                  <input
                    type="text"
                    value={splitRangesStr}
                    onChange={(e) => setSplitRangesStr(e.target.value)}
                    placeholder="e.g. 1-2; 3-4"
                    className="w-full max-w-md px-3 py-2 rounded border border-[#cfc8bc]"
                  />
                </label>
              )}
            </div>
          )}

          {toolId === 'split-by-bookmarks' && (
            <div className="space-y-3">
              <h3 className="text-[16px] font-bold text-[#2c2f34]">
                Detected Bookmarks ({primary.outline.length})
              </h3>
              <label className="flex items-center gap-3 text-[14px]">
                <span className="font-bold">Split at bookmark depth level:</span>
                <select
                  value={bookmarkLevel}
                  onChange={(e) => setBookmarkLevel(Number(e.target.value))}
                  className="px-3 py-1.5 rounded border border-[#cfc8bc] bg-white"
                >
                  <option value={1}>Level 1 (Top chapters)</option>
                  <option value={2}>Up to Level 2</option>
                  <option value={3}>Up to Level 3</option>
                </select>
              </label>
              {primary.outline.length > 0 ? (
                <ul className="max-h-48 overflow-y-auto divide-y divide-[#eee8de] border border-[#e6e0d6] rounded-lg">
                  {primary.outline.map((b, i) => (
                    <li key={i} className="px-3 py-2 text-[13px] flex justify-between">
                      <span style={{ paddingLeft: `${(b.level - 1) * 14}px` }}>{b.title}</span>
                      <span className="text-[#5c626b] tabular-nums">Page {b.pageNumber}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-[13.5px] text-amber-700 bg-amber-50 p-3 rounded-lg border border-amber-200">
                  No PDF table-of-contents bookmarks found in this document.
                </p>
              )}
            </div>
          )}

          {toolId === 'split-in-half' && (
            <div className="space-y-4">
              <h3 className="text-[16px] font-bold text-[#2c2f34]">
                Bisect Spread Pages
              </h3>
              <div className="flex flex-wrap gap-4 text-[14px]">
                <label className="flex items-center gap-2">
                  <input
                    type="radio"
                    checked={halfDirection === 'vertical'}
                    onChange={() => setHalfDirection('vertical')}
                  />
                  <span>Split Vertically (Left &amp; Right halves)</span>
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="radio"
                    checked={halfDirection === 'horizontal'}
                    onChange={() => setHalfDirection('horizontal')}
                  />
                  <span>Split Horizontally (Top &amp; Bottom halves)</span>
                </label>
              </div>
              {halfDirection === 'vertical' && (
                <label className="flex items-center gap-3 text-[13.5px]">
                  <span className="font-bold">Reading order:</span>
                  <select
                    value={halfOrder}
                    onChange={(e) => setHalfOrder(e.target.value as 'ltr' | 'rtl')}
                    className="px-3 py-1.5 rounded border border-[#cfc8bc] bg-white"
                  >
                    <option value="ltr">Left page first, then Right</option>
                    <option value="rtl">Right page first, then Left</option>
                  </select>
                </label>
              )}
            </div>
          )}

          {toolId === 'split-by-size' && (
            <div className="space-y-3">
              <h3 className="text-[16px] font-bold text-[#2c2f34]">Target Maximum Size per Part</h3>
              <div className="flex items-center gap-3">
                <input
                  type="number"
                  min={5}
                  max={50000}
                  value={maxSizeKb}
                  onChange={(e) => setMaxSizeKb(Math.max(5, Number(e.target.value)))}
                  className="w-28 px-3 py-2 rounded border border-[#cfc8bc]"
                />
                <span className="text-[14px] font-bold text-[#5c626b]">KB</span>
                <span className="text-[13px] text-[#5c626b]">
                  (Original file: {formatBytes(primary.byteSize)})
                </span>
              </div>
            </div>
          )}

          {toolId === 'split-by-text' && (
            <div className="space-y-3">
              <h3 className="text-[16px] font-bold text-[#2c2f34]">
                Split When Matching Text Changes
              </h3>
              <div className="flex flex-wrap items-center gap-3">
                <input
                  type="text"
                  value={textPattern}
                  onChange={(e) => setTextPattern(e.target.value)}
                  placeholder="e.g. Chapter or Invoice #"
                  className="px-3 py-2 rounded border border-[#cfc8bc] w-72 text-[14px]"
                />
                <label className="flex items-center gap-2 text-[13.5px]">
                  <input
                    type="checkbox"
                    checked={useRegex}
                    onChange={(e) => setUseRegex(e.target.checked)}
                  />
                  <span>Treat as Regular Expression</span>
                </label>
              </div>
            </div>
          )}

          {/* Thumbnails preview strip */}
          <div className="pt-3 border-t border-[#e6e0d6]">
            <p className="text-[12.5px] font-bold text-[#5c626b] mb-2.5">
              Document Preview ({primary.pageCount} pages)
            </p>
            <div className="flex gap-3 overflow-x-auto pb-2">
              {primary.pages.map((p) => (
                <div key={p.pageNumber} className="shrink-0 w-24 text-center relative">
                  <div className="relative rounded border border-[#ded7cb] overflow-hidden bg-white">
                    <img src={p.thumbnailUrl} alt={`Page ${p.pageNumber}`} className="w-full" />
                    {toolId === 'split-in-half' && (
                      <div
                        className={`absolute pointer-events-none ${
                          halfDirection === 'vertical'
                            ? 'inset-y-0 left-1/2 w-0.5 border-l-2 border-dashed border-[#2e9e66]'
                            : 'inset-x-0 top-1/2 h-0.5 border-t-2 border-dashed border-[#2e9e66]'
                        }`}
                      />
                    )}
                  </div>
                  <span className="text-[11px] text-[#5c626b] mt-1 block">p.{p.pageNumber}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {error && (
        <div className="p-3.5 rounded-[8px] bg-red-50 border border-red-200 text-[#c62f2f] text-[13.5px] font-medium">
          {error}
        </div>
      )}

      {resultInfo && (
        <div className="p-4 rounded-[10px] bg-[#eaf7f0] border border-[#b7e4cb] flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[14.5px] font-bold text-[#1f7a4d]">Ready! {resultInfo.filename}</p>
            <p className="text-[13px] text-[#2c2f34]">{resultInfo.summary}</p>
          </div>
          <button
            type="button"
            onClick={() => triggerBlobDownload(resultInfo.blob, resultInfo.filename)}
            className="sejda-cta px-4 py-2 rounded-[6px] text-[14px] font-bold inline-flex items-center gap-2"
          >
            <Download className="size-4" />
            Download again
          </button>
        </div>
      )}

      <div className="flex justify-center pt-2">
        <button
          type="button"
          disabled={busy}
          onClick={handleProcess}
          className="sejda-cta px-8 py-3 rounded-[6px] text-[16px] font-bold inline-flex items-center gap-2 disabled:opacity-60"
        >
          <Scissors className="size-4" />
          {busy ? 'Processing locally...' : 'Apply & Download'}
        </button>
      </div>
    </div>
  );
}
