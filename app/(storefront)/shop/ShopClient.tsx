"use client";

import { useMemo, useState, useEffect, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { Plus, ChevronDown, X } from "lucide-react";
import ProductCard from "./ProductCard";
import SortDropdown from "./SortDropdown";
import FilterDrawer, { type FilterState } from "./FilterDrawer";
import ShopDateRangePicker, {
  type DateRange,
} from "@/components/storefront/ShopDateRangePicker";

interface Item {
  sku: string;
  name: string;
  brand: string;
  type: string;
  size: string;
  sizeBucket: string | null;
  color: string;
  rentalPrice: number;
  status: string;
  tags: string[];
  coverImage: string | null;
  dateAdded: string;
  category: string;
  availableThisWeek: boolean;
  blockedIntervals: Array<{ start: string; end: string }>;
}

interface Props {
  items: Item[];
  facets: {
    brands: string[];
    sizeBuckets: string[];
    styles: string[];
  };
  initial: {
    q: string;
    category: string;
    filter: string;
    sort: string;
    brand: string;
    size: string;
    style: string;
    intent?: string;
    start?: string;
    end?: string;
    fitStart?: string;
    fitEnd?: string;
    fitSlot?: string;
    bookingFailed?: string;
  };
}

const PAGE_SIZE = 12;
const NEW_ARRIVALS_WINDOW_DAYS = 30;
const ABOVE_THE_FOLD = 4;
const REVEAL_STAGGER_MS = 30;

const LABEL_CLASS =
  "block text-[10px] tracking-[0.2em] uppercase text-store-fg-muted mb-2.5 font-medium";

const SELECT_FIELD_CLASS =
  "w-full h-11 text-[12px] tracking-wider bg-transparent border border-store-border-strong text-store-fg pl-3.5 pr-10 focus:outline-none focus:border-store-accent transition-colors duration-150 cursor-pointer appearance-none uppercase";

const OPTIONAL_TAG = (
  <span className="text-store-fg-subtle normal-case tracking-normal font-normal">
    (optional)
  </span>
);

function isoNDaysAgo(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function addDaysISO(iso: string, days: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + days);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function parseInitialRange(start?: string, end?: string): DateRange | null {
  if (!start || !end || !ISO_DATE_RE.test(start) || !ISO_DATE_RE.test(end)) {
    return null;
  }
  return start <= end ? { start, end } : { start: end, end: start };
}

type Intent = "rent" | "fitting";

export default function ShopClient({ items, facets, initial }: Props) {
  const router = useRouter();

  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [sortBy, setSortBy] = useState(initial.sort || "date-desc");
  const [category, setCategory] = useState(initial.category);
  const [presetFilter, setPresetFilter] = useState(initial.filter);
  const [query, setQuery] = useState(initial.q);

  const [intent, setIntent] = useState<Intent>(
    initial.intent === "fitting" ? "fitting" : "rent",
  );
  const [rentRange, setRentRange] = useState<DateRange | null>(() =>
    parseInitialRange(initial.start, initial.end),
  );
  const [fittingRange, setFittingRange] = useState<DateRange | null>(() =>
    parseInitialRange(initial.fitStart, initial.fitEnd),
  );
  const [fittingSession, setFittingSession] = useState(initial.fitSlot || "");
  const [dismissedBookingFailedId, setDismissedBookingFailedId] = useState<
    string | null
  >(null);

  const todayISO = useMemo(() => isoNDaysAgo(0), []);
  const tomorrowISO = useMemo(() => isoNDaysAgo(-1), []);

  const [filters, setFilters] = useState<FilterState>({
    brands: initial.brand ? initial.brand.split(",").filter(Boolean) : [],
    sizes: initial.size ? initial.size.split(",").filter(Boolean) : [],
    styles: initial.style ? initial.style.split(",").filter(Boolean) : [],
  });

  const initialKey = `${initial.q}|${initial.category}|${initial.filter}|${initial.sort}|${initial.brand}|${initial.size}|${initial.style}|${initial.intent || ""}|${initial.start || ""}|${initial.end || ""}|${initial.fitStart || ""}|${initial.fitEnd || ""}|${initial.fitSlot || ""}`;
  const initialKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (initialKeyRef.current === initialKey) return;
    const isFirst = initialKeyRef.current === null;
    initialKeyRef.current = initialKey;
    if (isFirst) return;

    setSortBy(initial.sort || "date-desc");
    setCategory(initial.category);
    setPresetFilter(initial.filter);
    setQuery(initial.q);
    setIntent(initial.intent === "fitting" ? "fitting" : "rent");
    setRentRange(parseInitialRange(initial.start, initial.end));
    setFittingRange(parseInitialRange(initial.fitStart, initial.fitEnd));
    setFittingSession(initial.fitSlot || "");
    setFilters({
      brands: initial.brand ? initial.brand.split(",").filter(Boolean) : [],
      sizes: initial.size ? initial.size.split(",").filter(Boolean) : [],
      styles: initial.style ? initial.style.split(",").filter(Boolean) : [],
    });
  }, [initialKey, initial]);

  useEffect(() => {
    if (isFilterOpen) {
      document.body.style.overflow = "hidden";
      return () => {
        document.body.style.overflow = "";
      };
    }
  }, [isFilterOpen]);

  const syncUrl = useCallback(
    (
      next: Partial<{
        q: string;
        sort: string;
        category: string;
        filter: string;
        brand: string;
        size: string;
        style: string;
        intent: Intent;
        start: string;
        end: string;
        fitStart: string;
        fitEnd: string;
        fitSlot: string;
      }>,
    ) => {
      const params = new URLSearchParams();
      const qVal = next.q ?? query;
      if (qVal) params.set("q", qVal);
      const cat = next.category ?? category;
      const flt = next.filter ?? presetFilter;
      const srt = next.sort ?? sortBy;
      const br = next.brand ?? filters.brands.join(",");
      const sz = next.size ?? filters.sizes.join(",");
      const st = next.style ?? filters.styles.join(",");
      const int = next.intent ?? intent;
      const sDate = next.start ?? (rentRange?.start || "");
      const eDate = next.end ?? (rentRange?.end || "");
      const fsDate = next.fitStart ?? (fittingRange?.start || "");
      const feDate = next.fitEnd ?? (fittingRange?.end || "");
      const fSlot = next.fitSlot ?? fittingSession;

      if (cat) params.set("category", cat);
      if (flt) params.set("filter", flt);
      if (srt && srt !== "date-desc") params.set("sort", srt);
      if (br) params.set("brand", br);
      if (sz) params.set("size", sz);
      if (st) params.set("style", st);
      if (int === "fitting") params.set("intent", "fitting");
      if (sDate && eDate) {
        params.set("start", sDate);
        params.set("end", eDate);
      }
      if (fsDate && feDate) {
        params.set("fitStart", fsDate);
        params.set("fitEnd", feDate);
      }
      if (fSlot) params.set("fitSlot", fSlot);
      const qs = params.toString();
      router.replace(qs ? `/shop?${qs}` : "/shop", { scroll: false });
    },
    [
      query,
      category,
      presetFilter,
      sortBy,
      filters,
      intent,
      rentRange,
      fittingRange,
      fittingSession,
      router,
    ],
  );

  const filtered = useMemo(() => {
    let list = items.slice();

    if (category === "accessories") {
      list = list.filter((i) => i.category === "accessories");
    } else if (category === "traditional") {
      list = list.filter((i) => i.category === "traditional");
    } else if (category === "dresses") {
      list = list.filter((i) => i.category !== "accessories");
    }

    if (presetFilter === "new") {
      const cutoff = isoNDaysAgo(NEW_ARRIVALS_WINDOW_DAYS);
      list = list.filter((i) => (i.dateAdded || "") >= cutoff);
    } else if (presetFilter === "available-now") {
      list = list.filter((i) => i.availableThisWeek);
    }

    if (query) {
      const q = query.toLowerCase();
      list = list.filter(
        (i) =>
          i.name.toLowerCase().includes(q) ||
          i.sku.toLowerCase().includes(q) ||
          i.brand.toLowerCase().includes(q),
      );
    }

    if (filters.brands.length) {
      const set = new Set(filters.brands);
      list = list.filter((i) => set.has(i.brand));
    }
    if (filters.sizes.length) {
      const set = new Set(filters.sizes);
      list = list.filter((i) => i.sizeBucket && set.has(i.sizeBucket));
    }
    if (filters.styles.length) {
      const set = new Set(filters.styles.map((s) => s.toLowerCase()));
      list = list.filter((i) =>
        (i.tags || []).some((t) => set.has(String(t).toLowerCase())),
      );
    }

    if (intent === "rent" && rentRange) {
      const deliv = addDaysISO(rentRange.start, -1);
      const ret = addDaysISO(rentRange.end, 2);
      list = list.filter(
        (i) =>
          !i.blockedIntervals.some(
            (iv) => iv.start <= ret && iv.end >= deliv,
          ),
      );
    } else if (intent === "fitting" && fittingRange) {
      list = list.filter((i) => {
        if (i.blockedIntervals.length === 0) return true;
        let cursor = fittingRange.start;
        while (cursor <= fittingRange.end) {
          const blockedOnDay = i.blockedIntervals.some(
            (iv) => cursor >= iv.start && cursor <= iv.end,
          );
          if (!blockedOnDay) return true;
          cursor = addDaysISO(cursor, 1);
        }
        return false;
      });
    }

    switch (sortBy) {
      case "alpha-asc":
        list.sort((a, b) => a.name.localeCompare(b.name));
        break;
      case "alpha-desc":
        list.sort((a, b) => b.name.localeCompare(a.name));
        break;
      case "price-asc":
        list.sort((a, b) => a.rentalPrice - b.rentalPrice);
        break;
      case "price-desc":
        list.sort((a, b) => b.rentalPrice - a.rentalPrice);
        break;
      case "date-desc":
      default:
        list.sort((a, b) =>
          (b.dateAdded || "").localeCompare(a.dateAdded || ""),
        );
        break;
    }

    return list;
  }, [
    items,
    category,
    presetFilter,
    query,
    filters,
    intent,
    rentRange,
    fittingRange,
    sortBy,
  ]);

  const filterKey = `${sortBy}|${category}|${presetFilter}|${query}|${filters.brands.join(",")}|${filters.sizes.join(",")}|${filters.styles.join(",")}|${intent}|${rentRange ? `${rentRange.start}:${rentRange.end}` : ""}|${fittingRange ? `${fittingRange.start}:${fittingRange.end}` : ""}`;

  const [visibleState, setVisibleState] = useState({
    key: filterKey,
    count: PAGE_SIZE,
  });

  if (visibleState.key !== filterKey) {
    setVisibleState({ key: filterKey, count: PAGE_SIZE });
  }

  const visibleCount = visibleState.count;
  const visible = filtered.slice(0, visibleCount);
  const hasMore = visibleCount < filtered.length;

  const handleViewMore = () => {
    setVisibleState((prev) => ({
      ...prev,
      count: Math.min(prev.count + PAGE_SIZE, filtered.length),
    }));
  };

  const { heading, subtitle } = useMemo(() => {
    if (query) {
      return {
        heading: "Search Results",
        subtitle: `${filtered.length} ${filtered.length === 1 ? "piece" : "pieces"} matching "${query}"`,
      };
    }
    if (category === "traditional")
      return {
        heading: "Traditional",
        subtitle: "Kebaya, kaftan, and heritage pieces.",
      };
    if (category === "accessories")
      return { heading: "Accessories", subtitle: "The finishing touches." };
    if (category === "dresses")
      return { heading: "All Dresses", subtitle: "Every dress, ready to rent." };
    if (presetFilter === "new")
      return { heading: "New Arrivals", subtitle: "Fresh in, ready to rent." };
    if (presetFilter === "available-now")
      return {
        heading: "Available This Week",
        subtitle: "Got an event coming up? These pieces are ready for you.",
      };
    return {
      heading: "All Collection",
      subtitle: "Every piece, ready to rent.",
    };
  }, [query, filtered.length, category, presetFilter]);

  const cardQuery = useMemo(() => {
    const p = new URLSearchParams();
    if (intent === "rent" && rentRange) {
      p.set("intent", "rent");
      p.set("start", rentRange.start);
      p.set("end", rentRange.end);
    } else if (intent === "fitting" && (fittingRange || fittingSession)) {
      p.set("intent", "fitting");
      if (fittingRange) p.set("fitDate", fittingRange.start);
      if (fittingSession) p.set("fitSlot", fittingSession);
    }
    return p.toString();
  }, [intent, rentRange, fittingRange, fittingSession]);

  const activeFilterCount =
    filters.brands.length +
    filters.sizes.length +
    filters.styles.length;

  const applyFilters = (next: FilterState) => {
    setFilters(next);
    setIsFilterOpen(false);
    syncUrl({
      brand: next.brands.join(","),
      size: next.sizes.join(","),
      style: next.styles.join(","),
    });
  };

  const clearAll = () => {
    const empty: FilterState = {
      brands: [],
      sizes: [],
      styles: [],
    };
    setFilters(empty);
    syncUrl({ brand: "", size: "", style: "" });
  };

  return (
    <div className="w-full">
      <div className="max-w-[1512px] mx-auto px-6 sm:px-12 py-10 sm:py-14">
        <div className="mb-8">
          <h1 className="font-serif text-[34px] sm:text-[46px] font-normal tracking-[0.01em] text-store-fg leading-tight">
            {heading}
          </h1>
          <p className="text-[13px] text-store-fg-muted mt-2">{subtitle}</p>
          {initial.bookingFailed &&
            dismissedBookingFailedId !== initial.bookingFailed && (
              <div className="mt-4 flex items-center justify-between gap-3 border border-amber-200 bg-amber-50 px-4 py-3 text-[12.5px] text-amber-900">
                <span>
                  Your fitting payment wasn&apos;t completed. Your items are
                  still in your Fitting Cart — you can try booking again
                  anytime.
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setDismissedBookingFailedId(initial.bookingFailed || null)
                  }
                  aria-label="Dismiss payment notice"
                  className="text-amber-800 hover:text-amber-950 cursor-pointer flex-shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}
          {query && (
            <div className="mt-4 inline-flex items-center gap-2 border border-store-border-strong bg-[#F1EFE1] px-3 py-1.5 text-[11px] tracking-[0.14em] uppercase text-store-fg">
              <span>Search: &ldquo;{query}&rdquo;</span>
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  syncUrl({ q: "" });
                }}
                aria-label="Clear search"
                className="inline-flex items-center gap-1 text-store-fg-muted hover:text-store-fg cursor-pointer ml-1"
              >
                <X className="w-3.5 h-3.5" strokeWidth={1.8} />
                <span>Clear</span>
              </button>
            </div>
          )}
        </div>

        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-10">
          <div className="flex flex-col gap-5">
            <div>
              <label className={LABEL_CLASS}>I want to</label>
              <div
                role="tablist"
                aria-label="Choose a shopping intent"
                className="inline-flex border border-store-border-strong overflow-hidden"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={intent === "rent"}
                  onClick={() => {
                    setIntent("rent");
                    syncUrl({ intent: "rent" });
                  }}
                  className={`px-6 h-11 text-[11px] tracking-[0.2em] uppercase font-medium transition-colors duration-150 cursor-pointer ${
                    intent === "rent"
                      ? "bg-store-accent text-white"
                      : "text-store-fg-muted hover:text-store-fg hover:bg-store-hover/30"
                  }`}
                >
                  Rent a Dress
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={intent === "fitting"}
                  onClick={() => {
                    setIntent("fitting");
                    syncUrl({ intent: "fitting" });
                  }}
                  className={`px-6 h-11 text-[11px] tracking-[0.2em] uppercase font-medium transition-colors duration-150 cursor-pointer border-l border-store-border-strong ${
                    intent === "fitting"
                      ? "bg-store-accent text-white"
                      : "text-store-fg-muted hover:text-store-fg hover:bg-store-hover/30"
                  }`}
                >
                  Book a Fitting
                </button>
              </div>
            </div>

            {intent === "rent" ? (
              <div>
                <label className={LABEL_CLASS}>I want to rent between</label>
                <ShopDateRangePicker
                  value={rentRange}
                  onChange={(r) => {
                    setRentRange(r);
                    syncUrl({
                      start: r?.start || "",
                      end: r?.end || "",
                    });
                  }}
                  min={todayISO}
                  className="w-full sm:w-[340px]"
                />
              </div>
            ) : (
              <div className="flex flex-wrap gap-4">
                <div>
                  <label className={LABEL_CLASS}>
                    Preferred dates {OPTIONAL_TAG}
                  </label>
                  <ShopDateRangePicker
                    value={fittingRange}
                    onChange={(r) => {
                      setFittingRange(r);
                      syncUrl({
                        fitStart: r?.start || "",
                        fitEnd: r?.end || "",
                      });
                    }}
                    min={tomorrowISO}
                    className="w-full sm:w-[340px]"
                  />
                </div>

                <div>
                  <label className={LABEL_CLASS}>Session {OPTIONAL_TAG}</label>
                  <div className="relative w-[240px]">
                    <select
                      value={fittingSession}
                      onChange={(e) => {
                        const val = e.target.value;
                        setFittingSession(val);
                        syncUrl({ fitSlot: val });
                      }}
                      className={SELECT_FIELD_CLASS}
                    >
                      <option value="">Any session</option>
                      <option value="10:00">10:00</option>
                      <option value="11:00">11:00</option>
                      <option value="12:00">12:00</option>
                      <option value="13:00">13:00</option>
                      <option value="14:00">14:00</option>
                      <option value="15:00">15:00</option>
                      <option value="16:00">16:00</option>
                      <option value="17:00">17:00</option>
                    </select>
                    <ChevronDown
                      className="w-4 h-4 text-store-fg-muted absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                      strokeWidth={1.5}
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-[11px] tracking-[0.18em] uppercase text-store-fg-muted">
            <button
              type="button"
              onClick={() => setIsFilterOpen(true)}
              className="flex items-center gap-1.5 hover:text-store-fg transition-colors cursor-pointer"
            >
              <span>Filter</span>
              <Plus className="w-3.5 h-3.5" />
              {activeFilterCount > 0 && (
                <span className="ml-1 w-4 h-4 flex items-center justify-center rounded-full bg-store-accent text-white text-[9px] font-bold tracking-normal">
                  {activeFilterCount}
                </span>
              )}
            </button>

            <SortDropdown
              value={sortBy}
              onChange={(v) => {
                setSortBy(v);
                syncUrl({ sort: v });
              }}
            />
          </div>
        </div>

        {visible.length === 0 ? (
          <div className="py-24 text-center">
            <p className="font-serif text-[20px] text-store-fg mb-2">
              Nothing here yet
            </p>
            <p className="text-[13px] text-store-fg-muted">
              Try removing a filter or checking back soon.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-x-5 gap-y-10">
            {visible.map((item, i) => (
              <ProductCard
                key={item.sku}
                item={item}
                queryString={cardQuery || undefined}
                priority={i < ABOVE_THE_FOLD}
                appearDelay={
                  i >= PAGE_SIZE
                    ? (i % PAGE_SIZE) * REVEAL_STAGGER_MS
                    : undefined
                }
              />
            ))}
          </div>
        )}

        {hasMore && (
          <div className="flex justify-center mt-14">
            <button
              type="button"
              onClick={handleViewMore}
              className="px-10 py-3 bg-store-accent text-store-accent-fg text-[11px] tracking-[0.2em] uppercase font-medium hover:bg-store-accent-hover transition-colors cursor-pointer"
            >
              View More
            </button>
          </div>
        )}

        {hasMore && (
          <div
            aria-hidden
            style={{
              position: "fixed",
              top: -9999,
              left: -9999,
              width: 1,
              height: 1,
              overflow: "hidden",
              opacity: 0,
              pointerEvents: "none",
            }}
          >
            {filtered
              .slice(visibleCount, visibleCount + PAGE_SIZE)
              .map((item) =>
                item.coverImage ? (
                  <div
                    key={`preload-${item.sku}`}
                    style={{ position: "relative", width: 1, height: 1 }}
                  >
                    <Image
                      src={item.coverImage}
                      alt=""
                      fill
                      sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
                      loading="eager"
                    />
                  </div>
                ) : null,
              )}
          </div>
        )}
      </div>

      <FilterDrawer
        isOpen={isFilterOpen}
        onClose={() => setIsFilterOpen(false)}
        facets={facets}
        value={filters}
        onApply={applyFilters}
        onClearAll={clearAll}
      />
    </div>
  );
}
