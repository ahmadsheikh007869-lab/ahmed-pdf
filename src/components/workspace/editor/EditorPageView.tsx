import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type * as pdfjsLib from 'pdfjs-dist';
import { Copy, Move, RotateCcw, RotateCw, Trash2 } from 'lucide-react';
import {
  getEffectiveCssFontFamily,
  renderPdfPageHd,
  sampleBlockInkColors,
  type ExtractedTextBlock,
} from '../../../lib/pdfCore';
import type {
  EditorAnnotation,
  EditorLinkBox,
  EditorPagePlan,
  FormFieldSpec,
} from '../../../lib/pdfClientTools';
import { TextFloatingToolbar } from './TextFloatingToolbar';

export type ActiveEditorTool =
  | 'select'
  | 'text'
  | 'link'
  | 'form-text'
  | 'form-checkbox'
  | 'form-dropdown'
  | 'sign-place'
  | 'whiteout'
  | 'highlight'
  | 'draw'
  | 'rect'
  | 'circle';

interface EditableTextContentProps {
  block: ExtractedTextBlock;
  isEditing: boolean;
  showLiveText: boolean;
  scaledFontPx: number;
  overlayWidthPx: number;
  historyVersion: number;
  onInputText: (nextText: string, measuredWidthNorm?: number) => void;
  onCommitBlur: (finalText: string, measuredWidthNorm?: number) => void;
  onSyncWidth: (measuredWidthNorm: number) => void;
  onExitEdit: () => void;
}

function EditableTextContent({
  block,
  isEditing,
  showLiveText,
  scaledFontPx,
  overlayWidthPx,
  historyVersion,
  onInputText,
  onCommitBlur,
  onSyncWidth,
  onExitEdit,
}: EditableTextContentProps) {
  const editRef = useRef<HTMLDivElement>(null);
  const displayRef = useRef<HTMLDivElement>(null);
  const wasEditingRef = useRef(false);
  const lastHistoryVersionRef = useRef(historyVersion);

  const measureWidthNorm = (el: HTMLElement | null): number | undefined => {
    if (!el || overlayWidthPx <= 0) return undefined;
    const rectW = el.getBoundingClientRect().width;
    if (!Number.isFinite(rectW) || rectW <= 0) return undefined;
    return rectW / overlayWidthPx;
  };

  useLayoutEffect(() => {
    const enteredEdit = isEditing && !wasEditingRef.current;
    const historyChanged = isEditing && lastHistoryVersionRef.current !== historyVersion;

    if (enteredEdit || historyChanged) {
      const el = editRef.current;
      if (el) {
        el.textContent = block.text;
        el.focus();
        const range = document.createRange();
        range.selectNodeContents(el);
        // Pre-select "Type your text" so first keystroke immediately replaces it
        if (!block.isPlaceholder) {
          range.collapse(false);
        }
        const sel = window.getSelection();
        sel?.removeAllRanges();
        sel?.addRange(range);
        const wNorm = measureWidthNorm(el);
        if (wNorm && Math.abs(wNorm - block.w) > 0.003) {
          onSyncWidth(wNorm);
        }
      }
    }

    wasEditingRef.current = isEditing;
    lastHistoryVersionRef.current = historyVersion;
  }, [isEditing, historyVersion, block.text]);

  useLayoutEffect(() => {
    if (!isEditing && (block.dirty || block.isNew)) {
      const wNorm = measureWidthNorm(displayRef.current);
      if (wNorm && Math.abs(wNorm - block.w) > 0.003) {
        onSyncWidth(wNorm);
      }
    }
  }, [
    isEditing,
    block.dirty,
    block.isNew,
    block.text,
    block.fontSize,
    block.fontFamily,
    block.bold,
    block.italic,
    overlayWidthPx,
  ]);

  const computedWeight = block.bold ? 700 : 400;

  const sharedStyle: React.CSSProperties = {
    fontSize: `${scaledFontPx}px`,
    lineHeight: 1.15,
    fontWeight: computedWeight,
    fontStyle: block.italic ? 'italic' : 'normal',
    textAlign: block.align,
    fontFamily: getEffectiveCssFontFamily(
      block.fontFamily,
      block.pdfFontName,
      block.userModifiedFont
    ),
    letterSpacing: block.letterSpacingEm ? `${block.letterSpacingEm}em` : undefined,
    fontKerning: 'normal',
    display: 'inline-block',
    width: 'max-content',
  };

  if (isEditing) {
    return (
      <div
        ref={editRef}
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-label="Edit PDF text"
        data-text-editing="true"
        data-text-glyphs="true"
        onPointerDown={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.stopPropagation()}
        onInput={(e) => {
          const el = e.currentTarget;
          const nextText = el.textContent ?? '';
          onInputText(nextText, measureWidthNorm(el));
        }}
        onBlur={(e) => {
          const el = e.currentTarget;
          onCommitBlur(el.textContent ?? '', measureWidthNorm(el));
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            onExitEdit();
            return;
          }
          if (
            block.isPlaceholder &&
            (e.key === 'ArrowLeft' ||
              e.key === 'ArrowRight' ||
              e.key === 'Home' ||
              e.key === 'End')
          ) {
            onInputText(e.currentTarget.textContent ?? '', measureWidthNorm(e.currentTarget));
          }
        }}
        style={{
          ...sharedStyle,
          minWidth: block.text.length === 0 ? '2px' : undefined,
          color: block.color,
          outline: 'none',
          border: 'none',
          boxShadow: 'none',
          background: block.isPlaceholder ? '#cfe2ff' : 'transparent',
        }}
        className={`outline-none focus:outline-none focus-visible:outline-none border-0 shadow-none px-0 min-h-[1.15em] whitespace-pre cursor-text select-text selection:bg-[#cfe2ff] selection:text-current ${
          block.isPlaceholder ? 'bg-[#cfe2ff]' : 'bg-transparent'
        }`}
      />
    );
  }

  return (
    <div
      ref={displayRef}
      data-text-glyphs="true"
      style={{
        ...sharedStyle,
        minWidth: block.text.length === 0 ? '2px' : undefined,
        color: showLiveText ? block.color : 'transparent',
        outline: 'none',
        border: 'none',
        boxShadow: 'none',
        background: block.isPlaceholder ? '#cfe2ff' : 'transparent',
      }}
      className={`outline-none border-0 shadow-none px-0 min-h-[1.15em] whitespace-pre select-none cursor-inherit ${
        block.isPlaceholder ? 'bg-[#cfe2ff]' : 'bg-transparent'
      }`}
    >
      {block.text || ''}
    </div>
  );
}

