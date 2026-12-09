"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Calendar, ChevronLeft, ChevronRight, X } from "lucide-react";

export interface DateRange {
  /** ISO "YYYY-MM-DD". */
  start: string;
  /** ISO "YYYY-MM-DD" — may equal start for a single-day selection. */
  end: string;
}

interface Props {
  value: DateRange | null;
  onChange: (value: DateRange | null) => void;
  startLabel?: string;
  endLabel?: string;
  startPlaceholder?: string;
  endPlaceholder?: string;
  /** ISO date — days before this are disabled. */
  min?: string;
  /** ISO date — days after this are disabled. */
  max?: string;
  className?: string;
}

type ActiveField = "start" | "end";

/* ── Date helpers (local, no deps) ────────────────────────────────── */
function toISO(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function parseISO(s: string): Date {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
}
function daysInMonth(y: number, m: number): number {
  return new Date(y, m, 0).getDate();
}
function nextMonth(y: number, m: number): { y: number; m: number } {
  return m === 12 ? { y: y + 1, m: 1 } : { y, m: m + 1 };
}
function prevMonth(y: number, m: number): { y: number; m: number } {
  return m === 1 ? { y: y - 1, m: 12 } : { y, m: m - 1 };
}
function monthLabel(y: number, m: number): string {
  return new Date(y, m - 1, 1).toLocaleDateString("en-GB", {
    month: "long",
    year: "numeric",
  });
}
function isoOf(y: number, m: number, d: number): string {
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}
function fmtSingle(s: string): string {
  return parseISO(s).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}
function diffDaysInclusive(start: string, end: string): number {
  const a = parseISO(start);
  const b = parseISO(end);
  return Math.round((b.getTime() - a.getTime()) / 86_400_000) + 1;
}

interface GridCell {
  date: string | null;
  dayNum: number | null;
}

/** Monday-first grid with blank padding cells outside the month so dual-month views never duplicate dates. */
function buildMonthGrid(year: number, month: number): GridCell[] {
  const total = daysInMonth(year, month);
  const firstDow = new Date(year, month - 1, 1).getDay();
  const offset = firstDow === 0 ? 6 : firstDow - 1;
  const cells: GridCell[] = [];
  for (let i = 0; i < offset; i++) {
    cells.push({ date: null, dayNum: null });
  }
  for (let d = 1; d <= total; d++) {
    cells.push({ date: isoOf(year, month, d), dayNum: d });
  }
  const remainder = cells.length % 7;
  const trailing = remainder === 0 ? 0 : 7 - remainder;
  for (let i = 0; i < trailing; i++) {
    cells.push({ date: null, dayNum: null });
  }
  return cells;
}

/* ── Component ────────────────────────────────────────────────────── */
export default function ShopDateRangePicker({
  value,
  onChange,
  startLabel = "Start",
  endLabel = "End",
  startPlaceholder = "Add date",
  endPlaceholder = "Add date",
  min,
  max,
  className = "",
}: Props) {
  const [isOpen, setIsOpen] = useState(false);
  const [activeField, setActiveField] = useState<ActiveField>("start");
  const [draftStart, setDraftStart] = useState<string | null>(
    value?.start ?? null,
  );
  const [draftEnd, setDraftEnd] = useState<string | null>(value?.end ?? null);
  const [hoverDate, setHoverDate] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const todayISO = useMemo(() => toISO(new Date()), []);

  const [viewYear, setViewYear] = useState(() => {
    const anchor = parseISO(value?.start || min || todayISO);
    return anchor.getFullYear();
  });
  const [viewMonth, setViewMonth] = useState(() => {
    const anchor = parseISO(value?.start || min || todayISO);
    return anchor.getMonth() + 1;
  });

  const openForField = (field: ActiveField) => {
    const targetField: ActiveField =
      field === "end" && !value?.start ? "start" : field;
    const anchor = parseISO(value?.start || min || todayISO);
    setViewYear(anchor.getFullYear());
    setViewMonth(anchor.getMonth() + 1);
    setDraftStart(value?.start ?? null);
    setDraftEnd(value?.end ?? null);
    setHoverDate(null);
    setActiveField(targetField);
    setIsOpen(true);
  };

  const handleSlotClick = (field: ActiveField) => {
    if (isOpen && activeField === field) {
      setIsOpen(false);
      return;
    }
    if (isOpen) {
      setActiveField(field === "end" && !draftStart ? "start" : field);
      return;
    }
    openForField(field);
  };

  /* Click outside closes the popover. */
  useEffect(() => {
    if (!isOpen) return;
    const onDown = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [isOpen]);

  /* Escape closes the popover. */
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setHoverDate(null);
        setIsOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen]);

  const isDisabled = useCallback(
    (date: string) => {
      if (min && date < min) return true;
      if (max && date > max) return true;
      return false;
    },
    [min, max],
  );

  const prevYM = useMemo(
    () => prevMonth(viewYear, viewMonth),
    [viewYear, viewMonth],
  );
  const nextYM = useMemo(
    () => nextMonth(viewYear, viewMonth),
    [viewYear, viewMonth],
  );

  const canGoPrev = useMemo(() => {
    if (!min) return true;
    const lastDayOfPrev = isoOf(
      prevYM.y,
      prevYM.m,
      daysInMonth(prevYM.y, prevYM.m),
    );
    return lastDayOfPrev >= min;
  }, [min, prevYM]);

  const leftCells = useMemo(
    () => buildMonthGrid(viewYear, viewMonth),
    [viewYear, viewMonth],
  );
  const rightCells = useMemo(
    () => buildMonthGrid(nextYM.y, nextYM.m),
    [nextYM.y, nextYM.m],
  );

  /* Range painted on the grid (committed draft or live hover preview for End). */
  const displayRange: DateRange | null = useMemo(() => {
    if (draftStart && draftEnd) {
      return { start: draftStart, end: draftEnd };
    }
    if (
      activeField === "end" &&
      draftStart &&
      !draftEnd &&
      hoverDate &&
      hoverDate >= draftStart
    ) {
      return { start: draftStart, end: hoverDate };
    }
    if (draftStart) {
      return { start: draftStart, end: draftStart };
    }
    return null;
  }, [activeField, draftStart, draftEnd, hoverDate]);

  const isHoverPreview =
    activeField === "end" &&
    !!draftStart &&
    !draftEnd &&
    !!hoverDate &&
    hoverDate > draftStart;

  const durationDays = displayRange
    ? diffDaysInclusive(displayRange.start, displayRange.end)
    : 0;

  const handleDayClick = (date: string) => {
    if (isDisabled(date)) return;
    if (activeField === "start") {
      setDraftStart(date);
      setDraftEnd(null);
      setHoverDate(null);
      setActiveField("end");
      return;
    }

    if (!draftStart || date < draftStart) {
      setDraftStart(date);
      setDraftEnd(null);
      setHoverDate(null);
      setActiveField("end");
      return;
    }

    setDraftEnd(date);
    setHoverDate(null);
    onChange({ start: draftStart, end: date });
    setIsOpen(false);
  };

  const handleClear = () => {
    setDraftStart(null);
    setDraftEnd(null);
    setHoverDate(null);
    onChange(null);
    setIsOpen(false);
  };

  const handleApply = () => {
    if (!draftStart) return;
    onChange({ start: draftStart, end: draftEnd || draftStart });
    setIsOpen(false);
  };

  const renderMonth = (
    year: number,
    month: number,
    cells: GridCell[],
    showPrevNav: boolean,
    showNextNav: boolean,
    hideOnMobile?: boolean,
  ) => (
    <div className={hideOnMobile ? "hidden sm:block" : ""}>
      {/* Month header */}
      <div className="flex items-center justify-between mb-3">
        {showPrevNav ? (
          <button
            type="button"
            onClick={() => {
              if (!canGoPrev) return;
              setViewYear(prevYM.y);
              setViewMonth(prevYM.m);
            }}
            disabled={!canGoPrev}
            aria-label="Previous month"
            className="w-7 h-7 flex items-center justify-center text-store-fg-muted hover:text-store-fg hover:bg-store-hover/60 transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
          >
            <ChevronLeft className="w-4 h-4" strokeWidth={1.6} />
          </button>
        ) : (
          <span className="w-7 h-7" aria-hidden />
        )}

        <span className="font-serif text-[15px] text-store-fg tracking-[0.005em]">
          {monthLabel(year, month)}
        </span>

        {showNextNav ? (
          <button
            type="button"
            onClick={() => {
              setViewYear(nextYM.y);
              setViewMonth(nextYM.m);
            }}
            aria-label="Next month"
            className="w-7 h-7 flex items-center justify-center text-store-fg-muted hover:text-store-fg hover:bg-store-hover/60 transition-colors cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" strokeWidth={1.6} />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              setViewYear(nextYM.y);
              setViewMonth(nextYM.m);
            }}
            aria-label="Next month"
            className="w-7 h-7 flex sm:hidden items-center justify-center text-store-fg-muted hover:text-store-fg hover:bg-store-hover/60 transition-colors cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" strokeWidth={1.6} />
          </button>
        )}
        {!showNextNav && <span className="hidden sm:block w-7 h-7" aria-hidden />}
      </div>

      {/* Weekday row — Monday first */}
      <div className="grid grid-cols-7 mb-1">
        {["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map((d) => (
          <div
            key={d}
            className="text-center text-[10px] tracking-[0.14em] uppercase text-store-fg-subtle py-1"
          >
            {d}
          </div>
        ))}
      </div>

      {/* Day grid */}
      <div
        className="grid grid-cols-7 select-none"
        onMouseLeave={() => setHoverDate(null)}
      >
        {cells.map((cell, i) => {
          if (!cell.date || cell.dayNum === null) {
            return <div key={`blank-${i}`} className="aspect-square" />;
          }

          const date = cell.date;
          const isStart = displayRange?.start === date;
          const isEnd = displayRange?.end === date;
          const isEdge = isStart || isEnd;
          const isBetween =
            !!displayRange &&
            date > displayRange.start &&
            date < displayRange.end;
          const col = i % 7;
          const rowStart = col === 0;
          const rowEnd = col === 6;

          const roundLeft = isStart || (isBetween && rowStart);
          const roundRight = isEnd || (isBetween && rowEnd);
          const disabled = isDisabled(date);
          const isToday = date === todayISO;

          let cls =
            "absolute top-1 bottom-1 left-0 right-0 flex items-center justify-center text-[12.5px] transition-colors duration-100";
          if (roundLeft && roundRight) cls += " rounded-sm";
          else if (roundLeft) cls += " rounded-l-sm";
          else if (roundRight) cls += " rounded-r-sm";

          if (disabled) {
            cls += " text-store-fg-subtle/40 cursor-not-allowed";
          } else if (isEdge) {
            cls +=
              isEnd && isHoverPreview
                ? " bg-store-accent/70 text-white font-medium cursor-pointer z-10"
                : " bg-store-accent text-white font-medium cursor-pointer z-10";
          } else if (isBetween) {
            cls +=
              " bg-store-accent/15 text-store-fg hover:bg-store-accent/25 cursor-pointer";
          } else if (isToday) {
            cls +=
              " text-store-fg font-medium ring-1 ring-store-accent/40 ring-inset hover:bg-store-hover cursor-pointer";
          } else {
            cls += " text-store-fg hover:bg-store-hover cursor-pointer";
          }

          return (
            <div key={date} className="relative aspect-square">
              <button
                type="button"
                disabled={disabled}
                onClick={() => handleDayClick(date)}
                onMouseEnter={() => {
                  if (!disabled) setHoverDate(date);
                }}
                className={cls}
                aria-label={date}
                aria-pressed={isEdge}
              >
                {cell.dayNum}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );

  const stepPrompt =
    activeField === "start" ? "Select start date" : "Select end date";

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      {/* Split Start | End flight-style trigger */}
      <div
        className={`w-full h-11 flex items-stretch bg-transparent border transition-colors duration-150 ${
          isOpen
            ? "border-store-accent"
            : "border-store-border-strong hover:border-store-fg-muted"
        }`}
      >
        {/* Start slot */}
        <button
          type="button"
          onClick={() => handleSlotClick("start")}
          aria-haspopup="dialog"
          aria-expanded={isOpen && activeField === "start"}
          className={`flex-1 min-w-0 px-3 flex flex-col justify-center text-left transition-colors cursor-pointer relative ${
            isOpen && activeField === "start"
              ? "bg-store-hover/40 shadow-[inset_0_-2px_0_0_var(--color-store-accent)]"
              : "hover:bg-store-hover/25"
          }`}
        >
          <span className="text-[9px] tracking-[0.16em] uppercase text-store-fg-subtle leading-none mb-1">
            {startLabel}
          </span>
          <span
            className={`text-[12px] tracking-wider truncate leading-none ${
              value?.start ? "text-store-fg font-medium" : "text-[#B4B8A8]"
            }`}
          >
            {value?.start ? fmtSingle(value.start) : startPlaceholder}
          </span>
        </button>

        {/* End slot + clear/calendar icon */}
        <div
          className={`flex-1 min-w-0 flex items-center border-l border-store-border-strong transition-colors ${
            isOpen && activeField === "end"
              ? "bg-store-hover/40 shadow-[inset_0_-2px_0_0_var(--color-store-accent)]"
              : "hover:bg-store-hover/25"
          }`}
        >
          <button
            type="button"
            onClick={() => handleSlotClick("end")}
            aria-haspopup="dialog"
            aria-expanded={isOpen && activeField === "end"}
            className="flex-1 min-w-0 h-full pl-3 pr-1 flex flex-col justify-center text-left cursor-pointer"
          >
            <span className="text-[9px] tracking-[0.16em] uppercase text-store-fg-subtle leading-none mb-1">
              {endLabel}
            </span>
            <span
              className={`text-[12px] tracking-wider truncate leading-none ${
                value?.end ? "text-store-fg font-medium" : "text-[#B4B8A8]"
              }`}
            >
              {value?.end ? fmtSingle(value.end) : endPlaceholder}
            </span>
          </button>

          {value ? (
            <button
              type="button"
              onClick={handleClear}
              aria-label="Clear dates"
              className="px-2.5 h-full flex items-center justify-center text-store-fg-muted hover:text-store-fg transition-colors cursor-pointer flex-shrink-0"
            >
              <X className="w-3.5 h-3.5" strokeWidth={1.6} />
            </button>
          ) : (
            <span
              className="pr-3 pl-1 flex items-center text-store-fg-muted pointer-events-none flex-shrink-0"
              aria-hidden
            >
              <Calendar className="w-4 h-4" strokeWidth={1.5} />
            </span>
          )}
        </div>
      </div>

      {/* Dual-month popover calendar */}
      {isOpen && (
        <div
          role="dialog"
          aria-label="Choose a date range"
          className="absolute z-50 mt-2 left-0 bg-[#FBFBF9] border border-store-border-strong shadow-[0_8px_24px_rgba(0,0,0,0.08)] p-4 sm:p-5 w-[320px] sm:w-[612px] max-w-[calc(100vw-3rem)]"
        >
          {/* Active step + live duration indicator */}
          <div className="flex items-center justify-between gap-3 pb-3 mb-3 border-b border-store-border">
            <span className="text-[11px] tracking-[0.16em] uppercase text-store-fg-muted">
              {stepPrompt}
            </span>
            {displayRange && (
              <span className="text-[11px] tracking-[0.06em] text-store-fg font-medium">
                {fmtSingle(displayRange.start)}
                {displayRange.end !== displayRange.start &&
                  ` → ${fmtSingle(displayRange.end)}`}
                <span className="text-store-fg-muted font-normal">
                  {" "}
                  · {durationDays} {durationDays === 1 ? "day" : "days"}
                </span>
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            {renderMonth(viewYear, viewMonth, leftCells, true, false, false)}
            {renderMonth(nextYM.y, nextYM.m, rightCells, false, true, true)}
          </div>

          {/* Footer — clear / apply */}
          <div className="flex items-center justify-between mt-3 pt-3 border-t border-store-border">
            <button
              type="button"
              onClick={handleClear}
              className="text-[10.5px] tracking-[0.16em] uppercase text-store-fg-muted hover:text-store-fg transition-colors cursor-pointer"
            >
              Clear
            </button>
            <button
              type="button"
              onClick={handleApply}
              disabled={!draftStart}
              className="text-[10.5px] tracking-[0.16em] uppercase text-store-accent hover:text-store-accent-hover transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              Apply
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
