import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Layers,
  Sparkles,
} from 'lucide-react';
import { CATEGORIES, TOOLS, type ToolId } from '../data/tools';
import { ToolIcon } from './ToolIcon';

interface HomepageProps {
  onSelectTool: (toolId: ToolId) => void;
  backendOnline: boolean;
}

function PolkaDotsArc({ side }: { side: 'left' | 'right' }) {
  const dots: { cx: number; cy: number; r: number }[] = [];
  for (let row = 0; row < 12; row++) {
    for (let col = 0; col < 6; col++) {
      const x = side === 'left' ? col * 18 + (row % 2) * 9 : 110 - (col * 18 + (row % 2) * 9);
      const y = row * 18 + 12;
      const dist = Math.hypot(x - (side === 'left' ? -10 : 120), y - 110);
      if (dist < 118) {
        dots.push({ cx: x, cy: y, r: 2.6 });
      }
    }
  }
  return (
    <svg
      width="115"
      height="230"
      viewBox="0 0 115 230"
      className={`hidden md:block pointer-events-none select-none absolute top-4 opacity-40 ${
        side === 'left' ? 'left-0' : 'right-0'
      }`}
      aria-hidden="true"
    >
      {dots.map((d, idx) => (
        <circle key={idx} cx={d.cx} cy={d.cy} r={d.r} fill="#7dd6b6" />
      ))}
    </svg>
  );
}

function AnimatedOceanWaveDivider({
  backColor,
  frontColor,
  bgColor = 'transparent',
}: {
  backColor: string;
  frontColor: string;
  bgColor?: string;
}) {
  return (
    <div
      className="relative w-full h-20 sm:h-28 overflow-hidden pointer-events-none select-none"
      style={{ backgroundColor: bgColor }}
      aria-hidden="true"
    >
      <div className="sejda-wave-track-reverse absolute inset-y-0 left-0 h-full">
        <svg viewBox="0 0 2880 120" preserveAspectRatio="none" className="w-full h-full block">
          <path
            d="M0,42 C240,94 460,12 720,48 C980,84 1200,16 1440,42 C1680,94 1900,12 2160,48 C2420,84 2640,16 2880,42 L2880,120 L0,120 Z"
            fill={backColor}
          />
        </svg>
      </div>
      <div className="sejda-wave-track absolute inset-y-0 left-0 h-full">
        <svg viewBox="0 0 2880 120" preserveAspectRatio="none" className="w-full h-full block">
          <path
            d="M0,58 C260,16 490,98 760,54 C1010,14 1230,90 1440,58 C1700,16 1930,98 2200,54 C2450,14 2670,90 2880,58 L2880,120 L0,120 Z"
            fill={frontColor}
          />
        </svg>
      </div>
    </div>
  );
}

function RevealBlock({
  direction,
  initialVisible = false,
  children,
}: {
  direction: 'left' | 'right';
  initialVisible?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(initialVisible);

  useEffect(() => {
    if (visible) return;
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          obs.disconnect();
        }
      },
      { threshold: 0.08, rootMargin: '0px 0px -24px 0px' }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [visible]);

  return (
    <div
      ref={ref}
      className={`reveal-section ${
        visible
          ? 'reveal-visible'
          : direction === 'left'
          ? 'reveal-from-left'
          : 'reveal-from-right'
      }`}
    >
      {children}
    </div>
  );
}

interface HowToGuide {
  id: string;
  title: string;
  bg: string;
  accentColor: string;
  blobColor?: string;
  ctaLabel: string;
  toolId: ToolId;
  steps: string[];
}