interface EditorPageViewProps {
  pageNumber: number;
  totalPages: number;
  plan: EditorPagePlan;
  pdfProxy: pdfjsLib.PDFDocumentProxy | null;
  pageWidth: number;
  activeTool: ActiveEditorTool;
  pendingSigUrl: string | null;
  searchQuery: string;
  textBlocks: ExtractedTextBlock[];
  annotations: EditorAnnotation[];
  formFields: FormFieldSpec[];
  links: EditorLinkBox[];
  selectedItemId: string | null;
  editingTextId: string | null;
  historyVersion: number;
  onSelectItem: (id: string | null) => void;
  onStartEditText: (id: string | null) => void;
  onCommitAndDeselect: () => void;
  onBeginMoveCheckpoint: () => void;
  onEndMoveCheckpoint: () => void;
  onLiveTextInput: (id: string, nextText: string, measuredWidthNorm?: number) => void;
  onCommitTextBlur: (id: string, finalText: string, measuredWidthNorm?: number) => void;
  onFormatTextBlock: (id: string, patch: Partial<ExtractedTextBlock>) => void;
  onMoveTextBlockLive: (id: string, patch: Partial<ExtractedTextBlock>) => void;
  onApplySampledColors: (colors: Map<string, string>) => void;
  onDuplicateTextBlock: (id: string) => void;
  onDeleteTextBlock: (id: string) => void;
  onCreateTextBlock: (page: number, x: number, y: number) => void;
  onPlaceSignature: (page: number, x: number, y: number) => void;
  onAddAnnotation: (ann: EditorAnnotation) => void;
  onMoveAnnotationLive: (id: string, patch: Partial<EditorAnnotation>) => void;
  onDuplicateAnnotation: (id: string) => void;
  onDeleteAnnotation: (id: string) => void;
  onAddFormField: (f: FormFieldSpec) => void;
  onDeleteFormField: (id: string) => void;
  onAddLinkBox: (lk: EditorLinkBox) => void;
  onDeleteLinkBox: (id: string) => void;
  onRotatePage: (delta: number) => void;
  onDeletePage: () => void;
  onRegisterPageRef: (page: number, el: HTMLDivElement | null) => void;
}

