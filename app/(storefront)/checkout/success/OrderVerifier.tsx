"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { verifyAndPostWebsiteOrder } from "@/app/actions/checkout";
import { writeRentalCart } from "@/lib/storefront/cart";

/**
 * Runs the Xendit invoice verification once on mount, after the success page
 * has already rendered. Clears the local rental cart only once payment is
 * confirmed, and renders an explicit fallback notice if Xendit hasn't confirmed
 * payment so users aren't stuck on an indefinite spinner.
 */
export default function OrderVerifier({
  orderId,
  enabled = true,
  isPaid = false,
}: {
  orderId: string;
  /** Skip the call if the page already sees a posted order. */
  enabled?: boolean;
  /** When true, clear the local rental cart on mount. */
  isPaid?: boolean;
}) {
  const router = useRouter();
  const firedRef = useRef(false);
  const clearedRef = useRef(false);
  const [status, setStatus] = useState<"idle" | "checking" | "unconfirmed" | "expired">(
    enabled ? "checking" : "idle",
  );

  useEffect(() => {
    if (!isPaid || clearedRef.current) return;
    clearedRef.current = true;
    writeRentalCart([]);
  }, [isPaid]);

  useEffect(() => {
    if (!enabled || firedRef.current) return;
    firedRef.current = true;

    let cancelled = false;
    (async () => {
      try {
        const res = await verifyAndPostWebsiteOrder(orderId);
        if (cancelled) return;
        if (res?.paid) {
          clearedRef.current = true;
          writeRentalCart([]);
          router.refresh();
          return;
        }
        if ((res as { expired?: boolean } | undefined)?.expired) {
          setStatus("expired");
        } else {
          setStatus("unconfirmed");
        }
      } catch {
        if (!cancelled) setStatus("unconfirmed");
      }
      if (!cancelled) {
        router.refresh();
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [orderId, enabled, router]);

  if (status === "checking") {
    return (
      <div className="my-6 inline-flex items-center gap-2.5 px-4 py-2 border border-store-border bg-[#F1EFE1] text-[12px] text-store-fg-muted">
        <span className="w-3.5 h-3.5 border-2 border-store-accent border-t-transparent rounded-full animate-spin" />
        <span>Verifying with Xendit…</span>
      </div>
    );
  }

  if (status === "expired" || status === "unconfirmed") {
    return (
      <div className="my-6 p-4 border border-amber-200 bg-amber-50 text-amber-900 text-[12.5px] leading-relaxed">
        {status === "expired"
          ? "This payment link has expired. Your rental cart is still saved — return to checkout to generate a fresh payment."
          : "We couldn't confirm payment with Xendit yet. If you completed payment, check My Orders shortly; otherwise your cart is still saved at checkout."}
        <div className="mt-3">
          <Link
            href="/checkout"
            className="text-[11px] tracking-[0.16em] uppercase underline underline-offset-4 font-medium hover:text-amber-950"
          >
            Return to Checkout
          </Link>
        </div>
      </div>
    );
  }

  return null;
}
