"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Loader2, MapPin, Truck, Lock, Check, X } from "lucide-react";
import {
  readRentalCart,
  rentalLineTotal,
  rentalCartSubtotal,
  setActiveCartScope,
  type RentalCartItem,
} from "@/lib/storefront/cart";
import {
  getCheckoutShippingRates,
  createWebsiteOrder,
  createXenditInvoiceForOrder,
} from "@/app/actions/checkout";
import type { CustomerSession } from "@/app/actions/customerAuth";
import { resolveDeliveryLead, type DeliveryLeadTime } from "@/lib/shipping";
import { resolveDepositForPrice, type DepositTierLike } from "@/lib/pricing";
import { getPromoDiscountPercent, normalizePromoCode } from "@/lib/promo";
import { formatRupiah } from "@/lib/utils";

interface Address {
  id: number;
  label: string;
  street_address: string;
  city: string;
  postal_code: string | null;
  latitude: number | null;
  longitude: number | null;
  is_default: boolean;
}

interface Props {
  customer: CustomerSession;
  addresses: Address[];
  deliveryLeadTimes: DeliveryLeadTime[];
  depositTiers: DepositTierLike[];
  failedOrderId?: string;
}

type CourierTier = "same-day" | "next-day" | "regular";

interface RateOption {
  label: string;
  price: number;
  etd: string;
  courierCompany: string;
  courierType: string;
  tier?: CourierTier;
}

const TIER_LABEL: Record<CourierTier, string> = {
  "same-day": "Same Day",
  "next-day": "Next Day",
  regular: "Regular",
};

function todayISO() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(
    new Date(),
  );
}
function addDays(s: string, n: number) {
  const [y, m, d] = s.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + n);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
}
function diffDays(a: string, b: string): number {
  const [ay, am, ad] = a.split("-").map(Number);
  const [by, bm, bd] = b.split("-").map(Number);
  const A = new Date(ay, am - 1, ad).getTime();
  const B = new Date(by, bm - 1, bd).getTime();
  return Math.round((B - A) / 86400000);
}

