import { useCallback, useEffect, useRef, useState } from 'react';
import type * as pdfjsLib from 'pdfjs-dist';
import {
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Download,
  Highlighter,
  Image as ImageIcon,
  Link2,
  PenTool,
  Plus,
  Redo2,
  RotateCcw,
  RotateCw,
  Search,
  Shapes,
  Square,
  Type,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  extractPageTextBlocks,
  formatBytes,
  openPdfJsProxy,
  toPdfBlob,
  triggerBlobDownload,
  type ExtractedTextBlock,
  type LoadedPdf,
} from '../../../lib/pdfCore';
import {
  exportSejdaEditorPdf,
  type EditorAnnotation,
  type EditorLinkBox,
  type EditorPagePlan,
  type FormFieldSpec,
} from '../../../lib/pdfClientTools';
import { EditorPageView, type ActiveEditorTool } from './EditorPageView';
import { SignatureModal } from './SignatureModal';

interface SejdaPdfEditorProps {
  doc: LoadedPdf;
  toolId?: 'pdf-editor' | 'fill-sign';
  onStartOver: () => void;
}

const STORAGE_SIGS_KEY = 'sejda_local_saved_signatures_v1';

function loadSavedSignatures(): string[] {
  try {
    const raw = localStorage.getItem(STORAGE_SIGS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

interface EditorSnapshot {
  pages: EditorPagePlan[];
  textBlocks: ExtractedTextBlock[];
  annotations: EditorAnnotation[];
  formFields: FormFieldSpec[];
  links: EditorLinkBox[];
}

interface HistoryState {
  past: EditorSnapshot[];
  present: EditorSnapshot;
  future: EditorSnapshot[];
  historyVersion: number;
}

function createInitialSnapshot(doc: LoadedPdf): EditorSnapshot {
  return {
    pages: doc.pages.map((p) => ({
      id: `pg-${p.pageNumber}-${Date.now()}`,
      sourcePage: p.pageNumber,
      rotationDelta: 0,
      width: p.width,
      height: p.height,
    })),
    textBlocks: [],
    annotations: [],
    formFields: [],
    links: [],
  };
}

export function SejdaPdfEditor({ doc, toolId = 'pdf-editor', onStartOver }: SejdaPdfEditorProps) {
  const baseName = doc.name.replace(/\.pdf$/i, '');

  const [pdfProxy, setPdfProxy] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [history, setHistory] = useState<HistoryState>(() => ({
    past: [],
    present: createInitialSnapshot(doc),
    future: [],
    historyVersion: 0,
  }));

  const { pages, textBlocks, annotations, formFields, links } = history.present;

  const historyRef = useRef(history);
  historyRef.current = history;
  const checkpointSnapshotRef = useRef<EditorSnapshot | null>(null);
  const pendingCheckpointRef = useRef(false);

  const [activeTool, setActiveTool] = useState<ActiveEditorTool>('select');
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [editingTextId, setEditingTextId] = useState<string | null>(null);

  // Page Zoom & Active Page indicator (default 920px wide!)
  const [zoomPct, setZoomPct] = useState(100);
  const pageWidth = Math.round(920 * (zoomPct / 100));
  const [visiblePage, setVisiblePage] = useState(1);

  // Search
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  // Toolbar Popovers
  const [openDropdown, setOpenDropdown] = useState<
    'forms' | 'sign' | 'annotate' | 'shapes' | null
  >(null);

  // Sign workflow
  const [savedSignatures, setSavedSignatures] = useState<string[]>(() => loadSavedSignatures());
  const [sigModalOpen, setSigModalOpen] = useState(false);
  const [pendingSigUrl, setPendingSigUrl] = useState<string | null>(null);
  const [pendingSigAspect, setPendingSigAspect] = useState<number>(2.75);

  // Export state
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [exportedFile, setExportedFile] = useState<{ blob: Blob; filename: string } | null>(null);

  const pageElsRef = useRef<Map<number, HTMLDivElement>>(new Map());
  const toolbarRef = useRef<HTMLDivElement>(null);

  // Persist signatures
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_SIGS_KEY, JSON.stringify(savedSignatures));
    } catch {
      // ignore quota errors
    }
  }, [savedSignatures]);

  // Open pdfjs proxy & extract real text blocks for every page
  useEffect(() => {
    let cancelled = false;
    openPdfJsProxy(doc.bytes).then(async (proxy) => {
      if (cancelled) return;
      setPdfProxy(proxy);
      const extracted: ExtractedTextBlock[] = [];
      for (let i = 1; i <= proxy.numPages; i++) {
        const pageBlocks = await extractPageTextBlocks(proxy, i, i, 0);
        extracted.push(...pageBlocks);
      }
      if (!cancelled) {
        setHistory((prev) => ({
          ...prev,
          present: {
            ...prev.present,
            textBlocks: extracted,
          },
        }));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [doc.bytes]);

  const commitSnapshot = useCallback((updater: (prev: EditorSnapshot) => EditorSnapshot) => {
    pendingCheckpointRef.current = false;
    checkpointSnapshotRef.current = null;
    setHistory((prev) => ({
      past: [...prev.past.slice(-49), structuredClone(prev.present)],
      present: updater(prev.present),
      future: [],
      historyVersion: prev.historyVersion,
    }));
  }, []);

  const beginCheckpoint = useCallback(() => {
    if (!pendingCheckpointRef.current) {
      checkpointSnapshotRef.current = structuredClone(historyRef.current.present);
      pendingCheckpointRef.current = true;
    }
  }, []);

  const endCheckpoint = useCallback(() => {
    pendingCheckpointRef.current = false;
    checkpointSnapshotRef.current = null;
  }, []);

  const updatePresentLive = useCallback((updater: (prev: EditorSnapshot) => EditorSnapshot) => {
    setHistory((prev) => {
      const nextPresent = updater(prev.present);
      if (pendingCheckpointRef.current && checkpointSnapshotRef.current) {
        const saved = checkpointSnapshotRef.current;
        pendingCheckpointRef.current = false;
        checkpointSnapshotRef.current = null;
        return {
          past: [...prev.past.slice(-49), saved],
          present: nextPresent,
          future: [],
          historyVersion: prev.historyVersion,
        };
      }
      return {
        ...prev,
        present: nextPresent,
      };
    });
  }, []);

  const pruneEmptyNewBlocks = useCallback(() => {
    setHistory((prev) => {
      const hasEmptyNew = prev.present.textBlocks.some(
        (tb) => tb.isNew && (tb.text.trim() === '' || tb.isPlaceholder)
      );
      if (!hasEmptyNew) return prev;
      return {
        ...prev,
        present: {
          ...prev.present,
          textBlocks: prev.present.textBlocks.filter(
            (tb) => !(tb.isNew && (tb.text.trim() === '' || tb.isPlaceholder))
          ),
        },
      };
    });
  }, []);

  const handleCommitAndDeselect = useCallback(() => {
    endCheckpoint();
    pruneEmptyNewBlocks();
    setSelectedItemId(null);
    setEditingTextId(null);
  }, [endCheckpoint, pruneEmptyNewBlocks]);

  const handleUndo = useCallback(() => {
    endCheckpoint();
    setHistory((prev) => {
      if (prev.past.length === 0) return prev;
      const previous = prev.past[prev.past.length - 1];
      return {
        past: prev.past.slice(0, -1),
        present: previous,
        future: [structuredClone(prev.present), ...prev.future.slice(0, 49)],
        historyVersion: prev.historyVersion + 1,
      };
    });
    setSelectedItemId(null);
    setEditingTextId(null);
  }, [endCheckpoint]);

  const handleRedo = useCallback(() => {
    endCheckpoint();
    setHistory((prev) => {
      if (prev.future.length === 0) return prev;
      const next = prev.future[0];
      return {
        past: [...prev.past.slice(-49), structuredClone(prev.present)],
        present: next,
        future: prev.future.slice(1),
        historyVersion: prev.historyVersion + 1,
      };
    });
    setSelectedItemId(null);
    setEditingTextId(null);
  }, [endCheckpoint]);

  // Close dropdowns on outside click / Escape, handle click-outside deselect & Undo/Redo shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inFormInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT');

      if ((e.metaKey || e.ctrlKey) && !inFormInput) {
        const key = e.key.toLowerCase();
        if (key === 'z' && !e.shiftKey) {
          e.preventDefault();
          handleUndo();
          return;
        }
        if ((key === 'z' && e.shiftKey) || key === 'y') {
          e.preventDefault();
          handleRedo();
          return;
        }
      }

      if (e.key === 'Escape') {
        setOpenDropdown(null);
        if (activeTool === 'sign-place') {
          setActiveTool('select');
          setPendingSigUrl(null);
        } else if (editingTextId) {
          setEditingTextId(null);
          endCheckpoint();
        } else if (selectedItemId) {
          handleCommitAndDeselect();
        }
      }
    };

    const onDocPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (toolbarRef.current && !toolbarRef.current.contains(target)) {
        setOpenDropdown(null);
      }
      if (
        target.closest('[data-text-block-id]') ||
        target.closest('[data-floating-toolbar]') ||
        target.closest('[data-placed-annotation]') ||
        target.closest('[data-annotation-toolbar]') ||
        target.closest('[data-editor-page-overlay]') ||
        target.closest('[data-history-control]')
      ) {
        return;
      }
      handleCommitAndDeselect();
    };

    window.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDocPointerDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onDocPointerDown);
    };
  }, [activeTool, editingTextId, selectedItemId, handleUndo, handleRedo, endCheckpoint, handleCommitAndDeselect]);

  // Track visible page while scrolling continuously
  useEffect(() => {
    const onScroll = () => {
      let bestPage = 1;
      let bestDist = Infinity;
      pageElsRef.current.forEach((el, pNum) => {
        const rect = el.getBoundingClientRect();
        const dist = Math.abs(rect.top - 180);
        if (dist < bestDist) {
          bestDist = dist;
          bestPage = pNum;
        }
      });
      setVisiblePage(bestPage);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [pages.length]);

  const getDominantPageTextStyle = (blocks: ExtractedTextBlock[], page: number) => {
    const pageBlocks = blocks.filter(
      (tb) =>
        tb.page === page &&
        !tb.deleted &&
        !tb.isNew &&
        !tb.isPlaceholder &&
        tb.text.trim().length > 0
    );
    if (pageBlocks.length === 0) {
      return {
        fontSize: 12,
        fontFamily: 'Helvetica' as const,
        pdfFontName: undefined,
        color: '#212121',
        ascentRatio: undefined,
        letterSpacingEm: undefined,
      };
    }
    const nonBold = pageBlocks.filter((tb) => !tb.bold);
    const nonBoldChars = nonBold.reduce((sum, tb) => sum + tb.text.trim().length, 0);
    const pool = nonBoldChars >= 16 ? nonBold : pageBlocks;

    const buckets = new Map<string, { chars: number; sample: ExtractedTextBlock }>();
    for (const tb of pool) {
      const sizeKey = Math.round(tb.fontSize * 2) / 2;
      const key = `${tb.pdfFontName || tb.fontFamily}::${sizeKey}`;
      const len = tb.text.trim().length;
      const existing = buckets.get(key);
      if (!existing) {
        buckets.set(key, { chars: len, sample: tb });
      } else {
        existing.chars += len;
        if (!existing.sample.inkSampled && tb.inkSampled) {
          existing.sample = tb;
        }
      }
    }

    let best = pool[0];
    let bestChars = -1;
    for (const entry of buckets.values()) {
      if (entry.chars > bestChars) {
        bestChars = entry.chars;
        best = entry.sample;
      }
    }

    return {
      fontSize: best.fontSize || 12,
      fontFamily: best.fontFamily || 'Helvetica',
      pdfFontName: best.pdfFontName,
      color: best.color || '#212121',
      ascentRatio: best.ascentRatio,
      letterSpacingEm: best.letterSpacingEm,
    };
  };

  // Text block handlers
  const handleCreateTextBlock = (page: number, x: number, y: number) => {
    const id = `new-txt-${Date.now()}`;
    const dominant = getDominantPageTextStyle(historyRef.current.present.textBlocks, page);
    const placedX = Math.min(0.8, x);
    const placedY = Math.max(0.01, Math.min(0.94, y - 0.008));
    const newBlock: ExtractedTextBlock = {
      id,
      page,
      text: 'Type your text',
      originalText: '',
      x: placedX,
      y: placedY,
      w: 0.11,
      h: 0.024,
      origX: placedX,
      origY: placedY,
      origW: 0.11,
      origH: 0.024,
      fontSize: dominant.fontSize,
      fontFamily: dominant.fontFamily,
      pdfFontName: dominant.pdfFontName,
      fontWeight: 400,
      bold: false,
      italic: false,
      align: 'left',
      color: dominant.color,
      ascentRatio: dominant.ascentRatio,
      letterSpacingEm: dominant.letterSpacingEm,
      inkSampled: true,
      dirty: true,
      deleted: false,
      isNew: true,
      isPlaceholder: true,
    };
    commitSnapshot((prev) => ({
      ...prev,
      textBlocks: [
        ...prev.textBlocks.filter(
          (tb) => !(tb.isNew && (tb.text.trim() === '' || tb.isPlaceholder))
        ),
        newBlock,
      ],
    }));
    setSelectedItemId(id);
    setEditingTextId(id);
    setActiveTool('select');
  };

  const handleStartEditText = (id: string | null) => {
    if (id === null) {
      endCheckpoint();
      setHistory((prev) => {
        const hasBlank = prev.present.textBlocks.some((tb) => tb.isNew && tb.text.trim() === '');
        if (!hasBlank) return prev;
        return {
          ...prev,
          present: {
            ...prev.present,
            textBlocks: prev.present.textBlocks.filter(
              (tb) => !(tb.isNew && tb.text.trim() === '')
            ),
          },
        };
      });
      setEditingTextId(null);
      return;
    }
    const targetBlock = historyRef.current.present.textBlocks.find((tb) => tb.id === id);
    if (targetBlock && (!targetBlock.isNew || (targetBlock.text.length > 0 && !targetBlock.isPlaceholder))) {
      beginCheckpoint();
    } else {
      endCheckpoint();
    }
    setEditingTextId(id);
  };

  const handleLiveTextInput = (id: string, nextText: string, measuredWidthNorm?: number) => {
    updatePresentLive((prev) => ({
      ...prev,
      textBlocks: prev.textBlocks.map((tb) => {
        if (tb.id !== id) return tb;
        const nextW =
          typeof measuredWidthNorm === 'number' && Number.isFinite(measuredWidthNorm) && measuredWidthNorm > 0
            ? Math.max(0.012, Math.min(1 - tb.x, measuredWidthNorm))
            : tb.w;
        return { ...tb, text: nextText, w: nextW, dirty: true, isPlaceholder: false };
      }),
    }));
  };

  const handleCommitTextBlur = (id: string, finalText: string, measuredWidthNorm?: number) => {
    endCheckpoint();
    setHistory((prev) => ({
      ...prev,
      present: {
        ...prev.present,
        textBlocks: prev.present.textBlocks
          .map((tb) => {
            if (tb.id !== id) return tb;
            const nextW =
              typeof measuredWidthNorm === 'number' && Number.isFinite(measuredWidthNorm) && measuredWidthNorm > 0
                ? Math.max(0.012, Math.min(1 - tb.x, measuredWidthNorm))
                : tb.w;
            return {
              ...tb,
              text: finalText,
              w: nextW,
              dirty: true,
              isPlaceholder: tb.isPlaceholder && finalText === 'Type your text',
            };
          })
          .filter((tb) => !(tb.id === id && tb.isNew && finalText.trim() === '')),
      },
    }));
  };

  const handleFormatTextBlock = (id: string, patch: Partial<ExtractedTextBlock>) => {
    commitSnapshot((prev) => ({
      ...prev,
      textBlocks: prev.textBlocks.map((tb) => (tb.id === id ? { ...tb, ...patch } : tb)),
    }));
  };

  const handleMoveTextBlockLive = (id: string, patch: Partial<ExtractedTextBlock>) => {
    updatePresentLive((prev) => ({
      ...prev,
      textBlocks: prev.textBlocks.map((tb) => (tb.id === id ? { ...tb, ...patch } : tb)),
    }));
  };

  const handleApplySampledColors = useCallback((colors: Map<string, string>) => {
    setHistory((prev) => ({
      ...prev,
      present: {
        ...prev.present,
        textBlocks: prev.present.textBlocks.map((tb) => {
          const sampled = colors.get(tb.id);
          if (!sampled || tb.userModifiedColor || tb.inkSampled) return tb;
          return { ...tb, color: sampled, inkSampled: true };
        }),
      },
    }));
  }, []);

  const handleDuplicateTextBlock = (id: string) => {
    const copyId = `copy-txt-${Date.now()}`;
    commitSnapshot((prev) => {
      const src = prev.textBlocks.find((tb) => tb.id === id);
      if (!src) return prev;
      const copy: ExtractedTextBlock = {
        ...src,
        id: copyId,
        y: Math.min(0.95, src.y + 0.032),
        isNew: true,
        dirty: true,
        deleted: false,
      };
      return {
        ...prev,
        textBlocks: [...prev.textBlocks, copy],
      };
    });
    setSelectedItemId(copyId);
    setEditingTextId(null);
  };

  const handleDeleteTextBlock = (id: string) => {
    commitSnapshot((prev) => ({
      ...prev,
      textBlocks: prev.textBlocks.map((tb) =>
        tb.id === id ? { ...tb, deleted: true, dirty: true } : tb
      ),
    }));
    if (selectedItemId === id) setSelectedItemId(null);
    if (editingTextId === id) setEditingTextId(null);
  };

  // Signature handlers
  const activateSignaturePlacement = (dataUrl: string) => {
    const img = new Image();
    img.onload = () => {
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        setPendingSigAspect(img.naturalWidth / img.naturalHeight);
      }
    };
    img.src = dataUrl;
    setPendingSigUrl(dataUrl);
    setActiveTool('sign-place');
    setOpenDropdown(null);
    setSelectedItemId(null);
    setEditingTextId(null);
  };

  const handleUseNewSignature = (dataUrl: string) => {
    setSavedSignatures((prev) => [dataUrl, ...prev.filter((s) => s !== dataUrl)]);
    setSigModalOpen(false);
    activateSignaturePlacement(dataUrl);
  };

  const handlePlaceSignature = (page: number, nx: number, ny: number) => {
    if (!pendingSigUrl) return;
    const sigUrl = pendingSigUrl;
    const pagePlan = pages[page - 1];
    const pageAspect = (pagePlan?.width || 612) / Math.max(1, pagePlan?.height || 792);
    const w = 0.22;
    const h = Math.max(0.045, Math.min(0.18, (w * pageAspect) / Math.max(0.5, pendingSigAspect)));
    const id = `sig-${Date.now()}`;
    const placed: EditorAnnotation = {
      id,
      page,
      kind: 'signature',
      x: Math.max(0, Math.min(1 - w, nx - w / 2)),
      y: Math.max(0, Math.min(1 - h, ny - h / 2)),
      w,
      h,
      dataUrl: sigUrl,
    };
    commitSnapshot((prev) => ({
      ...prev,
      annotations: [...prev.annotations, placed],
    }));
    // Exit placement mode immediately so placed signature can be dragged/resized/deleted right away
    setActiveTool('select');
    setPendingSigUrl(null);
    setSelectedItemId(id);
  };

  // Page insertion / rotation / deletion
  const insertBlankPageAfter = (afterIndex: number) => {
    const newPageNum = afterIndex + 2;
    const refPlan = pages[Math.max(0, afterIndex)] || pages[0];
    const blankPlan: EditorPagePlan = {
      id: `blank-${Date.now()}`,
      sourcePage: null,
      rotationDelta: 0,
      width: refPlan?.width || 612,
      height: refPlan?.height || 792,
    };
    const shift = <T extends { page: number }>(arr: T[]) =>
      arr.map((it) => (it.page >= newPageNum ? { ...it, page: it.page + 1 } : it));

    commitSnapshot((prev) => {
      const nextPages = [...prev.pages];
      nextPages.splice(afterIndex + 1, 0, blankPlan);
      return {
        pages: nextPages,
        textBlocks: shift(prev.textBlocks),
        annotations: shift(prev.annotations),
        formFields: shift(prev.formFields),
        links: shift(prev.links),
      };
    });
  };

  const rotatePageAt = async (pageIdx: number, delta: number) => {
    const pageNum = pageIdx + 1;
    const targetPlan = pages[pageIdx];
    const nextRot = ((targetPlan.rotationDelta + delta) % 360 + 360) % 360;
    let reExtracted: ExtractedTextBlock[] | null = null;
    if (pdfProxy && targetPlan.sourcePage !== null) {
      reExtracted = await extractPageTextBlocks(
        pdfProxy,
        targetPlan.sourcePage,
        pageNum,
        nextRot
      );
    }
    commitSnapshot((prev) => ({
      ...prev,
      pages: prev.pages.map((p, idx) => (idx === pageIdx ? { ...p, rotationDelta: nextRot } : p)),
      textBlocks: reExtracted
        ? [...prev.textBlocks.filter((tb) => tb.page !== pageNum || tb.isNew), ...reExtracted]
        : prev.textBlocks,
    }));
  };

  const deletePageAt = (pageIdx: number) => {
    if (pages.length <= 1) return;
    const removedPageNum = pageIdx + 1;
    const adjust = <T extends { page: number }>(arr: T[]) =>
      arr
        .filter((it) => it.page !== removedPageNum)
        .map((it) => (it.page > removedPageNum ? { ...it, page: it.page - 1 } : it));

    commitSnapshot((prev) => ({
      pages: prev.pages.filter((_, idx) => idx !== pageIdx),
      textBlocks: adjust(prev.textBlocks),
      annotations: adjust(prev.annotations),
      formFields: adjust(prev.formFields),
      links: adjust(prev.links),
    }));
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const id = `img-${Date.now()}`;
      commitSnapshot((prev) => ({
        ...prev,
        annotations: [
          ...prev.annotations,
          {
            id,
            page: visiblePage,
            kind: 'image',
            x: 0.35,
            y: 0.25,
            w: 0.25,
            h: 0.16,
            dataUrl: String(reader.result),
          },
        ],
      }));
      setSelectedItemId(id);
      setActiveTool('select');
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleApplyChanges = async () => {
    setBusy(true);
    setError(null);
    setExportedFile(null);
    try {
      const outBytes = await exportSejdaEditorPdf(doc.bytes, {
        pages,
        textBlocks,
        annotations,
        formFields,
        links,
      });
      const blob = toPdfBlob(outBytes);
      const filename = `${baseName}-edited.pdf`;
      setExportedFile({ blob, filename });
      triggerBlobDownload(blob, filename);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to export edited PDF.');
    } finally {
      setBusy(false);
    }
  };

  const toolbarBtnClass = (isActive: boolean) =>
    `px-3 py-1.5 text-[13.5px] font-medium inline-flex items-center gap-1.5 transition-colors border-r border-[#c8dcf0] last:border-r-0 ${
      isActive
        ? 'bg-[#e6f2fd] text-[#1465b5] font-bold'
        : 'bg-white text-[#1f85de] hover:bg-[#f4f9fe]'
    }`;

  return (
    <div className="w-full min-h-[calc(100dvh-64px)] bg-[#eaebee] flex flex-col pb-28">
      {/* White Header Section: Online PDF editor BETA */}
      <div className="bg-white border-b border-[#e4e6ea] pt-5 pb-4 px-4 text-center relative">
        <button
          type="button"
          onClick={onStartOver}
          className="absolute left-4 sm:left-6 top-5 text-[13px] font-bold text-[#5c626b] hover:text-[#2c2f34]"
        >
          ← Upload different PDF
        </button>
        <h1 className="text-[28px] sm:text-[32px] font-bold text-[#2c2f34] leading-tight text-balance">
          {toolId === 'fill-sign' ? (
            <span>Fill &amp; Sign PDF</span>
          ) : (
            <>
              <span>Online PDF editor</span>
              <sup className="ml-1.5 text-[11px] font-bold text-[#6d727b] align-super">
                BETA
              </sup>
            </>
          )}
        </h1>
        <p className="mt-1 text-[16px] text-[#787d86] text-pretty">
          {toolId === 'fill-sign'
            ? 'Add signature to PDF. Fill out PDF forms & edit text'
            : 'Edit PDF files for free. Fill & sign PDF'}
        </p>
      </div>

      {/* Sticky Horizontal Toolbar + Floating Utility Bar */}
      <div
        ref={toolbarRef}
        className="sticky top-16 z-30 bg-[#eaebee]/95 backdrop-blur-xs border-b border-[#dcdfe4] pt-3 pb-2.5 px-4 flex flex-col items-center gap-2.5"
      >
        {/* Exact Sejda Segmented Editor Toolbar */}
        <div className="inline-flex flex-wrap items-center justify-center rounded-[5px] border border-[#96c4ee] bg-white shadow-xs overflow-visible">
          <button
            type="button"
            onClick={() => {
              setActiveTool('text');
              setPendingSigUrl(null);
              setOpenDropdown(null);
            }}
            className={`${toolbarBtnClass(activeTool === 'text')} rounded-l-[4px]`}
          >
            <Type className="size-3.5" />
            <span>Text</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTool('link');
              setPendingSigUrl(null);
              setOpenDropdown(null);
            }}
            className={toolbarBtnClass(activeTool === 'link')}
          >
            <Link2 className="size-3.5" />
            <span>Links</span>
          </button>

          {/* Forms dropdown */}
          <div className="relative border-r border-[#c8dcf0]">
            <button
              type="button"
              onClick={() => setOpenDropdown((p) => (p === 'forms' ? null : 'forms'))}
              className={toolbarBtnClass(activeTool.startsWith('form-'))}
            >
              <CheckSquare className="size-3.5" />
              <span>Forms</span>
              <ChevronDown className="size-3" />
            </button>
            {openDropdown === 'forms' && (
              <div className="absolute left-0 top-9 bg-white border border-[#d6d9df] rounded-[6px] shadow-lg py-1 z-40 w-44 text-[13px]">
                {[
                  { id: 'form-text', label: 'Text Input Field' },
                  { id: 'form-checkbox', label: 'Checkbox' },
                  { id: 'form-dropdown', label: 'Dropdown Select' },
                ].map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTool(item.id as ActiveEditorTool);
                      setOpenDropdown(null);
                    }}
                    className="w-full text-left px-3 py-1.5 hover:bg-[#f0f6fc] text-[#2c2f34]"
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Images upload */}
          <label className={`${toolbarBtnClass(false)} cursor-pointer`}>
            <ImageIcon className="size-3.5" />
            <span>Images</span>
            <input type="file" accept="image/png,image/jpeg" className="sr-only" onChange={handleImageUpload} />
          </label>

          {/* Sign dropdown */}
          <div className="relative border-r border-[#c8dcf0]">
            <button
              type="button"
              aria-expanded={openDropdown === 'sign'}
              onClick={() => setOpenDropdown((p) => (p === 'sign' ? null : 'sign'))}
              className={toolbarBtnClass(activeTool === 'sign-place' || openDropdown === 'sign')}
            >
              <PenTool className="size-3.5" />
              <span>Sign</span>
              <ChevronDown className="size-3" />
            </button>

            {openDropdown === 'sign' && (
              <div className="absolute left-0 top-9 bg-white border border-[#d6d9df] rounded-[8px] shadow-xl p-2.5 z-50 w-64 space-y-2">
                {savedSignatures.length > 0 ? (
                  <div className="space-y-1.5 max-h-56 overflow-y-auto">
                    {savedSignatures.map((sigUrl, idx) => (
                      <div
                        key={idx}
                        className="flex items-center justify-between gap-2 p-1.5 rounded-[6px] border border-[#e6e8ec] hover:border-[#2e9e66] bg-[#fcfcfd]"
                      >
                        <button
                          type="button"
                          onClick={() => activateSignaturePlacement(sigUrl)}
                          className="flex-1 h-11 flex items-center justify-center overflow-hidden"
                          title="Click to place signature on page"
                        >
                          <img
                            src={sigUrl}
                            alt={`Saved signature ${idx + 1}`}
                            className="max-h-10 max-w-full object-contain"
                          />
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete saved signature ${idx + 1}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            setSavedSignatures((prev) => prev.filter((_, i) => i !== idx));
                          }}
                          className="p-1 text-[#787d86] hover:text-[#c62f2f] rounded"
                        >
                          <X className="size-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-[12px] text-[#6d727b] text-center py-2">
                    No saved signatures yet
                  </p>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setOpenDropdown(null);
                    setSigModalOpen(true);
                  }}
                  className="w-full py-2 px-3 rounded-[6px] bg-[#eaf7f0] hover:bg-[#d8f1e3] text-[#1f7a4d] text-[13px] font-bold flex items-center justify-center gap-1.5"
                >
                  <Plus className="size-3.5" />
                  <span>New Signature</span>
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              setActiveTool('whiteout');
              setPendingSigUrl(null);
              setOpenDropdown(null);
            }}
            className={toolbarBtnClass(activeTool === 'whiteout')}
          >
            <Square className="size-3.5" />
            <span>Whiteout</span>
          </button>

          {/* Annotate dropdown */}
          <div className="relative border-r border-[#c8dcf0]">
            <button
              type="button"
              onClick={() => setOpenDropdown((p) => (p === 'annotate' ? null : 'annotate'))}
              className={toolbarBtnClass(activeTool === 'highlight' || activeTool === 'draw')}
            >
              <Highlighter className="size-3.5" />
              <span>Annotate</span>
              <ChevronDown className="size-3" />
            </button>
            {openDropdown === 'annotate' && (
              <div className="absolute left-0 top-9 bg-white border border-[#d6d9df] rounded-[6px] shadow-lg py-1 z-40 w-40 text-[13px]">
                <button
                  type="button"
                  onClick={() => {
                    setActiveTool('highlight');
                    setOpenDropdown(null);
                  }}
                  className="w-full text-left px-3 py-1.5 hover:bg-[#f0f6fc]"
                >
                  Highlight Area
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTool('draw');
                    setOpenDropdown(null);
                  }}
                  className="w-full text-left px-3 py-1.5 hover:bg-[#f0f6fc]"
                >
                  Freehand Draw
                </button>
              </div>
            )}
          </div>

          {/* Shapes dropdown */}
          <div className="relative border-r border-[#c8dcf0]">
            <button
              type="button"
              onClick={() => setOpenDropdown((p) => (p === 'shapes' ? null : 'shapes'))}
              className={toolbarBtnClass(activeTool === 'rect' || activeTool === 'circle')}
            >
              <Shapes className="size-3.5" />
              <span>Shapes</span>
              <ChevronDown className="size-3" />
            </button>
            {openDropdown === 'shapes' && (
              <div className="absolute left-0 top-9 bg-white border border-[#d6d9df] rounded-[6px] shadow-lg py-1 z-40 w-36 text-[13px]">
                <button
                  type="button"
                  onClick={() => {
                    setActiveTool('rect');
                    setOpenDropdown(null);
                  }}
                  className="w-full text-left px-3 py-1.5 hover:bg-[#f0f6fc]"
                >
                  Rectangle
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTool('circle');
                    setOpenDropdown(null);
                  }}
                  className="w-full text-left px-3 py-1.5 hover:bg-[#f0f6fc]"
                >
                  Ellipse
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            data-history-control="undo"
            title="Undo (Cmd+Z / Ctrl+Z)"
            aria-label="Undo"
            disabled={history.past.length === 0}
            onClick={handleUndo}
            className={`${toolbarBtnClass(false)} disabled:opacity-45`}
          >
            <Undo2 className="size-3.5" />
            <span>Undo</span>
          </button>

          <button
            type="button"
            data-history-control="redo"
            title="Redo (Cmd+Shift+Z / Ctrl+Y)"
            aria-label="Redo"
            disabled={history.future.length === 0}
            onClick={handleRedo}
            className={`${toolbarBtnClass(false)} rounded-r-[4px] disabled:opacity-45`}
          >
            <Redo2 className="size-3.5" />
            <span>Redo</span>
          </button>
        </div>

        {/* Centered Floating Page Utility Bar */}
        <div className="flex flex-wrap items-center justify-center gap-2 text-[13px]">
          <span className="text-[#4a76a8] font-bold tabular-nums px-1.5">
            Page {visiblePage} / {pages.length}
          </span>

          <div className="inline-flex items-center rounded-[5px] border border-[#b4d1ec] bg-white divide-x divide-[#d6e4f2]">
            <button
              type="button"
              title="Search document text"
              aria-label="Search document text"
              onClick={() => setSearchOpen((p) => !p)}
              className={`p-1.5 hover:bg-[#f0f6fc] text-[#4a76a8] ${
                searchOpen ? 'bg-[#e6f2fd]' : ''
              }`}
            >
              <Search className="size-3.5" />
            </button>
            <button
              type="button"
              title="Zoom out"
              aria-label="Zoom out"
              onClick={() => setZoomPct((z) => Math.max(60, z - 15))}
              className="p-1.5 hover:bg-[#f0f6fc] text-[#4a76a8]"
            >
              <ZoomOut className="size-3.5" />
            </button>
            <span className="px-2 text-[12px] font-bold text-[#4a76a8] tabular-nums">{zoomPct}%</span>
            <button
              type="button"
              title="Zoom in"
              aria-label="Zoom in"
              onClick={() => setZoomPct((z) => Math.min(160, z + 15))}
              className="p-1.5 hover:bg-[#f0f6fc] text-[#4a76a8]"
            >
              <ZoomIn className="size-3.5" />
            </button>
            <button
              type="button"
              title="Rotate active page left"
              aria-label="Rotate active page left"
              onClick={() => rotatePageAt(visiblePage - 1, -90)}
              className="p-1.5 hover:bg-[#f0f6fc] text-[#4a76a8]"
            >
              <RotateCcw className="size-3.5" />
            </button>
            <button
              type="button"
              title="Rotate active page right"
              aria-label="Rotate active page right"
              onClick={() => rotatePageAt(visiblePage - 1, 90)}
              className="p-1.5 hover:bg-[#f0f6fc] text-[#4a76a8]"
            >
              <RotateCw className="size-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => insertBlankPageAfter(visiblePage - 1)}
            className="inline-flex items-center gap-1 px-3 py-1 rounded-[5px] border border-[#b4d1ec] bg-white hover:bg-[#f0f6fc] text-[#1f85de] font-medium"
          >
            <Plus className="size-3.5" />
            <span>Insert page here</span>
          </button>

          {activeTool === 'sign-place' && pendingSigUrl && (
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#eaf7f0] border border-[#9be0bc] text-[#1f7a4d] text-[12.5px] font-bold">
              <span>Click anywhere on a page to place signature</span>
              <button
                type="button"
                onClick={() => {
                  setActiveTool('select');
                  setPendingSigUrl(null);
                }}
                className="underline text-[#c62f2f]"
              >
                Done
              </button>
            </div>
          )}
        </div>

        {searchOpen && (
          <div className="flex items-center gap-2 bg-white border border-[#b4d1ec] rounded-[6px] px-3 py-1 shadow-xs">
            <Search className="size-3.5 text-[#5c626b]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Find text across all pages..."
              className="text-[13px] outline-none w-56"
              autoFocus
            />
            {searchQuery && (
              <span className="text-[11.5px] text-[#5c626b] tabular-nums">
                {
                  textBlocks.filter(
                    (tb) => !tb.deleted && tb.text.toLowerCase().includes(searchQuery.toLowerCase())
                  ).length
                }{' '}
                match(es)
              </span>
            )}
            <button type="button" onClick={() => { setSearchQuery(''); setSearchOpen(false); }}>
              <X className="size-3.5 text-[#5c626b]" />
            </button>
          </div>
        )}
      </div>

      {/* Continuous Full-Width Scrollable Page Stack (Page 1 -> Final Page) */}
      <div className="w-full overflow-x-auto px-4 sm:px-8 pt-6 space-y-5 flex flex-col items-center">
        {pages.map((plan, idx) => {
          const pNum = idx + 1;
          return (
            <div key={plan.id} className="w-full flex flex-col items-center gap-4">
              <EditorPageView
                pageNumber={pNum}
                totalPages={pages.length}
                plan={plan}
                pdfProxy={pdfProxy}
                pageWidth={pageWidth}
                activeTool={activeTool}
                pendingSigUrl={pendingSigUrl}
                searchQuery={searchQuery}
                textBlocks={textBlocks.filter((tb) => tb.page === pNum)}
                annotations={annotations.filter((a) => a.page === pNum)}
                formFields={formFields.filter((f) => f.page === pNum)}
                links={links.filter((lk) => lk.page === pNum)}
                selectedItemId={selectedItemId}
                editingTextId={editingTextId}
                historyVersion={history.historyVersion}
                onSelectItem={setSelectedItemId}
                onStartEditText={handleStartEditText}
                onCommitAndDeselect={handleCommitAndDeselect}
                onBeginMoveCheckpoint={beginCheckpoint}
                onEndMoveCheckpoint={endCheckpoint}
                onLiveTextInput={handleLiveTextInput}
                onCommitTextBlur={handleCommitTextBlur}
                onFormatTextBlock={handleFormatTextBlock}
                onMoveTextBlockLive={handleMoveTextBlockLive}
                onApplySampledColors={handleApplySampledColors}
                onDuplicateTextBlock={handleDuplicateTextBlock}
                onDeleteTextBlock={handleDeleteTextBlock}
                onCreateTextBlock={handleCreateTextBlock}
                onPlaceSignature={handlePlaceSignature}
                onAddAnnotation={(ann) => {
                  commitSnapshot((prev) => ({
                    ...prev,
                    annotations: [...prev.annotations, ann],
                  }));
                  setSelectedItemId(ann.id);
                  setActiveTool('select');
                }}
                onMoveAnnotationLive={(id, patch) =>
                  updatePresentLive((prev) => ({
                    ...prev,
                    annotations: prev.annotations.map((a) =>
                      a.id === id ? { ...a, ...patch } : a
                    ),
                  }))
                }
                onDuplicateAnnotation={(id) => {
                  const nid = `ann-${Date.now()}`;
                  commitSnapshot((prev) => {
                    const src = prev.annotations.find((a) => a.id === id);
                    if (!src) return prev;
                    return {
                      ...prev,
                      annotations: [
                        ...prev.annotations,
                        { ...src, id: nid, y: Math.min(0.92, src.y + 0.04) },
                      ],
                    };
                  });
                  setSelectedItemId(nid);
                }}
                onDeleteAnnotation={(id) => {
                  commitSnapshot((prev) => ({
                    ...prev,
                    annotations: prev.annotations.filter((a) => a.id !== id),
                  }));
                  if (selectedItemId === id) setSelectedItemId(null);
                }}
                onAddFormField={(f) => {
                  commitSnapshot((prev) => ({
                    ...prev,
                    formFields: [...prev.formFields, f],
                  }));
                  setActiveTool('select');
                }}
                onDeleteFormField={(id) => {
                  commitSnapshot((prev) => ({
                    ...prev,
                    formFields: prev.formFields.filter((f) => f.id !== id),
                  }));
                }}
                onAddLinkBox={(lk) => {
                  commitSnapshot((prev) => ({
                    ...prev,
                    links: [...prev.links, lk],
                  }));
                  setActiveTool('select');
                }}
                onDeleteLinkBox={(id) => {
                  commitSnapshot((prev) => ({
                    ...prev,
                    links: prev.links.filter((lk) => lk.id !== id),
                  }));
                }}
                onRotatePage={(delta) => rotatePageAt(idx, delta)}
                onDeletePage={() => deletePageAt(idx)}
                onRegisterPageRef={(n, el) => {
                  if (el) pageElsRef.current.set(n, el);
                  else pageElsRef.current.delete(n);
                }}
              />

              {/* "+ Insert page here" pill button between pages */}
              <button
                type="button"
                onClick={() => insertBlankPageAfter(idx)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-[5px] border border-[#b4d1ec] bg-white hover:bg-[#f0f6fc] text-[#1f85de] text-[12.5px] font-medium shadow-2xs"
              >
                <Plus className="size-3.5" />
                <span>Insert page here</span>
              </button>
            </div>
          );
        })}
      </div>

      {/* Status & Error Banner above floating dock */}
      {(error || exportedFile) && (
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-40 max-w-lg w-[92vw]">
          {error && (
            <div className="p-3 rounded-[8px] bg-red-50 border border-red-200 text-[#c62f2f] text-[13px] shadow-md">
              {error}
            </div>
          )}
          {exportedFile && (
            <div className="p-3 rounded-[8px] bg-[#eaf7f0] border border-[#9be0bc] text-[#1f7a4d] text-[13px] shadow-md flex items-center justify-between gap-3">
              <span className="font-bold truncate">
                Downloaded {exportedFile.filename} ({formatBytes(exportedFile.blob.size)})
              </span>
              <button
                type="button"
                onClick={() => triggerBlobDownload(exportedFile.blob, exportedFile.filename)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#2e9e66] text-white font-bold text-[12px] shrink-0"
              >
                <Download className="size-3.5" /> Save again
              </button>
            </div>
          )}
        </div>
      )}

      {/* Bottom Center Floating Sejda Dock ("Apply changes >") */}
      <div className="fixed bottom-0 left-1/2 -translate-x-1/2 z-40 bg-[#fef1dd] border border-b-0 border-[#f2dec0] rounded-t-[10px] px-4 py-2.5 shadow-[0_-4px_16px_rgba(0,0,0,0.08)]">
        <button
          type="button"
          disabled={busy}
          onClick={handleApplyChanges}
          className="sejda-cta px-6 py-2.5 rounded-[5px] text-[15px] font-bold inline-flex items-center gap-1.5 disabled:opacity-60"
        >
          <span>{busy ? 'Applying changes...' : 'Apply changes'}</span>
          <ChevronRight className="size-4" />
        </button>
      </div>

      <SignatureModal
        open={sigModalOpen}
        onClose={() => setSigModalOpen(false)}
        onUseSignature={handleUseNewSignature}
      />
    </div>
  );
}
