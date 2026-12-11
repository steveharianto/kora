"use client";

import { useState, useEffect } from "react";
import { X } from "lucide-react";
import WeekSlotPicker, {
  type SlotSelection,
} from "@/components/storefront/WeekSlotPicker";

interface Props {
  isOpen: boolean;
  onClose: () => void;
  sku: string;
  initialDate?: string;
  initialSlot?: string;
  onAdded: (payload: { date: string; slot: string; sku: string }) => string | null | void;
}

export default function FittingModal({
  isOpen,
  onClose,
  sku,
  initialDate,
  initialSlot,
  onAdded,
}: Props) {
  const [selection, setSelection] = useState<SlotSelection | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleClose = () => {
    setError(null);
    setSelection(null);
    onClose();
  };

  useEffect(() => {
    if (!isOpen) return;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setError(null);
        setSelection(null);
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", onKey);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleAdd = () => {
    if (!selection) return;
    const err = onAdded({ date: selection.date, slot: selection.slot, sku });
    if (typeof err === "string" && err) {
      setError(err);
    } else {
      setError(null);
      setSelection(null);
    }
  };

  return (
    <>
      <div className="fixed inset-0 bg-black/30 z-[60]" onClick={handleClose} aria-hidden />
      <div className="fixed inset-0 z-[70] flex items-start justify-center p-4 sm:p-8 overflow-y-auto">
        <div className="bg-store-bg w-full max-w-[1280px] my-8 relative">
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close"
            className="absolute right-6 top-6 text-store-fg-muted hover:text-store-fg cursor-pointer"
          >
            <X className="w-5 h-5" strokeWidth={1.5} />
          </button>

          <h2 className="font-serif text-[32px] sm:text-[40px] text-store-accent text-center pt-10 pb-8">
            Book Fitting Session
          </h2>

          <div className="px-6 sm:px-10 pb-6">
            <WeekSlotPicker
              value={selection}
              onChange={(v) => {
                setSelection(v);
                setError(null);
              }}
              initialDate={initialDate}
              initialSlot={initialSlot}
            />
          </div>

          {error && (
            <div className="max-w-[520px] mx-auto px-6 pb-5">
              <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-md text-[12px] text-center">
                {error}
              </div>
            </div>
          )}

          <div className="flex justify-center pb-12">
            <button
              type="button"
              disabled={!selection}
              onClick={handleAdd}
              className={`px-10 py-3 text-[11px] tracking-[0.2em] uppercase font-medium transition-colors cursor-pointer ${
                selection
                  ? "bg-store-accent text-white hover:bg-store-accent-hover"
                  : "bg-[#C5C5C5] text-white cursor-not-allowed"
              }`}
            >
              Add to Fitting Cart
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