export function EditorPageView({
  pageNumber,
  totalPages,
  plan,
  pdfProxy,
  pageWidth,
  activeTool,
  pendingSigUrl,
  searchQuery,
  textBlocks,
  annotations,
  formFields,
  links,
  selectedItemId,
  editingTextId,
  historyVersion,
  onSelectItem,
  onStartEditText,
  onCommitAndDeselect,
  onBeginMoveCheckpoint,
  onEndMoveCheckpoint,
  onLiveTextInput,
  onCommitTextBlur,
  onFormatTextBlock,
  onMoveTextBlockLive,
  onApplySampledColors,
  onDuplicateTextBlock,
  onDeleteTextBlock,
  onCreateTextBlock,
  onPlaceSignature,
  onAddAnnotation,
  onMoveAnnotationLive,
  onDuplicateAnnotation,
  onDeleteAnnotation,
  onAddFormField,
  onDeleteFormField,
  onAddLinkBox,
  onDeleteLinkBox,
  onRotatePage,
  onDeletePage,
  onRegisterPageRef,
}: EditorPageViewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const [dims, setDims] = useState({
    width: pageWidth,
    height: Math.round((pageWidth * (plan.height || 792)) / (plan.width || 612)),
    pdfWidth: plan.width || 612,
  });

  // Live RED magnetic paragraph & page alignment guides + directional pill when dragging
  const [snapGuides, setSnapGuides] = useState<{
    vLines: number[];
    refVLines: number[];
    hLines: number[];
    badge: {
      x: number;
      y: number;
      w: number;
      h: number;
      text: string;
      aligned: boolean;
      gapPx: number | null;
    } | null;
  }>({
    vLines: [],
    refVLines: [],
    hLines: [],
    badge: null,
  });
  // Show dashed move-box ONLY when hovering the 4-way Move handle or actively dragging text
  const [draggingTextId, setDraggingTextId] = useState<string | null>(null);
  const [hoverMoveTextId, setHoverMoveTextId] = useState<string | null>(null);
  // Dragging rectangular tools (whiteout, highlight, rect, circle, link, form)
  const [drawBox, setDrawBox] = useState<{ sx: number; sy: number; cx: number; cy: number } | null>(
    null
  );
  // Freehand draw points
  const [freehandPts, setFreehandPts] = useState<{ x: number; y: number }[] | null>(null);
  // Cursor preview for Sign placement
  const [cursorNorm, setCursorNorm] = useState<{ x: number; y: number } | null>(null);
  const [canvasRenderRev, setCanvasRenderRev] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const canvas = canvasRef.current;
    if (!canvas) return;

    if (plan.sourcePage === null) {
      const h = Math.round((pageWidth * (plan.height || 792)) / (plan.width || 612));
      const dpr = Math.max(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(pageWidth * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = `${pageWidth}px`;
      canvas.style.height = `${h}px`;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      setDims({ width: pageWidth, height: h, pdfWidth: plan.width || 612 });
      return;
    }

    if (!pdfProxy) return;
    renderPdfPageHd(pdfProxy, plan.sourcePage, canvas, pageWidth, plan.rotationDelta).then((res) => {
      if (!cancelled) {
        setDims({ width: res.width, height: res.height, pdfWidth: res.pdfWidth });
        setCanvasRenderRev((r) => r + 1);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [pdfProxy, plan.sourcePage, plan.rotationDelta, plan.width, plan.height, pageWidth]);

  // Sample exact ink RGB darkness/color for every extracted line once the HD canvas finishes rendering
  useEffect(() => {
    if (canvasRenderRev === 0 || plan.sourcePage === null || !canvasRef.current) return;
    const needsSampling = textBlocks.some(
      (b) => !b.isNew && !b.deleted && !b.inkSampled && !b.userModifiedColor
    );
    if (!needsSampling) return;
    const sampled = sampleBlockInkColors(canvasRef.current, textBlocks);
    if (sampled.size > 0) {
      onApplySampledColors(sampled);
    }
  }, [canvasRenderRev, plan.sourcePage, textBlocks, onApplySampledColors]);

  const cssScale = dims.width / Math.max(1, dims.pdfWidth);

  const toNorm = (clientX: number, clientY: number) => {
    const r = overlayRef.current?.getBoundingClientRect();
    if (!r) return { nx: 0, ny: 0 };
    return {
      nx: Math.max(0, Math.min(1, (clientX - r.left) / r.width)),
      ny: Math.max(0, Math.min(1, (clientY - r.top) / r.height)),
    };
  };

  const computeParagraphAnchors = (
    movingId: string,
    rawY: number,
    itemH: number
  ): {
    paraLeft: number;
    paraCenter: number;
    paraRight: number;
    gapPx: number | null;
  } | null => {
    const candidates = textBlocks.filter(
      (b) => !b.deleted && b.id !== movingId && b.text.trim().length > 0
    );
    if (candidates.length === 0) return null;

    const below = candidates
      .filter((b) => b.y >= rawY + itemH * 0.35)
      .sort((a, b) => a.y - b.y);
    const above = candidates
      .filter((b) => b.y + b.h <= rawY + itemH * 0.65)
      .sort((a, b) => b.y - a.y);

    const isBelow = below.length > 0;
    const ordered = isBelow ? below : above;
    const anchor = ordered[0];
    if (!anchor) return null;

    // Group contiguous paragraph lines stacked with the nearest neighbor line
    const cluster = [anchor];
    for (let i = 1; i < ordered.length && cluster.length < 8; i++) {
      const prev = cluster[cluster.length - 1];
      const next = ordered[i];
      const vGap = isBelow ? next.y - (prev.y + prev.h) : prev.y - (next.y + next.h);
      const maxGap = Math.max(0.032, anchor.h * 2.4);
      const sameFlow =
        Math.abs(next.x - anchor.x) < 0.14 ||
        Math.abs(next.x + next.w / 2 - (anchor.x + anchor.w / 2)) < 0.14;
      if (vGap <= maxGap && sameFlow) {
        cluster.push(next);
      } else {
        break;
      }
    }

    const paraLeft = Math.min(...cluster.map((b) => b.x));
    const paraRight = Math.max(...cluster.map((b) => b.x + b.w));
    const paraCenter = (paraLeft + paraRight) / 2;
    const gapPx = isBelow
      ? Math.max(0, Math.round((anchor.y - (rawY + itemH)) * dims.height))
      : null;

    return { paraLeft, paraCenter, paraRight, gapPx };
  };

  const computeMagneticSnap = (
    movingId: string,
    rawX: number,
    rawY: number,
    itemW: number,
    itemH: number
  ) => {
    const threshX = 10 / Math.max(1, dims.width);
    const threshY = 8 / Math.max(1, dims.height);
    const para = computeParagraphAnchors(movingId, rawY, itemH);

    type VTarget = { pos: number; fromPara: boolean };
    const vTargets: VTarget[] = [{ pos: 0.5, fromPara: false }];
    if (para) {
      vTargets.push(
        { pos: para.paraLeft, fromPara: true },
        { pos: para.paraCenter, fromPara: true },
        { pos: para.paraRight, fromPara: true }
      );
    }

    const hTargets: number[] = [0.5];
    for (const b of textBlocks) {
      if (b.deleted || b.id === movingId) continue;
      vTargets.push(
        { pos: b.x, fromPara: false },
        { pos: b.x + b.w / 2, fromPara: false },
        { pos: b.x + b.w, fromPara: false }
      );
      hTargets.push(b.y, b.y + b.h / 2);
    }
    for (const a of annotations) {
      if (a.id === movingId) continue;
      vTargets.push(
        { pos: a.x, fromPara: false },
        { pos: a.x + a.w / 2, fromPara: false },
        { pos: a.x + a.w, fromPara: false }
      );
      hTargets.push(a.y, a.y + a.h / 2);
    }

    let nx = rawX;
    let ny = rawY;
    let bestVDiff = threshX;
    let snappedTarget: number | null = null;
    let snappedAnchorRole: 'left' | 'center' | 'right' | null = null;

    const xAnchors: { val: number; offset: number; role: 'left' | 'center' | 'right' }[] = [
      { val: rawX, offset: 0, role: 'left' },
      { val: rawX + itemW / 2, offset: itemW / 2, role: 'center' },
      { val: rawX + itemW, offset: itemW, role: 'right' },
    ];

    for (const target of vTargets) {
      for (const anc of xAnchors) {
        const diff = Math.abs(anc.val - target.pos);
        // Slightly prefer paragraph anchors when tied closely
        const effectiveDiff = target.fromPara ? diff * 0.92 : diff;
        if (diff < threshX && effectiveDiff < bestVDiff) {
          bestVDiff = effectiveDiff;
          nx = Math.max(0, Math.min(1 - itemW, target.pos - anc.offset));
          snappedTarget = target.pos;
          snappedAnchorRole = anc.role;
        }
      }
    }

    let bestHDiff = threshY;
    let snappedHLine: number | null = null;
    for (const target of hTargets) {
      const anchors = [
        { val: rawY, offset: 0 },
        { val: rawY + itemH / 2, offset: itemH / 2 },
      ];
      for (const anc of anchors) {
        const diff = Math.abs(anc.val - target);
        if (diff < bestHDiff) {
          bestHDiff = diff;
          ny = Math.max(0, Math.min(1 - itemH, target - anc.offset));
          snappedHLine = target;
        }
      }
    }

    const tolPx = 2.5 / Math.max(1, dims.width);
    const vLines: number[] = [];
    let badgeText = '';
    let aligned = false;

    if (para) {
      const matchesLeft = Math.abs(nx - para.paraLeft) <= tolPx;
      const matchesCenter =
        Math.abs(nx + itemW / 2 - para.paraCenter) <= tolPx ||
        Math.abs(nx + itemW / 2 - 0.5) <= tolPx;
      const matchesRight = Math.abs(nx + itemW - para.paraRight) <= tolPx;

      if (matchesLeft && matchesRight) {
        vLines.push(para.paraLeft, para.paraRight);
        badgeText = '✓ Flush Both Sides';
        aligned = true;
      } else if (matchesLeft && snappedAnchorRole === 'left') {
        vLines.push(para.paraLeft);
        badgeText = '✓ Aligned Left';
        aligned = true;
      } else if (matchesCenter && (snappedAnchorRole === 'center' || snappedTarget !== null)) {
        vLines.push(Math.abs(nx + itemW / 2 - para.paraCenter) <= tolPx ? para.paraCenter : 0.5);
        badgeText = '✓ Centered';
        aligned = true;
      } else if (matchesRight && snappedAnchorRole === 'right') {
        vLines.push(para.paraRight);
        badgeText = '✓ Aligned Right';
        aligned = true;
      } else if (snappedTarget !== null) {
        vLines.push(snappedTarget);
        badgeText =
          snappedAnchorRole === 'left'
            ? '✓ Aligned Left'
            : snappedAnchorRole === 'right'
            ? '✓ Aligned Right'
            : '✓ Centered';
        aligned = true;
      } else {
        const dLeft = nx - para.paraLeft;
        const dCenter = nx + itemW / 2 - para.paraCenter;
        const dRight = nx + itemW - para.paraRight;
        const absL = Math.abs(dLeft);
        const absC = Math.abs(dCenter);
        const absR = Math.abs(dRight);

        if (absC <= absL && absC <= absR && absC * dims.width <= 48) {
          badgeText = '← Move toward center →';
        } else {
          const nearest = absC <= absL && absC <= absR ? dCenter : absL <= absR ? dLeft : dRight;
          badgeText = nearest > 0 ? '← Move left to align' : 'Move right to align →';
        }
      }
    } else if (snappedTarget !== null) {
      vLines.push(snappedTarget);
      badgeText =
        snappedAnchorRole === 'left'
          ? '✓ Aligned Left'
          : snappedAnchorRole === 'right'
          ? '✓ Aligned Right'
          : '✓ Centered';
      aligned = true;
    } else {
      const dPageCenter = nx + itemW / 2 - 0.5;
      badgeText =
        Math.abs(dPageCenter) * dims.width <= 48
          ? '← Move toward center →'
          : dPageCenter > 0
          ? '← Move left to align'
          : 'Move right to align →';
    }

    const rawRefs = para ? [para.paraLeft, para.paraCenter, para.paraRight] : [0.5];
    const refVLines = rawRefs.filter(
      (rx) => !vLines.some((activeX) => Math.abs(activeX - rx) < 0.002)
    );

    return {
      nx,
      ny,
      vLines,
      refVLines,
      hLines: snappedHLine !== null ? [snappedHLine] : [],
      badge: {
        x: nx,
        y: ny,
        w: itemW,
        h: itemH,
        text: badgeText,
        aligned,
        gapPx: para?.gapPx ?? null,
      },
    };
  };

  // Drag-move with live horizontal & vertical magnetic paragraph snapping + vertical stabilizer
  const startDragItem = (
    e: React.PointerEvent,
    kind: 'text' | 'ann',
    id: string,
    origX: number,
    origY: number,
    itemW: number,
    itemH: number,
    opts?: { startDelayPx?: number; onTapWithoutMove?: () => void }
  ) => {
    e.stopPropagation();
    e.preventDefault();
    const r = overlayRef.current?.getBoundingClientRect();
    if (!r) return;
    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const startThreshold = opts?.startDelayPx ?? 2;
    let began = false;

    const liveWidthNorm = (() => {
      if (kind !== 'text') return itemW;
      const glyphEl = overlayRef.current?.querySelector(
        `[data-text-block-id="${CSS.escape(id)}"] [data-text-glyphs="true"]`
      );
      if (!glyphEl) return itemW;
      const wNorm = glyphEl.getBoundingClientRect().width / Math.max(1, r.width);
      return wNorm > 0.005 ? wNorm : itemW;
    })();

    const onMove = (pe: PointerEvent) => {
      const dxPx = pe.clientX - startClientX;
      const dyPx = pe.clientY - startClientY;
      if (!began) {
        if (Math.hypot(dxPx, dyPx) < startThreshold) return;
        began = true;
        if (kind === 'text') {
          setDraggingTextId(id);
        }
        onBeginMoveCheckpoint();
      }
      // Vertical-drag stabilizer prevents tiny horizontal drift during straight up/down drags
      const effectiveDx = Math.abs(dyPx) > 14 && Math.abs(dxPx) < 10 ? 0 : dxPx / r.width;
      const dy = dyPx / r.height;
      const clampedX = Math.max(0, Math.min(1 - liveWidthNorm, origX + effectiveDx));
      const clampedY = Math.max(0, Math.min(1 - itemH, origY + dy));
      const { nx, ny, vLines, refVLines, hLines, badge } = computeMagneticSnap(
        id,
        clampedX,
        clampedY,
        liveWidthNorm,
        itemH
      );
      setSnapGuides({ vLines, refVLines, hLines, badge });

      if (kind === 'text') {
        onMoveTextBlockLive(id, { x: nx, y: ny, w: liveWidthNorm, dirty: true });
      } else {
        onMoveAnnotationLive(id, { x: nx, y: ny });
      }
    };

    const onUp = () => {
      setSnapGuides({ vLines: [], refVLines: [], hLines: [], badge: null });
      if (kind === 'text') {
        setDraggingTextId(null);
        if (began) {
          setHoverMoveTextId(null);
        }
      }
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      if (began) {
        onEndMoveCheckpoint();
      } else {
        opts?.onTapWithoutMove?.();
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  // Corner resize for placed signature/image
  const startResizeAnn = (
    e: React.PointerEvent,
    ann: EditorAnnotation,
    corner: 'nw' | 'ne' | 'sw' | 'se'
  ) => {
    e.stopPropagation();
    e.preventDefault();
    const r = overlayRef.current?.getBoundingClientRect();
    if (!r) return;
    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const { x: ox, y: oy, w: ow, h: oh } = ann;
    let began = false;

    const onMove = (pe: PointerEvent) => {
      if (!began) {
        if (Math.hypot(pe.clientX - startClientX, pe.clientY - startClientY) < 2) return;
        began = true;
        onBeginMoveCheckpoint();
      }
      const dx = (pe.clientX - startClientX) / r.width;
      const dy = (pe.clientY - startClientY) / r.height;
      let nx = ox;
      let ny = oy;
      let nw = ow;
      let nh = oh;
      if (corner.includes('e')) nw = Math.max(0.04, ow + dx);
      if (corner.includes('s')) nh = Math.max(0.025, oh + dy);
      if (corner.includes('w')) {
        const nextW = Math.max(0.04, ow - dx);
        nx = ox + (ow - nextW);
        nw = nextW;
      }
      if (corner.includes('n')) {
        const nextH = Math.max(0.025, oh - dy);
        ny = oy + (oh - nextH);
        nh = nextH;
      }
      onMoveAnnotationLive(ann.id, { x: nx, y: ny, w: nw, h: nh });
    };

    const onUp = () => {
      if (began) onEndMoveCheckpoint();
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const { nx, ny } = toNorm(e.clientX, e.clientY);

    if (activeTool === 'sign-place' && pendingSigUrl) {
      e.preventDefault();
      onPlaceSignature(pageNumber, nx, ny);
      return;
    }

    if (activeTool === 'text') {
      e.preventDefault();
      onCreateTextBlock(pageNumber, nx, ny);
      return;
    }

    if (activeTool === 'draw') {
      setFreehandPts([{ x: nx, y: ny }]);
      return;
    }

    if (
      activeTool === 'whiteout' ||
      activeTool === 'highlight' ||
      activeTool === 'rect' ||
      activeTool === 'circle' ||
      activeTool === 'link' ||
      activeTool === 'form-text' ||
      activeTool === 'form-checkbox' ||
      activeTool === 'form-dropdown'
    ) {
      setDrawBox({ sx: nx, sy: ny, cx: nx, cy: ny });
      return;
    }

    // Clicked blank space in select mode -> commit any edit & hide toolbar
    onCommitAndDeselect();
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const { nx, ny } = toNorm(e.clientX, e.clientY);
    if (activeTool === 'sign-place' && pendingSigUrl) {
      setCursorNorm({ x: nx, y: ny });
    } else if (cursorNorm) {
      setCursorNorm(null);
    }

    if (drawBox) {
      setDrawBox((prev) => (prev ? { ...prev, cx: nx, cy: ny } : null));
    }
    if (freehandPts) {
      setFreehandPts((prev) => (prev ? [...prev, { x: nx, y: ny }] : null));
    }
  };

  const handleStagePointerUp = () => {
    if (freehandPts && freehandPts.length > 1) {
      const xs = freehandPts.map((p) => p.x);
      const ys = freehandPts.map((p) => p.y);
      const minX = Math.min(...xs);
      const minY = Math.min(...ys);
      const maxX = Math.max(...xs);
      const maxY = Math.max(...ys);
      const w = Math.max(0.02, maxX - minX);
      const h = Math.max(0.02, maxY - minY);

      const c = document.createElement('canvas');
      c.width = Math.max(40, Math.round(w * dims.width * 2));
      c.height = Math.max(40, Math.round(h * dims.height * 2));
      const ctx = c.getContext('2d');
      if (ctx) {
        ctx.strokeStyle = '#1f2329';
        ctx.lineWidth = 4;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        freehandPts.forEach((pt, idx) => {
          const px = ((pt.x - minX) / w) * c.width;
          const py = ((pt.y - minY) / h) * c.height;
          if (idx === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.stroke();
        onAddAnnotation({
          id: `draw-${Date.now()}`,
          page: pageNumber,
          kind: 'draw',
          x: minX,
          y: minY,
          w,
          h,
          dataUrl: c.toDataURL('image/png'),
        });
      }
      setFreehandPts(null);
      return;
    }
    setFreehandPts(null);

    if (!drawBox) return;
    const x = Math.min(drawBox.sx, drawBox.cx);
    const y = Math.min(drawBox.sy, drawBox.cy);
    const w = Math.max(0.035, Math.abs(drawBox.cx - drawBox.sx));
    const h = Math.max(0.025, Math.abs(drawBox.cy - drawBox.sy));
    setDrawBox(null);

    if (activeTool === 'link') {
      const url = window.prompt('Enter link URL (e.g. https://example.com):', 'https://');
      if (url && url.trim()) {
        onAddLinkBox({ id: `lnk-${Date.now()}`, page: pageNumber, x, y, w, h, url: url.trim() });
      }
      return;
    }

    if (activeTool === 'form-text' || activeTool === 'form-checkbox' || activeTool === 'form-dropdown') {
      const type =
        activeTool === 'form-checkbox'
          ? 'checkbox'
          : activeTool === 'form-dropdown'
          ? 'dropdown'
          : 'text';
      onAddFormField({
        id: `frm-${Date.now()}`,
        page: pageNumber,
        type,
        name: `${type}_${formFields.length + 1}`,
        x,
        y,
        w: type === 'checkbox' ? 0.028 : Math.max(0.16, w),
        h: type === 'checkbox' ? 0.025 : Math.max(0.032, h),
        options: type === 'dropdown' ? ['Option 1', 'Option 2', 'Option 3'] : undefined,
      });
      return;
    }

    if (
      activeTool === 'whiteout' ||
      activeTool === 'highlight' ||
      activeTool === 'rect' ||
      activeTool === 'circle'
    ) {
      onAddAnnotation({
        id: `ann-${Date.now()}`,
        page: pageNumber,
        kind: activeTool,
        x,
        y,
        w,
        h,
        color: '#1f85de',
      });
    }
  };

  const qLower = searchQuery.trim().toLowerCase();

  return (
    <div
      ref={(el) => onRegisterPageRef(pageNumber, el)}
      data-page-number={pageNumber}
      className="flex flex-col items-center w-full"
    >
      {/* Subtle inline page header controls (keeps left margin completely clean like Sejda) */}
      <div
        className="flex items-center justify-between px-1 pb-1.5 text-[#787d86] select-none opacity-65 hover:opacity-100 transition-opacity"
        style={{ width: dims.width }}
      >
        <span className="text-[12px] font-medium tabular-nums">
          Page {pageNumber} of {totalPages}
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            title="Rotate page left"
            aria-label={`Rotate page ${pageNumber} left`}
            onClick={() => onRotatePage(-90)}
            className="size-6 rounded bg-white/80 hover:bg-white border border-[#d6d9df] text-[#4a76a8] flex items-center justify-center"
          >
            <RotateCcw className="size-3" />
          </button>
          <button
            type="button"
            title="Rotate page right"
            aria-label={`Rotate page ${pageNumber} right`}
            onClick={() => onRotatePage(90)}
            className="size-6 rounded bg-white/80 hover:bg-white border border-[#d6d9df] text-[#4a76a8] flex items-center justify-center"
          >
            <RotateCw className="size-3" />
          </button>
          {totalPages > 1 && (
            <button
              type="button"
              title="Delete page"
              aria-label={`Delete page ${pageNumber}`}
              onClick={onDeletePage}
              className="size-6 rounded bg-white/80 hover:bg-red-50 border border-[#d6d9df] text-[#c62f2f] flex items-center justify-center"
            >
              <Trash2 className="size-3" />
            </button>
          )}
        </div>
      </div>

      {/* HD PDF Page Surface */}
      <div
        className="relative bg-white shadow-[0_2px_12px_rgba(0,0,0,0.12)] border border-[#d9dce1] shrink-0"
        style={{ width: dims.width, height: dims.height }}
      >
        <canvas ref={canvasRef} className="block" />

        <div
          ref={overlayRef}
          data-editor-page-overlay="true"
          onPointerDown={handleStagePointerDown}
          onPointerMove={handleStagePointerMove}
          onPointerLeave={() => setCursorNorm(null)}
          onPointerUp={handleStagePointerUp}
          className={`absolute inset-0 ${
            activeTool === 'text'
              ? 'cursor-text'
              : activeTool === 'sign-place'
              ? 'cursor-crosshair'
              : activeTool === 'select'
              ? 'cursor-default'
              : 'cursor-crosshair'
          }`}
        >
          {/* Projected Neighboring Paragraph Reference Guide Lines */}
          {snapGuides.refVLines.map((rx, i) => (
            <div
              key={`ref-vguide-${i}`}
              data-paragraph-ref-guide="true"
              style={{ left: `${rx * 100}%` }}
              className="absolute inset-y-0 w-px border-l border-dashed border-[#ef4444]/35 pointer-events-none z-35"
              aria-hidden="true"
            >
              <span className="absolute top-0.5 -left-[4.5px] text-[9px] leading-none text-[#ef4444]/60">
                ▼
              </span>
              <span className="absolute bottom-0.5 -left-[4.5px] text-[9px] leading-none text-[#ef4444]/60">
                ▲
              </span>
            </div>
          ))}

          {/* Bright RED Magnetic Edge & Center Alignment Grid + Guide Arrows */}
          {snapGuides.vLines.map((vx, i) => (
            <div
              key={`vguide-${i}`}
              data-active-snap-guide="v"
              style={{ left: `${vx * 100}%` }}
              className="absolute inset-y-0 w-[1.5px] border-l-2 border-dashed border-[#ef4444] pointer-events-none z-40"
              aria-hidden="true"
            >
              <span className="absolute top-0.5 -left-[5.5px] text-[10px] font-bold leading-none text-[#ef4444]">
                ▼
              </span>
              <span className="absolute bottom-0.5 -left-[5.5px] text-[10px] font-bold leading-none text-[#ef4444]">
                ▲
              </span>
            </div>
          ))}
          {snapGuides.hLines.map((hy, i) => (
            <div
              key={`hguide-${i}`}
              data-active-snap-guide="h"
              style={{ top: `${hy * 100}%` }}
              className="absolute inset-x-0 h-[1.5px] border-t-2 border-dashed border-[#ef4444] pointer-events-none z-40"
              aria-hidden="true"
            >
              <span className="absolute left-0.5 -top-[5.5px] text-[10px] font-bold leading-none text-[#ef4444]">
                ▶
              </span>
              <span className="absolute right-0.5 -top-[5.5px] text-[10px] font-bold leading-none text-[#ef4444]">
                ◀
              </span>
            </div>
          ))}

          {/* Live Directional Alignment & Gap Pill during Drag */}
          {snapGuides.badge && (
            <div
              data-alignment-guide-pill="true"
              style={{
                left: `${Math.max(12, Math.min(88, (snapGuides.badge.x + snapGuides.badge.w / 2) * 100))}%`,
                top: `${Math.min(94, (snapGuides.badge.y + snapGuides.badge.h) * 100)}%`,
              }}
              className={`absolute -translate-x-1/2 mt-2 px-2.5 py-1 rounded-full text-[11px] font-semibold tracking-tight whitespace-nowrap pointer-events-none z-50 shadow-md flex items-center gap-1.5 ${
                snapGuides.badge.aligned
                  ? 'bg-[#ef4444] text-white'
                  : 'bg-[#0f172a]/92 text-white'
              }`}
              aria-hidden="true"
            >
              <span>{snapGuides.badge.text}</span>
              {snapGuides.badge.gapPx !== null && (
                <span className="opacity-85 font-normal tabular-nums border-l border-white/30 pl-1.5">
                  Gap: {snapGuides.badge.gapPx} px
                </span>
              )}
            </div>
          )}

          {/* White-out masks covering original PDF positions of modified/moved/deleted/editing text */}
          {textBlocks
            .filter((tb) => !tb.isNew && (tb.dirty || tb.deleted || editingTextId === tb.id))
            .map((tb) => (
              <div
                key={`mask-${tb.id}`}
                style={{
                  left: `calc(${tb.origX * 100}% - 1px)`,
                  top: `calc(${tb.origY * 100}% - 1px)`,
                  width: `calc(${tb.origW * 100}% + 2px)`,
                  height: `calc(${tb.origH * 100}% + 2px)`,
                }}
                className="absolute bg-white pointer-events-none z-10"
              />
            ))}

          {/* Whiteouts, Highlights, Shapes, Drawings */}
          {annotations
            .filter((a) => a.kind !== 'signature' && a.kind !== 'image')
            .map((a) => {
              const isSel = selectedItemId === a.id;
              return (
                <div
                  key={a.id}
                  data-placed-annotation={a.id}
                  onPointerDown={(e) => {
                    if (activeTool === 'sign-place') return;
                    e.stopPropagation();
                    onSelectItem(a.id);
                    onStartEditText(null);
                    startDragItem(e, 'ann', a.id, a.x, a.y, a.w, a.h);
                  }}
                  style={{
                    left: `${a.x * 100}%`,
                    top: `${a.y * 100}%`,
                    width: `${a.w * 100}%`,
                    height: `${a.h * 100}%`,
                  }}
                  className={`absolute z-15 ${isSel ? 'ring-2 ring-[#1f85de] cursor-move' : 'cursor-pointer'}`}
                >
                  {a.kind === 'whiteout' && <div className="w-full h-full bg-white" />}
                  {a.kind === 'highlight' && <div className="w-full h-full bg-yellow-300/45" />}
                  {a.kind === 'rect' && (
                    <div className="w-full h-full border-2" style={{ borderColor: a.color || '#1f85de' }} />
                  )}
                  {a.kind === 'circle' && (
                    <div
                      className="w-full h-full border-2 rounded-full"
                      style={{ borderColor: a.color || '#1f85de' }}
                    />
                  )}
                  {a.kind === 'draw' && a.dataUrl && (
                    <img src={a.dataUrl} alt="" className="w-full h-full object-contain pointer-events-none" />
                  )}
                  {isSel && (
                    <div
                      data-annotation-toolbar="true"
                      onPointerDown={(e) => e.stopPropagation()}
                      onMouseDown={(e) => e.stopPropagation()}
                      className="absolute -top-9 right-0 bg-white border border-[#d6d9df] rounded shadow px-1 py-0.5 flex items-center gap-0.5 z-30"
                    >
                      <button
                        type="button"
                        aria-label="Move annotation"
                        onPointerDown={(e) => startDragItem(e, 'ann', a.id, a.x, a.y, a.w, a.h)}
                        className="p-1 hover:bg-[#f0f4f8] rounded cursor-move"
                      >
                        <Move className="size-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label="Delete annotation"
                        onClick={() => onDeleteAnnotation(a.id)}
                        className="p-1 hover:bg-red-50 text-[#c62f2f] rounded"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}

          {/* Clickable Links */}
          {links.map((lk) => (
            <div
              key={lk.id}
              onMouseDown={(e) => {
                e.stopPropagation();
                onSelectItem(lk.id);
              }}
              style={{
                left: `${lk.x * 100}%`,
                top: `${lk.y * 100}%`,
                width: `${lk.w * 100}%`,
                height: `${lk.h * 100}%`,
              }}
              title={`Link: ${lk.url}`}
              className="absolute z-15 border border-dashed border-[#1f85de] bg-[#1f85de]/10 group"
            >
              {selectedItemId === lk.id && (
                <button
                  type="button"
                  onClick={() => onDeleteLinkBox(lk.id)}
                  className="absolute -top-3 -right-3 size-5 rounded-full bg-[#c62f2f] text-white text-[11px] flex items-center justify-center"
                >
                  ×
                </button>
              )}
            </div>
          ))}

          {/* Interactive Form Fields */}
          {formFields.map((f) => (
            <div
              key={f.id}
              style={{
                left: `${f.x * 100}%`,
                top: `${f.y * 100}%`,
                width: `${f.w * 100}%`,
                height: `${f.h * 100}%`,
              }}
              className="absolute z-15 border-2 border-[#1f85de] bg-[#e3f0fd]/70 rounded flex items-center px-1.5 text-[11px] font-bold text-[#1f85de]"
            >
              <span className="truncate">{f.type === 'checkbox' ? '☑' : `${f.name} (${f.type})`}</span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onDeleteFormField(f.id);
                }}
                className="ml-auto text-[#c62f2f] px-1"
              >
                ×
              </button>
            </div>
          ))}

          {/* Editable PDF Text Blocks (Word / Google Docs Style Inline Editing) */}
          {textBlocks
            .filter((tb) => !tb.deleted)
            .map((tb) => {
              const isSelected = selectedItemId === tb.id;
              const isEditing = editingTextId === tb.id;
              const isShowingMoveBox = draggingTextId === tb.id || hoverMoveTextId === tb.id;
              const matchesSearch = Boolean(qLower && tb.text.toLowerCase().includes(qLower));
              const showLiveText = tb.dirty || tb.isNew || isEditing;
              const scaledFontPx = Math.max(5, tb.fontSize * cssScale);

              return (
                <div
                  key={tb.id}
                  data-text-block-id={tb.id}
                  data-move-box-visible={isShowingMoveBox ? 'true' : 'false'}
                  onPointerDown={(e) => {
                    if (activeTool === 'sign-place') return;
                    if (isEditing) return;

                    const wasSelected = isSelected;
                    if (!wasSelected) {
                      onSelectItem(tb.id);
                      onStartEditText(null);
                    }

                    startDragItem(e, 'text', tb.id, tb.x, tb.y, tb.w, tb.h, {
                      startDelayPx: 4,
                      onTapWithoutMove: wasSelected
                        ? () => {
                            // Tapping inside an already-selected line activates inline typing mode
                            onStartEditText(tb.id);
                          }
                        : undefined,
                    });
                  }}
                  onDoubleClick={(e) => {
                    if (activeTool === 'sign-place') return;
                    e.stopPropagation();
                    onSelectItem(tb.id);
                    onStartEditText(tb.id);
                  }}
                  style={{
                    left: `${tb.x * 100}%`,
                    top: `${tb.y * 100}%`,
                    width: 'max-content',
                    paddingLeft: isShowingMoveBox ? '4px' : '0px',
                    paddingRight: isShowingMoveBox ? '4px' : '0px',
                    marginLeft: isShowingMoveBox ? '-4px' : '0px',
                    minHeight: `${Math.max(1.8, tb.h * 100)}%`,
                    outline: isShowingMoveBox ? undefined : 'none',
                    border: 'none',
                    boxShadow: 'none',
                  }}
                  className={`absolute z-20 ${
                    isShowingMoveBox
                      ? 'outline-1 outline-dashed outline-[#1f85de] cursor-move bg-transparent'
                      : matchesSearch
                      ? 'bg-yellow-200/50 ring-1 ring-amber-400 cursor-text'
                      : isEditing
                      ? 'outline-none border-0 shadow-none cursor-text bg-transparent'
                      : isSelected
                      ? 'outline-none border-0 shadow-none cursor-move bg-transparent'
                      : activeTool === 'select' || activeTool === 'text'
                      ? 'outline-none cursor-text bg-transparent'
                      : 'outline-none bg-transparent'
                  }`}
                >
                  {/* 10-Button Floating Bar on Selected Text Block */}
                  {isSelected && (
                    <TextFloatingToolbar
                      block={tb}
                      onChange={(patch) => onFormatTextBlock(tb.id, patch)}
                      onStartMove={(e) => {
                        onStartEditText(null);
                        setDraggingTextId(tb.id);
                        startDragItem(e, 'text', tb.id, tb.x, tb.y, tb.w, tb.h);
                      }}
                      onMoveHoverChange={(hovering) =>
                        setHoverMoveTextId((prev) =>
                          hovering ? tb.id : prev === tb.id ? null : prev
                        )
                      }
                      onDuplicate={() => onDuplicateTextBlock(tb.id)}
                      onDelete={() => onDeleteTextBlock(tb.id)}
                    />
                  )}

                  <EditableTextContent
                    block={tb}
                    isEditing={isEditing}
                    showLiveText={showLiveText}
                    scaledFontPx={scaledFontPx}
                    overlayWidthPx={dims.width}
                    historyVersion={historyVersion}
                    onInputText={(nextText, measuredW) => onLiveTextInput(tb.id, nextText, measuredW)}
                    onCommitBlur={(finalText, measuredW) =>
                      onCommitTextBlur(tb.id, finalText, measuredW)
                    }
                    onSyncWidth={(measuredW) => {
                      if (Math.abs(measuredW - tb.w) > 0.003) {
                        onMoveTextBlockLive(tb.id, { w: measuredW });
                      }
                    }}
                    onExitEdit={() => onStartEditText(null)}
                  />
                </div>
              );
            })}

          {/* Placed Signatures & Images (with 4 corner resize handles & Move/Copy/Delete bar) */}
          {annotations
            .filter((a) => a.kind === 'signature' || a.kind === 'image')
            .map((a) => {
              const isSel = selectedItemId === a.id;
              return (
                <div
                  key={a.id}
                  data-placed-annotation={a.id}
                  data-placed-signature-id={a.id}
                  onPointerDown={(e) => {
                    if (activeTool === 'sign-place') return;
                    e.stopPropagation();
                    e.preventDefault();
                    onSelectItem(a.id);
                    onStartEditText(null);
                    startDragItem(e, 'ann', a.id, a.x, a.y, a.w, a.h);
                  }}
                  style={{
                    left: `${a.x * 100}%`,
                    top: `${a.y * 100}%`,
                    width: `${a.w * 100}%`,
                    height: `${a.h * 100}%`,
                  }}
                  className={`absolute z-25 cursor-move ${
                    isSel
                      ? 'border-2 border-dashed border-[#1f85de] bg-[#1f85de]/5'
                      : 'hover:border hover:border-dashed hover:border-[#89c4f4]'
                  }`}
                >
                  {a.dataUrl && (
                    <img
                      src={a.dataUrl}
                      alt={a.kind === 'signature' ? 'Placed signature' : 'Placed image'}
                      className="w-full h-full object-contain pointer-events-none select-none"
                    />
                  )}

                  {isSel && (
                    <>
                      {/* Floating action bar: Move, Copy, Delete */}
                      <div
                        data-annotation-toolbar="true"
                        className="absolute -top-10 left-0 bg-white border border-[#d6d9df] rounded-[6px] shadow-md px-1 py-0.5 flex items-center gap-0.5 z-30"
                        onPointerDown={(e) => e.stopPropagation()}
                        onMouseDown={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          title="Move (with center snap guides)"
                          aria-label="Move placed signature"
                          onPointerDown={(e) => startDragItem(e, 'ann', a.id, a.x, a.y, a.w, a.h)}
                          className="p-1.5 rounded hover:bg-[#f0f4f8] cursor-move text-[#2c2f34]"
                        >
                          <Move className="size-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Duplicate"
                          aria-label="Duplicate placed signature"
                          onClick={() => onDuplicateAnnotation(a.id)}
                          className="p-1.5 rounded hover:bg-[#f0f4f8] text-[#2c2f34]"
                        >
                          <Copy className="size-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Delete"
                          aria-label="Delete placed signature"
                          onClick={() => onDeleteAnnotation(a.id)}
                          className="p-1.5 rounded hover:bg-red-50 text-[#c62f2f]"
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      </div>

                      {/* 4 Corner Resize Handles */}
                      {(['nw', 'ne', 'sw', 'se'] as const).map((corner) => (
                        <div
                          key={corner}
                          onPointerDown={(e) => startResizeAnn(e, a, corner)}
                          className={`absolute size-2.5 bg-white border-2 border-[#1f85de] rounded-xs ${
                            corner === 'nw'
                              ? '-top-1.5 -left-1.5 cursor-nwse-resize'
                              : corner === 'ne'
                              ? '-top-1.5 -right-1.5 cursor-nesw-resize'
                              : corner === 'sw'
                              ? '-bottom-1.5 -left-1.5 cursor-nesw-resize'
                              : '-bottom-1.5 -right-1.5 cursor-nwse-resize'
                          }`}
                        />
                      ))}
                    </>
                  )}
                </div>
              );
            })}

          {/* Cursor-Following Transparent Signature Preview in Placement Mode */}
          {activeTool === 'sign-place' && pendingSigUrl && cursorNorm && (
            <div
              style={{
                left: `${(cursorNorm.x - 0.11) * 100}%`,
                top: `${(cursorNorm.y - 0.04) * 100}%`,
                width: '22%',
                height: '8%',
              }}
              className="absolute pointer-events-none z-40 border border-dashed border-[#2e9e66] bg-[#2e9e66]/5 opacity-85"
            >
              <img src={pendingSigUrl} alt="" className="w-full h-full object-contain" />
            </div>
          )}

          {/* Active Draw Rectangle */}
          {drawBox && (
            <div
              style={{
                left: `${Math.min(drawBox.sx, drawBox.cx) * 100}%`,
                top: `${Math.min(drawBox.sy, drawBox.cy) * 100}%`,
                width: `${Math.abs(drawBox.cx - drawBox.sx) * 100}%`,
                height: `${Math.abs(drawBox.cy - drawBox.sy) * 100}%`,
              }}
              className="absolute border-2 border-[#1f85de] bg-[#1f85de]/15 pointer-events-none z-30"
            />
          )}

          {/* Active Freehand Preview */}
          {freehandPts && freehandPts.length > 1 && (
            <svg
              viewBox="0 0 1000 1000"
              preserveAspectRatio="none"
              className="absolute inset-0 w-full h-full pointer-events-none z-30"
            >
              <polyline
                fill="none"
                stroke="#1f2329"
                strokeWidth="3"
                points={freehandPts.map((p) => `${p.x * 1000},${p.y * 1000}`).join(' ')}
              />
            </svg>
          )}
        </div>
      </div>
    </div>
  );
}
