import { createClient } from "@/lib/supabase/server";
import { getCurrentCustomer } from "@/app/actions/customerAuth";
import { redirect } from "next/navigation";
import FittingsClient, { type FittingRow } from "./FittingsClient";

export const metadata = {
  title: "Fitting Sessions | KORA",
};

export default async function FittingsPage({
  searchParams,
}: {
  searchParams: Promise<{ booking?: string }>;
}) {
  const { booking } = await searchParams;

  const customer = await getCurrentCustomer();
  if (!customer) redirect("/account/login");

  const supabase = await createClient();
  const { data: fittings } = await supabase
    .from("fittings")
    .select(
      `
      id, date, slot, end_time, status, is_after_hours, after_hours_fee, fee_payment_status,
      fitting_items ( item_sku, is_evicted, items ( name, item_images ( image_url, display_order ) ) )
    `,
    )
    .eq("customer_id", customer.id)
    .order("date", { ascending: false })
    .order("slot", { ascending: false });

  return (
    <FittingsClient
      fittings={(fittings || []) as unknown as FittingRow[]}
      booking={booking}
    />
  );
}
