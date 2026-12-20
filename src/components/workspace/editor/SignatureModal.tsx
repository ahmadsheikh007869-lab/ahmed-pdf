import { useEffect, useRef, useState } from 'react';
import { Upload, X } from 'lucide-react';

interface SignatureModalProps {
  open: boolean;
  onClose: () => void;
  onUseSignature: (dataUrl: string) => void;
}

const TYPED_STYLES = [
  { id: 'script', label: 'Brush Script', font: 'italic 54px "Brush Script MT", "Apple Chancery", Georgia, cursive' },
  { id: 'snell', label: 'Classic Cursive', font: 'italic 50px "Snell Roundhand", "Zapfino", Georgia, serif' },
  { id: 'georgia', label: 'Editorial Italic', font: 'italic 46px Georgia, "Times New Roman", serif' },
  { id: 'clean', label: 'Clean Sans', font: '600 40px "Atkinson Hyperlegible", system-ui, sans-serif' },
];

const INK_COLORS = ['#111827', '#1d3557', '#1f7a4d'];

export function SignatureModal({ open, onClose, onUseSignature }: SignatureModalProps) {
  const [tab, setTab] = useState<'draw' | 'type' | 'upload'>('draw');
  const [inkColor, setInkColor] = useState('#1d3557');
  const [hasDrawn, setHasDrawn] = useState(false);
  const [isDrawing, setIsDrawing] = useState(false);
  const [typedName, setTypedName] = useState('Alex Morgan');
  const [selectedStyleIdx, setSelectedStyleIdx] = useState(0);
  const [uploadedPreview, setUploadedPreview] = useState<string | null>(null);
  const padRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!open) return;
    setHasDrawn(false);
    setUploadedPreview(null);
  }, [open]);

  if (!open) return null;

  const clearPad = () => {
    const c = padRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    ctx?.clearRect(0, 0, c.width, c.height);
    setHasDrawn(false);
  };

  const getPos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const c = padRef.current!;
    const r = c.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left) / r.width) * c.width,
      y: ((e.clientY - r.top) / r.height) * c.height,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const c = padRef.current;
    const ctx = c?.getContext('2d');
    if (!c || !ctx) return;
    c.setPointerCapture(e.pointerId);
    const { x, y } = getPos(e);
    ctx.beginPath();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 4.2;
    ctx.strokeStyle = inkColor;
    ctx.moveTo(x, y);
    setIsDrawing(true);
    setHasDrawn(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawing) return;
    const ctx = padRef.current?.getContext('2d');
    if (!ctx) return;
    const { x, y } = getPos(e);
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const handleUploadImage = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const c = document.createElement('canvas');
        c.width = img.width;
        c.height = img.height;
        const ctx = c.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0);
        // Make near-white background pixels transparent for clean PDF overlay
        const imgData = ctx.getImageData(0, 0, c.width, c.height);
        const d = imgData.data;
        for (let i = 0; i < d.length; i += 4) {
          if (d[i] > 235 && d[i + 1] > 235 && d[i + 2] > 235) {
            d[i + 3] = 0;
          }
        }
        ctx.putImageData(imgData, 0, 0);
        setUploadedPreview(c.toDataURL('image/png'));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const renderTypedSignatureDataUrl = (text: string, fontSpec: string, color: string): string => {
    const c = document.createElement('canvas');
    c.width = 560;
    c.height = 170;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, c.width, c.height);
      ctx.font = fontSpec;
      ctx.fillStyle = color;
      ctx.textBaseline = 'middle';
      ctx.fillText(text.trim() || 'Signature', 24, 90);
    }
    return c.toDataURL('image/png');
  };

  const trimTransparentCanvas = (source: HTMLCanvasElement): string => {
    const ctx = source.getContext('2d');
    if (!ctx) return source.toDataURL('image/png');
    const { width, height } = source;
    const data = ctx.getImageData(0, 0, width, height).data;
    let minX = width, minY = height, maxX = 0, maxY = 0;
    let found = false;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (data[(y * width + x) * 4 + 3] > 10) {
          found = true;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (!found) return source.toDataURL('image/png');
    const pad = 12;
    const sx = Math.max(0, minX - pad);
    const sy = Math.max(0, minY - pad);
    const sw = Math.min(width - sx, maxX - minX + pad * 2);
    const sh = Math.min(height - sy, maxY - minY + pad * 2);
    const out = document.createElement('canvas');
    out.width = Math.max(1, sw);
    out.height = Math.max(1, sh);
    out.getContext('2d')?.drawImage(source, sx, sy, sw, sh, 0, 0, sw, sh);
    return out.toDataURL('image/png');
  };

  const handleSave = () => {
    if (tab === 'draw') {
      if (!padRef.current || !hasDrawn) return;
      onUseSignature(trimTransparentCanvas(padRef.current));
    } else if (tab === 'type') {
      const style = TYPED_STYLES[selectedStyleIdx];
      onUseSignature(renderTypedSignatureDataUrl(typedName, style.font, inkColor));
    } else if (tab === 'upload' && uploadedPreview) {
      onUseSignature(uploadedPreview);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="New Signature"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-[12px] max-w-lg w-full p-6 shadow-2xl border border-[#e5e0d7] space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h3 className="text-[18px] font-bold text-[#2c2f34]">Create New Signature</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close signature modal"
            className="p-1.5 rounded-md text-[#5c626b] hover:bg-[#f3ede3]"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="flex items-center justify-between gap-3 border-b border-[#e5e0d7] pb-2.5">
          <div className="flex gap-1.5">
            {(['draw', 'type', 'upload'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t)}
                className={`px-3.5 py-1.5 rounded-[6px] text-[13.5px] font-bold capitalize ${
                  tab === t
                    ? 'bg-[#2e9e66] text-white'
                    : 'bg-[#f6f3ed] text-[#2c2f34] hover:bg-[#ece6dc]'
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          {tab !== 'upload' && (
            <div className="flex items-center gap-1.5">
              {INK_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-label={`Ink color ${c}`}
                  onClick={() => setInkColor(c)}
                  className={`size-5 rounded-full border-2 ${
                    inkColor === c ? 'border-[#1f85de] scale-110' : 'border-transparent'
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          )}
        </div>

        {tab === 'draw' && (
          <div className="space-y-2">
            <canvas
              ref={padRef}
              width={720}
              height={260}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={() => setIsDrawing(false)}
              onPointerCancel={() => setIsDrawing(false)}
              className="w-full h-44 rounded-[8px] border border-[#d6cfc4] bg-[#fcfbf9] cursor-crosshair touch-none"
            />
            <div className="flex justify-between items-center text-[12.5px] text-[#5c626b]">
              <span>Draw your signature smoothly above</span>
              <button type="button" onClick={clearPad} className="text-[#1f85de] hover:underline font-bold">
                Clear pad
              </button>
            </div>
          </div>
        )}

        {tab === 'type' && (
          <div className="space-y-3">
            <input
              type="text"
              value={typedName}
              onChange={(e) => setTypedName(e.target.value)}
              placeholder="Type your name"
              className="w-full px-3 py-2 rounded-[6px] border border-[#cfc8bc] text-[15px]"
            />
            <div className="grid grid-cols-2 gap-2.5">
              {TYPED_STYLES.map((st, idx) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setSelectedStyleIdx(idx)}
                  className={`p-3 rounded-[8px] border text-center overflow-hidden ${
                    selectedStyleIdx === idx
                      ? 'border-[#2e9e66] bg-[#eaf7f0]'
                      : 'border-[#e5e0d7] bg-[#fcfbf9] hover:border-[#bfb6a8]'
                  }`}
                >
                  <div
                    className="truncate text-[26px] leading-tight"
                    style={{
                      color: inkColor,
                      fontStyle: st.id === 'clean' ? 'normal' : 'italic',
                      fontWeight: st.id === 'clean' ? 600 : 400,
                      fontFamily:
                        st.id === 'script'
                          ? '"Brush Script MT", "Apple Chancery", cursive'
                          : st.id === 'snell'
                          ? '"Snell Roundhand", Georgia, serif'
                          : st.id === 'georgia'
                          ? 'Georgia, serif'
                          : 'var(--font-sans)',
                    }}
                  >
                    {typedName || 'Signature'}
                  </div>
                  <div className="text-[11px] text-[#5c626b] mt-1">{st.label}</div>
                </button>
              ))}
            </div>
          </div>
        )}

        {tab === 'upload' && (
          <div className="space-y-3">
            <label className="block border-2 border-dashed border-[#cfc8bc] rounded-[8px] p-6 text-center cursor-pointer hover:border-[#2e9e66] bg-[#fcfbf9]">
              <Upload className="size-6 mx-auto text-[#5c626b] mb-2" />
              <span className="text-[14px] font-bold text-[#2c2f34] block">
                Upload signature PNG or JPG
              </span>
              <span className="text-[12px] text-[#5c626b]">
                White background is automatically converted to transparent
              </span>
              <input
                type="file"
                accept="image/png,image/jpeg"
                className="sr-only"
                onChange={(e) => e.target.files?.[0] && handleUploadImage(e.target.files[0])}
              />
            </label>
            {uploadedPreview && (
              <div className="p-3 rounded-lg border border-[#e5e0d7] bg-white flex justify-center">
                <img src={uploadedPreview} alt="Signature preview" className="max-h-24 object-contain" />
              </div>
            )}
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-[6px] border border-[#cfc8bc] text-[14px] text-[#2c2f34]"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={
              (tab === 'draw' && !hasDrawn) ||
              (tab === 'type' && !typedName.trim()) ||
              (tab === 'upload' && !uploadedPreview)
            }
            onClick={handleSave}
            className="sejda-cta px-5 py-2 rounded-[6px] text-[14px] font-bold disabled:opacity-50"
          >
            Use Signature
          </button>
        </div>
      </div>
    </div>
  );
}
