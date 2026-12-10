import { resolveIndonesianCity } from "./indonesiaPostal";

export interface DeliveryLeadTime {
  prefix: string;
  region: string;
  days: number;
  buffer_days?: number;
}

export interface ResolvedDeliveryLead {
  region: string;
  isRecognizedPostal: boolean;
  days: number;
  bufferDays: number;
  totalTransitDays: number;
}

/**
 * Default safety buffer for courier delays when `buffer_days` is not set:
 * 0 days for same-day / 1-day regions (e.g. Jabodetabek), 1 day for 2+ day
 * inter-city / outer-island shipping.
 */
export function defaultBufferForDays(days: number): number {
  const n = Number(days) || 0;
  return n >= 2 ? 1 : 0;
}

function buildResolved(
  region: string,
  isRecognizedPostal: boolean,
  rawDays: number,
  rawBuffer?: number,
): ResolvedDeliveryLead {
  const days = Math.max(0, Number(rawDays) || 0);
  const bufferDays =
    rawBuffer !== undefined &&
    rawBuffer !== null &&
    Number.isFinite(Number(rawBuffer)) &&
    Number(rawBuffer) >= 0
      ? Number(rawBuffer)
      : defaultBufferForDays(days);
  return {
    region,
    isRecognizedPostal,
    days,
    bufferDays,
    totalTransitDays: days + bufferDays,
  };
}

/**
 * Resolves courier lead time + safety buffer for an Indonesian postal code
 * against the configured `delivery_lead_times` rules from `app_settings`.
 */
export function resolveDeliveryLead(
  postalCode: string | null | undefined,
  leadTimes: DeliveryLeadTime[],
): ResolvedDeliveryLead | null {
  const clean = (postalCode || "").replace(/\D/g, "");
  if (clean.length < 5) return null;
  const p2 = clean.slice(0, 2);
  const cityLabel = resolveIndonesianCity(clean);
  const isRecognizedPostal = cityLabel !== null;

  for (const lt of leadTimes) {
    if (lt.prefix.includes("-")) {
      const [s, e] = lt.prefix.replace("xxx", "").split("-");
      if (p2 >= s && p2 <= e) {
        return buildResolved(
          cityLabel || lt.region,
          isRecognizedPostal,
          lt.days,
          lt.buffer_days,
        );
      }
    } else if (lt.prefix.startsWith(p2)) {
      return buildResolved(
        cityLabel || lt.region,
        isRecognizedPostal,
        lt.days,
        lt.buffer_days,
      );
    }
  }

  const other = leadTimes.find((l) => l.prefix === "other");
  if (other) {
    return buildResolved(
      cityLabel || other.region,
      isRecognizedPostal,
      other.days,
      other.buffer_days,
    );
  }
  return buildResolved(cityLabel || "Indonesia", isRecognizedPostal, 2, 1);
}
