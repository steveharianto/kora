/* Storefront cart — pure localStorage module, no React. */

import { resolveAddOnPrice } from "@/lib/pricing";
import { readCustomerIdFromDocumentCookie } from "@/lib/auth/customerPreview";

export interface RentalCartItem {
  sku: string;
  name: string;
  /**
   * Base per-rental-day price in IDR. Day 1 is always billed at this rate.
   */
  price: number;
  /**
   * Per-extra-day rate in IDR, charged for every rental day beyond Day 1.
   * Day 2 costs `addOnPrice`, Day 3 costs `addOnPrice`, and so on.
   *
   * A value of 0 means extra days are free. Legacy cart entries written
   * before the multi-day pricing feature shipped do not carry this field;
   * `readRentalCart()` backfills them with `price` so their totals stay
   * `base × days` — the same number they rendered before the feature.
   */
  addOnPrice: number;
  /** Number of event days the customer selected. */
  eventDays: number;
  image: string | null;
  rentalStart: string; // YYYY-MM-DD — delivery / pickup day
  rentalEnd: string; // YYYY-MM-DD — return deadline
  eventStart: string; // YYYY-MM-DD — first event day
  eventEnd: string; // YYYY-MM-DD — last event day
  postalCode: string;
  accessories: string[];
}

export interface FittingCartItem {
  sku: string;
  name: string;
  price: number;
  image: string | null;
}

export interface FittingSession {
  date: string;
  slot: string;
  fee: number;
  isAfterHours: boolean;
  items: FittingCartItem[];
}

const LEGACY_RENTAL_KEY = "kora_rental_cart";
const LEGACY_FITTING_KEY = "kora_fitting_cart";
const GUEST_SCOPE = "guest";
const EVENT = "kora-cart-updated";

function scopeForCustomer(customerId: string | null | undefined): string {
  return customerId ? `user:${customerId}` : GUEST_SCOPE;
}

function rentalKeyFor(scope: string): string {
  return `${LEGACY_RENTAL_KEY}:${scope}`;
}

function fittingKeyFor(scope: string): string {
  return `${LEGACY_FITTING_KEY}:${scope}`;
}

let activeScopeOverride: string | undefined;

function resolveScope(explicitScope?: string): string {
  if (explicitScope) return explicitScope;
  if (activeScopeOverride !== undefined) return activeScopeOverride;
  return scopeForCustomer(readCustomerIdFromDocumentCookie());
}

function parseRentalList(rawJson: string | null): RentalCartItem[] {
  const raw = safeParse<any[]>(rawJson, []);

  return raw
    .filter(
      (x) =>
        x &&
        typeof x === "object" &&
        typeof x.sku === "string" &&
        typeof x.price === "number" &&
        typeof x.rentalStart === "string" &&
        typeof x.rentalEnd === "string",
    )
    .map((x) => {
      const price = typeof x.price === "number" ? x.price : 0;
      const addOnPrice = resolveAddOnPrice(x.addOnPrice, price);

      return {
        sku: x.sku,
        name: x.name || "",
        price,
        addOnPrice,
        eventDays:
          typeof x.eventDays === "number" && x.eventDays >= 1 ? x.eventDays : 1,
        image: x.image ?? null,
        rentalStart: x.rentalStart,
        rentalEnd: x.rentalEnd,
        eventStart:
          typeof x.eventStart === "string" ? x.eventStart : x.rentalStart,
        eventEnd: typeof x.eventEnd === "string" ? x.eventEnd : x.rentalEnd,
        postalCode: typeof x.postalCode === "string" ? x.postalCode : "",
        accessories: Array.isArray(x.accessories) ? x.accessories : [],
      };
    }) as RentalCartItem[];
}

function parseFittingList(rawJson: string | null): FittingSession[] {
  const raw = safeParse<any[]>(rawJson, []);
  return raw
    .filter(
      (x) =>
        x &&
        typeof x === "object" &&
        typeof x.date === "string" &&
        typeof x.slot === "string" &&
        Array.isArray(x.items),
    )
    .map((x) => ({
      date: x.date,
      slot: x.slot,
      fee: typeof x.fee === "number" ? x.fee : 0,
      isAfterHours: Boolean(x.isAfterHours),
      items: (x.items as any[]).filter(
        (i) => i && typeof i.sku === "string" && typeof i.price === "number",
      ),
    }))
    .filter((s) => s.items.length > 0) as FittingSession[];
}

function reconcileLegacyKeys(scope: string): boolean {
  if (typeof window === "undefined") return false;
  let changed = false;

  const legacyRental = localStorage.getItem(LEGACY_RENTAL_KEY);
  if (legacyRental !== null) {
    if (scope !== GUEST_SCOPE && !localStorage.getItem(rentalKeyFor(scope))) {
      localStorage.setItem(rentalKeyFor(scope), legacyRental);
    }
    localStorage.removeItem(LEGACY_RENTAL_KEY);
    changed = true;
  }

  const legacyFitting = localStorage.getItem(LEGACY_FITTING_KEY);
  if (legacyFitting !== null) {
    if (scope !== GUEST_SCOPE && !localStorage.getItem(fittingKeyFor(scope))) {
      localStorage.setItem(fittingKeyFor(scope), legacyFitting);
    }
    localStorage.removeItem(LEGACY_FITTING_KEY);
    changed = true;
  }

  return changed;
}