export default function CheckoutClient({
  customer,
  addresses,
  deliveryLeadTimes,
  depositTiers,
  failedOrderId = "",
}: Props) {
  const router = useRouter();

  const [cart, setCart] = useState<RentalCartItem[]>([]);
  const [dismissedFailedId, setDismissedFailedId] = useState<string | null>(
    null,
  );
  const [addressId, setAddressId] = useState<number | "">(
    addresses[0]?.id ?? "",
  );
  const [eventStartDate, setEventStartDate] = useState<string>("");
  const [eventDays, setEventDays] = useState(1);
  const [rates, setRates] = useState<RateOption[]>([]);
  const [ratesHint, setRatesHint] = useState<string>("");
  const [selectedRate, setSelectedRate] = useState<RateOption | null>(null);
  const [loadingRates, setLoadingRates] = useState(false);
  const [ratesError, setRatesError] = useState("");

  const [storeCreditUsed, setStoreCreditUsed] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [checkoutError, setCheckoutError] = useState("");

  const [promoInput, setPromoInput] = useState("");
  const [appliedPromo, setAppliedPromo] = useState("");
  const [promoError, setPromoError] = useState("");

  useEffect(() => {
    setActiveCartScope(customer.id);
    const c = readRentalCart();
    setCart(c);
    if (c.length === 0) return;

    const starts = c
      .map((i) => i.eventStart)
      .filter((s): s is string => Boolean(s))
      .sort();
    const ends = c
      .map((i) => i.eventEnd)
      .filter((s): s is string => Boolean(s))
      .sort();

    if (starts.length > 0 && ends.length > 0) {
      const lo = starts[0];
      const hi = ends[ends.length - 1];
      setEventStartDate(lo);
      setEventDays(Math.max(1, diffDays(lo, hi) + 1));
    } else {
      const tomorrow = addDays(todayISO(), 1);
      setEventStartDate(tomorrow);
      setEventDays(1);
    }
  }, [customer.id]);

  const selectedAddress = useMemo(
    () => addresses.find((a) => a.id === addressId) || null,
    [addresses, addressId],
  );

  const resolvedLead = useMemo(
    () => resolveDeliveryLead(selectedAddress?.postal_code, deliveryLeadTimes),
    [selectedAddress, deliveryLeadTimes],
  );

  const arrivalDate = useMemo(
    () => (eventStartDate ? addDays(eventStartDate, -1) : ""),
    [eventStartDate],
  );

  const pickupDate = useMemo(() => {
    if (!arrivalDate) return "";
    return addDays(arrivalDate, -(resolvedLead?.totalTransitDays ?? 1));
  }, [arrivalDate, resolvedLead]);

  const returnDate = useMemo(() => {
    if (!eventStartDate || eventDays < 1) return "";
    const eventEnd = addDays(eventStartDate, eventDays - 1);
    return addDays(eventEnd, 2);
  }, [eventStartDate, eventDays]);

  const minEventStart = useMemo(() => {
    const transit = resolvedLead ? resolvedLead.totalTransitDays : 0;
    return addDays(todayISO(), 3 + transit + 1);
  }, [resolvedLead]);

  const isEventDateTooSoon = Boolean(
    eventStartDate && minEventStart && eventStartDate < minEventStart,
  );

  const effectiveCart = useMemo(
    () =>
      cart.map((c) => ({
        ...c,
        eventDays,
        eventStart: eventStartDate || c.eventStart,
        eventEnd: eventStartDate
          ? addDays(eventStartDate, eventDays - 1)
          : c.eventEnd,
      })),
    [cart, eventDays, eventStartDate],
  );

  const subtotal = useMemo(
    () => rentalCartSubtotal(effectiveCart),
    [effectiveCart],
  );

  const totalDeposit = useMemo(
    () =>
      effectiveCart.reduce(
        (s, i) => s + resolveDepositForPrice(i.price, depositTiers),
        0,
      ),
    [effectiveCart, depositTiers],
  );

  const shippingFee = selectedRate?.price || 0;
  const maxCredit = customer.currentCredit;

  const promoPercent = appliedPromo ? getPromoDiscountPercent(appliedPromo) : 0;
  const promoDiscount = Math.round((subtotal * promoPercent) / 100);

  const payableBeforeCredit = Math.max(
    0,
    subtotal + totalDeposit + shippingFee - promoDiscount,
  );
  const maxApplicableCredit = Math.min(maxCredit, payableBeforeCredit);
  const effectiveCreditUsed = Math.min(storeCreditUsed, maxApplicableCredit);

  const grandTotal = Math.max(0, payableBeforeCredit - effectiveCreditUsed);

  const fetchRates = useCallback(async () => {
    if (!selectedAddress?.postal_code || cart.length === 0) {
      setRates([]);
      setRatesHint("");
      setSelectedRate(null);
      return;
    }
    setLoadingRates(true);
    setRatesError("");

    const res = await getCheckoutShippingRates({
      destinationPostalCode: selectedAddress.postal_code,
      destinationLatitude: selectedAddress.latitude,
      destinationLongitude: selectedAddress.longitude,
      itemSkus: cart.map((c) => c.sku),
    });

    setLoadingRates(false);
    if (res.error || !res.options) {
      setRatesError(res.error || "Could not fetch shipping rates.");
      setRates([]);
      setRatesHint("");
      setSelectedRate(null);
      return;
    }
    setRates(res.options as RateOption[]);
    setRatesHint(res.hint || "");
    setSelectedRate((res.options as RateOption[])[0] || null);
  }, [selectedAddress, cart]);

  useEffect(() => {
    fetchRates();
  }, [fetchRates]);

  const handleApplyPromo = () => {
    setPromoError("");
    const normalised = normalizePromoCode(promoInput);
    if (!normalised) {
      setPromoError("Enter a promo code.");
      return;
    }
    const pct = getPromoDiscountPercent(normalised);
    if (pct <= 0) {
      setPromoError("Invalid promo code.");
      return;
    }
    setAppliedPromo(normalised);
    setPromoInput("");
  };

  const handleRemovePromo = () => {
    setAppliedPromo("");
    setPromoInput("");
    setPromoError("");
  };

  const handlePay = async () => {
    if (!selectedAddress || !selectedRate) {
      setCheckoutError("Please select an address and courier.");
      return;
    }
    if (!eventStartDate || !pickupDate || !returnDate) {
      setCheckoutError("Please select your event date.");
      return;
    }
    if (minEventStart && eventStartDate < minEventStart) {
      setCheckoutError(
        `Earliest available event date for this address is ${fmtShortDate(minEventStart)}. Please choose a later event date.`,
      );
      return;
    }

    setSubmitting(true);
    setCheckoutError("");

    const orderRes = await createWebsiteOrder({
      items: effectiveCart.map((c) => ({
        sku: c.sku,
        quantity: 1,
        price: c.price,
        addOnPrice: c.addOnPrice,
        deposit: resolveDepositForPrice(c.price, depositTiers),
        eventDays: c.eventDays,
      })),
      eventStartDate,
      eventDays,
      pickupDate,
      returnDate,
      streetAddress: selectedAddress.street_address,
      city: selectedAddress.city,
      postalCode: selectedAddress.postal_code || "",
      latitude: selectedAddress.latitude,
      longitude: selectedAddress.longitude,
      courierLabel: selectedRate.label,
      shippingFee: selectedRate.price,
      storeCreditApplied: effectiveCreditUsed,
      promoCode: appliedPromo || null,
    });

    if (orderRes.error || !orderRes.orderId) {
      setCheckoutError(orderRes.error || "Could not create order.");
      setSubmitting(false);
      return;
    }

    const invoiceRes = await createXenditInvoiceForOrder(orderRes.orderId);
    if (invoiceRes.error || !invoiceRes.invoiceUrl) {
      setCheckoutError(invoiceRes.error || "Could not create payment session.");
      setSubmitting(false);
      return;
    }

    window.location.href = invoiceRes.invoiceUrl;
  };

  if (cart.length === 0) {
    return (
      <div className="w-full bg-store-bg">
        <div className="max-w-[600px] mx-auto px-6 py-24 text-center">
          <h1 className="font-serif text-[32px] sm:text-[40px] text-store-fg mb-4">
            Your cart is empty
          </h1>
          <p className="text-[13px] text-store-fg-muted mb-10">
            Add pieces to your rental cart to begin checkout.
          </p>
          <Link
            href="/shop"
            className="inline-block px-10 py-3.5 bg-store-accent text-white text-[11px] tracking-[0.22em] uppercase font-medium hover:bg-store-accent-hover transition-colors"
          >
            Browse Collection
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full bg-store-bg">
      <div className="max-w-[1200px] mx-auto px-6 sm:px-12 py-12">
        <h1 className="font-serif text-[32px] sm:text-[42px] text-store-fg text-center font-normal tracking-[0.01em] mb-12">
          Checkout
        </h1>

        {failedOrderId && dismissedFailedId !== failedOrderId && (
          <div className="mb-8 flex items-center justify-between gap-3 border border-amber-200 bg-amber-50 px-5 py-3.5 text-[12.5px] text-amber-900">
            <span>
              Payment for order{" "}
              <strong className="font-mono">{failedOrderId}</strong> wasn&apos;t
              completed. Your cart is still saved — please review and try
              again.
            </span>
            <button
              type="button"
              onClick={() => setDismissedFailedId(failedOrderId)}
              aria-label="Dismiss payment notice"
              className="text-amber-800 hover:text-amber-950 cursor-pointer flex-shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-[1.4fr_1fr] gap-12">
          {/* LEFT — form */}
          <div className="space-y-10">
            <section>
              <div className="flex items-center gap-2 mb-5">
                <MapPin
                  className="w-4 h-4 text-store-accent"
                  strokeWidth={1.6}
                />
                <h2 className="font-serif text-[20px] text-store-fg font-normal">
                  Delivery Address
                </h2>
              </div>

              {addresses.length === 0 ? (
                <div className="border border-dashed border-store-border-strong p-6 text-center">
                  <p className="text-[13px] text-store-fg-muted mb-3">
                    You have no saved addresses yet.
                  </p>
                  <Link
                    href="/account"
                    className="text-[11px] tracking-[0.18em] uppercase underline underline-offset-4 hover:text-store-fg"
                  >
                    Add an address
                  </Link>
                </div>
              ) : (
                <div className="space-y-3">
                  {addresses.map((a) => (
                    <label
                      key={a.id}
                      className={`block border px-5 py-4 cursor-pointer transition-colors ${
                        a.id === addressId
                          ? "border-store-accent bg-store-hover/30"
                          : "border-store-border-strong hover:border-store-fg"
                      }`}
                    >
                      <input
                        type="radio"
                        name="address"
                        className="sr-only"
                        checked={a.id === addressId}
                        onChange={() => setAddressId(a.id)}
                      />
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 mb-1.5">
                            <span className="text-[13.5px] text-store-fg font-medium">
                              {a.label}
                            </span>
                            {a.is_default && (
                              <span className="text-[9px] tracking-wider uppercase bg-store-accent text-white px-1.5 py-0.5">
                                Default
                              </span>
                            )}
                          </div>
                          <p className="text-[12.5px] text-store-fg-muted leading-snug">
                            {a.street_address}, {a.city}
                            {a.postal_code ? `, ${a.postal_code}` : ""}
                          </p>
                        </div>
                      </div>
                    </label>
                  ))}
                  <Link
                    href="/account"
                    className="inline-block mt-2 text-[11px] tracking-[0.18em] uppercase text-store-fg-muted underline underline-offset-4 hover:text-store-fg"
                  >
                    + Add another address
                  </Link>
                </div>
              )}
            </section>

            <section>
              <div className="flex items-center gap-2 mb-5">
                <Lock className="w-4 h-4 text-store-accent" strokeWidth={1.6} />
                <h2 className="font-serif text-[20px] text-store-fg font-normal">
                  Rental Schedule
                </h2>
              </div>

              <div className="grid grid-cols-2 gap-5">
                <div>
                  <label className="block text-[11px] tracking-[0.14em] uppercase text-store-fg-muted mb-2">
                    Event Date
                  </label>
                  <input
                    type="date"
                    min={minEventStart}
                    value={eventStartDate}
                    onChange={(e) => setEventStartDate(e.target.value)}
                    className="w-full text-[13.5px] text-store-fg bg-transparent border border-store-border-strong px-4 py-3 focus:outline-none focus:border-store-accent"
                  />
                </div>
                <div>
                  <label className="block text-[11px] tracking-[0.14em] uppercase text-store-fg-muted mb-2">
                    Event Days
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={15}
                    value={eventDays}
                    onChange={(e) =>
                      setEventDays(
                        Math.min(
                          15,
                          Math.max(1, parseInt(e.target.value, 10) || 1),
                        ),
                      )
                    }
                    className="w-full text-[13.5px] text-store-fg bg-transparent border border-store-border-strong px-4 py-3 focus:outline-none focus:border-store-accent"
                  />
                </div>
              </div>

              {isEventDateTooSoon && (
                <div className="mt-3 p-3 bg-amber-50 border border-amber-200 text-amber-900 rounded-md text-[12px]">
                  Earliest available event date for this address is{" "}
                  <strong>{fmtShortDate(minEventStart)}</strong> (3-day prep +
                  courier transit). Please choose a later date.
                </div>
              )}

              <div className="mt-5 p-4 bg-[#F1EFE1] border border-store-border">
                <div className="grid grid-cols-3 gap-3 text-[12px]">
                  <div>
                    <p className="text-store-fg-muted">Ships</p>
                    <p className="text-store-fg font-medium">
                      {pickupDate ? fmtShortDate(pickupDate) : "—"}
                    </p>
                  </div>
                  <div>
                    <p className="text-store-fg-muted">Arrives</p>
                    <p className="text-store-fg font-medium">
                      {arrivalDate ? fmtShortDate(arrivalDate) : "—"}
                    </p>
                  </div>
                  <div>
                    <p className="text-store-fg-muted">Return Deadline</p>
                    <p className="text-store-fg font-medium">
                      {returnDate ? fmtShortDate(returnDate) : "—"}
                    </p>
                  </div>
                </div>
              </div>
            </section>

            <section>
              <div className="flex items-center gap-2 mb-5">
                <Truck
                  className="w-4 h-4 text-store-accent"
                  strokeWidth={1.6}
                />
                <h2 className="font-serif text-[20px] text-store-fg font-normal">
                  Shipping Method
                </h2>
              </div>

              {!selectedAddress?.postal_code ? (
                <p className="text-[12.5px] text-store-fg-muted">
                  Select an address with a postal code to see shipping rates.
                </p>
              ) : loadingRates ? (
                <div className="flex items-center gap-2 text-[12.5px] text-store-fg-muted">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Fetching courier rates…
                </div>
              ) : ratesError ? (
                <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-md text-[12px]">
                  {ratesError}
                </div>
              ) : rates.length === 0 ? (
                <p className="text-[12.5px] text-store-fg-muted">
                  No courier options available for this route.
                </p>
              ) : (
                <>
                  {ratesHint && (
                    <p className="mb-3 text-[11.5px] text-store-fg-muted leading-relaxed">
                      {ratesHint}
                    </p>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {rates.map((r) => {
                      const active = selectedRate?.label === r.label;
                      return (
                        <label
                          key={r.label}
                          className={`flex items-center gap-2.5 border px-3 py-2.5 cursor-pointer transition-colors ${
                            active
                              ? "border-store-accent bg-store-hover/30"
                              : "border-store-border-strong hover:border-store-fg"
                          }`}
                        >
                          <input
                            type="radio"
                            name="rate"
                            className="sr-only"
                            checked={active}
                            onChange={() => setSelectedRate(r)}
                          />
                          <span
                            className={`w-4 h-4 flex-shrink-0 border flex items-center justify-center transition-colors ${
                              active
                                ? "bg-store-accent border-store-accent"
                                : "border-store-border-strong bg-transparent"
                            }`}
                          >
                            {active && (
                              <Check
                                className="w-3 h-3 text-white"
                                strokeWidth={3}
                              />
                            )}
                          </span>
                          <span className="flex-1 min-w-0">
                            <span className="block text-[12.5px] text-store-fg font-medium leading-snug truncate">
                              {r.label}
                            </span>
                            <span className="flex items-center gap-1.5 mt-0.5">
                              {r.tier && (
                                <span className="inline-block text-[9px] font-semibold uppercase tracking-wider text-store-accent bg-store-accent/10 px-1.5 py-[1px] leading-tight">
                                  {TIER_LABEL[r.tier]}
                                </span>
                              )}
                              {r.etd && (
                                <span className="text-[10.5px] text-store-fg-muted leading-snug truncate">
                                  Est. {r.etd}
                                </span>
                              )}
                            </span>
                          </span>
                          <span className="text-[12px] text-store-fg font-semibold whitespace-nowrap">
                            {formatRupiah(r.price)}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </>
              )}
            </section>

            <section>
              <h2 className="font-serif text-[20px] text-store-fg font-normal mb-4">
                Promo Code
              </h2>

              {appliedPromo ? (
                <div className="flex items-center justify-between gap-3 max-w-[420px] p-3.5 border border-store-accent bg-store-hover/30">
                  <div className="min-w-0">
                    <p className="text-[13px] font-medium text-store-fg font-mono tracking-wider">
                      {appliedPromo}
                    </p>
                    <p className="text-[11.5px] text-store-fg-muted mt-0.5">
                      {promoPercent}% off rental subtotal
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleRemovePromo}
                    className="flex-shrink-0 text-[11px] tracking-[0.14em] uppercase underline underline-offset-4 text-store-fg-muted hover:text-store-fg cursor-pointer"
                  >
                    Remove
                  </button>
                </div>
              ) : (
                <div className="flex gap-2 max-w-[420px]">
                  <input
                    type="text"
                    value={promoInput}
                    onChange={(e) => {
                      setPromoInput(e.target.value);
                      setPromoError("");
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleApplyPromo();
                      }
                    }}
                    placeholder="Enter code"
                    className="flex-1 min-w-0 text-[13px] text-store-fg bg-transparent border border-store-border-strong px-4 py-3 focus:outline-none focus:border-store-accent font-mono uppercase tracking-wider placeholder:normal-case placeholder:tracking-normal placeholder:font-sans"
                  />
                  <button
                    type="button"
                    onClick={handleApplyPromo}
                    className="flex-shrink-0 px-5 py-3 bg-store-accent text-white text-[11px] tracking-[0.18em] uppercase font-medium hover:bg-store-accent-hover transition-colors cursor-pointer"
                  >
                    Apply
                  </button>
                </div>
              )}

              {promoError && (
                <p className="mt-2 text-[11.5px] text-red-600">{promoError}</p>
              )}
            </section>

            {maxCredit > 0 && (
              <section>
                <h2 className="font-serif text-[20px] text-store-fg font-normal mb-4">
                  Store Credit
                </h2>
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-[12.5px] text-store-fg-muted">
                    Available: {formatRupiah(maxCredit)}
                    {maxApplicableCredit < maxCredit &&
                      ` · Max for this order: ${formatRupiah(maxApplicableCredit)}`}
                  </span>
                </div>
                <input
                  type="number"
                  min={0}
                  max={maxApplicableCredit}
                  value={effectiveCreditUsed}
                  onChange={(e) => {
                    const v = Math.max(
                      0,
                      Math.min(
                        maxApplicableCredit,
                        parseInt(e.target.value, 10) || 0,
                      ),
                    );
                    setStoreCreditUsed(v);
                  }}
                  className="w-full max-w-[240px] mt-2 text-[13.5px] text-store-fg bg-transparent border border-store-border-strong px-4 py-3 focus:outline-none focus:border-store-accent font-mono"
                />
              </section>
            )}
          </div>

          {/* RIGHT — summary */}
          <div className="lg:sticky lg:top-24 h-fit">
            <div className="border border-store-border p-6">
              <h2 className="font-serif text-[22px] text-store-fg mb-5 font-normal">
                Order Summary
              </h2>

              <div className="space-y-4 pb-5 border-b border-store-border">
                {effectiveCart.map((c, i) => {
                  const lineTotal = rentalLineTotal(c);
                  const days = c.eventDays || 1;
                  return (
                    <div key={i} className="flex gap-3">
                      <div className="w-14 aspect-[3/4] flex-shrink-0 bg-[#E2E0D6] overflow-hidden">
                        {c.image && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={c.image}
                            alt={c.name}
                            className="w-full h-full object-cover"
                          />
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-[12.5px] text-store-fg leading-snug">
                          {c.sku}-{c.name}
                        </p>
                        {/*
                         * Two-line price breakdown:
                         *   • "Day 1" is always shown — anchors the base rental fee.
                         *   • "Each additional day" appears only when days > 1.
                         *     A 0 add-on reads as "Free" so the customer isn't
                         *     confused by a literal "Rp 0" multiplier.
                         */}
                        <div className="text-[11.5px] text-store-fg-muted mt-0.5 space-y-0.5">
                          <p>
                            Day 1:{" "}
                            <span className="text-store-fg">
                              {formatRupiah(c.price)}
                            </span>
                          </p>
                          {days > 1 && (
                            <p>
                              Each additional day:{" "}
                              <span className="text-store-fg">
                                {c.addOnPrice > 0
                                  ? formatRupiah(c.addOnPrice)
                                  : "Free"}
                              </span>
                              {" × "}
                              {days - 1}
                            </p>
                          )}
                        </div>
                        <p className="text-[12px] text-store-fg font-medium mt-1">
                          {formatRupiah(lineTotal)}
                        </p>
                        {c.eventStart && c.eventEnd && (
                          <p className="text-[11px] text-store-fg-subtle mt-0.5">
                            {fmtShortDate(c.eventStart)}
                            {c.eventStart !== c.eventEnd
                              ? ` – ${fmtShortDate(c.eventEnd)}`
                              : ""}
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="py-5 space-y-2.5 text-[13px]">
                <Row label="Subtotal" value={formatRupiah(subtotal)} />
                {promoDiscount > 0 && (
                  <Row
                    label={`Promo (${appliedPromo})`}
                    value={`− ${formatRupiah(promoDiscount)}`}
                    tone="accent"
                  />
                )}
                <Row
                  label="Refundable Deposit"
                  value={formatRupiah(totalDeposit)}
                />
                <Row
                  label="Shipping"
                  value={selectedRate ? formatRupiah(selectedRate.price) : "—"}
                />
                {effectiveCreditUsed > 0 && (
                  <Row
                    label="Store Credit"
                    value={`− ${formatRupiah(effectiveCreditUsed)}`}
                  />
                )}
              </div>

              <div className="pt-5 border-t border-store-border flex items-baseline justify-between mb-6">
                <span className="font-serif text-[18px] text-store-fg">
                  Total
                </span>
                <span className="text-[20px] text-store-fg font-semibold">
                  {formatRupiah(grandTotal)}
                </span>
              </div>

              {checkoutError && (
                <div className="mb-4 p-3 bg-red-50 border border-red-200 text-red-700 rounded-md text-[12px]">
                  {checkoutError}
                </div>
              )}

              <button
                type="button"
                onClick={handlePay}
                disabled={
                  submitting ||
                  effectiveCart.length === 0 ||
                  !selectedAddress ||
                  !selectedRate ||
                  isEventDateTooSoon
                }
                className="w-full py-4 bg-store-accent text-white text-[11px] tracking-[0.22em] uppercase font-medium hover:bg-store-accent-hover transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                {submitting ? "Preparing payment…" : "Pay with Xendit"}
              </button>

              <p className="text-[11px] text-store-fg-muted text-center mt-4 leading-relaxed">
                You&apos;ll be redirected to Xendit to complete your payment
                securely. Your order will be confirmed once payment is received.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function Row({
  label,
  value,
  tone = "default",
}: {
  label: string;
  value: string;
  tone?: "default" | "accent";
}) {
  return (
    <div className="flex justify-between gap-4">
      <span className="text-store-fg-muted">{label}</span>
      <span
        className={
          tone === "accent"
            ? "text-store-accent font-semibold"
            : "text-store-fg font-medium"
        }
      >
        {value}
      </span>
    </div>
  );
}

function fmtShortDate(s: string) {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}
