import { useEffect, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  ChevronDown,
  Copy,
  Italic,
  Link2,
  Move,
  Trash2,
} from 'lucide-react';
import type { EditorFontFamily, ExtractedTextBlock } from '../../../lib/pdfCore';

interface TextFloatingToolbarProps {
  block: ExtractedTextBlock;
  onChange: (patch: Partial<ExtractedTextBlock>) => void;
  onStartMove: (e: React.PointerEvent) => void;
  onMoveHoverChange?: (hovering: boolean) => void;
  onDuplicate: () => void;
  onDelete: () => void;
}

const FONT_SIZES = [8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 36, 48];
const FONT_FAMILIES: { id: EditorFontFamily; label: string }[] = [
  { id: 'Helvetica', label: 'Sans (Helvetica)' },
  { id: 'Times', label: 'Serif (Times)' },
  { id: 'Courier', label: 'Mono (Courier)' },
];
const SWATCHES = ['#1f2329', '#000000', '#1f85de', '#2e9e66', '#c62f2f', '#d4732b', '#6b21a8'];

export function TextFloatingToolbar({
  block,
  onChange,
  onStartMove,
  onMoveHoverChange,
  onDuplicate,
  onDelete,
}: TextFloatingToolbarProps) {
  const [openMenu, setOpenMenu] = useState<'align' | 'size' | 'font' | 'color' | 'link' | null>(null);
  const [linkDraft, setLinkDraft] = useState(block.linkUrl || '');

  useEffect(() => {
    setLinkDraft(block.linkUrl || '');
  }, [block.id, block.linkUrl]);

  const toggleMenu = (name: 'align' | 'size' | 'font' | 'color' | 'link') => {
    setOpenMenu((prev) => (prev === name ? null : name));
  };

  return (
    <div
      data-floating-toolbar="true"
      className="absolute left-0 -top-11 z-30 flex items-center bg-white rounded-[6px] border border-[#d6d9df] shadow-md px-1 py-0.5 gap-0.5 select-none whitespace-nowrap"
      onPointerDown={(e) => {
        const target = e.target as HTMLElement;
        // Keep focus inside active contentEditable unless user clicks link input
        if (target.tagName !== 'INPUT') {
          e.preventDefault();
        }
        e.stopPropagation();
      }}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      role="toolbar"
      aria-label="Text formatting toolbar"
    >
      {/* 1. Bold */}
      <button
        type="button"
        title="Bold"
        aria-label="Bold"
        onClick={() =>
          onChange({
            bold: !block.bold,
            fontWeight: !block.bold ? 700 : 400,
            dirty: true,
          })
        }
        className={`p-1.5 rounded hover:bg-[#f0f4f8] ${
          block.bold ? 'bg-[#e3f0fd] text-[#1f85de]' : 'text-[#2c2f34]'
        }`}
      >
        <Bold className="size-3.5" />
      </button>

      {/* 2. Italic */}
      <button
        type="button"
        title="Italic"
        aria-label="Italic"
        onClick={() => onChange({ italic: !block.italic, dirty: true })}
        className={`p-1.5 rounded hover:bg-[#f0f4f8] ${
          block.italic ? 'bg-[#e3f0fd] text-[#1f85de]' : 'text-[#2c2f34]'
        }`}
      >
        <Italic className="size-3.5" />
      </button>

      {/* 3. Alignment Dropdown */}
      <div className="relative">
        <button
          type="button"
          title="Text Alignment"
          aria-label="Text Alignment"
          onClick={() => toggleMenu('align')}
          className="px-1.5 py-1 rounded hover:bg-[#f0f4f8] text-[#2c2f34] inline-flex items-center gap-0.5"
        >
          {block.align === 'center' ? (
            <AlignCenter className="size-3.5" />
          ) : block.align === 'right' ? (
            <AlignRight className="size-3.5" />
          ) : (
            <AlignLeft className="size-3.5" />
          )}
          <ChevronDown className="size-3 text-[#6d727b]" />
        </button>
        {openMenu === 'align' && (
          <div className="absolute left-0 top-8 bg-white border border-[#d6d9df] rounded-[6px] shadow-lg p-1 z-40 flex gap-1">
            {(
              [
                { id: 'left', icon: AlignLeft, label: 'Left' },
                { id: 'center', icon: AlignCenter, label: 'Center' },
                { id: 'right', icon: AlignRight, label: 'Right' },
              ] as const
            ).map((opt) => {
              const Icon = opt.icon;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-label={`Align ${opt.label}`}
                  onClick={() => {
                    onChange({ align: opt.id, dirty: true });
                    setOpenMenu(null);
                  }}
                  className={`p-1.5 rounded hover:bg-[#f0f4f8] ${
                    block.align === opt.id ? 'bg-[#e3f0fd] text-[#1f85de]' : ''
                  }`}
                >
                  <Icon className="size-3.5" />
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* 4. Font Size (Tt) */}
      <div className="relative">
        <button
          type="button"
          title="Font Size"
          aria-label="Font Size"
          onClick={() => toggleMenu('size')}
          className="px-1.5 py-1 rounded hover:bg-[#f0f4f8] text-[12px] font-bold text-[#2c2f34] inline-flex items-center gap-0.5 tabular-nums"
        >
          <span>Tt</span>
          <span className="text-[11px] text-[#5c626b]">
            {Number.isInteger(block.fontSize) ? block.fontSize : block.fontSize.toFixed(1)}
          </span>
          <ChevronDown className="size-3 text-[#6d727b]" />
        </button>
        {openMenu === 'size' && (
          <div className="absolute left-0 top-8 bg-white border border-[#d6d9df] rounded-[6px] shadow-lg py-1 z-40 max-h-52 overflow-y-auto w-20">
            {FONT_SIZES.map((sz) => (
              <button
                key={sz}
                type="button"
                onClick={() => {
                  onChange({ fontSize: sz, dirty: true });
                  setOpenMenu(null);
                }}
                className={`w-full text-left px-3 py-1 text-[12px] hover:bg-[#f0f4f8] ${
                  block.fontSize === sz ? 'bg-[#e3f0fd] text-[#1f85de] font-bold' : ''
                }`}
              >
                {sz} pt
              </button>
            ))}
          </div>
        )}
      </div>

      {/* 5. Font Family (Aa) */}
      <div className="relative">
        <button
          type="button"
          title="Font Family"
          aria-label="Font Family"
          onClick={() => toggleMenu('font')}
          className="px-1.5 py-1 rounded hover:bg-[#f0f4f8] text-[12px] font-bold text-[#2c2f34] inline-flex items-center gap-0.5"
        >
          <span>Aa</span>
          <ChevronDown className="size-3 text-[#6d727b]" />
        </button>
        {openMenu === 'font' && (
          <div className="absolute left-0 top-8 bg-white border border-[#d6d9df] rounded-[6px] shadow-lg py-1 z-40 w-40">
            {FONT_FAMILIES.map((ff) => (
              <button
                key={ff.id}
                type="button"
                onClick={() => {
                  onChange({
                    fontFamily: ff.id,
                    userModifiedFont: true,
                    letterSpacingEm: 0,
                    dirty: true,
                  });
                  setOpenMenu(null);
                }}
                className={`w-full text-left px-3 py-1.5 text-[12.5px] hover:bg-[#f0f4f8] ${
                  block.fontFamily === ff.id ? 'bg-[#e3f0fd] text-[#1f85de] font-bold' : ''
                }`}
              >
                {ff.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* 6. Color Picker Dropdown */}
      <div className="relative">
        <button
          type="button"
          title="Text Color"
          aria-label="Text Color"
          onClick={() => toggleMenu('color')}
          className="px-1.5 py-1 rounded hover:bg-[#f0f4f8] inline-flex items-center gap-1"
        >
          <span
            className="size-3.5 rounded-full border border-[#c8cdd6]"
            style={{ backgroundColor: block.color }}
          />
          <ChevronDown className="size-3 text-[#6d727b]" />
        </button>
        {openMenu === 'color' && (
          <div className="absolute left-0 top-8 bg-white border border-[#d6d9df] rounded-[6px] shadow-lg p-2 z-40 flex items-center gap-1.5">
            {SWATCHES.map((sw) => (
              <button
                key={sw}
                type="button"
                aria-label={`Color ${sw}`}
                onClick={() => {
                  onChange({ color: sw, userModifiedColor: true, dirty: true });
                  setOpenMenu(null);
                }}
                className="size-5 rounded-full border border-[#d0d5dd]"
                style={{ backgroundColor: sw }}
              />
            ))}
            <input
              type="color"
              value={block.color}
              onChange={(e) => onChange({ color: e.target.value, userModifiedColor: true, dirty: true })}
              className="size-5 p-0 border-0 cursor-pointer"
              aria-label="Custom color"
            />
          </div>
        )}
      </div>

      {/* 7. Link Icon */}
      <div className="relative">
        <button
          type="button"
          title="Attach Link"
          aria-label="Attach Link"
          onClick={() => toggleMenu('link')}
          className={`p-1.5 rounded hover:bg-[#f0f4f8] ${
            block.linkUrl ? 'bg-[#e3f0fd] text-[#1f85de]' : 'text-[#2c2f34]'
          }`}
        >
          <Link2 className="size-3.5" />
        </button>
        {openMenu === 'link' && (
          <div className="absolute left-0 top-8 bg-white border border-[#d6d9df] rounded-[6px] shadow-lg p-2 z-40 flex items-center gap-1.5 w-64">
            <input
              type="url"
              value={linkDraft}
              onChange={(e) => setLinkDraft(e.target.value)}
              placeholder="https://example.com"
              className="flex-1 px-2 py-1 text-[12px] border border-[#cfd5de] rounded"
            />
            <button
              type="button"
              onClick={() => {
                onChange({ linkUrl: linkDraft.trim() || undefined, dirty: true });
                setOpenMenu(null);
              }}
              className="px-2.5 py-1 rounded bg-[#2e9e66] text-white text-[12px] font-bold"
            >
              Set
            </button>
          </div>
        )}
      </div>

      <span className="h-4 w-px bg-[#e2e5ea] mx-0.5" aria-hidden="true" />

      {/* 8. Move Handle (4-way crosshair arrow) */}
      <button
        type="button"
        title="Drag to move (center snap guides)"
        aria-label="Move text block"
        onMouseEnter={() => onMoveHoverChange?.(true)}
        onMouseLeave={() => onMoveHoverChange?.(false)}
        onPointerDown={onStartMove}
        className="p-1.5 rounded hover:bg-[#f0f4f8] text-[#2c2f34] cursor-move"
      >
        <Move className="size-3.5" />
      </button>

      {/* 9. Duplicate / Copy Icon */}
      <button
        type="button"
        title="Duplicate text block"
        aria-label="Duplicate text block"
        onClick={onDuplicate}
        className="p-1.5 rounded hover:bg-[#f0f4f8] text-[#2c2f34]"
      >
        <Copy className="size-3.5" />
      </button>

      {/* 10. Delete (Trash) Icon */}
      <button
        type="button"
        title="Delete text block"
        aria-label="Delete text block"
        onClick={onDelete}
        className="p-1.5 rounded hover:bg-red-50 text-[#c62f2f]"
      >
        <Trash2 className="size-3.5" />
      </button>
    </div>
  );
}
