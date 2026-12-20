import { useRef, useState } from 'react';
import { ArrowLeft, FilePlus2, RotateCcw, Sparkles, Upload } from 'lucide-react';
import { TOOLS, type ToolId } from '../../data/tools';
import {
  createBlankPdfFile,
  createSamplePdfFile,
  imageFileToPdfBytes,
  loadPdfFile,
  toPdfFile,
  type LoadedPdf,
  type SampleKind,
} from '../../lib/pdfCore';
import { ToolIcon } from '../ToolIcon';
import { PageGridWorkspace } from './PageGridWorkspace';
import { CanvasEditorWorkspace } from './CanvasEditorWorkspace';
import { ConversionSecurityWorkspace } from './ConversionSecurityWorkspace';
import { ConvertToPdfWorkspace } from './ConvertToPdfWorkspace';
import { OtherPdfToolsWorkspace } from './OtherPdfToolsWorkspace';
import { SejdaPdfEditor } from './editor/SejdaPdfEditor';

interface ToolWorkspaceProps {
  toolId: ToolId;
  onBackHome: () => void;
}

const PAGE_GRID_TOOLS = new Set<ToolId>([
  'merge',
  'alternate-mix',
  'organize',
  'delete-pages',
  'extract-pages',
  'split',
  'split-by-pages',
  'split-by-bookmarks',
  'split-in-half',
  'split-by-size',
  'split-by-text',
]);

const CANVAS_EDITOR_TOOLS = new Set<ToolId>([
  'create-forms',
  'crop',
  'redact',
  'watermark',
]);

const CONVERT_TO_PDF_TOOLS = new Set<ToolId>([
  'html-to-pdf',
  'jpg-to-pdf',
  'word-to-pdf',
]);

const OTHER_PDF_TOOLS = new Set<ToolId>([
  'bates-numbering',
  'create-bookmarks',
  'edit-metadata',
  'extract-images',
  'extract-text',
  'grayscale',
  'header-footer',
  'n-up',
  'page-numbers',
  'rename',
  'repair',
  'resize',
  'rotate',
  'remove-annotations',
]);

function getRecommendedSampleKind(toolId: ToolId): SampleKind {
  if (toolId === 'split-in-half') return 'two-up';
  if (toolId === 'pdf-to-excel') return 'table';
  if (toolId === 'deskew') return 'skewed';
  if (toolId === 'flatten') return 'form';
  return 'standard';
}

