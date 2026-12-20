import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Globe, Menu, X } from 'lucide-react';
import { CATEGORIES, TOOLS, type ToolId } from '../data/tools';
import { ToolIcon } from './ToolIcon';

export type ModalKind = 'pricing' | 'desktop' | null;

interface NavbarProps {
  activeTool: ToolId | null;
  onGoHome: () => void;
  onSelectTool: (toolId: ToolId) => void;
  onOpenModal: (modal: ModalKind) => void;
  backendOnline: boolean;
}

const TOP_QUICK_TOOLS: { label: string; id: ToolId; hideTablet?: boolean }[] = [
  { label: 'Compress', id: 'compress' },
  { label: 'Edit', id: 'pdf-editor' },
  { label: 'Fill & Sign', id: 'fill-sign' },
  { label: 'Merge', id: 'merge' },
  { label: 'Delete Pages', id: 'delete-pages', hideTablet: true },
  { label: 'Crop', id: 'crop', hideTablet: true },
];

export function Navbar({
  activeTool,
  onGoHome,
  onSelectTool,
  onOpenModal,
  backendOnline,
}: NavbarProps) {
  const [megaOpen, setMegaOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMegaOpen(false);
      }
    }
    function handleEsc(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setMegaOpen(false);
        setMobileOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, []);

  const pickTool = (id: ToolId) => {
    setMegaOpen(false);
    setMobileOpen(false);
    onSelectTool(id);
  };

  return (
    <header
      ref={menuRef}
      className="sticky top-0 z-30 bg-white/95 backdrop-blur-xs border-b border-[#ece7de]"
    >
      <div className="max-w-[1060px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        <div className="flex items-center gap-5 min-w-0">
          <button
            type="button"
            onClick={() => {
              setMegaOpen(false);
              onGoHome();
            }}
            className="flex items-center gap-2.5 shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2e9e66] rounded-md"
            aria-label="ahmed.pdf Home"
          >
            <svg width="30" height="30" viewBox="0 0 36 36" aria-hidden="true">
              <circle cx="18" cy="18" r="17" fill="#2e9e66" />
              <path
                d="M16.4 10h3.2l6.2 16h-3l-1.5-3.9h-6.6L13.2 26h-3L16.4 10zm1.6 3.6-2.3 6h4.6l-2.3-6z"
                fill="#ffffff"
                fillRule="evenodd"
              />
            </svg>
            <span className="text-[20px] font-bold text-[#2e9e66]">ahmed.pdf</span>
          </button>

          <nav aria-label="Primary tools" className="hidden md:flex items-center gap-1 lg:gap-2">
            <button
              type="button"
              onClick={() => setMegaOpen((prev) => !prev)}
              aria-expanded={megaOpen}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-[14px] font-bold rounded-[6px] border transition-colors ${
                megaOpen
                  ? 'bg-[#f8f5ef] border-[#cfc7ba] text-[#2c2f34]'
                  : 'bg-[#fcfbf8] border-[#e4ded4] text-[#2c2f34] hover:border-[#c9c1b4]'
              }`}
            >
              All Tools
              <ChevronDown
                className={`size-3.5 transition-transform duration-150 ${megaOpen ? 'rotate-180' : ''}`}
              />
            </button>

            {TOP_QUICK_TOOLS.map((item) => {
              const isActive = activeTool === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => pickTool(item.id)}
                  className={`px-2.5 py-1.5 text-[14px] rounded-[6px] transition-colors whitespace-nowrap ${
                    item.hideTablet ? 'hidden lg:inline-flex' : ''
                  } ${
                    isActive
                      ? 'text-[#1f7a4d] font-bold bg-[#eaf7f0]'
                      : 'text-[#2c2f34] hover:text-[#1f7a4d] hover:bg-[#f8f5ef]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="hidden md:flex items-center gap-4 shrink-0">
          <button
            type="button"
            onClick={() => onOpenModal('pricing')}
            className="text-[14px] text-[#2c2f34] hover:text-[#1f7a4d] px-1.5 py-1"
          >
            Pricing
          </button>
          <button
            type="button"
            onClick={() => onOpenModal('desktop')}
            className="text-[14px] text-[#2c2f34] hover:text-[#1f7a4d] px-1.5 py-1"
          >
            Desktop
          </button>
          <span
            title={
              backendOnline
                ? '100% Local Mode (Browser + Python Worker Ready)'
                : '100% Local Browser Mode'
            }
            className="inline-flex items-center gap-1.5 text-[#5c626b] pl-1"
          >
            <Globe className="size-4" aria-hidden="true" />
            <span
              className={`size-2 rounded-full ${
                backendOnline ? 'bg-[#2e9e66]' : 'bg-amber-500'
              }`}
            />
          </span>
        </div>

        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          className="md:hidden p-2 rounded-md text-[#2c2f34] hover:bg-[#f3ede3]"
          aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
        >
          {mobileOpen ? <X className="size-5" /> : <Menu className="size-5" />}
        </button>
      </div>

      {/* Mega Menu Dropdown */}
      {megaOpen && (
        <div className="hidden md:block absolute left-0 right-0 top-16 bg-white border-b border-[#e6e0d6] shadow-lg z-40">
          <div className="max-w-[1060px] mx-auto px-6 py-6 relative max-h-[75dvh] overflow-y-auto">
            <button
              type="button"
              onClick={() => setMegaOpen(false)}
              aria-label="Close all tools menu"
              className="absolute right-6 top-4 p-1.5 rounded-md text-[#5c626b] hover:text-[#2c2f34] hover:bg-[#f3ede3]"
            >
              <X className="size-4" />
            </button>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-5">
              {CATEGORIES.filter((c) => c.id !== 'popular').map((cat) => (
                <div key={cat.id}>
                  <h3
                    className="text-[11px] font-bold uppercase mb-2.5"
                    style={{ color: cat.headingColor }}
                  >
                    {cat.label}
                  </h3>
                  <ul className="space-y-1.5">
                    {cat.toolIds.map((toolId) => {
                      const t = TOOLS[toolId];
                      return (
                        <li key={`${cat.id}-${toolId}`}>
                          <button
                            type="button"
                            onClick={() => pickTool(toolId)}
                            className="w-full text-left flex items-center gap-2 px-1.5 py-1 rounded-md hover:bg-[#f8f5ef] text-[13px] text-[#2c2f34] transition-colors"
                          >
                            <ToolIcon
                              iconName={t.iconName}
                              badgeBg={t.badgeBg}
                              iconColor={t.iconColor}
                              size="sm"
                            />
                            <span className="truncate font-medium">{t.title}</span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Mobile Menu */}
      {mobileOpen && (
        <div className="md:hidden bg-white border-t border-[#e6e0d6] px-4 py-4 space-y-3 max-h-[80dvh] overflow-y-auto">
          <div className="grid grid-cols-2 gap-2">
            {TOP_QUICK_TOOLS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => pickTool(item.id)}
                className="text-left px-3 py-2 rounded-md bg-[#f8f5ef] text-[14px] font-medium text-[#2c2f34]"
              >
                {item.label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-4 pt-2 border-t border-[#e6e0d6] text-[14px]">
            <button type="button" onClick={() => { setMobileOpen(false); onOpenModal('pricing'); }}>
              Pricing
            </button>
            <button type="button" onClick={() => { setMobileOpen(false); onOpenModal('desktop'); }}>
              Desktop
            </button>
          </div>
        </div>
      )}
    </header>
  );
}