export function setActiveCartScope(customerId: string | null) {
  const nextScope = scopeForCustomer(customerId);
  const prevScope = activeScopeOverride;
  activeScopeOverride = nextScope;

  const legacyChanged = reconcileLegacyKeys(nextScope);
  if (
    typeof window !== "undefined" &&
    (prevScope !== nextScope || legacyChanged)
  ) {
    window.dispatchEvent(new Event(EVENT));
  }
}

export function mergeGuestCartIntoCustomer(customerId: string) {
  if (typeof window === "undefined" || !customerId) return;

  const userScope = scopeForCustomer(customerId);
  reconcileLegacyKeys(userScope);

  const guestRental = readRentalCart(GUEST_SCOPE);
  if (guestRental.length > 0) {
    const userRental = readRentalCart(userScope);
    const mergedRental = [...userRental];
    for (const g of guestRental) {
      const exists = mergedRental.some(
        (u) =>
          u.sku === g.sku &&
          u.eventStart === g.eventStart &&
          u.eventEnd === g.eventEnd,
      );
      if (!exists) mergedRental.push(g);
    }
    localStorage.setItem(rentalKeyFor(userScope), JSON.stringify(mergedRental));
    localStorage.removeItem(rentalKeyFor(GUEST_SCOPE));
  }

  const guestFitting = readFittingCart(GUEST_SCOPE);
  if (guestFitting.length > 0) {
    const userFitting = readFittingCart(userScope);
    const mergedFitting = userFitting.map((s) => ({
      ...s,
      items: [...s.items],
    }));

    for (const gs of guestFitting) {
      const existing = mergedFitting.find(
        (us) => us.date === gs.date && us.slot === gs.slot,
      );
      if (existing) {
        for (const item of gs.items) {
          if (existing.items.length >= 3) break;
          if (!existing.items.some((it) => it.sku === item.sku)) {
            existing.items.push(item);
          }
        }
      } else {
        mergedFitting.push({
          ...gs,
          items: gs.items.slice(0, 3),
        });
      }
    }
    localStorage.setItem(
      fittingKeyFor(userScope),
      JSON.stringify(mergedFitting),
    );
    localStorage.removeItem(fittingKeyFor(GUEST_SCOPE));
  }

  activeScopeOverride = userScope;
  window.dispatchEvent(new Event(EVENT));
}

function safeParse<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T) : fallback;
  } catch {
    return fallback;
  }
}

/* ── Rental cart ──────────────────────────────────────────────────── */

export function readRentalCart(explicitScope?: string): RentalCartItem[] {
  if (typeof window === "undefined") return [];
  const scope = resolveScope(explicitScope);
  if (!explicitScope) reconcileLegacyKeys(scope);
  return parseRentalList(localStorage.getItem(rentalKeyFor(scope)));
}

export function writeRentalCart(items: RentalCartItem[]) {
  const scope = resolveScope();
  localStorage.setItem(rentalKeyFor(scope), JSON.stringify(items));
  window.dispatchEvent(new Event(EVENT));
}

export function countRentalCart(): number {
  return readRentalCart().length;
}

/**
 * Line-item total for a rental line.
 *
 *   Day 1              → price
 *   Each extra day     → + addOnPrice
 *
 *   total = price + addOnPrice × (days − 1)
 */
export function rentalLineTotal(item: RentalCartItem): number {
  const days = item.eventDays || 1;
  return (item.price || 0) + (item.addOnPrice || 0) * Math.max(0, days - 1);
}

/** Sum of all line totals. */
export function rentalCartSubtotal(items: RentalCartItem[]): number {
  return items.reduce((s, i) => s + rentalLineTotal(i), 0);
}

/* ── Fitting cart ─────────────────────────────────────────────────── */

export function readFittingCart(explicitScope?: string): FittingSession[] {
  if (typeof window === "undefined") return [];
  const scope = resolveScope(explicitScope);
  if (!explicitScope) reconcileLegacyKeys(scope);
  return parseFittingList(localStorage.getItem(fittingKeyFor(scope)));
}

export function writeFittingCart(sessions: FittingSession[]) {
  const scope = resolveScope();
  localStorage.setItem(fittingKeyFor(scope), JSON.stringify(sessions));
  window.dispatchEvent(new Event(EVENT));
}

export function countFittingCart(): number {
  return readFittingCart().reduce((n, s) => n + s.items.length, 0);
}

/* ── Helpers ──────────────────────────────────────────────────────── */

export function isAfterHoursSlot(dateStr: string, slot: string): boolean {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dow = new Date(y, m - 1, d).getDay();
  const hour = parseInt(slot.split(":")[0], 10);
  if (dow === 6) return hour >= 13;
  return hour >= 17;
}