export function ToolWorkspace({ toolId, onBackHome }: ToolWorkspaceProps) {
  const tool = TOOLS[toolId];
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [docs, setDocs] = useState<LoadedPdf[]>([]);
  const [loading, setLoading] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const ingestFiles = async (files: FileList | File[]) => {
    setLoading(true);
    setError(null);
    try {
      const loadedList: LoadedPdf[] = [];
      for (const file of Array.from(files)) {
        let targetFile = file;
        if (file.type.startsWith('image/')) {
          const pdfBytes = await imageFileToPdfBytes(file);
          targetFile = toPdfFile(pdfBytes, `${file.name}.pdf`);
        }
        const loaded = await loadPdfFile(targetFile);
        if (loaded.isEncrypted && toolId !== 'unlock') {
          throw new Error(
            `"${loaded.name}" is password-protected. Use the Unlock tool first to remove its password.`
          );
        }
        loadedList.push(loaded);
      }
      setDocs((prev) => (tool.multipleFiles ? [...prev, ...loadedList] : loadedList.slice(0, 1)));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load PDF file.');
    } finally {
      setLoading(false);
    }
  };

  const handleLoadSample = async () => {
    const kind = getRecommendedSampleKind(toolId);
    const sample1 = await createSamplePdfFile(kind);
    if (toolId === 'merge' || toolId === 'alternate-mix') {
      const sample2 = await createSamplePdfFile('table');
      await ingestFiles([sample1, sample2]);
    } else {
      await ingestFiles([sample1]);
    }
  };

  const handleReset = () => {
    setDocs([]);
    setError(null);
  };

  // Full-screen continuous HD editor when PDF Editor or Fill & Sign has a document loaded
  if ((toolId === 'pdf-editor' || toolId === 'fill-sign') && docs.length > 0) {
    return <SejdaPdfEditor doc={docs[0]} toolId={toolId} onStartOver={handleReset} />;
  }

  return (
    <main className="min-h-[calc(100dvh-64px)] bg-[#f3ede3] pb-16">
      {/* White Top Tool Header */}
      <section className="bg-white pt-8 pb-6 relative overflow-hidden">
        <div className="max-w-[960px] mx-auto px-4 sm:px-6 relative z-10">
          <div className="flex items-center justify-between gap-4 mb-5">
            <button
              type="button"
              onClick={onBackHome}
              className="inline-flex items-center gap-1.5 text-[13.5px] font-bold text-[#5c626b] hover:text-[#2c2f34]"
            >
              <ArrowLeft className="size-4" />
              All PDF tools
            </button>
            {docs.length > 0 && (
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center gap-1.5 text-[13px] font-bold text-[#5c626b] hover:text-[#c62f2f]"
              >
                <RotateCcw className="size-3.5" />
                Start over
              </button>
            )}
          </div>

          <div className="text-center max-w-xl mx-auto">
            {toolId === 'pdf-editor' ? (
              <>
                <h1 className="text-[30px] sm:text-[36px] font-bold text-[#2c2f34] inline-flex items-start justify-center gap-1">
                  <span>Online PDF editor</span>
                  <sup className="text-[11px] font-bold text-[#6d727b] mt-1">BETA</sup>
                </h1>
                <p className="mt-1.5 text-[17px] text-[#787d86]">
                  Edit PDF files for free. Fill &amp; sign PDF
                </p>
              </>
            ) : (
              <>
                <div className="inline-flex items-center gap-3 justify-center">
                  <ToolIcon
                    iconName={tool.iconName}
                    badgeBg={tool.badgeBg}
                    iconColor={tool.iconColor}
                    size="lg"
                  />
                  <h1 className="text-[28px] sm:text-[34px] font-bold text-[#2c2f34]">
                    {tool.title}
                  </h1>
                </div>
                <p className="mt-2 text-[16px] text-[#5c626b] text-pretty">{tool.description}</p>
              </>
            )}
          </div>
        </div>
      </section>

      {/* Soft curve divider */}
      <div className="w-full h-10 bg-white overflow-hidden">
        <svg viewBox="0 0 1440 50" preserveAspectRatio="none" className="w-full h-full block">
          <path d="M0,10 C420,52 1020,52 1440,10 L1440,50 L0,50 Z" fill="#f3ede3" />
        </svg>
      </div>

      {/* Workspace Container */}
      <section className="max-w-[1060px] mx-auto px-4 sm:px-6 pt-4">
        {CONVERT_TO_PDF_TOOLS.has(toolId) ? (
          <ConvertToPdfWorkspace
            toolId={toolId as 'html-to-pdf' | 'jpg-to-pdf' | 'word-to-pdf'}
          />
        ) : docs.length === 0 ? (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              if (e.dataTransfer.files?.length) ingestFiles(e.dataTransfer.files);
            }}
            className={`bg-white rounded-[14px] border-2 border-dashed p-10 sm:p-14 text-center transition-colors shadow-xs ${
              dragActive ? 'border-[#2e9e66] bg-[#eaf7f0]' : 'border-[#d8d0c3]'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              multiple={Boolean(tool.multipleFiles)}
              accept={tool.acceptsImages ? '.pdf,image/png,image/jpeg' : '.pdf'}
              className="sr-only"
              onChange={(e) => e.target.files?.length && ingestFiles(e.target.files)}
            />

            <button
              type="button"
              disabled={loading}
              onClick={() => fileInputRef.current?.click()}
              className="sejda-cta px-8 py-3.5 rounded-[6px] text-[17px] font-bold inline-flex items-center gap-2.5 disabled:opacity-60"
            >
              <Upload className="size-5" />
              {loading
                ? 'Reading PDF locally...'
                : tool.multipleFiles
                ? 'Upload PDF files'
                : 'Upload PDF files'}
            </button>

            <p className="mt-4 text-[14px] text-[#5c626b]">
              or drag and drop your {tool.multipleFiles ? 'PDFs' : 'PDF'} here
            </p>

            <div className="mt-5 flex flex-wrap items-center justify-center gap-5">
              <button
                type="button"
                onClick={handleLoadSample}
                className="inline-flex items-center gap-1.5 text-[13.5px] font-bold text-[#1f7a4d] hover:underline"
              >
                <Sparkles className="size-4" />
                Try with a sample PDF
              </button>

              {(toolId === 'pdf-editor' || toolId === 'fill-sign') && (
                <button
                  type="button"
                  onClick={async () => {
                    const blank = await createBlankPdfFile();
                    await ingestFiles([blank]);
                  }}
                  className="inline-flex items-center gap-1.5 text-[13.5px] font-bold text-[#1f85de] hover:underline"
                >
                  <FilePlus2 className="size-4" />
                  or start with a blank document
                </button>
              )}
            </div>

            <p className="mt-6 text-[12px] text-[#787d86]">
              100% private &amp; local — your files stay on this machine and are never uploaded to external servers.
            </p>

            {error && (
              <div className="mt-5 max-w-md mx-auto p-3 rounded-lg bg-red-50 border border-red-200 text-[#c62f2f] text-[13.5px]">
                {error}
              </div>
            )}
          </div>
        ) : PAGE_GRID_TOOLS.has(toolId) ? (
          <PageGridWorkspace
            toolId={toolId}
            docs={docs}
            onAddMoreFiles={(fl) => ingestFiles(fl)}
            onRemoveDoc={(id) => setDocs((prev) => prev.filter((d) => d.id !== id))}
            onReorderDocs={(from, to) =>
              setDocs((prev) => {
                const next = [...prev];
                const [moved] = next.splice(from, 1);
                next.splice(to, 0, moved);
                return next;
              })
            }
          />
        ) : CANVAS_EDITOR_TOOLS.has(toolId) ? (
          <CanvasEditorWorkspace toolId={toolId} doc={docs[0]} />
        ) : OTHER_PDF_TOOLS.has(toolId) ? (
          <OtherPdfToolsWorkspace toolId={toolId} doc={docs[0]} />
        ) : (
          <ConversionSecurityWorkspace toolId={toolId} doc={docs[0]} />
        )}
      </section>
    </main>
  );
}
