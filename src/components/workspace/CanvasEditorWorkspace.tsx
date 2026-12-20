import { useEffect, useRef, useState } from 'react';
import {
  Check,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Circle,
  Download,
  EyeOff,
  Highlighter,
  Image as ImageIcon,
  PenLine,
  PenTool,
  Square,
  Stamp,
  Trash2,
  Type,
  X,
} from 'lucide-react';
import type { ToolId } from '../../data/tools';
import {
  formatBytes,
  renderPdfPageToCanvas,
  toPdfBlob,
  triggerBlobDownload,
  type LoadedPdf,
} from '../../lib/pdfCore';
import {
  applyEditorAnnotations,
  createFormFields,
  cropPdf,
  watermarkPdf,
  type EditorAnnotation,
  type EditorItemKind,
  type FormFieldSpec,
} from '../../lib/pdfClientTools';
import { redactPdfApi } from '../../lib/pdfApiClient';
import { SignatureModal } from './editor/SignatureModal';

interface CanvasEditorWorkspaceProps {
  toolId: ToolId;
  doc: LoadedPdf;
}

export function CanvasEditorWorkspace({ toolId, doc }: CanvasEditorWorkspaceProps) {
  const baseName = doc.name.replace(/\.pdf$/i, '');
  const [pageNum, setPageNum] = useState(1);
  const [canvasDims, setCanvasDims] = useState({ width: 820, height: 1061 });
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resultInfo, setResultInfo] = useState<{ blob: Blob; filename: string } | null>(null);

  // Editor & Fill-Sign state
  const [activeTool, setActiveTool] = useState<EditorItemKind>(
    toolId === 'fill-sign' ? 'signature' : 'text'
  );
  const [annotations, setAnnotations] = useState<EditorAnnotation[]>([]);
  const [selectedAnnId, setSelectedAnnId] = useState<string | null>(null);
  const [textInput, setTextInput] = useState('');
  const [fontSize, setFontSize] = useState(14);
  const [color, setColor] = useState('#1f2329');

  // Signature modal state
  const [sigModalOpen, setSigModalOpen] = useState(false);
  const [savedSigUrl, setSavedSigUrl] = useState<string | null>(null);

  // Freehand page drawing state
  const [drawingBox, setDrawingBox] = useState<{
    startX: number;
    startY: number;
    curX: number;
    curY: number;
  } | null>(null);

  // Create Forms state
  const [formFieldType, setFormFieldType] = useState<'text' | 'checkbox' | 'dropdown'>('text');
  const [formFieldName, setFormFieldName] = useState('field');
  const [formOptionsStr, setFormOptionsStr] = useState('Option A, Option B, Option C');
  const [formFields, setFormFields] = useState<FormFieldSpec[]>([]);

  // Crop state (normalized 0..1)
  const [cropBox, setCropBox] = useState({ x: 0.06, y: 0.06, w: 0.88, h: 0.88 });
  const [cropScope, setCropScope] = useState<'all' | 'current'>('all');

  // Redact state
  const [redactBoxes, setRedactBoxes] = useState<
    { id: string; page: number; x: number; y: number; w: number; h: number }[]
  >([]);

  // Watermark state
  const [wmKind, setWmKind] = useState<'text' | 'image'>('text');
  const [wmText, setWmText] = useState('CONFIDENTIAL');
  const [wmFontSize, setWmFontSize] = useState(42);
  const [wmOpacity, setWmOpacity] = useState(0.28);
  const [wmRotation, setWmRotation] = useState(-35);
  const [wmColor, setWmColor] = useState('#2e9e66');
  const [wmTiled, setWmTiled] = useState(false);
  const [wmImageBytes, setWmImageBytes] = useState<{ bytes: Uint8Array; type: 'png' | 'jpg'; preview: string } | null>(
    null
  );

  useEffect(() => {
    let cancelled = false;
    if (!canvasRef.current) return;
    renderPdfPageToCanvas(doc.bytes, pageNum, canvasRef.current, 1.3).then((dims) => {
      if (!cancelled) setCanvasDims(dims);
    });
    return () => {
      cancelled = true;
    };
  }, [doc, pageNum]);

  const toNormalized = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = overlayRef.current?.getBoundingClientRect();
    if (!rect) return { nx: 0, ny: 0 };
    const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    return { nx, ny };
  };

  const handleOverlayMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (toolId === 'watermark') return;
    const { nx, ny } = toNormalized(e);

    if (toolId === 'pdf-editor' || toolId === 'fill-sign') {
      if (activeTool === 'text' || activeTool === 'checkmark') {
        const ann: EditorAnnotation = {
          id: `ann-${Date.now()}`,
          page: pageNum,
          kind: activeTool,
          x: nx,
          y: ny,
          w: activeTool === 'checkmark' ? 0.05 : 0.25,
          h: 0.05,
          text: activeTool === 'text' ? textInput : '✓',
          fontSize,
          color,
        };
        setAnnotations((prev) => [...prev, ann]);
        setSelectedAnnId(ann.id);
        return;
      }
      if (activeTool === 'signature') {
        if (!savedSigUrl) {
          setSigModalOpen(true);
          return;
        }
        const ann: EditorAnnotation = {
          id: `ann-${Date.now()}`,
          page: pageNum,
          kind: 'signature',
          x: Math.max(0, nx - 0.11),
          y: Math.max(0, ny - 0.04),
          w: 0.22,
          h: 0.08,
          dataUrl: savedSigUrl,
        };
        setAnnotations((prev) => [...prev, ann]);
        setSelectedAnnId(ann.id);
        return;
      }
      if (
        activeTool === 'whiteout' ||
        activeTool === 'highlight' ||
        activeTool === 'rect' ||
        activeTool === 'circle'
      ) {
        setDrawingBox({ startX: nx, startY: ny, curX: nx, curY: ny });
      }
    } else if (toolId === 'create-forms' || toolId === 'crop' || toolId === 'redact') {
      setDrawingBox({ startX: nx, startY: ny, curX: nx, curY: ny });
    }
  };

  const handleOverlayMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!drawingBox) return;
    const { nx, ny } = toNormalized(e);
    setDrawingBox((prev) => (prev ? { ...prev, curX: nx, curY: ny } : null));
  };

  const handleOverlayMouseUp = () => {
    if (!drawingBox) return;
    const x = Math.min(drawingBox.startX, drawingBox.curX);
    const y = Math.min(drawingBox.startY, drawingBox.curY);
    const w = Math.max(0.03, Math.abs(drawingBox.curX - drawingBox.startX));
    const h = Math.max(0.025, Math.abs(drawingBox.curY - drawingBox.startY));
    setDrawingBox(null);

    if (toolId === 'crop') {
      if (w > 0.05 && h > 0.05) setCropBox({ x, y, w, h });
      return;
    }

    if (toolId === 'redact') {
      setRedactBoxes((prev) => [
        ...prev,
        { id: `red-${Date.now()}`, page: pageNum, x, y, w, h },
      ]);
      return;
    }

    if (toolId === 'create-forms') {
      setFormFields((prev) => [
        ...prev,
        {
          id: `fld-${Date.now()}`,
          page: pageNum,
          type: formFieldType,
          name: formFieldName || formFieldType,
          x,
          y,
          w: formFieldType === 'checkbox' ? 0.035 : Math.max(0.16, w),
          h: formFieldType === 'checkbox' ? 0.03 : Math.max(0.035, h),
          options: formOptionsStr.split(',').map((s) => s.trim()).filter(Boolean),
        },
      ]);
      return;
    }

    if (
      activeTool === 'whiteout' ||
      activeTool === 'highlight' ||
      activeTool === 'rect' ||
      activeTool === 'circle'
    ) {
      const ann: EditorAnnotation = {
        id: `ann-${Date.now()}`,
        page: pageNum,
        kind: activeTool,
        x,
        y,
        w,
        h,
        color,
      };
      setAnnotations((prev) => [...prev, ann]);
      setSelectedAnnId(ann.id);
    }
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result);
      const ann: EditorAnnotation = {
        id: `ann-${Date.now()}`,
        page: pageNum,
        kind: 'image',
        x: 0.3,
        y: 0.3,
        w: 0.25,
        h: 0.16,
        dataUrl,
      };
      setAnnotations((prev) => [...prev, ann]);
      setSelectedAnnId(ann.id);
    };
    reader.readAsDataURL(file);
  };

  const handleExport = async () => {
    setBusy(true);
    setError(null);
    setResultInfo(null);
    try {
      let blob: Blob;
      let filename = `${baseName}-edited.pdf`;

      if (toolId === 'pdf-editor' || toolId === 'fill-sign') {
        const out = await applyEditorAnnotations(doc.bytes, annotations);
        blob = toPdfBlob(out);
        filename = toolId === 'fill-sign' ? `${baseName}-signed.pdf` : `${baseName}-edited.pdf`;
      } else if (toolId === 'create-forms') {
        if (formFields.length === 0) {
          throw new Error('Click and drag on the page to place at least one form field.');
        }
        const out = await createFormFields(doc.bytes, formFields);
        blob = toPdfBlob(out);
        filename = `${baseName}-fillable.pdf`;
      } else if (toolId === 'crop') {
        const out = await cropPdf(
          doc.bytes,
          cropBox,
          cropScope === 'current' ? [pageNum] : undefined
        );
        blob = toPdfBlob(out);
        filename = `${baseName}-cropped.pdf`;
      } else if (toolId === 'redact') {
        if (redactBoxes.length === 0) {
          throw new Error('Drag across any text or area on the page to mark a redaction box.');
        }
        blob = await redactPdfApi(doc.file, redactBoxes);
        filename = `${baseName}-redacted.pdf`;
      } else if (toolId === 'watermark') {
        const out = await watermarkPdf(doc.bytes, {
          kind: wmKind,
          text: wmText,
          fontSize: wmFontSize,
          opacity: wmOpacity,
          rotation: wmRotation,
          colorHex: wmColor,
          tiled: wmTiled,
          imageBytes: wmImageBytes?.bytes,
          imageType: wmImageBytes?.type,
        });
        blob = toPdfBlob(out);
        filename = `${baseName}-watermarked.pdf`;
      } else {
        throw new Error('Unsupported canvas tool');
      }

      setResultInfo({ blob, filename });
      triggerBlobDownload(blob, filename);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to process PDF.');
    } finally {
      setBusy(false);
    }
  };

  const selectedAnn = annotations.find((a) => a.id === selectedAnnId);

  return (
    <div className="space-y-4">
      {/* Tool-specific top toolbar */}
      <div className="bg-white rounded-[12px] border border-[#e6e0d6] p-3.5 shadow-xs flex flex-wrap items-center justify-between gap-3">
        {(toolId === 'pdf-editor' || toolId === 'fill-sign') && (
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'text', label: 'Text', icon: Type },
              { id: 'signature', label: 'Sign', icon: PenTool },
              { id: 'checkmark', label: 'Check', icon: Check },
              ...(toolId === 'pdf-editor'
                ? [
                    { id: 'whiteout', label: 'Whiteout', icon: Square },
                    { id: 'highlight', label: 'Highlight', icon: Highlighter },
                    { id: 'rect', label: 'Rect', icon: Square },
                    { id: 'circle', label: 'Ellipse', icon: Circle },
                  ]
                : []),
            ].map((item) => {
              const Icon = item.icon;
              const isAct = activeTool === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTool(item.id as EditorItemKind)}
                  className={`px-2.5 py-1.5 rounded-[6px] text-[13px] font-bold inline-flex items-center gap-1.5 ${
                    isAct
                      ? 'bg-[#2e9e66] text-white'
                      : 'bg-[#f8f5ef] text-[#2c2f34] hover:bg-[#efe8dc]'
                  }`}
                >
                  <Icon className="size-3.5" />
                  {item.label}
                </button>
              );
            })}

            <label className="px-2.5 py-1.5 rounded-[6px] text-[13px] font-bold inline-flex items-center gap-1.5 bg-[#f8f5ef] text-[#2c2f34] hover:bg-[#efe8dc] cursor-pointer">
              <ImageIcon className="size-3.5" />
              Image
              <input type="file" accept="image/png,image/jpeg" className="sr-only" onChange={handleImageUpload} />
            </label>

            {activeTool === 'signature' && (
              <button
                type="button"
                onClick={() => setSigModalOpen(true)}
                className="px-2.5 py-1.5 rounded-[6px] text-[12.5px] font-bold border border-[#2e9e66] text-[#1f7a4d]"
              >
                <PenLine className="size-3.5 inline mr-1" />
                {savedSigUrl ? 'Change Signature' : 'Create Signature'}
              </button>
            )}
          </div>
        )}

        {toolId === 'create-forms' && (
          <div className="flex flex-wrap items-center gap-2 text-[13px]">
            {(
              [
                { id: 'text', label: 'Text Input' },
                { id: 'checkbox', label: 'Checkbox' },
                { id: 'dropdown', label: 'Dropdown' },
              ] as const
            ).map((ft) => (
              <button
                key={ft.id}
                type="button"
                onClick={() => setFormFieldType(ft.id)}
                className={`px-3 py-1.5 rounded-[6px] font-bold inline-flex items-center gap-1.5 ${
                  formFieldType === ft.id ? 'bg-[#2e9e66] text-white' : 'bg-[#f8f5ef] text-[#2c2f34]'
                }`}
              >
                <CheckSquare className="size-3.5" />
                {ft.label}
              </button>
            ))}
            <input
              type="text"
              value={formFieldName}
              onChange={(e) => setFormFieldName(e.target.value)}
              placeholder="Field name"
              className="px-2.5 py-1.5 rounded border border-[#cfc8bc] w-32"
            />
            {formFieldType === 'dropdown' && (
              <input
                type="text"
                value={formOptionsStr}
                onChange={(e) => setFormOptionsStr(e.target.value)}
                placeholder="Comma options"
                className="px-2.5 py-1.5 rounded border border-[#cfc8bc] w-48"
              />
            )}
          </div>
        )}

        {toolId === 'crop' && (
          <div className="flex flex-wrap items-center gap-3 text-[13px]">
            <span className="font-bold text-[#2c2f34]">Drag on page or set margins (%):</span>
            <label className="flex items-center gap-1">
              X:
              <input
                type="number"
                min={0}
                max={80}
                value={Math.round(cropBox.x * 100)}
                onChange={(e) => setCropBox((b) => ({ ...b, x: Number(e.target.value) / 100 }))}
                className="w-14 px-2 py-1 border border-[#cfc8bc] rounded"
              />
            </label>
            <label className="flex items-center gap-1">
              Y:
              <input
                type="number"
                min={0}
                max={80}
                value={Math.round(cropBox.y * 100)}
                onChange={(e) => setCropBox((b) => ({ ...b, y: Number(e.target.value) / 100 }))}
                className="w-14 px-2 py-1 border border-[#cfc8bc] rounded"
              />
            </label>
            <label className="flex items-center gap-1">
              W:
              <input
                type="number"
                min={10}
                max={100}
                value={Math.round(cropBox.w * 100)}
                onChange={(e) => setCropBox((b) => ({ ...b, w: Number(e.target.value) / 100 }))}
                className="w-14 px-2 py-1 border border-[#cfc8bc] rounded"
              />
            </label>
            <label className="flex items-center gap-1">
              H:
              <input
                type="number"
                min={10}
                max={100}
                value={Math.round(cropBox.h * 100)}
                onChange={(e) => setCropBox((b) => ({ ...b, h: Number(e.target.value) / 100 }))}
                className="w-14 px-2 py-1 border border-[#cfc8bc] rounded"
              />
            </label>
            <select
              value={cropScope}
              onChange={(e) => setCropScope(e.target.value as 'all' | 'current')}
              className="px-2.5 py-1.5 border border-[#cfc8bc] rounded bg-white"
            >
              <option value="all">All pages</option>
              <option value="current">Current page only</option>
            </select>
          </div>
        )}

        {toolId === 'redact' && (
          <div className="flex items-center gap-3 text-[13.5px]">
            <EyeOff className="size-4 text-[#4d6780]" />
            <span className="font-bold text-[#2c2f34]">
              Drag rectangles over sensitive content ({redactBoxes.length} marked)
            </span>
            {redactBoxes.length > 0 && (
              <button
                type="button"
                onClick={() => setRedactBoxes([])}
                className="text-[#c62f2f] underline text-[12.5px]"
              >
                Clear all
              </button>
            )}
          </div>
        )}

        {toolId === 'watermark' && (
          <div className="flex flex-wrap items-center gap-3 text-[13px]">
            <Stamp className="size-4 text-[#4d6780]" />
            <select
              value={wmKind}
              onChange={(e) => setWmKind(e.target.value as 'text' | 'image')}
              className="px-2.5 py-1.5 border border-[#cfc8bc] rounded bg-white font-bold"
            >
              <option value="text">Text Watermark</option>
              <option value="image">Image Watermark</option>
            </select>
            {wmKind === 'text' ? (
              <>
                <input
                  type="text"
                  value={wmText}
                  onChange={(e) => setWmText(e.target.value)}
                  className="px-2.5 py-1.5 border border-[#cfc8bc] rounded w-40"
                />
                <input
                  type="color"
                  value={wmColor}
                  onChange={(e) => setWmColor(e.target.value)}
                  aria-label="Watermark color"
                />
                <label className="flex items-center gap-1">
                  Size
                  <input
                    type="number"
                    min={12}
                    max={120}
                    value={wmFontSize}
                    onChange={(e) => setWmFontSize(Number(e.target.value))}
                    className="w-16 px-2 py-1 border border-[#cfc8bc] rounded"
                  />
                </label>
              </>
            ) : (
              <label className="px-3 py-1.5 rounded bg-[#f8f5ef] border border-[#cfc8bc] cursor-pointer font-bold">
                Choose PNG/JPG
                <input
                  type="file"
                  accept="image/png,image/jpeg"
                  className="sr-only"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    const bytes = new Uint8Array(await f.arrayBuffer());
                    const preview = URL.createObjectURL(f);
                    setWmImageBytes({
                      bytes,
                      type: f.type.includes('png') ? 'png' : 'jpg',
                      preview,
                    });
                  }}
                />
              </label>
            )}
            <label className="flex items-center gap-1.5">
              Opacity
              <input
                type="range"
                min={0.1}
                max={0.9}
                step={0.05}
                value={wmOpacity}
                onChange={(e) => setWmOpacity(Number(e.target.value))}
              />
            </label>
            <label className="flex items-center gap-1.5">
              Angle
              <input
                type="number"
                min={-90}
                max={90}
                value={wmRotation}
                onChange={(e) => setWmRotation(Number(e.target.value))}
                className="w-16 px-2 py-1 border border-[#cfc8bc] rounded"
              />
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={wmTiled}
                onChange={(e) => setWmTiled(e.target.checked)}
              />
              Tile
            </label>
          </div>
        )}

        {/* Page switcher */}
        <div className="flex items-center gap-2 text-[13px] tabular-nums ml-auto">
          <button
            type="button"
            disabled={pageNum <= 1}
            onClick={() => setPageNum((p) => Math.max(1, p - 1))}
            className="p-1.5 rounded border border-[#cfc8bc] disabled:opacity-40"
            aria-label="Previous page"
          >
            <ChevronLeft className="size-4" />
          </button>
          <span className="font-bold">
            Page {pageNum} / {doc.pageCount}
          </span>
          <button
            type="button"
            disabled={pageNum >= doc.pageCount}
            onClick={() => setPageNum((p) => Math.min(doc.pageCount, p + 1))}
            className="p-1.5 rounded border border-[#cfc8bc] disabled:opacity-40"
            aria-label="Next page"
          >
            <ChevronRight className="size-4" />
          </button>
        </div>
      </div>

      {/* Text properties bar for editor */}
      {(toolId === 'pdf-editor' || toolId === 'fill-sign') && activeTool === 'text' && (
        <div className="bg-[#f8f5ef] rounded-[10px] border border-[#e6e0d6] px-4 py-2.5 flex flex-wrap items-center gap-3 text-[13px]">
          <span className="font-bold text-[#2c2f34]">Click anywhere on the page to place text:</span>
          <input
            type="text"
            value={selectedAnn?.kind === 'text' ? selectedAnn.text || '' : textInput}
            onChange={(e) => {
              const val = e.target.value;
              setTextInput(val);
              if (selectedAnn?.kind === 'text') {
                setAnnotations((prev) =>
                  prev.map((a) => (a.id === selectedAnn.id ? { ...a, text: val } : a))
                );
              }
            }}
            className="px-2.5 py-1 rounded border border-[#cfc8bc] bg-white w-56"
          />
          <input
            type="number"
            min={8}
            max={64}
            value={fontSize}
            onChange={(e) => setFontSize(Number(e.target.value))}
            className="w-16 px-2 py-1 rounded border border-[#cfc8bc] bg-white"
          />
          <input type="color" value={color} onChange={(e) => setColor(e.target.value)} />
          {selectedAnn && (
            <button
              type="button"
              onClick={() => {
                setAnnotations((prev) => prev.filter((a) => a.id !== selectedAnn.id));
                setSelectedAnnId(null);
              }}
              className="ml-auto inline-flex items-center gap-1 text-[#c62f2f] font-bold"
            >
              <Trash2 className="size-3.5" /> Remove selected
            </button>
          )}
        </div>
      )}

      {/* Interactive PDF Page Stage */}
      <div className="bg-[#e8e1d5] rounded-[12px] p-4 sm:p-6 flex justify-center overflow-auto border border-[#dcd4c6]">
        <div
          className="relative shadow-md bg-white select-none"
          style={{ width: canvasDims.width, height: canvasDims.height }}
        >
          <canvas ref={canvasRef} className="block w-full h-full" />

          {/* Interactive overlay layer */}
          <div
            ref={overlayRef}
            onMouseDown={handleOverlayMouseDown}
            onMouseMove={handleOverlayMouseMove}
            onMouseUp={handleOverlayMouseUp}
            className="absolute inset-0 cursor-crosshair overflow-hidden"
          >
            {/* Editor / Fill-Sign annotations for current page */}
            {annotations
              .filter((a) => a.page === pageNum)
              .map((a) => (
                <div
                  key={a.id}
                  onMouseDown={(e) => {
                    e.stopPropagation();
                    setSelectedAnnId(a.id);
                  }}
                  style={{
                    left: `${a.x * 100}%`,
                    top: `${a.y * 100}%`,
                    width: `${a.w * 100}%`,
                    height: `${a.h * 100}%`,
                  }}
                  className={`absolute group ${
                    selectedAnnId === a.id ? 'ring-2 ring-[#2e9e66]' : ''
                  }`}
                >
                  {a.kind === 'text' && (
                    <span
                      style={{ fontSize: `${(a.fontSize || 14) * 1.25}px`, color: a.color }}
                      className="font-sans leading-none whitespace-nowrap"
                    >
                      {a.text}
                    </span>
                  )}
                  {a.kind === 'checkmark' && (
                    <span className="text-[#2e9e66] font-bold text-xl leading-none">✓</span>
                  )}
                  {a.kind === 'whiteout' && <div className="w-full h-full bg-white border border-gray-200" />}
                  {a.kind === 'highlight' && <div className="w-full h-full bg-yellow-300/45" />}
                  {a.kind === 'rect' && (
                    <div
                      className="w-full h-full border-2"
                      style={{ borderColor: a.color || '#1f2937' }}
                    />
                  )}
                  {a.kind === 'circle' && (
                    <div
                      className="w-full h-full border-2 rounded-full"
                      style={{ borderColor: a.color || '#1f2937' }}
                    />
                  )}
                  {(a.kind === 'signature' || a.kind === 'image') && a.dataUrl && (
                    <img src={a.dataUrl} alt="" className="w-full h-full object-contain pointer-events-none" />
                  )}
                  <button
                    type="button"
                    aria-label="Remove annotation"
                    onClick={(e) => {
                      e.stopPropagation();
                      setAnnotations((prev) => prev.filter((item) => item.id !== a.id));
                    }}
                    className="hidden group-hover:flex absolute -top-2.5 -right-2.5 size-5 rounded-full bg-[#c62f2f] text-white items-center justify-center text-[10px]"
                  >
                    <X className="size-3" />
                  </button>
                </div>
              ))}

            {/* Form fields for current page */}
            {toolId === 'create-forms' &&
              formFields
                .filter((f) => f.page === pageNum)
                .map((f) => (
                  <div
                    key={f.id}
                    style={{
                      left: `${f.x * 100}%`,
                      top: `${f.y * 100}%`,
                      width: `${f.w * 100}%`,
                      height: `${f.h * 100}%`,
                    }}
                    className="absolute border-2 border-[#1f85de] bg-[#e2f1fc]/65 rounded flex items-center px-1.5 text-[11px] font-bold text-[#1f85de]"
                  >
                    <span className="truncate">
                      {f.type === 'checkbox' ? '☑' : `${f.name} (${f.type})`}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setFormFields((prev) => prev.filter((x) => x.id !== f.id));
                      }}
                      className="ml-auto text-[#c62f2f]"
                    >
                      ×
                    </button>
                  </div>
                ))}

            {/* Crop rectangle overlay */}
            {toolId === 'crop' && (
              <div
                style={{
                  left: `${cropBox.x * 100}%`,
                  top: `${cropBox.y * 100}%`,
                  width: `${cropBox.w * 100}%`,
                  height: `${cropBox.h * 100}%`,
                }}
                className="absolute border-2 border-dashed border-[#2e9e66] bg-[#2e9e66]/10 pointer-events-none"
              />
            )}

            {/* Redact rectangles */}
            {toolId === 'redact' &&
              redactBoxes
                .filter((b) => b.page === pageNum)
                .map((b) => (
                  <div
                    key={b.id}
                    style={{
                      left: `${b.x * 100}%`,
                      top: `${b.y * 100}%`,
                      width: `${b.w * 100}%`,
                      height: `${b.h * 100}%`,
                    }}
                    className="absolute bg-black/85 border border-red-400 group"
                  >
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setRedactBoxes((prev) => prev.filter((x) => x.id !== b.id));
                      }}
                      className="hidden group-hover:flex absolute -top-2 -right-2 size-5 rounded-full bg-[#c62f2f] text-white items-center justify-center"
                    >
                      <X className="size-3" />
                    </button>
                  </div>
                ))}

            {/* Watermark live preview */}
            {toolId === 'watermark' && (
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                {wmKind === 'text' ? (
                  <span
                    style={{
                      fontSize: `${wmFontSize}px`,
                      opacity: wmOpacity,
                      color: wmColor,
                      transform: `rotate(${-wmRotation}deg)`,
                    }}
                    className="font-bold select-none"
                  >
                    {wmText}
                  </span>
                ) : (
                  wmImageBytes && (
                    <img
                      src={wmImageBytes.preview}
                      alt=""
                      style={{ opacity: wmOpacity, transform: `rotate(${-wmRotation}deg)` }}
                      className="max-w-[45%] max-h-[45%] object-contain"
                    />
                  )
                )}
              </div>
            )}

            {/* Active drag selection box */}
            {drawingBox && (
              <div
                style={{
                  left: `${Math.min(drawingBox.startX, drawingBox.curX) * 100}%`,
                  top: `${Math.min(drawingBox.startY, drawingBox.curY) * 100}%`,
                  width: `${Math.abs(drawingBox.curX - drawingBox.startX) * 100}%`,
                  height: `${Math.abs(drawingBox.curY - drawingBox.startY) * 100}%`,
                }}
                className="absolute border-2 border-[#2e9e66] bg-[#2e9e66]/15 pointer-events-none"
              />
            )}
          </div>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-[8px] bg-red-50 border border-red-200 text-[#c62f2f] text-[13.5px]">
          {error}
        </div>
      )}

      {resultInfo && (
        <div className="p-4 rounded-[10px] bg-[#eaf7f0] border border-[#b7e4cb] flex flex-wrap items-center justify-between gap-3">
          <span className="text-[14px] font-bold text-[#1f7a4d]">
            Saved {resultInfo.filename} ({formatBytes(resultInfo.blob.size)})
          </span>
          <button
            type="button"
            onClick={() => triggerBlobDownload(resultInfo.blob, resultInfo.filename)}
            className="sejda-cta px-4 py-2 rounded-[6px] text-[13.5px] font-bold inline-flex items-center gap-1.5"
          >
            <Download className="size-4" /> Download again
          </button>
        </div>
      )}

      <div className="flex justify-center pt-1">
        <button
          type="button"
          disabled={busy}
          onClick={handleExport}
          className="sejda-cta px-8 py-3 rounded-[6px] text-[16px] font-bold inline-flex items-center gap-2 disabled:opacity-60"
        >
          <Download className="size-4" />
          {busy ? 'Applying changes...' : 'Apply changes & Download'}
        </button>
      </div>

      {/* Signature Modal (shared with PDF Editor) */}
      <SignatureModal
        open={sigModalOpen}
        onClose={() => setSigModalOpen(false)}
        onUseSignature={(dataUrl) => {
          setSavedSigUrl(dataUrl);
          setSigModalOpen(false);
          setActiveTool('signature');
        }}
      />
    </div>
  );
}
