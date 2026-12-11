"use client";

import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import Image from "next/image";
import { X, ChevronLeft, ChevronRight, MapPin, Minus, Plus } from "lucide-react";
import {
  getSkusAvailability,
  type SkuAvailability,
} from "@/app/actions/storefront";
import { resolveDeliveryLead, type DeliveryLeadTime } from "@/lib/shipping";
import { formatRupiah } from "@/lib/utils";

interface Accessory {
  sku: string;
  name: string;
  rentalPrice: number;
  addOnPrice: number;
  image: string | null;
}

interface Props {
  isOpen: boolean;
  onClose: () => void;
  sku: string;
  name: string;
  /**
   * Base per-rental-day price (Day 1 charge).
   */
  rentalPrice: number;
  /**
   * Per-extra-day rate charged for every rental day beyond Day 1.
   * Applied as: rentalPrice + addOnPrice × (days − 1).
   * A value of 0 means extra days are free.
   */
  addOnPrice: number;
  accessories: Accessory[];
  deliveryLeadTimes: DeliveryLeadTime[];
  initialRange?: { start: string; end: string } | null;
  onAdded: (payload: {
    sku: string;
    rentalStart: string;
    rentalEnd: string;
    eventStart: string;
    eventEnd: string;
    eventDays: number;
    postalCode: string;
    accessories: string[];
  }) => void;
}

const BASE_PREP_DAYS = 3;
const MAX_EXTRA_DAYS = 14;

