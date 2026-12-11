import { useEffect, type ReactNode } from "react";
import { X } from "lucide-react";

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  eyebrow?: string;
  maxWidth?: string;
  children: ReactNode;
}

export function Modal({
  open,
  onClose,
  title,
  eyebrow,
  maxWidth = "max-w-md",
  children,
}: ModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        className={`w-full ${maxWidth} max-h-[90vh] overflow-y-auto rounded-lg bg-[#201E1B] border border-[#302D28] p-5 space-y-4`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#302D28] pb-3">
          <div>
            {eyebrow && (
              <div className="text-[11px] font-medium uppercase tracking-wider text-[#9C968B]">
                {eyebrow}
              </div>
            )}
            <h2 className="text-lg font-semibold text-[#ECE8DF] mt-0.5">
              {title}
            </h2>
          </div>
          <button
            onClick={onClose}
            className="rounded p-1 text-[#9C968B] hover:text-[#ECE8DF] hover:bg-[#2A2723] transition cursor-pointer"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {children}
      </div>
    </div>
  );
}
