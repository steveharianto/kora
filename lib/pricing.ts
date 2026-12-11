/**
 * Shared rental pricing helpers.
 *
 * Tiered default for the per-dress additional-day rate, keyed on Day 1
 * base rental price:
 *
 *   base <  500.000   →  50.000
 *   base < 1.000.000  →  70.000
 *   base < 2.000.000  → 100.000
 *   base >= 2.000.000 → 200.000
 */

export function defaultAddOnForBase(
  base: number | string | null | undefined,
): number | "" {
  const n = Number(base);
  if (!n || !isFinite(n) || n <= 0) return "";
  if (n < 500_000) return 50_000;
  if (n < 1_000_000) return 70_000;
  if (n < 2_000_000) return 100_000;
  return 200_000;
}

/**
 * Resolves the effective per-extra-day rate for an item.
 *
 * - An explicit non-negative numeric `addOnPrice` (including `0` for free
 *   extra days) is returned as-is.
 * - Otherwise (`null`, `undefined`, `""`, NaN, or negative), falls back to
 *   the tiered default for `basePrice` (or `0` when `basePrice <= 0`).
 */
export interface DepositTierLike {
  price_up_to: number;
  deposit_value: number;
}

export const FALLBACK_DEPOSIT_TIERS: DepositTierLike[] = [
  { price_up_to: 1_000_000, deposit_value: 150_000 },
  { price_up_to: 1_500_000, deposit_value: 250_000 },
  { price_up_to: 2_000_000, deposit_value: 350_000 },
  { price_up_to: 99_999_999, deposit_value: 500_000 },
];

export function resolveDepositForPrice(
  basePrice: number | string | null | undefined,
  tiers?: DepositTierLike[] | null,
): number {
  const price = Math.max(0, Number(basePrice) || 0);
  const active =
    tiers && tiers.length > 0
      ? [...tiers].sort((a, b) => a.price_up_to - b.price_up_to)
      : FALLBACK_DEPOSIT_TIERS;
  const match = active.find((t) => price <= t.price_up_to) || active[active.length - 1];
  return Number(match.deposit_value) || 0;
}

export function formatDepositTierRows(
  tiers: DepositTierLike[],
  formatRupiahFn: (n: number) => string,
): [string, string][] {
  const sorted = [...tiers].sort((a, b) => a.price_up_to - b.price_up_to);
  return sorted.map((t, i) => {
    if (i === 0) {
      return [
        `Up to ${formatRupiahFn(t.price_up_to)}`,
        formatRupiahFn(t.deposit_value),
      ];
    }
    const prev = sorted[i - 1].price_up_to;
    if (i === sorted.length - 1) {
      return [
        `Over ${formatRupiahFn(prev)}`,
        formatRupiahFn(t.deposit_value),
      ];
    }
    return [
      `${formatRupiahFn(prev + 1)} – ${formatRupiahFn(t.price_up_to)}`,
      formatRupiahFn(t.deposit_value),
    ];
  });
}

export function resolveAddOnPrice(
  addOnPrice: number | string | null | undefined,
  basePrice: number | string | null | undefined,
): number {
  if (addOnPrice !== null && addOnPrice !== undefined && addOnPrice !== "") {
    const parsed = Number(addOnPrice);
    if (isFinite(parsed) && parsed >= 0) return parsed;
  }
  const fallback = defaultAddOnForBase(basePrice);
  return typeof fallback === "number" ? fallback : 0;
}
