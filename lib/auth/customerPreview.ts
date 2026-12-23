// Cosmetic customer preview stored in a non-httpOnly cookie so the
// storefront layout can render the header without a DB round-trip.
//
// NEVER trust this cookie for authorization decisions — the httpOnly
// `kora_customer_session` cookie remains the source of truth for
// server-side checks.

export const CUSTOMER_PREVIEW_COOKIE = "kora_customer_preview";

export interface CustomerPreview {
  id?: string;
  firstName: string;
  lastName: string | null;
}

export function parseCustomerPreview(
  raw: string | undefined,
): CustomerPreview | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.firstName === "string" && parsed.firstName) {
      return {
        id:
          typeof parsed.id === "string" && parsed.id ? parsed.id : undefined,
        firstName: parsed.firstName,
        lastName:
          typeof parsed.lastName === "string" && parsed.lastName
            ? parsed.lastName
            : null,
      };
    }
  } catch {
    /* fall through */
  }
  return null;
}

export function serializeCustomerPreview(p: CustomerPreview): string {
  return JSON.stringify({
    ...(p.id ? { id: p.id } : {}),
    firstName: p.firstName,
    lastName: p.lastName || null,
  });
}

export function readCustomerIdFromDocumentCookie(): string | null {
  if (typeof document === "undefined") return null;
  const prefix = `${CUSTOMER_PREVIEW_COOKIE}=`;
  const parts = document.cookie.split(";");
  for (const part of parts) {
    const trimmed = part.trim();
    if (!trimmed.startsWith(prefix)) continue;
    const rawVal = trimmed.slice(prefix.length);
    let decoded = rawVal;
    try {
      decoded = decodeURIComponent(rawVal);
    } catch {
      /* leave raw */
    }
    return parseCustomerPreview(decoded)?.id ?? null;
  }
  return null;
}
