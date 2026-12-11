import ShopClient from "./ShopClient";
import { createClient } from "@/lib/supabase/server";
import {
  getCachedShopRawItems,
  isAccessoryClassification,
} from "@/lib/cache/storefront";
import {
  deriveSizeBucket,
  SIZE_BUCKET_ORDER,
  type SizeBucket,
} from "@/lib/sizeBucket";
import { STYLE_TAGS } from "@/lib/styleTags";

export const metadata = {
  title: "Shop | KORA",
  description: "Every piece, ready to rent.",
};

/* ── Storefront category taxonomy ────────────────────────────────── */

const TRADITIONAL_TYPES = ["kebaya", "kaftan"];

type StoreCategory = "dresses" | "traditional" | "accessories";

function deriveStoreCategory(
  typeName: string | null | undefined,
  categoryName: string | null | undefined,
  tags: string[],
): StoreCategory {
  if (isAccessoryClassification(categoryName, typeName)) return "accessories";
  const t = String(typeName || "")
    .trim()
    .toLowerCase();
  const lowerTags = (tags || []).map((x) => String(x).toLowerCase());

  if (TRADITIONAL_TYPES.includes(t)) return "traditional";
  if (lowerTags.includes("kebaya") || lowerTags.includes("kaftan")) {
    return "traditional";
  }
  return "dresses";
}

/* ── Date helpers ────────────────────────────────────────────────── */

function toISODate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function addDaysISO(iso: string, days: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + days);
  return toISODate(dt);
}

/* ── Page ────────────────────────────────────────────────────────── */

export default async function ShopPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    category?: string;
    filter?: string;
    sort?: string;
    brand?: string;
    size?: string;
    style?: string;
    intent?: string;
    start?: string;
    end?: string;
    fitStart?: string;
    fitEnd?: string;
    fitSlot?: string;
    booking_failed?: string;
  }>;
}) {
  const params = await searchParams;

  // Items come from the tag-invalidated cache. Admin writes call
  // revalidateTag('items'), so the list refreshes on the next request
  // after an edit; otherwise it's served from cache for up to 60s.
  const rawItems = await getCachedShopRawItems();

  const skus = rawItems.map((i: any) => i.sku);

  /* ── Availability computation (fresh, per-request) ─────────────────
     "Available This Week" depends on today's date, so this stays
     uncached. It's a single indexed query. */
  const supabase = await createClient();

  const todayISO = toISODate(new Date());
  const weekAheadISO = addDaysISO(todayISO, 7);

  const bufferMap: Record<string, number> = {};
  for (const i of rawItems) {
    bufferMap[i.sku] =
      i.buffer_override ?? (i.types as any)?.default_buffer_days ?? 2;
  }

  const { data: conflicting } =
    skus.length > 0
      ? await supabase
          .from("order_products")
          .select(
            `
            item_sku,
            orders!inner ( id, pickup_date, return_date, status )
          `,
          )
          .in("item_sku", skus)
          .not("orders.status", "in", '("Cancelled", "Draft")')
          .gte("orders.return_date", addDaysISO(todayISO, -30))
      : { data: [] };

  const busyThisWeek = new Set<string>();
  const blockedIntervalsMap: Record<
    string,
    Array<{ start: string; end: string }>
  > = {};
  for (const b of conflicting || []) {
    const order = b.orders as {
      pickup_date?: string | null;
      return_date?: string | null;
    } | null;
    if (!order?.pickup_date || !order?.return_date) continue;

    const buffer = bufferMap[b.item_sku] ?? 2;
    const windowStart = order.pickup_date;
    const windowEnd = addDaysISO(order.return_date, buffer);

    if (!blockedIntervalsMap[b.item_sku]) {
      blockedIntervalsMap[b.item_sku] = [];
    }
    blockedIntervalsMap[b.item_sku].push({
      start: windowStart,
      end: windowEnd,
    });

    if (windowStart <= weekAheadISO && windowEnd >= todayISO) {
      busyThisWeek.add(b.item_sku);
    }
  }

  /* ── Normalise the shape the client expects ──────────────────────── */

  const normalised = rawItems.map((i: any) => {
    const images = (i.item_images || [])
      .sort((a: any, b: any) => a.display_order - b.display_order)
      .map((im: any) => im.image_url);

    const tags: string[] = i.tags || [];
    const catRel = i.categories as { name?: string | null } | null;
    const category = deriveStoreCategory(i.types?.name, catRel?.name, tags);

    const sizeBucket = deriveSizeBucket({
      size: i.size,
      measurements: i.measurements,
    });

    return {
      sku: i.sku,
      name: i.name,
      brand: i.brands?.name || "",
      type: i.types?.name || "",
      size: i.size || "",
      sizeBucket,
      color: i.color || "",
      rentalPrice: Number(i.rental_price) || 0,
      status: i.status,
      tags,
      coverImage: images[0] || null,
      images,
      dateAdded: i.date_added,
      category,
      availableThisWeek: !busyThisWeek.has(i.sku),
      blockedIntervals: blockedIntervalsMap[i.sku] || [],
    };
  });

  const availableItems = normalised.filter((i) => i.status === "Available");

  /* ── Facets ──────────────────────────────────────────────────────── */

  const brandSet = new Set<string>();
  const sizeBucketSet = new Set<SizeBucket>();
  const styleSet = new Set<string>();

  for (const i of availableItems) {
    if (i.brand) brandSet.add(i.brand);
    if (i.sizeBucket) sizeBucketSet.add(i.sizeBucket);

    for (const t of i.tags || []) {
      const lower = String(t).toLowerCase();
      const canonical = STYLE_TAGS.find((s) => s.toLowerCase() === lower);
      if (canonical) styleSet.add(canonical);
    }
  }

  const sizeBuckets = SIZE_BUCKET_ORDER.filter((b) => sizeBucketSet.has(b));
  const brands = Array.from(brandSet).sort();
  const styles = STYLE_TAGS.filter((s) => styleSet.has(s));

  return (
    <ShopClient
      items={availableItems}
      facets={{ brands, sizeBuckets, styles }}
      initial={{
        q: params.q || "",
        category: params.category || "",
        filter: params.filter || "",
        sort: params.sort || "date-desc",
        brand: params.brand || "",
        size: params.size || "",
        style: params.style || "",
        intent: params.intent || "",
        start: params.start || "",
        end: params.end || "",
        fitStart: params.fitStart || "",
        fitEnd: params.fitEnd || "",
        fitSlot: params.fitSlot || "",
        bookingFailed: params.booking_failed || "",
      }}
    />
  );
}