function toISO(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function parseISO(s: string): Date {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
}
function addDays(s: string, n: number): string {
  const d = parseISO(s);
  d.setDate(d.getDate() + n);
  return toISO(d);
}
function cmpISO(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
function fmtShort(s: string): string {
  const [y, m, d] = s.split("-").map(Number);
  return `${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}/${y}`;
}
function nextMonth(y: number, m: number): { y: number; m: number } {
  return m === 12 ? { y: y + 1, m: 1 } : { y, m: m + 1 };
}
function prevMonth(y: number, m: number): { y: number; m: number } {
  return m === 1 ? { y: y - 1, m: 12 } : { y, m: m - 1 };
}
function daysInMonth(y: number, m: number): number {
  return new Date(y, m, 0).getDate();
}
function monthLabel(y: number, m: number): string {
  return new Date(y, m - 1, 1).toLocaleDateString("en-GB", {
    month: "long",
    year: "numeric",
  });
}
function diffDays(a: string, b: string): number {
  return Math.round((parseISO(b).getTime() - parseISO(a).getTime()) / 86400000);
}
function isoOf(y: number, m: number, d: number): string {
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

type CellOwner = "prev" | "current" | "next";
interface Cell {
  date: string;
  dayNum: number;
  owner: CellOwner;
  interactive: boolean;
}

function buildCells(year: number, month: number): Cell[] {
  const total = daysInMonth(year, month);
  const firstOfMonth = new Date(year, month - 1, 1);
  const firstDow = firstOfMonth.getDay();
  const offset = firstDow === 0 ? 6 : firstDow - 1;
  const prev = prevMonth(year, month);
  const prevTotal = daysInMonth(prev.y, prev.m);
  const next = nextMonth(year, month);
  const cells: Cell[] = [];
  /* Leading padding days from the previous month. Interactive so a
     range can start on — or be dragged onto — the days before the 1st,
     enabling multi-month selections from the left edge of the grid.
     isSelectable() still blocks past, too-early, and booked days. */
  for (let i = offset - 1; i >= 0; i--) {
    const d = prevTotal - i;
    cells.push({
      date: isoOf(prev.y, prev.m, d),
      dayNum: d,
      owner: "prev",
      interactive: true,
    });
  }
  for (let d = 1; d <= total; d++) {
    cells.push({
      date: isoOf(year, month, d),
      dayNum: d,
      owner: "current",
      interactive: true,
    });
  }
  const remainder = cells.length % 7;
  const trailingCount = remainder === 0 ? 0 : 7 - remainder;
  for (let d = 1; d <= trailingCount; d++) {
    cells.push({
      date: isoOf(next.y, next.m, d),
      dayNum: d,
      owner: "next",
      interactive: true,
    });
  }
  return cells;
}

function isSkuBlockedInRange(
  avail: SkuAvailability | undefined,
  from: string,
  to: string,
): boolean {
  if (!avail) return false;
  if (avail.globallyBlocked) return true;
  return avail.blockedIntervals.some((iv) => iv.start <= to && iv.end >= from);
}

export default function AvailabilityModal({
  isOpen,
  onClose,
  sku,
  name,
  rentalPrice,
  addOnPrice,
  accessories,
  deliveryLeadTimes,
  initialRange,
  onAdded,
}: Props) {
  const todayISO = useMemo(() => toISO(new Date()), []);
  const [year, setYear] = useState(() => new Date().getFullYear());
  const [month, setMonth] = useState(() => new Date().getMonth() + 1);
  const [availMap, setAvailMap] = useState<Record<string, SkuAvailability>>({});
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const allSkus = useMemo(
    () => [sku, ...accessories.map((a) => a.sku)],
    [sku, accessories],
  );
  const skuKey = useMemo(
    () => allSkus.map((s) => s.toUpperCase()).sort().join("|"),
    [allSkus],
  );
  const availData = availMap[sku.toUpperCase()] ?? null;
  const loading = isOpen && loadedKey !== skuKey;
  const [eventStart, setEventStart] = useState<string | null>(null);
  const [eventEnd, setEventEnd] = useState<string | null>(null);
  const [desiredExtraDays, setDesiredExtraDays] = useState(0);
  const [dragAnchor, setDragAnchor] = useState<string | null>(null);
  const [dragHover, setDragHover] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [postalCode, setPostalCode] = useState("");
  const [addedAccessories, setAddedAccessories] = useState<string[]>([]);
  const [rangeError, setRangeError] = useState<string | null>(null);
  const appliedInitialRef = useRef(false);

  const canApplyInitial = useCallback(
    (
      range: { start: string; end: string } | null | undefined,
      skuAvail: SkuAvailability | undefined,
    ): { lo: string; hi: string; extra: number } | null => {
      if (!range || !skuAvail) return null;
      const lo = cmpISO(range.start, range.end) <= 0 ? range.start : range.end;
      const hi = cmpISO(range.start, range.end) <= 0 ? range.end : range.start;
      const extra = diffDays(lo, hi);
      if (extra < 0 || extra > MAX_EXTRA_DAYS) return null;
      const deliv = addDays(lo, -1);
      const ret = addDays(hi, 2);
      if (deliv < addDays(todayISO, BASE_PREP_DAYS)) return null;
      if (isSkuBlockedInRange(skuAvail, deliv, ret)) return null;
      return { lo, hi, extra };
    },
    [todayISO],
  );

  useEffect(() => {
    if (!isOpen) return;
    appliedInitialRef.current = false;
    setDragAnchor(null);
    setDragHover(null);
    setIsDragging(false);
    setPostalCode("");
    setAddedAccessories([]);
    setRangeError(null);

    const validPrefill = canApplyInitial(
      initialRange,
      availMap[sku.toUpperCase()],
    );
    if (validPrefill) {
      setEventStart(validPrefill.lo);
      setEventEnd(validPrefill.hi);
      setDesiredExtraDays(validPrefill.extra);
      appliedInitialRef.current = true;
    } else {
      setEventStart(null);
      setEventEnd(null);
      setDesiredExtraDays(0);
    }

    if (initialRange?.start) {
      const d = parseISO(initialRange.start);
      setYear(d.getFullYear());
      setMonth(d.getMonth() + 1);
    } else {
      const t = new Date();
      setYear(t.getFullYear());
      setMonth(t.getMonth() + 1);
    }
    // Only run on modal open transition; availMap/initialRange are read at open time.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "";
    };
  }, [isOpen]);

  /* Prefetch all upcoming blocked intervals once per SKU + accessories on mount
     so both initial open and every month change require zero waiting. */
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const map = await getSkusAvailability(allSkus);
      if (!cancelled) {
        setAvailMap(map);
        setLoadedKey(skuKey);
        if (isOpen && !appliedInitialRef.current) {
          const validPrefill = canApplyInitial(
            initialRange,
            map[sku.toUpperCase()],
          );
          if (validPrefill) {
            setEventStart(validPrefill.lo);
            setEventEnd(validPrefill.hi);
            setDesiredExtraDays(validPrefill.extra);
            appliedInitialRef.current = true;
          }
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [allSkus, skuKey, sku, isOpen, initialRange, canApplyInitial]);

  /* Silently refresh in the background only when opening a previously loaded SKU set. */
  const prevOpenRef = useRef(false);
  useEffect(() => {
    const wasOpen = prevOpenRef.current;
    prevOpenRef.current = isOpen;
    if (!isOpen || wasOpen || loadedKey !== skuKey) return;
    let cancelled = false;
    (async () => {
      const map = await getSkusAvailability(allSkus);
      if (!cancelled) {
        setAvailMap(map);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isOpen, allSkus, skuKey, loadedKey]);

  const isDateBlocked = useCallback(
    (dateStr: string) => {
      if (!availData) return false;
      if (availData.globallyBlocked) return true;
      for (const interval of availData.blockedIntervals) {
        if (dateStr >= interval.start && dateStr <= interval.end) {
          return true;
        }
      }
      return false;
    },
    [availData],
  );

  const resolvedLead = useMemo(
    () => resolveDeliveryLead(postalCode, deliveryLeadTimes),
    [postalCode, deliveryLeadTimes],
  );
  const isPostalUnrecognized =
    postalCode.length === 5 &&
    resolvedLead !== null &&
    !resolvedLead.isRecognizedPostal;
  const earliestReceipt = useMemo(() => {
    const transit = resolvedLead ? resolvedLead.totalTransitDays : 0;
    return addDays(todayISO, BASE_PREP_DAYS + transit);
  }, [todayISO, resolvedLead]);
  const earliestEventStart = useMemo(
    () => addDays(earliestReceipt, 1),
    [earliestReceipt],
  );

  const previewRange = useMemo(() => {
    if (!isDragging || !dragAnchor || !dragHover) return null;
    const lo = cmpISO(dragAnchor, dragHover) <= 0 ? dragAnchor : dragHover;
    const hi = cmpISO(dragAnchor, dragHover) <= 0 ? dragHover : dragAnchor;
    return { lo, hi };
  }, [isDragging, dragAnchor, dragHover]);
  const committed = useMemo(() => {
    if (!eventStart || !eventEnd) return null;
    const lo = cmpISO(eventStart, eventEnd) <= 0 ? eventStart : eventEnd;
    const hi = cmpISO(eventStart, eventEnd) <= 0 ? eventEnd : eventStart;
    return { lo, hi };
  }, [eventStart, eventEnd]);
  const displayRange = previewRange || committed;

  const isSelectable = useCallback(
    (dateStr: string) => {
      if (loading) return false;
      if (dateStr < todayISO) return false;
      if (dateStr < earliestEventStart) return false;
      if (isDateBlocked(dateStr)) return false;
      return true;
    },
    [loading, todayISO, earliestEventStart, isDateBlocked],
  );

  const validateRange = useCallback(
    (lo: string, hi: string): { ok: boolean; reason?: string } => {
      const deliv = addDays(lo, -1);
      const ret = addDays(hi, 2);
      if (deliv < earliestReceipt) {
        return {
          ok: false,
          reason:
            "That date is too soon to prepare and ship in time — please pick a later event day.",
        };
      }
      let cursor = deliv;
      while (cmpISO(cursor, ret) <= 0) {
        if (isDateBlocked(cursor)) {
          return {
            ok: false,
            reason: `${fmtShort(cursor)} is already booked. Try a different window.`,
          };
        }
        cursor = addDays(cursor, 1);
      }
      return { ok: true };
    },
    [isDateBlocked, earliestReceipt],
  );

  const showRangeError = useCallback((msg: string) => {
    setRangeError(msg);
    setTimeout(() => setRangeError(null), 5000);
  }, []);

  const commitDrag = useCallback(() => {
    if (!dragAnchor || !dragHover) {
      setIsDragging(false);
      setDragAnchor(null);
      setDragHover(null);
      return;
    }
    const lo = cmpISO(dragAnchor, dragHover) <= 0 ? dragAnchor : dragHover;
    const rawHi = cmpISO(dragAnchor, dragHover) <= 0 ? dragHover : dragAnchor;

    if (lo !== rawHi) {
      // Multi-day drag gesture
      if (diffDays(lo, rawHi) > MAX_EXTRA_DAYS) {
        showRangeError(`Maximum extension is ${MAX_EXTRA_DAYS} extra days.`);
      } else {
        const v = validateRange(lo, rawHi);
        if (!v.ok) {
          showRangeError(v.reason || "That range is unavailable.");
        } else {
          setEventStart(lo);
          setEventEnd(rawHi);
          setDesiredExtraDays(Math.max(0, diffDays(lo, rawHi)));
          setRangeError(null);
        }
      }
    } else if (!eventStart && desiredExtraDays > 0) {
      // Single click when extra days were pre-selected in the stepper before any date was picked
      const extendedHi = addDays(lo, desiredExtraDays);
      const extValid = validateRange(lo, extendedHi);
      if (extValid.ok) {
        setEventStart(lo);
        setEventEnd(extendedHi);
        setRangeError(null);
      } else {
        const baseValid = validateRange(lo, lo);
        if (baseValid.ok) {
          setEventStart(lo);
          setEventEnd(lo);
          setDesiredExtraDays(0);
          showRangeError(
            extValid.reason ||
              "Extension unavailable for that date — selected standard 3-day rental instead.",
          );
        } else {
          showRangeError(baseValid.reason || "That range is unavailable.");
        }
      }
    } else {
      // Clean 1-click event day (new selection or moving an existing selection)
      const baseValid = validateRange(lo, lo);
      if (!baseValid.ok) {
        showRangeError(baseValid.reason || "That range is unavailable.");
      } else {
        setEventStart(lo);
        setEventEnd(lo);
        setDesiredExtraDays(0);
        setRangeError(null);
      }
    }

    setIsDragging(false);
    setDragAnchor(null);
    setDragHover(null);
  }, [
    dragAnchor,
    dragHover,
    eventStart,
    desiredExtraDays,
    validateRange,
    showRangeError,
  ]);

  const handlePointerDown = (dateStr: string) => {
    if (!isSelectable(dateStr)) return;
    setDragAnchor(dateStr);
    setDragHover(dateStr);
    setIsDragging(true);
    setRangeError(null);
  };
  const handlePointerEnter = (dateStr: string) => {
    if (!isDragging) return;
    setDragHover(dateStr);
  };

  /* ── Touch drag support ────────────────────────────────────────────
     Touch pointers are implicitly captured by the element that received
     pointerdown, so sibling day cells never fire pointerenter on mobile.
     While dragging we therefore listen to pointermove on window and
     hit-test the finger position with elementFromPoint against the
     cell's data-date attribute. pointercancel aborts the drag instead
     of committing it (e.g. if the browser steals the gesture). */
  const handlePointerMove = useCallback((e: PointerEvent) => {
    const el = document.elementFromPoint(e.clientX, e.clientY);
    const cell = (el as HTMLElement | null)?.closest?.(
      "button[data-date]",
    ) as HTMLElement | null;
    if (!cell) return;
    if (cell.dataset.selectable !== "true") return;
    const dateStr = cell.dataset.date;
    if (dateStr) setDragHover(dateStr);
  }, []);

  useEffect(() => {
    if (!isDragging) return;
    const onUp = () => commitDrag();
    const onCancel = () => {
      setIsDragging(false);
      setDragAnchor(null);
      setDragHover(null);
    };
    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
    };
  }, [isDragging, commitDrag, handlePointerMove]);

  type CellState =
    | "past"
    | "disabled-earliest"
    | "unavailable"
    | "delivery"
    | "event"
    | "rest"
    | "return"
    | "available";
  const getCellState = (dateStr: string): CellState => {
    if (dateStr < todayISO) return "past";
    if (displayRange) {
      const deliv = addDays(displayRange.lo, -1);
      const rest = addDays(displayRange.hi, 1);
      const ret = addDays(displayRange.hi, 2);
      if (dateStr === deliv) return "delivery";
      if (
        cmpISO(dateStr, displayRange.lo) >= 0 &&
        cmpISO(dateStr, displayRange.hi) <= 0
      )
        return "event";
      if (dateStr === rest) return "rest";
      if (dateStr === ret) return "return";
    }
    if (dateStr < earliestEventStart) return "disabled-earliest";
    if (isDateBlocked(dateStr)) return "unavailable";
    return "available";
  };

  const infoDelivery = committed ? addDays(committed.lo, -1) : null;
  const infoRest = committed ? addDays(committed.hi, 1) : null;
  const infoReturn = committed ? addDays(committed.hi, 2) : null;
  const infoEventCount = committed
    ? diffDays(committed.lo, committed.hi) + 1
    : 0;

  /*
   * Multi-day pricing:
   *   Standard 3-day rental (1 event day) → rentalPrice
   *   Each extra day                      → addOnPrice (0 = free)
   *   previewLineTotal                    = rentalPrice + addOnPrice × extraDays
   *
   * When a date range is selected on the calendar, `extraDays` tracks the
   * committed selection (and stays two-way synced with the stepper). Before
   * any date is picked, `desiredExtraDays` lets the customer preview
   * extension pricing and pre-select extra days.
   */
  const extraDays = committed
    ? Math.max(0, infoEventCount - 1)
    : desiredExtraDays;
  const addOnTotal = addOnPrice * extraDays;
  const previewLineTotal = rentalPrice + addOnTotal;
  const visibleAccessories = useMemo(
    () =>
      accessories.filter((a) => {
        const av = availMap[a.sku.toUpperCase()];
        if (av?.globallyBlocked) return false;
        if (
          committed &&
          infoDelivery &&
          infoReturn &&
          isSkuBlockedInRange(av, infoDelivery, infoReturn)
        ) {
          return false;
        }
        return true;
      }),
    [accessories, availMap, committed, infoDelivery, infoReturn],
  );

  const effectiveAddedAccessories = useMemo(
    () =>
      addedAccessories.filter((accSku) =>
        visibleAccessories.some((a) => a.sku === accSku),
      ),
    [addedAccessories, visibleAccessories],
  );

  const accessoriesTotal = useMemo(
    () =>
      effectiveAddedAccessories.reduce((sum, accSku) => {
        const acc = visibleAccessories.find((a) => a.sku === accSku);
        if (!acc) return sum;
        return sum + acc.rentalPrice + acc.addOnPrice * extraDays;
      }, 0),
    [effectiveAddedAccessories, visibleAccessories, extraDays],
  );

  const lineTotal = infoEventCount > 0 ? previewLineTotal + accessoriesTotal : 0;

  const nextExtensionCheck = useMemo(() => {
    if (extraDays >= MAX_EXTRA_DAYS) {
      return {
        ok: false,
        reason: `Maximum extension is ${MAX_EXTRA_DAYS} extra days.`,
      };
    }
    if (!committed) return { ok: true };
    return validateRange(committed.lo, addDays(committed.hi, 1));
  }, [committed, extraDays, validateRange]);

  const canExtendMore = nextExtensionCheck.ok;

  const handleDecrementExtraDays = () => {
    if (extraDays <= 0) return;
    if (committed) {
      setEventEnd(addDays(committed.hi, -1));
      setDesiredExtraDays(Math.max(0, extraDays - 1));
      setRangeError(null);
    } else {
      setDesiredExtraDays((d) => Math.max(0, d - 1));
    }
  };

  const handleIncrementExtraDays = () => {
    if (!canExtendMore) {
      if (nextExtensionCheck.reason) {
        showRangeError(nextExtensionCheck.reason);
      }
      return;
    }
    if (committed) {
      setEventEnd(addDays(committed.hi, 1));
      setDesiredExtraDays(extraDays + 1);
      setRangeError(null);
    } else {
      setDesiredExtraDays((d) => Math.min(MAX_EXTRA_DAYS, d + 1));
    }
  };

  const selectionStillValid = useMemo(() => {
    if (!committed) return false;
    return committed.lo >= earliestEventStart;
  }, [committed, earliestEventStart]);

  const canAddToCart = Boolean(
    committed &&
      selectionStillValid &&
      postalCode.length >= 5 &&
      !isPostalUnrecognized,
  );

  const handleAddToCart = () => {
    if (!canAddToCart || !committed || !infoDelivery || !infoReturn) return;
    onAdded({
      sku,
      rentalStart: infoDelivery,
      rentalEnd: infoReturn,
      eventStart: committed.lo,
      eventEnd: committed.hi,
      eventDays: infoEventCount,
      postalCode,
      accessories: effectiveAddedAccessories,
    });
  };

  const toggleAccessory = (a: string) =>
    setAddedAccessories((prev) =>
      prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a],
    );

  const cells = useMemo(() => buildCells(year, month), [year, month]);

  if (!isOpen) return null;
  return (
    <>
      <div
        className="fixed inset-0 bg-black/30 z-[60]"
        onClick={onClose}
        aria-hidden
      />
      <div className="fixed inset-0 z-[70] flex items-start justify-center p-4 sm:p-8 overflow-y-auto">
        <div
          aria-busy={loading}
          className="bg-store-bg w-full max-w-[1100px] my-8 relative"
        >
          <button
            type="button"
            onClick={onClose}
            className="absolute right-6 top-6 text-store-fg-muted hover:text-store-fg cursor-pointer z-10"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
          <h2 className="font-serif text-[32px] sm:text-[40px] text-store-accent text-center pt-10 pb-8">
            Check Availability
          </h2>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 px-6 sm:px-10 pb-8">
            <div className="space-y-4">
              <div className="border border-store-border-strong p-6">
                <div className="flex items-center justify-between mb-5">
                  <button
                    type="button"
                    onClick={() => {
                      const p = prevMonth(year, month);
                      setYear(p.y);
                      setMonth(p.m);
                    }}
                    className="text-store-fg-muted hover:text-store-fg cursor-pointer p-1"
                    aria-label="Previous month"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <span className="font-serif text-[19px] text-store-fg">
                    {monthLabel(year, month)}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const n = nextMonth(year, month);
                      setYear(n.y);
                      setMonth(n.m);
                    }}
                    className="text-store-fg-muted hover:text-store-fg cursor-pointer p-1"
                    aria-label="Next month"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                </div>
                <div className="grid grid-cols-7 text-center text-[11px] tracking-widest uppercase text-store-fg-muted mb-2">
                  {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => (
                    <div key={i}>{d}</div>
                  ))}
                </div>
                <div className="grid grid-cols-7 gap-1">
                  {cells.map((cell) => {
                    const state = getCellState(cell.date);
                    const selectable =
                      cell.interactive && isSelectable(cell.date);
                    const base =
                      "aspect-square flex items-center justify-center text-[13.5px] rounded-sm transition-colors select-none";
                    let cls = "";
                    switch (state) {
                      case "past":
                        cls = "text-store-fg-subtle/30 cursor-default";
                        break;
                      case "disabled-earliest":
                        cls = "text-store-fg-subtle/60 cursor-not-allowed";
                        break;
                      case "unavailable":
                        cls =
                          "bg-[#D6D3C9] text-store-fg-subtle cursor-not-allowed";
                        break;
                      case "delivery":
                        cls = "bg-store-accent/35 text-store-fg font-medium";
                        break;
                      case "event":
                        cls = "bg-[#C69B32] text-white font-semibold";
                        break;
                      case "rest":
                        cls = "bg-store-accent text-white font-semibold";
                        break;
                      case "return":
                        cls =
                          "bg-store-accent text-white font-semibold ring-1 ring-store-fg/30 ring-inset";
                        break;
                      case "available":
                      default:
                        cls =
                          "text-store-fg hover:bg-store-hover cursor-pointer";
                        break;
                    }
                    const isPaddingMuted =
                      cell.owner !== "current" &&
                      state === "available" &&
                      !selectable;
                    if (isPaddingMuted) {
                      cls = "text-store-fg-subtle/60 cursor-not-allowed";
                    }
                    return (
                      <button
                        key={cell.date}
                        type="button"
                        disabled={!selectable}
                        data-date={cell.date}
                        data-selectable={selectable ? "true" : "false"}
                        onPointerDown={() =>
                          selectable && handlePointerDown(cell.date)
                        }
                        onPointerEnter={() =>
                          selectable && handlePointerEnter(cell.date)
                        }
                        className={`${base} ${cls}`}
                        style={{ touchAction: "none" }}
                        aria-label={cell.date}
                      >
                        {cell.dayNum}
                      </button>
                    );
                  })}
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-2 mt-6 text-[11px] text-store-fg-muted">
                  <LegendSwatch color="#D6D3C9" label="Unavailable Date" />
                  <LegendSwatch color="#C69B32" label="Event Date" />
                  <LegendSwatch color="#64765B" label="Rental Date" />
                  <LegendSwatch
                    color="#64765B"
                    opacity={0.35}
                    label="Delivery"
                  />
                </div>
                {rangeError && (
                  <div className="mt-4 p-2.5 bg-red-50 border border-red-200 text-red-700 rounded-md text-[11.5px]">
                    {rangeError}
                  </div>
                )}
              </div>
              <div className="p-5 bg-[#F1EFE1] border border-store-border">
                {!committed ? (
                  <p className="text-[12.5px] text-store-fg-muted leading-relaxed">
                    Click your event day on the calendar (or drag for multiple
                    days) — your delivery, rest day, and return deadline will
                    appear here. Need longer? Use Extend Your Rental on the
                    right.
                  </p>
                ) : (
                  <div>
                    <InfoRow
                      n="1"
                      color="#64765B"
                      date={infoDelivery ? fmtShort(infoDelivery) : "—"}
                      text="Estimated package delivery"
                    />
                    <InfoRow
                      n="2"
                      color="#C69B32"
                      date={
                        infoEventCount > 1
                          ? `${fmtShort(committed.lo)} – ${fmtShort(committed.hi)}`
                          : fmtShort(committed.lo)
                      }
                      suffix={
                        infoEventCount > 1
                          ? `(${infoEventCount} days)`
                          : undefined
                      }
                      text={infoEventCount > 1 ? "Event days" : "Event day"}
                    />
                    <InfoRow
                      n="3"
                      color="#64765B"
                      date={infoRest ? fmtShort(infoRest) : "—"}
                      text="Rest day — we recommend sending the dress back on this day to avoid late fees"
                    />
                    <InfoRow
                      n="4"
                      color="#64765B"
                      date={infoReturn ? fmtShort(infoReturn) : "—"}
                      text="Return deadline — please send your tracking number to our admin before 6:00 PM"
                      last
                    />
                  </div>
                )}
              </div>
            </div>
            <div className="space-y-5">
              <div>
                <label className="block text-[13px] text-store-fg mb-2">
                  Rental Date
                </label>
                <div className="border border-store-border-strong px-4 py-3 text-[13.5px] text-store-fg">
                  {committed && infoDelivery && infoReturn
                    ? `${fmtShort(infoDelivery)} – ${fmtShort(infoReturn)}`
                    : "Select event days to see your rental range"}
                </div>
              </div>
              <div className="p-5 bg-[#F1EFE1] border border-store-border space-y-4">
                <div className="space-y-1.5">
                  <h3 className="font-serif text-[18px] text-store-fg leading-snug">
                    Extend Your Rental
                  </h3>
                  <p className="text-[12px] text-store-fg-muted leading-relaxed">
                    Every standard KORA rental includes 1 event day within a
                    3-day rental window. Need extra event days? Add them here to
                    keep the piece for the whole celebration.
                  </p>
                </div>

                <p className="text-[12px] text-store-fg-muted">
                  Extra day rate for this piece:{" "}
                  <span className="font-medium text-store-fg">
                    {addOnPrice > 0
                      ? `${formatRupiah(addOnPrice)} / day`
                      : "Free"}
                  </span>
                </p>

                <div className="space-y-1.5">
                  <div className="inline-flex items-center border border-store-border-strong bg-store-bg">
                    <button
                      type="button"
                      onClick={handleDecrementExtraDays}
                      disabled={extraDays <= 0}
                      aria-label="Decrease extra days"
                      className="w-10 h-10 flex items-center justify-center text-store-fg hover:bg-store-hover disabled:text-store-fg-subtle/40 disabled:hover:bg-transparent disabled:cursor-not-allowed transition-colors cursor-pointer"
                    >
                      <Minus className="w-3.5 h-3.5" strokeWidth={1.8} />
                    </button>
                    <span className="min-w-[124px] px-4 text-center text-[13px] font-medium text-store-fg select-none border-x border-store-border-strong leading-10">
                      {extraDays} extra {extraDays === 1 ? "day" : "days"}
                    </span>
                    <button
                      type="button"
                      onClick={handleIncrementExtraDays}
                      disabled={!canExtendMore}
                      aria-label="Increase extra days"
                      className="w-10 h-10 flex items-center justify-center text-store-fg hover:bg-store-hover disabled:text-store-fg-subtle/40 disabled:hover:bg-transparent disabled:cursor-not-allowed transition-colors cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" strokeWidth={1.8} />
                    </button>
                  </div>
                  {committed && !canExtendMore && nextExtensionCheck.reason && (
                    <p className="text-[11px] text-amber-800 leading-snug">
                      {nextExtensionCheck.reason}
                    </p>
                  )}
                </div>

                <div className="space-y-2 border-t border-[#DBD7C6] pt-3.5">
                  <div className="flex justify-between gap-3 text-[13px]">
                    <span className="text-store-fg-muted">
                      Standard rental (1 event day)
                    </span>
                    <span className="text-store-fg font-medium">
                      {formatRupiah(rentalPrice)}
                    </span>
                  </div>
                  {extraDays > 0 && (
                    <div className="flex justify-between gap-3 text-[13px]">
                      <span className="text-store-fg-muted">
                        Extension ({extraDays}{" "}
                        {extraDays === 1 ? "day" : "days"})
                      </span>
                      <span className="text-store-fg font-medium">
                        {addOnPrice > 0 ? formatRupiah(addOnTotal) : "Free"}
                      </span>
                    </div>
                  )}
                  <div className="flex items-baseline justify-between gap-3 border-t border-[#DBD7C6] pt-2.5">
                    <span className="text-[13px] font-semibold text-store-fg">
                      Total
                    </span>
                    <span className="text-[17px] font-semibold text-store-fg">
                      {formatRupiah(previewLineTotal)}
                    </span>
                  </div>
                </div>
              </div>
              <div>
                <label className="block text-[13px] text-store-fg mb-2">
                  Postal Code
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={5}
                  value={postalCode}
                  onChange={(e) =>
                    setPostalCode(e.target.value.replace(/\D/g, ""))
                  }
                  placeholder="e.g. 12180"
                  className={`w-full border px-4 py-3 text-[13.5px] text-store-fg bg-transparent focus:outline-none font-mono ${
                    isPostalUnrecognized
                      ? "border-amber-600 focus:border-amber-700"
                      : "border-store-border-strong focus:border-store-accent"
                  }`}
                />
              </div>
              <div className="p-4 bg-[#F1EFE1] border border-store-border space-y-3">
                <div className="flex items-center gap-2">
                  <MapPin
                    className="w-3.5 h-3.5 text-store-accent"
                    strokeWidth={1.6}
                  />
                  <p className="text-[11px] font-semibold tracking-[0.14em] uppercase text-store-fg">
                    Delivery Estimation
                  </p>
                </div>
                {!resolvedLead ? (
                  <p className="text-[12px] text-store-fg-muted leading-relaxed">
                    Enter your 5-digit postal code above and pick your event
                    date on the calendar to see when we ship and when your dress
                    arrives.
                  </p>
                ) : isPostalUnrecognized ? (
                  <div className="p-3 bg-amber-50 border border-amber-200 text-amber-900 rounded-md text-[12px] leading-relaxed">
                    Postal code{" "}
                    <strong className="font-mono">{postalCode}</strong>{" "}
                    wasn&apos;t recognized. Please double-check your 5-digit
                    Indonesian postal code.
                  </div>
                ) : committed && infoDelivery ? (
                  <div className="space-y-1.5 text-[12.5px] text-store-fg">
                    <div className="flex justify-between gap-3">
                      <span className="text-store-fg-muted">Postal code</span>
                      <span className="font-mono font-medium">
                        {postalCode}
                      </span>
                    </div>
                    <div className="flex justify-between gap-3">
                      <span className="text-store-fg-muted">Region</span>
                      <span className="font-medium">{resolvedLead.region}</span>
                    </div>
                    <div className="flex justify-between gap-3 pt-1.5 border-t border-[#DBD7C6]">
                      <span className="text-store-fg-muted">Ships</span>
                      <span className="font-medium">
                        {fmtShort(
                          addDays(infoDelivery, -resolvedLead.totalTransitDays),
                        )}
                      </span>
                    </div>
                    <div className="flex justify-between gap-3">
                      <span className="text-store-fg-muted">Arrives</span>
                      <span className="font-semibold text-store-accent">
                        {fmtShort(infoDelivery)}
                      </span>
                    </div>
                    <p className="text-[11px] text-store-fg-muted leading-relaxed border-t border-[#DBD7C6] pt-2">
                      Courier {resolvedLead.days} day
                      {resolvedLead.days === 1 ? "" : "s"} + safety buffer{" "}
                      {resolvedLead.bufferDays} day
                      {resolvedLead.bufferDays === 1 ? "" : "s"} (
                      {resolvedLead.region})
                    </p>
                  </div>
                ) : (
                  <>
                    <div className="space-y-1.5 text-[12.5px] text-store-fg">
                      <div className="flex justify-between gap-3">
                        <span className="text-store-fg-muted">Region</span>
                        <span className="font-medium">
                          {resolvedLead.region}
                        </span>
                      </div>
                      <div className="flex justify-between gap-3">
                        <span className="text-store-fg-muted">
                          Courier lead time
                        </span>
                        <span className="font-medium">
                          {resolvedLead.days} day
                          {resolvedLead.days === 1 ? "" : "s"}
                        </span>
                      </div>
                      <div className="flex justify-between gap-3">
                        <span className="text-store-fg-muted">
                          Safety buffer
                        </span>
                        <span className="font-medium">
                          {resolvedLead.bufferDays} day
                          {resolvedLead.bufferDays === 1 ? "" : "s"}
                        </span>
                      </div>
                    </div>
                    <p className="text-[11px] text-store-fg-muted leading-relaxed border-t border-[#DBD7C6] pt-2">
                      Pick your event date on the calendar to see when we ship
                      and when your dress arrives.
                    </p>
                  </>
                )}
              </div>
              {committed && !selectionStillValid && (
                <div className="p-3 bg-amber-50 border border-amber-200 text-amber-900 rounded-md text-[11.5px] leading-relaxed">
                  For postal code <strong>{postalCode}</strong>
                  {resolvedLead?.isRecognizedPostal
                    ? ` (${resolvedLead.region})`
                    : ""}
                  , your selected event date is too soon for preparation and
                  courier transit. Please pick a later event date.
                </div>
              )}
              {visibleAccessories.length > 0 && (
                <div>
                  <h3 className="font-serif text-[17px] text-store-fg mb-2">
                    Complete Your Look
                  </h3>
                  <p className="text-[12px] text-store-fg-muted mb-4 leading-relaxed">
                    {committed
                      ? "The accessories listed below are confirmed available for the selected date, and the price reflects the same duration as the dress rental."
                      : "Select your event date to confirm availability. Pricing reflects the same duration as your rental."}
                  </p>
                  <div className="space-y-3">
                    {visibleAccessories.map((a) => {
                      const added = effectiveAddedAccessories.includes(a.sku);
                      const accTotal =
                        infoEventCount > 0
                          ? a.rentalPrice + a.addOnPrice * extraDays
                          : a.rentalPrice;
                      return (
                        <div key={a.sku} className="flex items-center gap-3">
                          {/* Grey bg removed — no flash of placeholder. */}
                          <div className="relative w-12 h-12 flex-shrink-0 overflow-hidden">
                            {a.image && (
                              <Image
                                src={a.image}
                                alt={a.name}
                                fill
                                sizes="48px"
                                className="object-cover"
                              />
                            )}
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-[13px] text-store-fg truncate">
                              {a.sku}-{a.name}
                            </p>
                            <p className="text-[11.5px] text-store-fg-muted">
                              {infoEventCount > 1
                                ? `${formatRupiah(a.rentalPrice)} + ${a.addOnPrice > 0 ? formatRupiah(a.addOnPrice) : "Free"} × ${extraDays} = ${formatRupiah(accTotal)}`
                                : formatRupiah(accTotal)}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => toggleAccessory(a.sku)}
                            className={`flex-shrink-0 px-4 py-1.5 text-[10px] tracking-[0.18em] uppercase border transition-colors cursor-pointer ${
                              added
                                ? "border-store-accent bg-store-accent text-white"
                                : "border-store-border-strong text-store-fg-muted hover:border-store-fg hover:text-store-fg"
                            }`}
                          >
                            {added ? "Added" : "Add Item"}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
          <div className="px-6 sm:px-10 pb-12 pt-2 flex flex-col sm:flex-row items-center justify-between gap-4 border-t border-store-border mt-2 pt-6">
            <div className="text-left sm:text-left text-center">
              <p className="text-[11px] tracking-[0.14em] uppercase text-store-fg-muted mb-1">
                Rental Total
              </p>
              <p className="text-[22px] font-semibold text-store-fg leading-none">
                {infoEventCount > 0 ? formatRupiah(lineTotal) : "—"}
              </p>
              {infoEventCount > 0 &&
                (extraDays > 0 || effectiveAddedAccessories.length > 0) && (
                  <p className="text-[11px] text-store-fg-muted mt-1">
                    Standard rental (1 event day) {formatRupiah(rentalPrice)}
                    {extraDays > 0 &&
                      ` + Extension (${extraDays} ${extraDays === 1 ? "day" : "days"}) ${
                        addOnPrice > 0 ? formatRupiah(addOnTotal) : "Free"
                      }`}
                    {effectiveAddedAccessories.length > 0 &&
                      ` + Accessories (${effectiveAddedAccessories.length}) ${formatRupiah(
                        accessoriesTotal,
                      )}`}
                  </p>
                )}
            </div>
            <button
              type="button"
              disabled={!canAddToCart}
              onClick={handleAddToCart}
              className={`px-10 py-3 text-[11px] tracking-[0.2em] uppercase font-medium transition-colors cursor-pointer ${
                canAddToCart
                  ? "bg-store-accent text-white hover:bg-store-accent-hover"
                  : "bg-[#C5C5C5] text-white cursor-not-allowed"
              }`}
            >
              Add to Cart
            </button>
          </div>
          {loading && (
            <div className="absolute inset-0 z-[5] bg-store-bg/40 backdrop-blur-[1px] flex items-center justify-center cursor-wait" />
          )}
        </div>
      </div>
    </>
  );
}

function LegendSwatch({
  color,
  label,
  opacity = 1,
}: {
  color: string;
  label: string;
  opacity?: number;
}) {
  return (
    <span className="flex items-center gap-2">
      <span
        className="w-3.5 h-3.5 inline-block"
        style={{ backgroundColor: color, opacity }}
      />
      {label}
    </span>
  );
}

function InfoRow({
  n,
  color,
  date,
  suffix,
  text,
  last,
}: {
  n: string;
  color: string;
  date: string;
  suffix?: string;
  text: string;
  last?: boolean;
}) {
  return (
    <div
      className={`flex gap-3 py-2.5 ${last ? "" : "border-b border-[#DBD7C6]"}`}
    >
      <span
        className="w-7 h-7 flex-shrink-0 flex items-center justify-center text-white text-[12px] font-medium rounded-sm"
        style={{ backgroundColor: color }}
      >
        {n}
      </span>
      <div className="flex-1 min-w-0">
        <div className="flex items-baseline gap-2 mb-0.5 flex-wrap">
          <span className="text-[12px] font-mono font-medium text-store-fg">
            {date}
          </span>
          {suffix && (
            <span className="text-[10.5px] text-store-fg-muted">{suffix}</span>
          )}
        </div>
        <p className="text-[12.5px] text-store-fg leading-snug">{text}</p>
      </div>
    </div>
  );
}
