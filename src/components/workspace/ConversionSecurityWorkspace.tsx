import { useEffect, useState } from 'react';
import {
  AlignLeft,
  Copy,
  Download,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  Image,
  Lock,
  Play,
  Presentation,
  ScanText,
  ShieldAlert,
  Unlock,
} from 'lucide-react';
import type { ToolId } from '../../data/tools';
import { formatBytes, toPdfBlob, triggerBlobDownload, type LoadedPdf } from '../../lib/pdfCore';
import {
  bundleFilesAsZip,
  COMPRESSION_PRESETS,
  compressPdfClient,
  pdfToImages,
  pdfToText,
  runClientOcr,
  type CompressionLevel,
} from '../../lib/pdfClientTools';
import {
  deskewPdfApi,
  flattenPdfApi,
  pdfToExcelApi,
  pdfToPptApi,
  pdfToWordApi,
  protectPdfApi,
  unlockPdfApi,
} from '../../lib/pdfApiClient';

interface ConversionSecurityWorkspaceProps {
  toolId: ToolId;
  doc: LoadedPdf;
}

type ConvertTargetId = 'pdf-to-word' | 'pdf-to-excel' | 'pdf-to-ppt' | 'pdf-to-jpg' | 'pdf-to-text';

const CONVERT_FORMAT_OPTIONS: {
  id: ConvertTargetId;
  label: string;
  ext: string;
  icon: typeof FileText;
}[] = [
  { id: 'pdf-to-word', label: 'Word', ext: '.docx', icon: FileText },
  { id: 'pdf-to-excel', label: 'Excel', ext: '.xlsx / .csv', icon: FileSpreadsheet },
  { id: 'pdf-to-ppt', label: 'PowerPoint', ext: '.pptx', icon: Presentation },
  { id: 'pdf-to-jpg', label: 'JPG / PNG', ext: '.jpg / .zip', icon: Image },
  { id: 'pdf-to-text', label: 'Text', ext: '.txt', icon: AlignLeft },
];

