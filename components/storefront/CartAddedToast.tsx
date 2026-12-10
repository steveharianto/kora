"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { Check, X } from "lucide-react";
import { formatRupiah } from "@/lib/utils";

export interface CartToastItem {
  sku: string;
  name: string;
  image: string | null;
  price?: number;
  subtitle?: string;
}

export interface CartToastPayload {
  id: number;
  title: string;
  items: CartToastItem[];
  error?: string;
}

const ITEM_STEP_MS = 1000;
const FINAL_HOLD_MS = 2800;
const ERROR_HOLD_MS = 3000;

/**
 * Floating storefront cart notification card.
 * Cycles through multiple items every 1s and holds the final item longer.
 */
export default function CartAddedToast({
  toast,
  onClose,
}: {
  toast: CartToastPayload;
  onClose: () => void;
}) {
  const [activeIndex, setActiveIndex] = useState(0);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (toast.error || toast.items.length === 0) {
      const t = setTimeout(() => onCloseRef.current(), ERROR_HOLD_MS);
      return () => clearTimeout(t);
    }

    if (activeIndex < toast.items.length - 1) {
      const t = setTimeout(() => setActiveIndex((i) => i + 1), ITEM_STEP_MS);
      return () => clearTimeout(t);
    }

    const t = setTimeout(() => onCloseRef.current(), FINAL_HOLD_MS);
    return () => clearTimeout(t);
  }, [activeIndex, toast]);

  if (toast.error || toast.items.length === 0) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="fixed bottom-4 right-4 left-4 sm:left-auto sm:bottom-6 sm:right-6 sm:w-[340px] z-[60] bg-store-fg text-white border border-white/10 shadow-xl px-4 py-3 flex items-center justify-between gap-3 kora-toast-enter"
      >
        <p className="text-[12px] tracking-wider truncate">
          {toast.error || toast.title}
        </p>
        <button
          type="button"
          onClick={onClose}
          aria-label="Dismiss notification"
          className="text-white/70 hover:text-white transition-colors cursor-pointer flex-shrink-0"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  }

  const total = toast.items.length;
  const safeIndex = Math.min(activeIndex, total - 1);
  const current = toast.items[safeIndex];

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 right-4 left-4 sm:left-auto sm:bottom-6 sm:right-6 sm:w-[340px] z-[60] bg-store-surface border border-store-border-strong shadow-[0_14px_38px_rgba(0,0,0,0.14)] kora-toast-enter"
    >
      <div className="px-3.5 py-2.5 border-b border-store-border bg-store-bg/60 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-4 h-4 rounded-full bg-store-accent text-store-accent-fg flex items-center justify-center flex-shrink-0">
            <Check className="w-2.5 h-2.5" strokeWidth={2.5} />
          </span>
          <span className="text-[10.5px] tracking-[0.18em] uppercase text-store-fg font-medium truncate">
            {toast.title}
          </span>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          {total > 1 && (
            <span className="text-[10.5px] tracking-wider text-store-fg-muted tabular-nums">
              {safeIndex + 1} / {total}
            </span>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Dismiss notification"
            className="text-store-fg-muted hover:text-store-fg transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div
        key={`${toast.id}-${safeIndex}`}
        className="p-3.5 flex items-center gap-3.5 kora-toast-enter"
      >
        <div className="relative w-[56px] h-[74px] flex-shrink-0 bg-store-bg overflow-hidden border border-store-border flex items-center justify-center">
          {current.image ? (
            <Image
              src={current.image}
              alt={current.name}
              fill
              sizes="56px"
              className="object-cover"
            />
          ) : (
            <span className="text-[10px] tracking-[0.16em] uppercase text-store-fg-muted">
              {current.sku}
            </span>
          )}
        </div>

        <div className="flex-1 min-w-0">
          <p className="font-serif text-[15px] leading-snug text-store-fg line-clamp-2">
            {current.sku}-{current.name}
          </p>
          {current.subtitle && (
            <p className="text-[11px] text-store-fg-muted mt-0.5 truncate">
              {current.subtitle}
            </p>
          )}
          {typeof current.price === "number" && (
            <p className="text-[12px] text-store-fg font-medium mt-1.5">
              {formatRupiah(current.price)}
            </p>
          )}
        </div>
      </div>

      {total > 1 && (
        <div className="px-3.5 pb-3 flex items-center gap-1" aria-hidden>
          {toast.items.map((it, i) => (
            <span
              key={`${it.sku}-${i}`}
              className={`h-[2px] flex-1 transition-colors duration-200 ${
                i <= safeIndex ? "bg-store-accent" : "bg-store-border"
              }`}
            />
          ))}
        </div>
      )}
    </div>
  );
}
