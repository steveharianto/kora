"use client";

import { useState, useEffect } from "react";
import { X, ChevronDown, Info } from "lucide-react";
import SizeGuideModal from "@/components/storefront/SizeGuideModal";
import { STYLE_TAGS } from "@/lib/styleTags";

export interface FilterState {
  brands: string[];
  sizes: string[];
  styles: string[];
}

interface Props {
  isOpen: boolean;
  onClose: () => void;
  facets: {
    brands: string[];
    sizeBuckets: string[];
    styles: string[];
  };
  value: FilterState;
  onApply: (next: FilterState) => void;
  onClearAll: () => void;
}

export default function FilterDrawer({
  isOpen,
  onClose,
  facets,
  value,
  onApply,
  onClearAll,
}: Props) {
  const [draft, setDraft] = useState<FilterState>(value);
  const [isSizeGuideOpen, setIsSizeGuideOpen] = useState(false);

  useEffect(() => {
    if (isOpen) setDraft(value);
  }, [isOpen, value]);

  const [openSections, setOpenSections] = useState({
    brand: true,
    size: true,
    style: true,
  });

  const toggleSection = (k: keyof typeof openSections) =>
    setOpenSections((s) => ({ ...s, [k]: !s[k] }));

  const toggleArray = (key: keyof FilterState, v: string) =>
    setDraft((d) => {
      const cur = d[key];
      const next = cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v];
      return { ...d, [key]: next };
    });

  if (!isOpen) return null;

  return (
    <>
      <div
        className="fixed inset-0 bg-black/30 z-[60]"
        onClick={onClose}
        aria-hidden="true"
      />

      <aside className="fixed top-0 right-0 bottom-0 w-full max-w-[520px] bg-store-bg z-[70] flex flex-col shadow-2xl">
        <div className="flex items-center justify-between px-7 pt-7 pb-5">
          <h2 className="font-serif text-[28px] tracking-[0.02em] text-store-fg">
            Filter
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close filter"
            className="text-store-fg-muted hover:text-store-fg transition-colors cursor-pointer"
          >
            <X className="w-6 h-6" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-7 pb-6">
          <Section
            title={`Brand (${facets.brands.length})`}
            open={openSections.brand}
            onToggle={() => toggleSection("brand")}
          >
            <div className="grid grid-cols-2 gap-x-6 gap-y-3">
              {facets.brands.map((b) => (
                <Checkbox
                  key={b}
                  label={b}
                  checked={draft.brands.includes(b)}
                  onChange={() => toggleArray("brands", b)}
                />
              ))}
            </div>
          </Section>

          <Section
            title={`Size (${facets.sizeBuckets.length})`}
            open={openSections.size}
            onToggle={() => toggleSection("size")}
            action={
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setIsSizeGuideOpen(true);
                }}
                className="inline-flex items-center gap-1.5 text-[11px] tracking-[0.14em] uppercase text-store-fg-muted hover:text-store-fg transition-colors cursor-pointer"
              >
                <Info className="w-3.5 h-3.5" strokeWidth={1.8} />
                How we size
              </button>
            }
          >
            <div className="flex flex-col gap-3">
              {facets.sizeBuckets.map((s) => (
                <Checkbox
                  key={s}
                  label={s}
                  checked={draft.sizes.includes(s)}
                  onChange={() => toggleArray("sizes", s)}
                />
              ))}
            </div>
          </Section>

          <Section
            title={`Style (${STYLE_TAGS.length})`}
            open={openSections.style}
            onToggle={() => toggleSection("style")}
          >
            <div className="grid grid-cols-2 gap-x-6 gap-y-3">
              {STYLE_TAGS.map((s) => (
                <Checkbox
                  key={s}
                  label={s}
                  checked={draft.styles.includes(s)}
                  onChange={() => toggleArray("styles", s)}
                />
              ))}
            </div>
          </Section>
        </div>

        <div className="border-t border-store-border px-7 py-5 flex gap-3">
          <button
            type="button"
            onClick={() => {
              onClearAll();
              setDraft({ brands: [], sizes: [], styles: [] });
            }}
            className="flex-1 py-3.5 border border-store-fg text-[11px] tracking-[0.2em] uppercase font-medium text-store-fg hover:bg-store-hover/40 transition-colors cursor-pointer"
          >
            Clear All
          </button>
          <button
            type="button"
            onClick={() => onApply(draft)}
            className="flex-1 py-3.5 bg-store-accent text-store-accent-fg text-[11px] tracking-[0.2em] uppercase font-medium hover:bg-store-accent-hover transition-colors cursor-pointer"
          >
            Apply Filter
          </button>
        </div>
      </aside>

      <SizeGuideModal
        isOpen={isSizeGuideOpen}
        onClose={() => setIsSizeGuideOpen(false)}
      />
    </>
  );
}

function Section({
  title,
  open,
  onToggle,
  action,
  children,
}: {
  title: string;
  open: boolean;
  onToggle: () => void;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="border-b border-store-border py-6 first:pt-2">
      <div className="w-full flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onToggle}
          className="flex-1 flex items-center gap-2 text-left cursor-pointer group"
        >
          <span className="text-[15px] tracking-[0.06em] uppercase text-store-fg font-normal">
            {title}
          </span>
          <ChevronDown
            className={`w-4 h-4 text-store-fg-muted transition-transform group-hover:text-store-fg ${
              open ? "" : "-rotate-90"
            }`}
          />
        </button>
        {action}
      </div>
      {open && <div className="mt-5">{children}</div>}
    </div>
  );
}

function Checkbox({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: () => void;
}) {
  return (
    <label className="flex items-center gap-3 cursor-pointer group">
      <input
        type="checkbox"
        checked={checked}
        onChange={onChange}
        className="sr-only"
      />
      <span
        className={`w-4 h-4 border transition-colors flex-shrink-0 ${
          checked
            ? "bg-store-accent border-store-accent"
            : "border-store-border-strong group-hover:border-store-accent"
        }`}
      />
      <span className="text-[14px] text-store-fg">{label}</span>
    </label>
  );
}
