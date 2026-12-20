import { useRef, useState } from 'react';
import JSZip from 'jszip';
import {
  ArrowDown,
  ArrowUp,
  Download,
  FileCode2,
  FileType2,
  ImagePlus,
  Play,
  ShieldAlert,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import type { ToolId } from '../../data/tools';
import { formatBytes, toPdfBlob, triggerBlobDownload } from '../../lib/pdfCore';
import { htmlToPdfApi, wordToPdfApi } from '../../lib/pdfApiClient';
import {
  htmlToPdfClient,
  imagesToPdf,
  wordToPdfClient,
  type PaperSizePreset,
} from '../../lib/pdfExtraTools';

interface ConvertToPdfWorkspaceProps {
  toolId: Extract<ToolId, 'html-to-pdf' | 'jpg-to-pdf' | 'word-to-pdf'>;
}

const SAMPLE_HTML = `<h1>Quarterly Project Summary</h1>
<p>Prepared locally with ahmed.pdf Local PDF Suite. Zero external uploads.</p>
<h2>Key Milestones</h2>
<ul>
  <li>Retina HD PDF rendering and inline text editing enabled.</li>
  <li>3-tier PDF compression calibrated for high-ratio size savings.</li>
  <li>45 local document workflows active in browser and Python worker.</li>
</ul>`;

async function buildSampleDocxFile(): Promise<File> {
  const zip = new JSZip();
  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`
  );
  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`
  );
  zip.file(
    'word/document.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p><w:r><w:t>Sample Business Memo</w:t></w:r></w:p>
    <w:p><w:r><w:t>This Word (.docx) document was generated locally to verify Word to PDF conversion.</w:t></w:r></w:p>
    <w:p><w:r><w:t>All paragraphs and tables convert directly on your computer with complete privacy.</w:t></w:r></w:p>
  </w:body>
</w:document>`
  );
  const blob = await zip.generateAsync({ type: 'blob' });
  return new File([blob], 'sample-memo.docx', {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
}

async function buildSampleImageFiles(): Promise<File[]> {
  const specs = [
    { name: 'sample-slide-1.png', bg: '#e1f6ea', fg: '#1f7a4d', title: 'Sample Photo Page 1' },
    { name: 'sample-slide-2.png', bg: '#e2f1fc', fg: '#136bb8', title: 'Sample Photo Page 2' },
  ];
  const files: File[] = [];
  for (const s of specs) {
    const c = document.createElement('canvas');
    c.width = 960;
    c.height = 640;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.fillStyle = s.bg;
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.fillStyle = s.fg;
      ctx.font = 'bold 42px sans-serif';
      ctx.fillText(s.title, 80, 140);
      ctx.fillStyle = '#2c2f34';
      ctx.font = '24px sans-serif';
      ctx.fillText('Generated locally for JPG / PNG to PDF conversion.', 80, 210);
    }
    const blob = await new Promise<Blob>((resolve, reject) =>
      c.toBlob((b) => (b ? resolve(b) : reject(new Error('Sample image failed'))), 'image/png')
    );
    files.push(new File([blob], s.name, { type: 'image/png' }));
  }
  return files;
}

export function ConvertToPdfWorkspace({ toolId }: ConvertToPdfWorkspaceProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ blob: Blob; filename: string; detail: string } | null>(null);

  // HTML to PDF state
  const [htmlText, setHtmlText] = useState(SAMPLE_HTML);
  const [htmlFile, setHtmlFile] = useState<File | null>(null);
  const [htmlPageSize, setHtmlPageSize] = useState<'letter' | 'a4'>('letter');

  // JPG to PDF state
  const [imgFiles, setImgFiles] = useState<File[]>([]);
  const [imgPageSize, setImgPageSize] = useState<PaperSizePreset>('a4');
  const [imgOrientation, setImgOrientation] = useState<'auto' | 'portrait' | 'landscape'>('auto');
  const [imgMargin, setImgMargin] = useState(18);

  // Word to PDF state
  const [wordFile, setWordFile] = useState<File | null>(null);

  const handleFiles = async (files: FileList | File[]) => {
    const list = Array.from(files);
    setError(null);
    setResult(null);
    if (toolId === 'html-to-pdf' && list[0]) {
      setHtmlFile(list[0]);
      setHtmlText(await list[0].text());
    } else if (toolId === 'jpg-to-pdf') {
      setImgFiles((prev) => [...prev, ...list]);
    } else if (toolId === 'word-to-pdf' && list[0]) {
      setWordFile(list[0]);
    }
  };

  const handleConvert = async () => {
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      if (toolId === 'html-to-pdf') {
        if (!htmlText.trim() && !htmlFile) {
          throw new Error('Enter HTML markup or upload an .html file.');
        }
        let blob: Blob;
        try {
          blob = await htmlToPdfApi(htmlText, htmlPageSize, htmlFile || undefined);
        } catch {
          const bytes = await htmlToPdfClient(htmlText, htmlPageSize);
          blob = toPdfBlob(bytes);
        }
        const filename = (htmlFile?.name.replace(/\.[^.]+$/, '') || 'webpage') + '.pdf';
        setResult({ blob, filename, detail: `HTML converted (${formatBytes(blob.size)})` });
        triggerBlobDownload(blob, filename);
      } else if (toolId === 'jpg-to-pdf') {
        if (imgFiles.length === 0) {
          throw new Error('Add at least one JPG, PNG, or WebP image first.');
        }
        const bytes = await imagesToPdf(imgFiles, {
          pageSize: imgPageSize,
          orientation: imgOrientation,
          marginPt: imgMargin,
        });
        const blob = toPdfBlob(bytes);
        const filename = `${imgFiles[0].name.replace(/\.[^.]+$/, '')}-images.pdf`;
        setResult({
          blob,
          filename,
          detail: `Combined ${imgFiles.length} image(s) (${formatBytes(blob.size)})`,
        });
        triggerBlobDownload(blob, filename);
      } else if (toolId === 'word-to-pdf') {
        if (!wordFile) {
          throw new Error('Upload a .docx or .txt file first.');
        }
        let blob: Blob;
        try {
          blob = await wordToPdfApi(wordFile);
        } catch {
          const bytes = await wordToPdfClient(wordFile);
          blob = toPdfBlob(bytes);
        }
        const filename = `${wordFile.name.replace(/\.[^.]+$/, '')}.pdf`;
        setResult({ blob, filename, detail: `Word converted (${formatBytes(blob.size)})` });
        triggerBlobDownload(blob, filename);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Conversion failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <input
        ref={fileRef}
        type="file"
        multiple={toolId === 'jpg-to-pdf'}
        accept={
          toolId === 'html-to-pdf'
            ? '.html,.htm,text/html'
            : toolId === 'jpg-to-pdf'
            ? 'image/jpeg,image/png,image/webp'
            : '.docx,.txt,.md'
        }
        className="sr-only"
        onChange={(e) => e.target.files?.length && handleFiles(e.target.files)}
      />

      {toolId === 'html-to-pdf' && (
        <div className="bg-white rounded-[14px] border border-[#e6e0d6] p-5 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <FileCode2 className="size-5 text-[#7c3aed]" />
              <h3 className="text-[16px] font-bold text-[#2c2f34]">HTML Markup or File</h3>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="px-3 py-1.5 rounded-[6px] border border-[#cfc8bc] text-[13px] font-bold hover:bg-[#f8f5ef] inline-flex items-center gap-1.5"
              >
                <Upload className="size-3.5" />
                Upload .HTML
              </button>
              <select
                value={htmlPageSize}
                onChange={(e) => setHtmlPageSize(e.target.value as 'letter' | 'a4')}
                aria-label="Page size"
                className="px-2.5 py-1.5 rounded-[6px] border border-[#cfc8bc] bg-white text-[13px]"
              >
                <option value="letter">US Letter</option>
                <option value="a4">A4</option>
              </select>
            </div>
          </div>

          <textarea
            value={htmlText}
            onChange={(e) => {
              setHtmlFile(null);
              setHtmlText(e.target.value);
            }}
            rows={10}
            aria-label="HTML content"
            placeholder="<h1>Document Title</h1><p>Write or paste HTML here...</p>"
            className="w-full p-3 rounded-[8px] border border-[#cfc8bc] bg-[#fcfbf9] font-mono text-[12.5px] text-[#2c2f34]"
          />
        </div>
      )}

      {toolId === 'jpg-to-pdf' && (
        <div className="bg-white rounded-[14px] border border-[#e6e0d6] p-6 shadow-xs space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-[16px] font-bold text-[#2c2f34]">
                Images to Combine ({imgFiles.length})
              </h3>
              <p className="text-[13px] text-[#5c626b]">
                Supports JPG, PNG, and WebP images. Reorder before exporting.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="sejda-cta px-4 py-2 rounded-[6px] text-[13.5px] font-bold inline-flex items-center gap-1.5"
              >
                <ImagePlus className="size-4" />
                Add Images
              </button>
              <button
                type="button"
                onClick={async () => {
                  const samples = await buildSampleImageFiles();
                  await handleFiles(samples);
                }}
                className="px-3.5 py-2 rounded-[6px] border border-[#cfc8bc] text-[13px] font-bold text-[#1f7a4d] hover:bg-[#eaf7f0] inline-flex items-center gap-1.5"
              >
                <Sparkles className="size-3.5" />
                Try sample images
              </button>
            </div>
          </div>

          {imgFiles.length > 0 && (
            <ul className="divide-y divide-[#ece7de] border border-[#e6e0d6] rounded-[10px]">
              {imgFiles.map((f, idx) => (
                <li key={`${f.name}-${idx}`} className="flex items-center justify-between px-3.5 py-2.5 text-[13.5px]">
                  <span className="font-medium text-[#2c2f34] truncate">
                    {idx + 1}. {f.name}{' '}
                    <span className="text-[#5c626b] text-[12px] tabular-nums">
                      ({formatBytes(f.size)})
                    </span>
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={idx === 0}
                      aria-label={`Move ${f.name} up`}
                      onClick={() =>
                        setImgFiles((prev) => {
                          const next = [...prev];
                          [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                          return next;
                        })
                      }
                      className="p-1.5 rounded hover:bg-[#f3ede3] disabled:opacity-35"
                    >
                      <ArrowUp className="size-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === imgFiles.length - 1}
                      aria-label={`Move ${f.name} down`}
                      onClick={() =>
                        setImgFiles((prev) => {
                          const next = [...prev];
                          [next[idx + 1], next[idx]] = [next[idx], next[idx + 1]];
                          return next;
                        })
                      }
                      className="p-1.5 rounded hover:bg-[#f3ede3] disabled:opacity-35"
                    >
                      <ArrowDown className="size-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Remove ${f.name}`}
                      onClick={() => setImgFiles((prev) => prev.filter((_, i) => i !== idx))}
                      className="p-1.5 rounded text-[#c62f2f] hover:bg-red-50"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}

          <div className="flex flex-wrap gap-5 text-[13.5px]">
            <label className="flex items-center gap-2">
              <span className="font-bold">Page Size:</span>
              <select
                value={imgPageSize}
                onChange={(e) => setImgPageSize(e.target.value as PaperSizePreset)}
                className="px-2.5 py-1.5 rounded border border-[#cfc8bc] bg-white"
              >
                <option value="fit">Fit to image</option>
                <option value="a4">A4</option>
                <option value="letter">US Letter</option>
              </select>
            </label>
            <label className="flex items-center gap-2">
              <span className="font-bold">Orientation:</span>
              <select
                value={imgOrientation}
                onChange={(e) =>
                  setImgOrientation(e.target.value as 'auto' | 'portrait' | 'landscape')
                }
                className="px-2.5 py-1.5 rounded border border-[#cfc8bc] bg-white"
              >
                <option value="auto">Auto</option>
                <option value="portrait">Portrait</option>
                <option value="landscape">Landscape</option>
              </select>
            </label>
            <label className="flex items-center gap-2">
              <span className="font-bold">Margin:</span>
              <select
                value={imgMargin}
                onChange={(e) => setImgMargin(Number(e.target.value))}
                className="px-2.5 py-1.5 rounded border border-[#cfc8bc] bg-white"
              >
                <option value={0}>No margin</option>
                <option value={18}>Small margin</option>
                <option value={42}>Large margin</option>
              </select>
            </label>
          </div>
        </div>
      )}

      {toolId === 'word-to-pdf' && (
        <div className="bg-white rounded-[14px] border-2 border-dashed border-[#d8d0c3] p-8 text-center space-y-4">
          <FileType2 className="size-9 mx-auto text-[#7c3aed]" />
          {wordFile ? (
            <div className="space-y-1">
              <p className="text-[15px] font-bold text-[#2c2f34]">{wordFile.name}</p>
              <p className="text-[12.5px] text-[#5c626b] tabular-nums">
                {formatBytes(wordFile.size)}
              </p>
            </div>
          ) : (
            <p className="text-[14.5px] text-[#5c626b]">
              Upload a Microsoft Word (<code>.docx</code>) or text (<code>.txt</code>) document
            </p>
          )}
          <div className="flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="sejda-cta px-6 py-2.5 rounded-[6px] text-[14.5px] font-bold inline-flex items-center gap-2"
            >
              <Upload className="size-4" />
              {wordFile ? 'Choose another .docx' : 'Upload Word (.docx)'}
            </button>
            <button
              type="button"
              onClick={async () => {
                const sample = await buildSampleDocxFile();
                await handleFiles([sample]);
              }}
              className="px-4 py-2.5 rounded-[6px] border border-[#cfc8bc] bg-white text-[13.5px] font-bold text-[#1f7a4d] hover:bg-[#eaf7f0] inline-flex items-center gap-1.5"
            >
              <Sparkles className="size-4" />
              Try with sample .docx
            </button>
          </div>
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
            <Download className="size-4" /> Download PDF
          </button>
        </div>
      )}

      <div className="flex justify-center">
        <button
          type="button"
          disabled={busy}
          onClick={handleConvert}
          className="sejda-cta px-8 py-3 rounded-[6px] text-[16px] font-bold inline-flex items-center gap-2 disabled:opacity-60"
        >
          <Play className="size-4" />
          {busy ? 'Converting locally...' : 'Convert to PDF & Download'}
        </button>
      </div>
    </div>
  );
}