const HOW_TO_GUIDES: HowToGuide[] = [
  {
    id: 'edit-pdf',
    title: 'How to edit PDF files',
    bg: '#ffffff',
    accentColor: '#2e9e66',
    ctaLabel: 'Edit PDF files',
    toolId: 'pdf-editor',
    steps: [
      'Open your document in the PDF Editor — files stay 100% private on your device.',
      'Click any existing text line once to select, drag, or restyle font, size, color, and alignment.',
      'Double-click a text line (or select Text and tap blank space) to type and edit inline without cursor jumps.',
      'Add clickable links, images, whiteouts, highlights, shapes, or interactive form fields.',
      'Draw, type, or upload transparent signatures and place them anywhere on any page.',
      'Use Undo and Redo freely, then click Apply changes to download your updated PDF.',
    ],
  },
  {
    id: 'pdf-to-word',
    title: 'How to convert a PDF to Word',
    bg: '#eef5fc',
    accentColor: '#1f85de',
    blobColor: '#bfdcf9',
    ctaLabel: 'Convert PDF to Word',
    toolId: 'pdf-to-word',
    steps: [
      'Upload your PDF directly into the local PDF To Word converter — no account or login needed.',
      'Choose Word (.docx) or switch output formats in the side panel (Excel, PowerPoint, JPG, or Text).',
      'Download your editable Microsoft Word document with paragraphs, tables, and embedded images preserved.',
    ],
  },
  {
    id: 'combine-pdf',
    title: 'How to combine PDF files',
    bg: '#ffffff',
    accentColor: '#2e9e66',
    ctaLabel: 'Merge PDF files',
    toolId: 'merge',
    steps: [
      'Select two or more PDFs or JPG/PNG images to merge into a single clean document.',
      'Drag files or switch to page thumbnails to reorder, rotate, or pick exact page ranges.',
      'Click Merge PDFs to download your combined document immediately.',
    ],
  },
  {
    id: 'pdf-to-jpg',
    title: 'How to convert PDF to JPG',
    bg: '#fdf1ea',
    accentColor: '#d4732b',
    blobColor: '#f7ceb3',
    ctaLabel: 'Convert PDF to JPG',
    toolId: 'pdf-to-jpg',
    steps: [
      'Open PDF To JPG and drop in any multi-page PDF document.',
      'Pick JPG or PNG output format and choose screen (72 DPI), balanced (150 DPI), or sharp (220 DPI) resolution.',
      'Export single pages directly or download every page bundled neatly in a ZIP archive.',
    ],
  },
  {
    id: 'delete-pages',
    title: 'How to delete pages from PDF',
    bg: '#ffffff',
    accentColor: '#1f85de',
    ctaLabel: 'Delete PDF pages',
    toolId: 'delete-pages',
    steps: [
      'Upload your PDF to view high-clarity page thumbnails for the entire document.',
      'Click any pages you want removed or enter a page range (e.g. 2, 4-6).',
      'Apply changes to save a clean PDF containing only the pages you want to keep.',
    ],
  },
  {
    id: 'edit-mac',
    title: 'How to edit PDF on Mac',
    bg: '#eaf7f0',
    accentColor: '#2e9e66',
    blobColor: '#aee5c7',
    ctaLabel: 'Edit PDF on Mac, Windows & Linux',
    toolId: 'pdf-editor',
    steps: [
      'Launch any tool right inside Chrome or Safari on macOS with zero native installs or subscriptions.',
      'Enjoy crisp Retina HD page rendering, smooth vertical scrolling, and instant local processing.',
    ],
  },
  {
    id: 'sign-pdf',
    title: 'How to sign a PDF',
    bg: '#ffffff',
    accentColor: '#2e9e66',
    ctaLabel: 'Fill & Sign PDF',
    toolId: 'fill-sign',
    steps: [
      'Open Fill & Sign and load your contract, application, or agreement.',
      'Click Sign → New Signature to draw freehand, type in cursive styles, or upload a signature scan.',
      'Tap anywhere on a page to place your transparent signature, then drag or resize corners freely.',
      'Add dates or initials with the Text tool and click Apply changes to export your signed PDF.',
    ],
  },
];

