import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getCurrentCustomer } from "@/app/actions/customerAuth";
import { redirect } from "next/navigation";
import OrderVerifier from "./OrderVerifier";

export const metadata = {
  title: "Order Confirmed | KORA",
};

export default async function CheckoutSuccessPage({
  searchParams,
}: {
  searchParams: Promise<{ order_id?: string }>;
}) {
  const { order_id } = await searchParams;
  const customer = await getCurrentCustomer();
  if (!customer) redirect("/account/login");

  let orderStatus: string | null = null;

  if (order_id) {
    const supabase = await createClient();
    const { data } = await supabase
      .from("orders")
      .select("status")
      .eq("id", order_id)
      .eq("customer_id", customer.id)
      .maybeSingle();
    orderStatus = data?.status || null;
  }

  const isPaid =
    orderStatus === "Ordered" ||
    orderStatus === "In Shipping" ||
    orderStatus === "Active" ||
    orderStatus === "Completed";
  const isCancelled = orderStatus === "Cancelled";
  const isMissing = !order_id || !orderStatus;

  // Kick off the Draft → Ordered transition from a client component so the
  // `revalidatePath` calls inside the action run outside this render pass.
  // Idempotent with the webhook — whichever lands first wins.
  const needsVerification = Boolean(order_id && orderStatus === "Draft");

  const heading = isMissing
    ? "Order Not Found"
    : isCancelled
      ? "Order Cancelled"
      : isPaid
        ? "Thank you for your order!"
        : "Processing your payment…";

  const description = isMissing
    ? "We couldn't find a matching rental order for this link. If you just completed payment, please check My Orders or return to checkout."
    : isCancelled
      ? "This order has been cancelled. If you were charged, our team will assist you via WhatsApp."
      : isPaid
        ? "Your payment was successful. Your order is confirmed and we'll start preparing your rental — you'll hear from us on WhatsApp shortly."
        : "We're confirming your payment with Xendit. This usually takes a few seconds — the page will update automatically.";

  return (
    <div className="w-full bg-store-bg">
      <div className="max-w-[600px] mx-auto px-6 py-24 text-center">
        <h1 className="font-serif text-[32px] sm:text-[40px] text-store-accent font-normal tracking-[0.01em] mb-5">
          {heading}
        </h1>

        <p className="text-[13px] text-store-fg-muted leading-relaxed mb-3">
          {description}
        </p>

        {order_id && !isMissing && (
          <p className="text-[12px] text-store-fg-muted font-mono mb-8">
            Order reference: {order_id}
          </p>
        )}

        {order_id && !isMissing && !isCancelled && (
          <OrderVerifier
            orderId={order_id}
            enabled={needsVerification}
            isPaid={isPaid}
          />
        )}

        <div className="flex flex-wrap justify-center gap-3 mt-10">
          <Link
            href="/account/orders"
            className="px-8 py-3.5 bg-store-accent text-white text-[11px] tracking-[0.22em] uppercase font-medium hover:bg-store-accent-hover transition-colors"
          >
            View My Orders
          </Link>
          <Link
            href={isMissing ? "/checkout" : "/shop"}
            className="px-8 py-3.5 border border-store-fg text-store-fg text-[11px] tracking-[0.22em] uppercase font-medium hover:bg-store-hover/50 transition-colors"
          >
            {isMissing ? "Return to Checkout" : "Continue Browsing"}
          </Link>
        </div>
      </div>
    </div>
  );
}
