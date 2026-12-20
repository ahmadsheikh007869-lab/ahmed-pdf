import { Check, Laptop, X } from 'lucide-react';
import type { ModalKind } from './Navbar';

interface InfoModalProps {
  modal: ModalKind;
  onClose: () => void;
}

export function InfoModal({ modal, onClose }: InfoModalProps) {
  if (!modal) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-[14px] max-w-md w-full p-6 shadow-xl border border-[#e6e0d6] relative"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close dialog"
          className="absolute right-4 top-4 p-1.5 rounded-md text-[#5c626b] hover:bg-[#f3ede3]"
        >
          <X className="size-4" />
        </button>

        {modal === 'pricing' && (
          <div>
            <div className="size-10 rounded-full bg-[#e1f6ea] text-[#2e9e66] inline-flex items-center justify-center mb-3">
              <Check className="size-5" />
            </div>
            <h2 className="text-[20px] font-bold text-[#2c2f34]">100% Free Local Edition</h2>
            <p className="mt-2 text-[14px] text-[#5c626b] leading-relaxed">
              Unlike cloud SaaS limits, every PDF tool in this local workspace runs with zero page
              caps, zero hourly task limits, and zero subscriptions.
            </p>
            <ul className="mt-4 space-y-2 text-[13.5px] text-[#2c2f34]">
              <li className="flex items-center gap-2">
                <Check className="size-4 text-[#2e9e66]" /> Unlimited pages &amp; file sizes
              </li>
              <li className="flex items-center gap-2">
                <Check className="size-4 text-[#2e9e66]" /> Zero external network APIs
              </li>
              <li className="flex items-center gap-2">
                <Check className="size-4 text-[#2e9e66]" /> Full AES-256 protect, OCR &amp; conversions
              </li>
            </ul>
          </div>
        )}

        {modal === 'desktop' && (
          <div>
            <div className="size-10 rounded-full bg-[#e2f1fc] text-[#1f85de] inline-flex items-center justify-center mb-3">
              <Laptop className="size-5" />
            </div>
            <h2 className="text-[20px] font-bold text-[#2c2f34]">Running Locally on macOS</h2>
            <p className="mt-2 text-[14px] text-[#5c626b] leading-relaxed">
              This app runs directly on your machine using your browser + local FastAPI Python
              worker. Files never leave your computer.
            </p>
          </div>
        )}

        <div className="mt-6 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="sejda-cta px-4 py-2 rounded-[6px] text-[14px] font-bold"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
}