export function Homepage({ onSelectTool, backendOnline }: HomepageProps) {
  const scrollToTools = () => {
    const el = document.getElementById('tools-grid');
    if (el) el.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <main className="overflow-x-hidden">
      {/* Hero Section (Off-white background + polka dots + animated S-curve wave divider) */}
      <section className="relative bg-white overflow-hidden pt-14 sm:pt-16 pb-0">
        <PolkaDotsArc side="left" />
        <PolkaDotsArc side="right" />

        <div className="max-w-[1060px] mx-auto px-4 sm:px-6 text-center relative z-10 pb-10 sm:pb-14">
          <h1 className="text-[32px] sm:text-[42px] font-bold text-[#2c2f34] leading-[1.15] text-balance">
            We help with your PDF tasks
          </h1>
          <p className="mt-2 text-[18px] sm:text-[21px] text-[#1f7a4d] text-pretty">
            Easy, pleasant and productive PDF editor
          </p>

          <div className="mt-8 flex flex-col items-center">
            <button
              type="button"
              onClick={() => onSelectTool('pdf-editor')}
              className="sejda-hero-cta px-6 py-3 rounded-[6px] text-[16px] sm:text-[17px] inline-flex items-center gap-2"
            >
              <span>
                <strong className="font-bold">Edit a PDF document</strong> - it&apos;s free
              </span>
              <ChevronRight className="size-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={scrollToTools}
              className="mt-4 inline-flex items-center gap-1.5 text-[14px] text-[#5c626b] hover:text-[#2c2f34] py-1"
            >
              <span>
                or choose one of our <strong className="font-bold">40+ PDF tools</strong>
              </span>
              <ChevronDown className="size-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <AnimatedOceanWaveDivider backColor="#ece2d3" frontColor="#f3ede3" />
      </section>

      {/* Warm Cream Tool Grid Section (All 9 Categories, centered max-w 1060px) */}
      <section id="tools-grid" className="bg-[#f3ede3] pb-16 pt-2">
        <div className="max-w-[1060px] mx-auto px-4 sm:px-6 space-y-12">
          {CATEGORIES.map((category, idx) => (
            <RevealBlock
              key={category.id}
              direction={idx % 2 === 0 ? 'left' : 'right'}
              initialVisible={idx === 0}
            >
              <div id={`cat-${category.id}`}>
                <h2
                  className="text-[13.5px] font-bold uppercase mb-4"
                  style={{ color: category.headingColor }}
                >
                  {category.label}
                </h2>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {category.toolIds.map((toolId) => {
                    const tool = TOOLS[toolId];
                    return (
                      <button
                        key={`${category.id}-${tool.id}`}
                        type="button"
                        onClick={() => onSelectTool(tool.id)}
                        className="sejda-card p-5 text-left flex flex-col justify-start min-h-[126px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2e9e66]"
                      >
                        <div className="flex items-center gap-3">
                          <ToolIcon
                            iconName={tool.iconName}
                            badgeBg={tool.badgeBg}
                            iconColor={tool.iconColor}
                          />
                          <span className="text-[16px] font-bold text-[#2c2f34] inline-flex items-center gap-2">
                            {tool.title}
                            {tool.badgeLabel && (
                              <span className="text-[11px] font-bold px-1.5 py-0.5 rounded bg-[#2e9e66] text-white leading-none">
                                {tool.badgeLabel}
                              </span>
                            )}
                          </span>
                        </div>
                        <p className="mt-2.5 text-[13.5px] leading-[1.45] text-[#5c626b] text-pretty">
                          {tool.description}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>
            </RevealBlock>
          ))}
        </div>

        {/* 4.5 Stars (2275 Google reviews) Laurel Badge */}
        <div className="max-w-[1060px] mx-auto px-4 sm:px-6 pt-14 text-center">
          <div className="inline-flex items-center gap-3 bg-white/85 border border-[#e6e0d6] rounded-full px-6 py-3 shadow-xs">
            <svg width="26" height="34" viewBox="0 0 26 34" aria-hidden="true" className="text-[#d99b26]">
              <path
                d="M19 30C10 27 5 18 7 8M15 24c-4-2-6-6-5-11M13 18c-3-1-4-4-3-8M17 28c-3 0-6-2-7-5"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
              />
            </svg>
            <div className="flex flex-col items-center">
              <div className="flex items-center gap-2">
                <span className="text-[24px] font-bold text-[#2c2f34] leading-none tabular-nums">
                  4.5
                </span>
                <div className="flex items-center gap-0.5" aria-label="4.5 out of 5 stars">
                  {[0, 1, 2, 3].map((i) => (
                    <svg key={i} width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        d="M12 2.5l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.3l-5.8 3.1 1.1-6.5-4.7-4.6 6.5-.9L12 2.5z"
                        fill="#f59e0b"
                      />
                    </svg>
                  ))}
                  <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                    <defs>
                      <linearGradient id="halfStar">
                        <stop offset="50%" stopColor="#f59e0b" />
                        <stop offset="50%" stopColor="#e5e7eb" />
                      </linearGradient>
                    </defs>
                    <path
                      d="M12 2.5l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.3l-5.8 3.1 1.1-6.5-4.7-4.6 6.5-.9L12 2.5z"
                      fill="url(#halfStar)"
                    />
                  </svg>
                </div>
              </div>
              <span className="mt-1 text-[12.5px] text-[#5c626b] tabular-nums">
                2275 Google reviews
              </span>
            </div>
            <svg width="26" height="34" viewBox="0 0 26 34" aria-hidden="true" className="text-[#d99b26] scale-x-[-1]">
              <path
                d="M19 30C10 27 5 18 7 8M15 24c-4-2-6-6-5-11M13 18c-3-1-4-4-3-8M17 28c-3 0-6-2-7-5"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
              />
            </svg>
          </div>
        </div>
      </section>

      {/* Works The Way You Work (Custom Tailored Cards) */}
      <section className="bg-[#f8f5ef] border-t border-[#e6e0d6] pt-14 pb-6">
        <div className="max-w-[1060px] mx-auto px-4 sm:px-6 text-center">
          <h2 className="text-[28px] font-bold text-[#2c2f34] text-balance">
            Works the way you work
          </h2>
          <p className="mt-1.5 text-[16px] text-[#5c626b] text-pretty">
            Everything runs fast and privately right on your computer — zero sign-ins or upload limits
          </p>

          <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 gap-6 text-left max-w-[920px] mx-auto">
            <div className="bg-white rounded-[14px] p-7 border border-[#e6e0d6] shadow-xs flex flex-col justify-between">
              <div>
                <div className="size-12 rounded-full bg-[#e1f6ea] text-[#2e9e66] inline-flex items-center justify-center mb-4">
                  <Sparkles className="size-6" />
                </div>
                <h3 className="text-[20px] font-bold text-[#2c2f34]">Instant Browser Studio</h3>
                <p className="mt-2 text-[14.5px] text-[#5c626b] leading-relaxed text-pretty">
                  Edit, sign, and organize PDFs right in your browser with Retina HD clarity. Files
                  stay private on your device.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onSelectTool('pdf-editor')}
                className="mt-6 inline-flex items-center gap-1.5 text-[14px] font-bold text-[#1f7a4d] hover:text-[#1465b5] transition-colors w-fit"
              >
                <span>Start editing — it&apos;s free</span>
                <ArrowRight className="size-4" aria-hidden="true" />
              </button>
            </div>

            <div className="bg-white rounded-[14px] p-7 border border-[#e6e0d6] shadow-xs flex flex-col justify-between">
              <div>
                <div className="size-12 rounded-full bg-[#e2f1fc] text-[#1f85de] inline-flex items-center justify-center mb-4">
                  <Layers className="size-6" />
                </div>
                <h3 className="text-[20px] font-bold text-[#2c2f34]">Complete Multi-Tool Engine</h3>
                <p className="mt-2 text-[14.5px] text-[#5c626b] leading-relaxed text-pretty">
                  Compress heavy files, merge documents, and convert PDFs to Word, Excel, or
                  PowerPoint without limits.
                </p>
              </div>
              <div className="mt-6 flex items-center justify-between gap-4">
                <button
                  type="button"
                  onClick={scrollToTools}
                  className="inline-flex items-center gap-1.5 text-[14px] font-bold text-[#1f85de] hover:text-[#1f7a4d] transition-colors w-fit"
                >
                  <span>Explore all tools</span>
                  <ArrowRight className="size-4" aria-hidden="true" />
                </button>
                <span
                  className={`inline-flex items-center gap-1.5 text-[12px] font-bold ${
                    backendOnline ? 'text-[#1f7a4d]' : 'text-[#5c626b]'
                  }`}
                >
                  <span
                    className={`size-2 rounded-full ${
                      backendOnline ? 'bg-[#2e9e66]' : 'bg-amber-500'
                    }`}
                  />
                  {backendOnline ? 'Worker Ready' : 'Browser Mode'}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Soft Animated Wave Transition into How-To PDF Guides */}
        <div className="mt-10">
          <AnimatedOceanWaveDivider backColor="#eef2f6" frontColor="#ffffff" />
        </div>
      </section>

      {/* How-To PDF Guides (7 Alternating White / Pastel Sections) */}
      <section className="bg-white">
        <div className="max-w-[1060px] mx-auto px-4 sm:px-6 pt-10 pb-4 text-center">
          <h2 className="text-[26px] sm:text-[30px] font-bold text-[#2c2f34] text-balance">
            How-To PDF Guides
          </h2>
        </div>

        {HOW_TO_GUIDES.map((guide, idx) => (
          <div
            key={guide.id}
            className="relative overflow-hidden py-12 sm:py-14"
            style={{ backgroundColor: guide.bg }}
          >
            {guide.blobColor && (
              <>
                <div
                  className="hidden md:block absolute -left-16 top-1/2 -translate-y-1/2 w-36 h-44 rounded-[36px] opacity-60 pointer-events-none"
                  style={{ backgroundColor: guide.blobColor }}
                  aria-hidden="true"
                />
                <div
                  className="hidden md:block absolute -right-16 top-1/2 -translate-y-1/2 w-36 h-44 rounded-[36px] opacity-60 pointer-events-none"
                  style={{ backgroundColor: guide.blobColor }}
                  aria-hidden="true"
                />
              </>
            )}

            <RevealBlock direction={idx % 2 === 0 ? 'left' : 'right'}>
              <div className="max-w-[780px] mx-auto px-4 sm:px-6 relative z-10">
                <h3 className="text-[20px] sm:text-[22px] font-bold text-[#2c2f34] text-balance">
                  {guide.title}
                </h3>
                <ul className="mt-4 space-y-2.5">
                  {guide.steps.map((step, sIdx) => (
                    <li
                      key={sIdx}
                      className="flex items-start gap-2.5 text-[14.5px] leading-relaxed text-[#434850]"
                    >
                      <CheckCircle2
                        className="size-4 mt-1 shrink-0"
                        style={{ color: guide.accentColor }}
                        aria-hidden="true"
                      />
                      <span>{step}</span>
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  onClick={() => onSelectTool(guide.toolId)}
                  className="mt-5 inline-flex items-center gap-1.5 text-[14px] font-bold hover:underline"
                  style={{ color: guide.accentColor }}
                >
                  <span>{guide.ctaLabel}</span>
                  <ArrowRight className="size-4" aria-hidden="true" />
                </button>
              </div>
            </RevealBlock>
          </div>
        ))}
      </section>

      {/* Soft Curved Wave Transition into Clean Footer */}
      <AnimatedOceanWaveDivider backColor="#ece2d3" frontColor="#f3ede3" bgColor="#ffffff" />

      {/* Clean Bottom Footer */}
      <footer className="bg-[#f3ede3] pb-12 pt-4">
        <div className="max-w-[1060px] mx-auto px-4 sm:px-6 grid grid-cols-2 sm:grid-cols-4 gap-8 text-[13px]">
          <div>
            <h4 className="font-bold text-[#2c2f34] uppercase text-[11px] mb-3">Popular Tools</h4>
            <ul className="space-y-1.5 text-[#5c626b]">
              {(['pdf-editor', 'compress', 'merge', 'split', 'crop', 'fill-sign'] as ToolId[]).map(
                (id) => (
                  <li key={id}>
                    <button
                      type="button"
                      onClick={() => onSelectTool(id)}
                      className="hover:text-[#1f7a4d]"
                    >
                      {TOOLS[id].title}
                    </button>
                  </li>
                )
              )}
            </ul>
          </div>
          <div>
            <h4 className="font-bold text-[#2c2f34] uppercase text-[11px] mb-3">Split &amp; Organize</h4>
            <ul className="space-y-1.5 text-[#5c626b]">
              {(
                [
                  'alternate-mix',
                  'organize',
                  'extract-pages',
                  'split-by-bookmarks',
                  'split-in-half',
                  'split-by-size',
                ] as ToolId[]
              ).map((id) => (
                <li key={id}>
                  <button
                    type="button"
                    onClick={() => onSelectTool(id)}
                    className="hover:text-[#1f7a4d]"
                  >
                    {TOOLS[id].title}
                  </button>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h4 className="font-bold text-[#2c2f34] uppercase text-[11px] mb-3">Convert &amp; Security</h4>
            <ul className="space-y-1.5 text-[#5c626b]">
              {(
                [
                  'pdf-to-word',
                  'word-to-pdf',
                  'jpg-to-pdf',
                  'html-to-pdf',
                  'protect',
                  'redact',
                ] as ToolId[]
              ).map((id) => (
                <li key={id}>
                  <button
                    type="button"
                    onClick={() => onSelectTool(id)}
                    className="hover:text-[#1f7a4d]"
                  >
                    {TOOLS[id].title}
                  </button>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h4 className="font-bold text-[#2c2f34] uppercase text-[11px] mb-3">Other Utilities</h4>
            <ul className="space-y-1.5 text-[#5c626b]">
              {(
                [
                  'bates-numbering',
                  'page-numbers',
                  'header-footer',
                  'n-up',
                  'rotate',
                  'repair',
                ] as ToolId[]
              ).map((id) => (
                <li key={id}>
                  <button
                    type="button"
                    onClick={() => onSelectTool(id)}
                    className="hover:text-[#1f7a4d]"
                  >
                    {TOOLS[id].title}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>
        <div className="max-w-[1060px] mx-auto px-4 sm:px-6 mt-8 pt-6 border-t border-[#e6e0d6] flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#5c626b]">
          <span>ahmed.pdf Local PDF Suite — 100% on-machine processing, zero external uploads</span>
          <span>All {Object.keys(TOOLS).length} tools active locally</span>
        </div>
      </footer>
    </main>
  );
}