export function ConversionSecurityWorkspace({ toolId, doc }: ConversionSecurityWorkspaceProps) {
  const baseName = doc.name.replace(/\.pdf$/i, '');
  const isConvertTool = toolId.startsWith('pdf-to-');
  const [convertTarget, setConvertTarget] = useState<ConvertTargetId>(
    (isConvertTool ? toolId : 'pdf-to-word') as ConvertTargetId
  );

  useEffect(() => {
    if (toolId.startsWith('pdf-to-')) {
      setConvertTarget(toolId as ConvertTargetId);
    }
  }, [toolId]);

  const effectiveToolId: ToolId = isConvertTool ? convertTarget : toolId;

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [progress, setProgress] = useState<number>(0);

  // Download artifacts
  const [primaryBlob, setPrimaryBlob] = useState<{
    blob: Blob;
    filename: string;
    detail: string;
    beforeSize?: number;
    afterSize?: number;
    savedPct?: number;
  } | null>(null);
  const [secondaryBlob, setSecondaryBlob] = useState<{ blob: Blob; filename: string } | null>(null);

  // Compress options
  const [compressionLevel, setCompressionLevel] = useState<CompressionLevel>('recommended');
  const [grayscale, setGrayscale] = useState(false);

  // Deskew options
  const [deskewMode, setDeskewMode] = useState<'auto' | 'manual'>('auto');
  const [manualAngle, setManualAngle] = useState(-2.5);
  const [detectedAngles, setDetectedAngles] = useState<Record<string, number> | null>(null);

  // Protect & Unlock options
  const [userPassword, setUserPassword] = useState('');
  const [ownerPassword, setOwnerPassword] = useState('');
  const [allowPrint, setAllowPrint] = useState(true);
  const [allowCopy, setAllowCopy] = useState(false);
  const [allowModify, setAllowModify] = useState(false);
  const [unlockPassword, setUnlockPassword] = useState('');

  // Convert options
  const [imgFormat, setImgFormat] = useState<'jpeg' | 'png'>('jpeg');
  const [imgDpi, setImgDpi] = useState(150);
  const [pptMode, setPptMode] = useState<'editable' | 'image'>('editable');
  const [excelFormat, setExcelFormat] = useState<'xlsx' | 'csv'>('xlsx');
  const [includePageHeaders, setIncludePageHeaders] = useState(true);

  // Text / OCR preview
  const [extractedText, setExtractedText] = useState<string>('');
  const [copied, setCopied] = useState(false);

  const handleRun = async () => {
    setBusy(true);
    setError(null);
    setStatusMsg(null);
    setPrimaryBlob(null);
    setSecondaryBlob(null);
    setDetectedAngles(null);
    setProgress(0);

    try {
      if (effectiveToolId === 'compress') {
        const origSize = doc.byteSize;
        const filename = `${baseName}-compressed.pdf`;
        const clientBytes = await compressPdfClient(doc.bytes, compressionLevel, grayscale);
        const outBlob = toPdfBlob(clientBytes);
        const newSize = outBlob.size;
        const savedPct =
          origSize > 0
            ? Math.max(0, Math.round(((origSize - newSize) / origSize) * 100))
            : 0;
        const detail = `Original: ${formatBytes(origSize)} · Compressed: ${formatBytes(newSize)} · Saved ${savedPct}%`;
        setPrimaryBlob({
          blob: outBlob,
          filename,
          detail,
          beforeSize: origSize,
          afterSize: newSize,
          savedPct,
        });
        triggerBlobDownload(outBlob, filename);
      } else if (effectiveToolId === 'deskew') {
        const anglesMap: Record<string, number> = {};
        if (deskewMode === 'manual') {
          for (let i = 1; i <= Math.max(1, doc.pageCount); i++) {
            anglesMap[String(i)] = manualAngle;
          }
        }
        const res = await deskewPdfApi(doc.file, deskewMode, anglesMap);
        setDetectedAngles(res.detectedAngles);
        setPrimaryBlob({
          blob: res.blob,
          filename: res.filename,
          detail: `Straightened ${doc.pageCount} page(s) (${formatBytes(res.blob.size)})`,
        });
        triggerBlobDownload(res.blob, res.filename);
      } else if (effectiveToolId === 'ocr') {
        const res = await runClientOcr(doc.bytes, 'eng', (pct, msg) => {
          setProgress(pct);
          setStatusMsg(msg);
        });
        setExtractedText(res.text);
        const pdfBlob = toPdfBlob(res.searchablePdfBytes);
        const txtBlob = new Blob([res.text], { type: 'text/plain;charset=utf-8' });
        setPrimaryBlob({
          blob: pdfBlob,
          filename: `${baseName}-ocr.pdf`,
          detail: `Searchable PDF ready (${formatBytes(pdfBlob.size)})`,
        });
        setSecondaryBlob({ blob: txtBlob, filename: `${baseName}-ocr.txt` });
      } else if (effectiveToolId === 'protect') {
        const blob = await protectPdfApi(
          doc.file,
          userPassword,
          ownerPassword,
          allowPrint,
          allowCopy,
          allowModify
        );
        const filename = `${baseName}-protected.pdf`;
        setPrimaryBlob({
          blob,
          filename,
          detail: `AES-256 encrypted PDF ready (${formatBytes(blob.size)})`,
        });
        triggerBlobDownload(blob, filename);
      } else if (effectiveToolId === 'unlock') {
        const blob = await unlockPdfApi(doc.file, unlockPassword);
        const filename = `${baseName}-unlocked.pdf`;
        setPrimaryBlob({
          blob,
          filename,
          detail: `Restrictions and password removed (${formatBytes(blob.size)})`,
        });
        triggerBlobDownload(blob, filename);
      } else if (effectiveToolId === 'flatten') {
        const blob = await flattenPdfApi(doc.file);
        const filename = `${baseName}-flattened.pdf`;
        setPrimaryBlob({
          blob,
          filename,
          detail: `Form fields & annotations flattened (${formatBytes(blob.size)})`,
        });
        triggerBlobDownload(blob, filename);
      } else if (effectiveToolId === 'pdf-to-word') {
        const blob = await pdfToWordApi(doc.file);
        const filename = `${baseName}.docx`;
        setPrimaryBlob({
          blob,
          filename,
          detail: `Word document ready (${formatBytes(blob.size)})`,
        });
        triggerBlobDownload(blob, filename);
      } else if (effectiveToolId === 'pdf-to-ppt') {
        const blob = await pdfToPptApi(doc.file, pptMode);
        const filename = `${baseName}.pptx`;
        setPrimaryBlob({
          blob,
          filename,
          detail: `PowerPoint presentation ready (${formatBytes(blob.size)})`,
        });
        triggerBlobDownload(blob, filename);
      } else if (effectiveToolId === 'pdf-to-excel') {
        const blob = await pdfToExcelApi(doc.file, excelFormat);
        const filename = `${baseName}.${excelFormat}`;
        setPrimaryBlob({
          blob,
          filename,
          detail: `${excelFormat.toUpperCase()} spreadsheet ready (${formatBytes(blob.size)})`,
        });
        triggerBlobDownload(blob, filename);
      } else if (effectiveToolId === 'pdf-to-jpg') {
        const imgs = await pdfToImages(doc.bytes, imgFormat, imgDpi, baseName);
        if (imgs.length === 1) {
          setPrimaryBlob({
            blob: imgs[0].blob,
            filename: imgs[0].name,
            detail: `Exported 1 image (${formatBytes(imgs[0].blob.size)})`,
          });
          triggerBlobDownload(imgs[0].blob, imgs[0].name);
        } else {
          const zip = await bundleFilesAsZip(
            imgs.map((img) => ({ name: img.name, bytes: img.blob }))
          );
          const filename = `${baseName}-images.zip`;
          setPrimaryBlob({
            blob: zip,
            filename,
            detail: `Exported ${imgs.length} ${imgFormat.toUpperCase()} image(s) in ZIP`,
          });
          triggerBlobDownload(zip, filename);
        }
      } else if (effectiveToolId === 'pdf-to-text') {
        const text = await pdfToText(doc.bytes, includePageHeaders);
        setExtractedText(text);
        const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
        const filename = `${baseName}.txt`;
        setPrimaryBlob({
          blob,
          filename,
          detail: `Extracted ${text.length} characters (${formatBytes(blob.size)})`,
        });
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
      {/* Document Info + Thumbnail Strip */}
      {!doc.isEncrypted && doc.pages.length > 0 && (
        <div className="bg-white rounded-[12px] border border-[#e6e0d6] p-4 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <h3 className="text-[15px] font-bold text-[#2c2f34]">{doc.name}</h3>
              <p className="text-[12.5px] text-[#5c626b] tabular-nums">
                {doc.pageCount} page(s) · {formatBytes(doc.byteSize)}
              </p>
            </div>
          </div>
          <div className="flex gap-3 overflow-x-auto pb-1">
            {doc.pages.slice(0, 8).map((p) => (
              <div key={p.pageNumber} className="shrink-0 w-20 text-center">
                <img
                  src={p.thumbnailUrl}
                  alt={`Page ${p.pageNumber}`}
                  className="w-full rounded border border-[#ded7cb] bg-white"
                />
                <span className="text-[11px] text-[#5c626b] block mt-1">p.{p.pageNumber}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tool Controls Card (with Multi-Format Side Panel for PDF Conversions) */}
      <div className={isConvertTool ? 'grid grid-cols-1 lg:grid-cols-[240px_1fr] gap-5 items-start' : ''}>
        {isConvertTool && (
          <aside
            aria-label="Conversion formats"
            className="bg-white rounded-[12px] border border-[#e6e0d6] p-3.5 shadow-xs space-y-1.5"
          >
            <div className="px-2 pb-1 text-[11.5px] font-bold uppercase text-[#5c626b]">
              Output Format
            </div>
            {CONVERT_FORMAT_OPTIONS.map((opt) => {
              const Icon = opt.icon;
              const active = convertTarget === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setConvertTarget(opt.id);
                    setPrimaryBlob(null);
                    setError(null);
                  }}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-[8px] text-[13.5px] transition-colors ${
                    active
                      ? 'bg-[#eaf7f0] text-[#1f7a4d] font-bold border border-[#9be0bc]'
                      : 'text-[#2c2f34] hover:bg-[#f8f5ef] border border-transparent'
                  }`}
                >
                  <span className="inline-flex items-center gap-2">
                    <Icon className="size-4 shrink-0" />
                    <span>{opt.label}</span>
                  </span>
                  <span className="text-[11.5px] text-[#5c626b]">{opt.ext}</span>
                </button>
              );
            })}
          </aside>
        )}

      <div className="bg-white rounded-[12px] border border-[#e6e0d6] p-5 shadow-xs space-y-4">
        {effectiveToolId === 'compress' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#eee9e0]">
              <h3 className="text-[16px] font-bold text-[#2c2f34]">Compression Level</h3>
              <span className="text-[12.5px] text-[#5c626b] tabular-nums">
                ~{COMPRESSION_PRESETS[compressionLevel].dpi} DPI · JPEG{' '}
                {COMPRESSION_PRESETS[compressionLevel].qualityPct}% ·{' '}
                {doc.pageCount} page{doc.pageCount === 1 ? '' : 's'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3" role="radiogroup" aria-label="Compression level">
              {(['extreme', 'recommended', 'less'] as const).map((lvl) => {
                const preset = COMPRESSION_PRESETS[lvl];
                const selected = compressionLevel === lvl;
                return (
                  <label
                    key={lvl}
                    data-compress-card={lvl}
                    className={`p-4 rounded-[10px] border text-left cursor-pointer flex items-start gap-2.5 transition-colors ${
                      selected
                        ? 'border-[#2e9e66] bg-[#eaf7f0]/75 ring-1 ring-[#2e9e66]/30'
                        : 'border-[#e6e0d6] bg-[#f8f5ef] hover:border-[#c9c1b4]'
                    }`}
                  >
                    <input
                      type="radio"
                      name="compressionLevel"
                      value={lvl}
                      checked={selected}
                      onChange={() => setCompressionLevel(lvl)}
                      className="mt-1 accent-[#2e9e66] shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[14px] font-bold text-[#2c2f34] leading-snug">
                          {preset.title}
                        </span>
                        {lvl === 'recommended' && (
                          <span className="px-2 py-0.5 rounded-full bg-[#2e9e66] text-white text-[10.5px] font-bold tracking-tight">
                            Recommended
                          </span>
                        )}
                      </div>
                      <p className="text-[12.5px] text-[#5c626b] mt-1 leading-relaxed">
                        {preset.subtitle}
                      </p>
                    </div>
                  </label>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 text-[13.5px] pt-1">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={grayscale}
                  onChange={(e) => setGrayscale(e.target.checked)}
                />
                <span>Force Grayscale across all pages</span>
              </label>
              <span className="text-[12px] text-[#6d727b]">
                Text-heavy monochrome pages auto-optimize &amp; contrast-sharpen automatically
              </span>
            </div>
          </div>
        )}

        {effectiveToolId === 'deskew' && (
          <div className="space-y-4">
            <h3 className="text-[16px] font-bold text-[#2c2f34]">Deskew Options</h3>
            <div className="flex flex-wrap gap-4 text-[14px]">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  checked={deskewMode === 'auto'}
                  onChange={() => setDeskewMode('auto')}
                />
                <span>Auto-detect skew angle per page</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  checked={deskewMode === 'manual'}
                  onChange={() => setDeskewMode('manual')}
                />
                <span>Manual rotation angle</span>
              </label>
            </div>
            {deskewMode === 'manual' && (
              <label className="flex items-center gap-3 text-[13.5px]">
                <span className="font-bold">Correction angle ({manualAngle}°):</span>
                <input
                  type="range"
                  min={-8}
                  max={8}
                  step={0.1}
                  value={manualAngle}
                  onChange={(e) => setManualAngle(Number(e.target.value))}
                  className="w-56"
                />
              </label>
            )}
            {detectedAngles && (
              <div className="p-3 rounded-lg bg-[#f8f5ef] border border-[#e6e0d6] text-[13px]">
                <strong>Corrected angles:</strong>{' '}
                {Object.entries(detectedAngles)
                  .map(([p, deg]) => `Page ${p}: ${deg}°`)
                  .join(' · ')}
              </div>
            )}
          </div>
        )}

        {effectiveToolId === 'ocr' && (
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <ScanText className="size-5 text-[#d45547]" />
              <h3 className="text-[16px] font-bold text-[#2c2f34]">
                Local OCR Text Recognition
              </h3>
            </div>
            <p className="text-[13.5px] text-[#5c626b]">
              Recognizes text from scanned pages using Tesseract and generates both plain text and a
              searchable PDF with an embedded invisible text layer.
            </p>
            {busy && (
              <div className="space-y-1.5 pt-2">
                <div className="flex justify-between text-[12.5px] font-bold text-[#1f7a4d]">
                  <span>{statusMsg || 'Running OCR...'}</span>
                  <span className="tabular-nums">{progress}%</span>
                </div>
                <div className="h-2 rounded-full bg-[#eee8de] overflow-hidden">
                  <div
                    className="h-full bg-[#2e9e66] transition-all"
                    style={{ width: `${progress}%` }}
                  />
                </div>
              </div>
            )}
          </div>
        )}

        {effectiveToolId === 'protect' && (
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <Lock className="size-5 text-[#4d6780]" />
              <h3 className="text-[16px] font-bold text-[#2c2f34]">
                Encrypt PDF with AES-256 Password &amp; Permissions
              </h3>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block text-[13.5px] space-y-1">
                <span className="font-bold block">Open Password (required to view PDF)</span>
                <input
                  type="password"
                  value={userPassword}
                  onChange={(e) => setUserPassword(e.target.value)}
                  placeholder="Enter open password"
                  className="w-full px-3 py-2 rounded border border-[#cfc8bc]"
                />
              </label>
              <label className="block text-[13.5px] space-y-1">
                <span className="font-bold block">Permissions / Owner Password (optional)</span>
                <input
                  type="password"
                  value={ownerPassword}
                  onChange={(e) => setOwnerPassword(e.target.value)}
                  placeholder="Defaults to open password"
                  className="w-full px-3 py-2 rounded border border-[#cfc8bc]"
                />
              </label>
            </div>
            <div className="flex flex-wrap gap-5 text-[13.5px] pt-1">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={allowPrint}
                  onChange={(e) => setAllowPrint(e.target.checked)}
                />
                <span>Allow printing</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={allowCopy}
                  onChange={(e) => setAllowCopy(e.target.checked)}
                />
                <span>Allow copying text &amp; graphics</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={allowModify}
                  onChange={(e) => setAllowModify(e.target.checked)}
                />
                <span>Allow modifying &amp; annotations</span>
              </label>
            </div>
          </div>
        )}

        {effectiveToolId === 'unlock' && (
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <Unlock className="size-5 text-[#4d6780]" />
              <h3 className="text-[16px] font-bold text-[#2c2f34]">
                Remove Password &amp; Restrictions
              </h3>
            </div>
            <label className="block text-[13.5px] space-y-1 max-w-sm">
              <span className="font-bold block">
                PDF Password {doc.isEncrypted ? '(Required for this encrypted file)' : '(If open-protected)'}
              </span>
              <input
                type="password"
                value={unlockPassword}
                onChange={(e) => setUnlockPassword(e.target.value)}
                placeholder="Enter PDF password"
                className="w-full px-3 py-2 rounded border border-[#cfc8bc]"
              />
            </label>
          </div>
        )}

        {effectiveToolId === 'flatten' && (
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <FileCheck2 className="size-5 text-[#4d6780]" />
              <h3 className="text-[16px] font-bold text-[#2c2f34]">
                Flatten Form Fields &amp; Annotations
              </h3>
            </div>
            <p className="text-[13.5px] text-[#5c626b]">
              Bakes all interactive AcroForm fields, checkboxes, signatures, and annotations directly
              into static page content so values cannot be altered.
            </p>
          </div>
        )}

        {effectiveToolId === 'pdf-to-word' && (
          <div className="space-y-2">
            <h3 className="text-[16px] font-bold text-[#2c2f34]">Convert PDF to Word (.docx)</h3>
            <p className="text-[13.5px] text-[#5c626b]">
              Converts paragraphs, headings, tables, and embedded images into an editable Microsoft
              Word <code>.docx</code> document locally using PyMuPDF + pdf2docx.
            </p>
          </div>
        )}

        {effectiveToolId === 'pdf-to-ppt' && (
          <div className="space-y-3">
            <h3 className="text-[16px] font-bold text-[#2c2f34]">
              Convert PDF to PowerPoint (.pptx)
            </h3>
            <div className="flex flex-wrap gap-5 text-[13.5px]">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  checked={pptMode === 'editable'}
                  onChange={() => setPptMode('editable')}
                />
                <span>Editable text boxes &amp; images</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  checked={pptMode === 'image'}
                  onChange={() => setPptMode('image')}
                />
                <span>Exact visual slide snapshots</span>
              </label>
            </div>
          </div>
        )}

        {effectiveToolId === 'pdf-to-excel' && (
          <div className="space-y-3">
            <h3 className="text-[16px] font-bold text-[#2c2f34]">
              Extract PDF Tables to Spreadsheet
            </h3>
            <div className="flex flex-wrap gap-5 text-[13.5px]">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  checked={excelFormat === 'xlsx'}
                  onChange={() => setExcelFormat('xlsx')}
                />
                <span>Excel Workbook (.xlsx)</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  checked={excelFormat === 'csv'}
                  onChange={() => setExcelFormat('csv')}
                />
                <span>CSV (.csv)</span>
              </label>
            </div>
          </div>
        )}

        {effectiveToolId === 'pdf-to-jpg' && (
          <div className="space-y-3">
            <h3 className="text-[16px] font-bold text-[#2c2f34]">Image Export Settings</h3>
            <div className="flex flex-wrap items-center gap-6 text-[13.5px]">
              <label className="flex items-center gap-2">
                <span className="font-bold">Format:</span>
                <select
                  value={imgFormat}
                  onChange={(e) => setImgFormat(e.target.value as 'jpeg' | 'png')}
                  className="px-2.5 py-1.5 rounded border border-[#cfc8bc] bg-white"
                >
                  <option value="jpeg">JPG</option>
                  <option value="png">PNG</option>
                </select>
              </label>
              <label className="flex items-center gap-2">
                <span className="font-bold">Resolution:</span>
                <select
                  value={imgDpi}
                  onChange={(e) => setImgDpi(Number(e.target.value))}
                  className="px-2.5 py-1.5 rounded border border-[#cfc8bc] bg-white"
                >
                  <option value={72}>72 DPI (Screen)</option>
                  <option value={150}>150 DPI (Good)</option>
                  <option value={220}>220 DPI (High)</option>
                </select>
              </label>
            </div>
          </div>
        )}

        {effectiveToolId === 'pdf-to-text' && (
          <div className="space-y-3">
            <h3 className="text-[16px] font-bold text-[#2c2f34]">Extract Text Settings</h3>
            <label className="flex items-center gap-2 text-[13.5px] cursor-pointer">
              <input
                type="checkbox"
                checked={includePageHeaders}
                onChange={(e) => setIncludePageHeaders(e.target.checked)}
              />
              <span>Include page separator headers (=== Page N ===)</span>
            </label>
          </div>
        )}
      </div>
      </div>

      {/* Extracted text live viewer (for PDF to Text & OCR) */}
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
          <textarea
            readOnly
            value={extractedText}
            rows={8}
            className="w-full p-3 rounded-lg bg-[#f8f5ef] border border-[#e6e0d6] font-mono text-[12.5px] text-[#2c2f34]"
          />
        </div>
      )}

      {error && (
        <div className="p-3.5 rounded-[8px] bg-red-50 border border-red-200 text-[#c62f2f] text-[13.5px] flex items-center gap-2">
          <ShieldAlert className="size-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {primaryBlob && (
        <div
          data-compress-summary={primaryBlob.beforeSize !== undefined ? 'true' : undefined}
          className="p-4 rounded-[10px] bg-[#eaf7f0] border border-[#b7e4cb] flex flex-wrap items-center justify-between gap-4"
        >
          {primaryBlob.beforeSize !== undefined && primaryBlob.afterSize !== undefined ? (
            <div className="flex flex-wrap items-center gap-4 sm:gap-6">
              <div>
                <p className="text-[11.5px] font-semibold uppercase tracking-wide text-[#5c626b]">
                  Original Size
                </p>
                <p className="text-[16px] font-bold text-[#2c2f34] tabular-nums">
                  {formatBytes(primaryBlob.beforeSize)}
                </p>
              </div>
              <span className="text-[#2e9e66] font-bold text-[16px]" aria-hidden="true">
                →
              </span>
              <div>
                <p className="text-[11.5px] font-semibold uppercase tracking-wide text-[#1f7a4d]">
                  New Compressed Size
                </p>
                <p className="text-[16px] font-bold text-[#1f7a4d] tabular-nums">
                  {formatBytes(primaryBlob.afterSize)}
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-[#2e9e66] text-white text-[12.5px] font-bold tabular-nums">
                Saved {primaryBlob.savedPct ?? 0}%
              </span>
            </div>
          ) : (
            <div>
              <p className="text-[14.5px] font-bold text-[#1f7a4d]">Ready! {primaryBlob.filename}</p>
              <p className="text-[13px] text-[#2c2f34]">{primaryBlob.detail}</p>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => triggerBlobDownload(primaryBlob.blob, primaryBlob.filename)}
              className="sejda-cta px-4 py-2 rounded-[6px] text-[13.5px] font-bold inline-flex items-center gap-1.5"
            >
              <Download className="size-4" /> Download {primaryBlob.filename.split('.').pop()?.toUpperCase()}
            </button>
            {secondaryBlob && (
              <button
                type="button"
                onClick={() => triggerBlobDownload(secondaryBlob.blob, secondaryBlob.filename)}
                className="px-4 py-2 rounded-[6px] border border-[#2e9e66] bg-white text-[#1f7a4d] text-[13.5px] font-bold inline-flex items-center gap-1.5"
              >
                <Download className="size-4" /> Download .TXT
              </button>
            )}
          </div>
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
