"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Calendar, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { getWeekSlots, type WeekGrid } from "@/app/actions/storefront";

export interface SlotSelection {
  date: string;
  slot: string;
  isAfterHours?: boolean;
  fee?: number;
}

interface Props {
  value: SlotSelection | null;
  onChange: (v: SlotSelection | null) => void;
  excludeFittingId?: string;
  initialDate?: string;
  initialSlot?: string;
}

const ALL_ROWS = [
  ["10:00", "11:00"],
  ["11:00", "12:00"],
  ["12:00", "13:00"],
  ["13:00", "14:00"],
  ["14:00", "15:00"],
  ["15:00", "16:00"],
  ["16:00", "17:00"],
  ["17:00", "18:00"],
] as const;

const CAL_DOW_LABELS = ["M", "T", "W", "T", "F", "S", "S"] as const;
const PREFETCH_DAYS = 112; // 16 weeks silent background prefetch
const CHUNK_DAYS = 28; // 4-week fetch if user jumps beyond prefetch window

function toISO(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function parseISO(s: string) {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
}
function addDays(s: string, n: number) {
  const d = parseISO(s);
  d.setDate(d.getDate() + n);
  return toISO(d);
}
function startOfWeekMonday(dateStr: string) {
  const d = parseISO(dateStr);
  const dow = d.getDay();
  const offset = dow === 0 ? -6 : 1 - dow;
  d.setDate(d.getDate() + offset);
  return toISO(d);
}
function monthStartISO(year: number, month: number) {
  return `${year}-${String(month + 1).padStart(2, "0")}-01`;
}

function getInitialWeekStart(): string {
  const todayStr = toISO(new Date());
  const thisWeek = startOfWeekMonday(todayStr);
  const hasFutureDay = Array.from({ length: 7 }, (_, i) =>
    addDays(thisWeek, i),
  ).some((d) => d > todayStr);
  return hasFutureDay ? thisWeek : addDays(thisWeek, 7);
}

function firstBookableWeekOfMonth(
  year: number,
  month: number,
  todayStr: string,
  minWeekStart: string,
): { weekStart: string; focusDay: string } {
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  for (let day = 1; day <= daysInMonth; day++) {
    const dt = new Date(year, month, day);
    const iso = toISO(dt);
    if (iso > todayStr && dt.getDay() !== 0) {
      const monday = startOfWeekMonday(iso);
      return {
        weekStart: monday < minWeekStart ? minWeekStart : monday,
        focusDay: iso,
      };
    }
  }
  const fallback = startOfWeekMonday(monthStartISO(year, month));
  return {
    weekStart: fallback < minWeekStart ? minWeekStart : fallback,
    focusDay: monthStartISO(year, month),
  };
}

function fmtMonthYearHeader(weekStart: string) {
  const start = parseISO(weekStart);
  const end = parseISO(addDays(weekStart, 6));
  const sameYear = start.getFullYear() === end.getFullYear();
  const sameMonth = sameYear && start.getMonth() === end.getMonth();

  if (sameMonth) {
    return start.toLocaleDateString("en-GB", {
      month: "long",
      year: "numeric",
    });
  }
  if (sameYear) {
    return `${start.toLocaleDateString("en-GB", { month: "short" })} – ${end.toLocaleDateString("en-GB", { month: "short", year: "numeric" })}`;
  }
  return `${start.toLocaleDateString("en-GB", { month: "short", year: "numeric" })} – ${end.toLocaleDateString("en-GB", { month: "short", year: "numeric" })}`;
}

function buildCalendarCells(year: number, month: number): (string | null)[] {
  const firstDay = new Date(year, month, 1);
  const offset = firstDay.getDay() === 0 ? 6 : firstDay.getDay() - 1;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells: (string | null)[] = Array(offset).fill(null);
  for (let day = 1; day <= daysInMonth; day++) {
    cells.push(toISO(new Date(year, month, day)));
  }
  while (cells.length % 7 !== 0) {
    cells.push(null);
  }
  return cells;
}

const DESKTOP_GRID =
  "grid grid-cols-[40px_repeat(7,minmax(72px,1fr))_40px] items-center gap-2";

export default function WeekSlotPicker({
  value,
  onChange,
  excludeFittingId,
  initialDate,
  initialSlot,
}: Props) {
  const initialWeekStart = useMemo(() => getInitialWeekStart(), []);
  const todayStr = useMemo(() => toISO(new Date()), []);

  const validInitialDate =
    initialDate && /^\d{4}-\d{2}-\d{2}$/.test(initialDate) && initialDate > todayStr
      ? initialDate
      : null;

  const [weekStart, setWeekStart] = useState(() => {
    if (!validInitialDate) return initialWeekStart;
    const monday = startOfWeekMonday(validInitialDate);
    return monday < initialWeekStart ? initialWeekStart : monday;
  });
  const [grid, setGrid] = useState<WeekGrid>({});
  const [loading, setLoading] = useState(false);

  // Mobile: single-day selection state. Defaults to initialDate if valid, or first day in
  // the visible week that has bookable slots (falls back to Monday).
  const [mobileDay, setMobileDay] = useState<string | null>(validInitialDate);
  const didAutoSelectRef = useRef(false);
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  // Mini month-calendar popover state.
  const [calendarOpen, setCalendarOpen] = useState(false);
  const weekEndInit = useMemo(
    () => parseISO(addDays(initialWeekStart, 6)),
    [initialWeekStart],
  );
  const [calYear, setCalYear] = useState(weekEndInit.getFullYear());
  const [calMonth, setCalMonth] = useState(weekEndInit.getMonth());
  const calPopoverRef = useRef<HTMLDivElement | null>(null);

  // Client-side week cache + background prefetch tracking.
  const cacheRef = useRef<WeekGrid>({});
  const prefetchedRef = useRef(false);
  const inFlightPrefetchRef = useRef<{
    start: string;
    end: string;
    promise: Promise<void>;
  } | null>(null);
  const mountedRef = useRef(true);
  const excludeIdRef = useRef(excludeFittingId);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Reset cache only when excludeFittingId actually changes.
  useEffect(() => {
    if (excludeIdRef.current === excludeFittingId) return;
    excludeIdRef.current = excludeFittingId;
    cacheRef.current = {};
    prefetchedRef.current = false;
    inFlightPrefetchRef.current = null;
    setGrid({});
  }, [excludeFittingId]);

  const weekDays = useMemo(
    () => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)),
    [weekStart],
  );

  useEffect(() => {
    let cancelled = false;

    const hasAllDays = weekDays.every((d) =>
      Object.prototype.hasOwnProperty.call(cacheRef.current, d),
    );
    if (hasAllDays) {
      setLoading(false);
      return;
    }

    const tryAutoSelectInitial = (loadedGrid: WeekGrid) => {
      if (didAutoSelectRef.current || !validInitialDate || !initialSlot) return;
      const daySlots = loadedGrid[validInitialDate];
      if (!daySlots) return;
      didAutoSelectRef.current = true;
      const match = daySlots.find(
        (s) => s.slot === initialSlot && s.available,
      );
      if (match) {
        onChangeRef.current({
          date: validInitialDate,
          slot: match.slot,
          isAfterHours: match.isAfterHours,
          fee: match.fee,
        });
      }
    };

    const activePrefetch = inFlightPrefetchRef.current;
    if (
      activePrefetch &&
      weekDays[0] >= activePrefetch.start &&
      weekDays[6] <= activePrefetch.end
    ) {
      setLoading(true);
      activePrefetch.promise.then(() => {
        if (!cancelled) {
          setLoading(false);
          tryAutoSelectInitial(cacheRef.current);
        }
      });
      return () => {
        cancelled = true;
      };
    }

    setLoading(true);

    if (!prefetchedRef.current) {
      const capturedExclude = excludeFittingId;
      getWeekSlots(weekStart, capturedExclude, 7)
        .then((firstWeek) => {
          if (cancelled || excludeIdRef.current !== capturedExclude) return;
          cacheRef.current = { ...cacheRef.current, ...firstWeek };
          setGrid({ ...cacheRef.current });
          setLoading(false);
          tryAutoSelectInitial(cacheRef.current);

          if (!prefetchedRef.current) {
            prefetchedRef.current = true;
            const pfStart = addDays(weekStart, 7);
            const pfEnd = addDays(pfStart, PREFETCH_DAYS - 1);
            const promise = getWeekSlots(
              pfStart,
              capturedExclude,
              PREFETCH_DAYS,
            )
              .then((restGrid) => {
                if (
                  !mountedRef.current ||
                  excludeIdRef.current !== capturedExclude
                ) {
                  return;
                }
                cacheRef.current = { ...cacheRef.current, ...restGrid };
                setGrid({ ...cacheRef.current });
              })
              .finally(() => {
                if (inFlightPrefetchRef.current?.promise === promise) {
                  inFlightPrefetchRef.current = null;
                }
              });
            inFlightPrefetchRef.current = {
              start: pfStart,
              end: pfEnd,
              promise,
            };
          }
        })
        .catch(() => {
          if (!cancelled) setLoading(false);
        });

      return () => {
        cancelled = true;
      };
    }

    const capturedExclude = excludeFittingId;
      getWeekSlots(weekStart, capturedExclude, CHUNK_DAYS)
      .then((chunk) => {
        if (cancelled || excludeIdRef.current !== capturedExclude) return;
        cacheRef.current = { ...cacheRef.current, ...chunk };
        setGrid({ ...cacheRef.current });
        setLoading(false);
        tryAutoSelectInitial(cacheRef.current);
      })
      .catch(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [weekStart, weekDays, excludeFittingId, validInitialDate, initialSlot]);

  // Re-pick mobile day whenever the week changes (or the current
  // selection isn't in the newly-shown week).
  useEffect(() => {
    if (mobileDay && weekDays.includes(mobileDay)) return;
    const firstWithSlots = weekDays.find((d) => (grid[d] || []).length > 0);
    setMobileDay(firstWithSlots || weekDays[0]);
  }, [weekDays, grid, mobileDay]);

  // Close mini calendar popover on outside click.
  useEffect(() => {
    if (!calendarOpen) return;
    const onMouseDown = (e: MouseEvent) => {
      if (
        calPopoverRef.current &&
        !calPopoverRef.current.contains(e.target as Node)
      ) {
        setCalendarOpen(false);
      }
    };
    document.addEventListener("mousedown", onMouseDown);
    return () => document.removeEventListener("mousedown", onMouseDown);
  }, [calendarOpen]);

  const weekStartDate = parseISO(weekStart);
  const weekEndDate = parseISO(addDays(weekStart, 6));
  const spansMultipleMonths =
    weekStartDate.getMonth() !== weekEndDate.getMonth() ||
    weekStartDate.getFullYear() !== weekEndDate.getFullYear();

  const anchorYear = weekEndDate.getFullYear();
  const anchorMonth = weekEndDate.getMonth();
  const minYear = weekEndInit.getFullYear();
  const minMonth = weekEndInit.getMonth();

  const canGoPrevWeek = weekStart > initialWeekStart;
  const canGoPrevMonth =
    anchorYear > minYear ||
    (anchorYear === minYear && anchorMonth > minMonth);
  const canGoPrevCalMonth =
    calYear > minYear || (calYear === minYear && calMonth > minMonth);

  const goPrevWeek = () => {
    if (!canGoPrevWeek) return;
    setWeekStart((w) => {
      const prev = addDays(w, -7);
      return prev < initialWeekStart ? initialWeekStart : prev;
    });
  };
  const goNextWeek = () => setWeekStart((w) => addDays(w, 7));

  const jumpMonth = (delta: -1 | 1) => {
    if (delta === -1 && !canGoPrevMonth) return;
    const target = new Date(anchorYear, anchorMonth + delta, 1);
    const ty = target.getFullYear();
    const tm = target.getMonth();
    if (ty < minYear || (ty === minYear && tm <= minMonth)) {
      setWeekStart(initialWeekStart);
      setMobileDay(null);
      setCalYear(minYear);
      setCalMonth(minMonth);
      return;
    }
    const { weekStart: targetWeek, focusDay } = firstBookableWeekOfMonth(
      ty,
      tm,
      todayStr,
      initialWeekStart,
    );
    setWeekStart(targetWeek);
    setMobileDay(focusDay);
    setCalYear(ty);
    setCalMonth(tm);
  };

  const toggleCalendar = () => {
    setCalendarOpen((prev) => {
      if (!prev) {
        setCalYear(anchorYear);
        setCalMonth(anchorMonth);
      }
      return !prev;
    });
  };

  const shiftCalMonth = (delta: -1 | 1) => {
    if (delta === -1 && !canGoPrevCalMonth) return;
    const next = new Date(calYear, calMonth + delta, 1);
    setCalYear(next.getFullYear());
    setCalMonth(next.getMonth());
  };

  const goToThisWeek = () => {
    setWeekStart(initialWeekStart);
    setMobileDay(null);
    setCalendarOpen(false);
  };

  const calCells = useMemo(
    () => buildCalendarCells(calYear, calMonth),
    [calYear, calMonth],
  );
  const calTitle = useMemo(
    () =>
      new Date(calYear, calMonth, 1).toLocaleDateString("en-GB", {
        month: "long",
        year: "numeric",
      }),
    [calYear, calMonth],
  );

  return (
    <div className="border border-store-border-strong p-4 sm:p-5 relative">
      {/* ── SHARED MONTH HEADER, QUICK JUMP & MINI CALENDAR ───────────── */}
      <div
        ref={calPopoverRef}
        className="flex flex-wrap items-center justify-between gap-3 pb-4 mb-4 border-b border-store-border relative"
      >
        <div className="flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            disabled={!canGoPrevMonth}
            onClick={() => jumpMonth(-1)}
            aria-label="Previous month"
            title="Previous month"
            className={`p-1.5 border border-store-border transition-colors ${
              canGoPrevMonth
                ? "text-store-fg-muted hover:text-store-fg hover:border-store-fg-muted cursor-pointer"
                : "text-store-fg-subtle opacity-30 cursor-not-allowed"
            }`}
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={toggleCalendar}
            aria-expanded={calendarOpen}
            aria-label="Choose date from calendar"
            className="flex items-center gap-2 px-2.5 py-1 hover:bg-store-hover/50 transition-colors cursor-pointer"
          >
            <Calendar className="w-4 h-4 text-store-accent flex-shrink-0" />
            <span className="font-serif text-[20px] sm:text-[22px] text-store-fg leading-none">
              {fmtMonthYearHeader(weekStart)}
            </span>
            <ChevronDown
              className={`w-4 h-4 text-store-fg-muted transition-transform duration-150 ${
                calendarOpen ? "rotate-180" : ""
              }`}
            />
          </button>

          <button
            type="button"
            onClick={() => jumpMonth(1)}
            aria-label="Next month"
            title="Next month"
            className="p-1.5 border border-store-border text-store-fg-muted hover:text-store-fg hover:border-store-fg-muted transition-colors cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-[11.5px] text-store-fg-muted hidden sm:inline">
            {fmtWeekRange(weekStart)}
          </span>

          {weekStart !== initialWeekStart && (
            <button
              type="button"
              onClick={goToThisWeek}
              className="text-[10.5px] tracking-[0.14em] uppercase border border-store-border-strong px-2.5 py-1.5 text-store-fg-muted hover:text-store-fg hover:border-store-fg transition-colors cursor-pointer"
            >
              This Week
            </button>
          )}

          <button
            type="button"
            onClick={toggleCalendar}
            className={`text-[10.5px] tracking-[0.14em] uppercase border px-2.5 py-1.5 flex items-center gap-1.5 transition-colors cursor-pointer ${
              calendarOpen
                ? "border-store-accent bg-store-accent text-white"
                : "border-store-border-strong text-store-fg hover:border-store-fg"
            }`}
          >
            <Calendar className="w-3.5 h-3.5" />
            Calendar
          </button>
        </div>

        {calendarOpen && (
          <div className="absolute top-full left-0 right-0 sm:right-auto sm:w-[310px] mt-2 z-20 bg-store-surface border border-store-border-strong shadow-[0_14px_36px_rgba(0,0,0,0.14)] p-4 kora-toast-enter">
            <div className="flex items-center justify-between mb-3">
              <button
                type="button"
                disabled={!canGoPrevCalMonth}
                onClick={() => shiftCalMonth(-1)}
                aria-label="Previous calendar month"
                className={`p-1 transition-colors ${
                  canGoPrevCalMonth
                    ? "text-store-fg-muted hover:text-store-fg cursor-pointer"
                    : "text-store-fg-subtle opacity-30 cursor-not-allowed"
                }`}
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="font-serif text-[18px] text-store-fg">
                {calTitle}
              </span>
              <button
                type="button"
                onClick={() => shiftCalMonth(1)}
                aria-label="Next calendar month"
                className="p-1 text-store-fg-muted hover:text-store-fg transition-colors cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-7 gap-1 text-center text-[10px] tracking-[0.14em] text-store-fg-muted mb-1.5">
              {CAL_DOW_LABELS.map((lbl, idx) => (
                <div key={idx} className="py-1">
                  {lbl}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1">
              {calCells.map((dateStr, idx) => {
                if (!dateStr) return <div key={`empty-${idx}`} />;
                const dt = parseISO(dateStr);
                const isDisabled = dateStr <= todayStr || dt.getDay() === 0;
                const isSelected = value?.date === dateStr;
                const isVisibleWeek = weekDays.includes(dateStr);
                const cachedSlots = grid[dateStr];
                const hasCachedAvail =
                  Array.isArray(cachedSlots) &&
                  cachedSlots.some((s) => s.available);

                return (
                  <button
                    key={dateStr}
                    type="button"
                    disabled={isDisabled}
                    onClick={() => {
                      if (isDisabled) return;
                      setWeekStart(startOfWeekMonday(dateStr));
                      setMobileDay(dateStr);
                      setCalendarOpen(false);
                    }}
                    className={`relative h-9 text-[12px] flex flex-col items-center justify-center transition-colors ${
                      isDisabled
                        ? "text-store-fg-subtle opacity-35 cursor-not-allowed"
                        : isSelected
                          ? "bg-store-accent text-white font-medium cursor-pointer"
                          : isVisibleWeek
                            ? "bg-store-accent/15 text-store-fg hover:bg-store-accent/25 cursor-pointer"
                            : "text-store-fg hover:bg-store-hover cursor-pointer"
                    }`}
                  >
                    <span className="leading-none">{dt.getDate()}</span>
                    {hasCachedAvail && !isDisabled && (
                      <span
                        className={`w-1 h-1 rounded-full mt-1 ${
                          isSelected ? "bg-white" : "bg-store-accent"
                        }`}
                      />
                    )}
                  </button>
                );
              })}
            </div>

            <p className="text-[10.5px] text-store-fg-muted mt-3 pt-2.5 border-t border-store-border text-center">
              Sundays closed · Pick any day to jump to its week
            </p>
          </div>
        )}
      </div>

      {/* ── MOBILE LAYOUT (< md) ────────────────────────────────────────
          One day at a time. Day pills across the top, slots stacked below. */}
      <div className="md:hidden">
        {/* Week navigation */}
        <div className="flex items-center justify-between mb-4">
          <button
            type="button"
            disabled={!canGoPrevWeek}
            onClick={goPrevWeek}
            className={`p-1 transition-colors ${
              canGoPrevWeek
                ? "text-store-fg-muted hover:text-store-fg cursor-pointer"
                : "text-store-fg-subtle opacity-30 cursor-not-allowed"
            }`}
            aria-label="Previous week"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <span className="font-serif text-[15px] text-store-fg">
            {fmtWeekRange(weekStart)}
          </span>
          <button
            type="button"
            onClick={goNextWeek}
            className="text-store-fg-muted hover:text-store-fg cursor-pointer p-1"
            aria-label="Next week"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>

        {/* Day selector — horizontal scroll if needed for very narrow screens */}
        <div className="overflow-x-auto -mx-4 px-4 mb-5">
          <div className="flex gap-2 min-w-max">
            {weekDays.map((d) => {
              const dt = parseISO(d);
              const dow = dt.toLocaleDateString("en-GB", { weekday: "short" });
              const dayNum = String(dt.getDate()).padStart(2, "0");
              const monthTag = dt.toLocaleDateString("en-GB", {
                month: "short",
              });
              const isActive = mobileDay === d;
              const daySlots = grid[d] || [];
              const hasAnyAvailable = daySlots.some((s) => s.available);
              const isEmpty = daySlots.length === 0;

              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => setMobileDay(d)}
                  className={`flex-shrink-0 w-[68px] py-2.5 rounded-lg border text-center transition-colors cursor-pointer ${
                    isActive
                      ? "border-store-accent bg-store-accent text-white"
                      : isEmpty
                        ? "border-store-border text-store-fg-subtle opacity-50"
                        : hasAnyAvailable
                          ? "border-store-border-strong text-store-fg hover:border-store-fg"
                          : "border-store-border-strong text-store-fg-muted"
                  }`}
                >
                  <span className="block text-[10px] tracking-[0.14em] uppercase opacity-80">
                    {spansMultipleMonths ? `${dow} · ${monthTag}` : dow}
                  </span>
                  <span className="block font-serif text-[16px] mt-0.5">
                    {dayNum}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Slots for the selected day */}
        <div className="space-y-2">
          {mobileDay && (grid[mobileDay] || []).length === 0 ? (
            <p className="text-[12.5px] text-store-fg-muted text-center py-8">
              No sessions available on this day.
            </p>
          ) : (
            (
              grid[mobileDay || ""] ||
              ALL_ROWS.map(([s, e]) => ({
                slot: s,
                end: e,
                available: false,
                isAfterHours: false,
                fee: 0,
              }))
            ).map((s) => {
              const isSelected =
                value?.date === mobileDay && value?.slot === s.slot;
              const disabled = !s.available;

              return (
                <button
                  key={s.slot}
                  type="button"
                  disabled={disabled}
                  onClick={() =>
                    !disabled &&
                    mobileDay &&
                    onChange({
                      date: mobileDay,
                      slot: s.slot,
                      isAfterHours: s.isAfterHours,
                      fee: s.fee,
                    })
                  }
                  className={`w-full rounded-lg border py-3 text-[13px] tracking-wide transition-colors ${
                    disabled
                      ? "bg-[#D6D3C9] text-transparent border-transparent cursor-not-allowed"
                      : isSelected
                        ? "bg-store-accent text-white border-store-accent cursor-pointer"
                        : "border-store-border-strong text-store-fg hover:border-store-fg cursor-pointer"
                  }`}
                >
                  {s.slot} – {s.end}
                  {s.isAfterHours && (
                    <span className="ml-1 opacity-80">* (+Rp100.000)</span>
                  )}
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* ── DESKTOP LAYOUT (≥ md) ───────────────────────────────────────
          7-day week grid with month context. */}
      <div className="hidden md:block">
        <div className={`${DESKTOP_GRID} mb-4`}>
          <button
            type="button"
            disabled={!canGoPrevWeek}
            onClick={goPrevWeek}
            className={`flex items-center justify-center transition-colors ${
              canGoPrevWeek
                ? "text-store-fg-muted hover:text-store-fg cursor-pointer"
                : "text-store-fg-subtle opacity-30 cursor-not-allowed"
            }`}
            aria-label="Previous week"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          {weekDays.map((d) => {
            const dt = parseISO(d);
            const dow = dt.toLocaleDateString("en-GB", { weekday: "short" });
            const monthTag = dt.toLocaleDateString("en-GB", { month: "short" });
            return (
              <div key={d} className="text-center">
                <p className="text-[11px] tracking-widest uppercase text-store-fg-muted mb-1">
                  {spansMultipleMonths ? `${dow} · ${monthTag}` : dow}
                </p>
                <p className="font-serif text-[18px] text-store-fg">
                  {String(dt.getDate()).padStart(2, "0")}
                </p>
              </div>
            );
          })}
          <button
            type="button"
            onClick={goNextWeek}
            className="text-store-fg-muted hover:text-store-fg cursor-pointer flex items-center justify-center"
            aria-label="Next week"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>

        <div className={`${DESKTOP_GRID} gap-2`}>
          {ALL_ROWS.map(([slotStart, slotEnd]) => (
            <SlotRow
              key={slotStart}
              slotStart={slotStart}
              slotEnd={slotEnd}
              weekDays={weekDays}
              grid={grid}
              selected={value}
              onSelect={(date, isAfterHours, fee) =>
                onChange({ date, slot: slotStart, isAfterHours, fee })
              }
            />
          ))}
        </div>
      </div>

      {/* Legend (shared) */}
      <div className="flex flex-wrap items-center gap-5 text-[11px] text-store-fg-muted mt-5">
        <span className="flex items-center gap-2">
          <span className="w-3.5 h-3.5 bg-[#C5C5C5] inline-block" /> Unavailable
          Session
        </span>
        <span className="flex items-center gap-2">
          <span className="w-3.5 h-3.5 bg-store-accent inline-block" /> Selected
          Session
        </span>
        <span className="text-store-fg-subtle">
          * After Working Hours (additional fee: Rp100.000/session)
        </span>
      </div>

      <p className="text-[11px] text-store-fg-muted mt-3">
        Earliest available session is tomorrow (H-1). Same-day bookings are not
        offered.
      </p>

      {loading && (
        <div className="absolute inset-0 z-10 bg-store-bg/50 backdrop-blur-[1px] flex items-center justify-center cursor-wait">
          <span className="bg-store-surface border border-store-border-strong px-4 py-2 text-[11px] tracking-[0.16em] uppercase text-store-fg shadow-sm">
            Loading slots…
          </span>
        </div>
      )}
    </div>
  );
}

function SlotRow({
  slotStart,
  slotEnd,
  weekDays,
  grid,
  selected,
  onSelect,
}: {
  slotStart: string;
  slotEnd: string;
  weekDays: string[];
  grid: WeekGrid;
  selected: SlotSelection | null;
  onSelect: (date: string, isAfterHours: boolean, fee: number) => void;
}) {
  return (
    <>
      <div />
      {weekDays.map((d) => {
        const slots = grid[d] || [];
        const match = slots.find((s) => s.slot === slotStart);
        if (!match) return <div key={d} />;

        const isSelected = selected?.date === d && selected?.slot === slotStart;
        const disabled = !match.available;

        return (
          <button
            key={d}
            type="button"
            disabled={disabled}
            onClick={() =>
              !disabled && onSelect(d, match.isAfterHours, match.fee)
            }
            className={`rounded-full border text-[11.5px] py-2 whitespace-nowrap transition-colors ${
              disabled
                ? "bg-[#D6D3C9] text-transparent border-transparent cursor-not-allowed"
                : isSelected
                  ? "bg-store-accent text-white border-store-accent cursor-pointer"
                  : "border-store-border-strong text-store-fg hover:border-store-fg cursor-pointer"
            }`}
          >
            {slotStart} – {slotEnd}
            {match.isAfterHours && <span className="ml-0.5">*</span>}
          </button>
        );
      })}
      <div />
    </>
  );
}

function fmtWeekRange(weekStart: string) {
  const start = parseISO(weekStart);
  const end = parseISO(addDays(weekStart, 6));
  const sameMonth =
    start.getMonth() === end.getMonth() &&
    start.getFullYear() === end.getFullYear();
  const startLabel = start.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
  });
  const endLabel = end.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  return sameMonth
    ? `${start.getDate()} – ${endLabel}`
    : `${startLabel} – ${endLabel}`;
}
