"use client";

import { useState } from "react";
import Link from "next/link";
import {
  saveAppSetting,
  saveDepositTiers,
  createAdminUser,
  updateAdminRole,
  deleteAdminUser,
  changeOwnPassword,
} from "@/app/actions/settings";
import { formatRupiah } from "@/lib/utils";
import { createClient as createBrowserSupabase } from "@/lib/supabase/client";
import { ArrowLeft, ArrowRight, ImagePlus, Lock, X } from "lucide-react";
import RupiahInput from "@/components/RupiahInput";
import AddressMapPicker from "@/components/AddressMapPicker";
import { defaultBufferForDays } from "@/lib/shipping";
import {
  DAY_ORDER,
  DAY_LABEL,
  normaliseOperatingHours,
  type DayKey,
  type OperatingHours,
} from "@/lib/settings/businessInfo";

export interface FeaturedCatalogItem {
  sku: string;
  name: string;
  brand: string;
  rentalPrice: number;
  status: string;
  websiteStatus: string;
  coverImage: string | null;
}

interface FeaturedSlotDraft {
  sku: string;
  custom_image: string;
}

function normaliseFeaturedSlots(raw: any): FeaturedSlotDraft[] {
  const arr = Array.isArray(raw) ? raw : [];
  return [0, 1, 2].map((i) => ({
    sku: typeof arr[i]?.sku === "string" ? arr[i].sku : "",
    custom_image:
      typeof arr[i]?.custom_image === "string" ? arr[i].custom_image : "",
  }));
}

interface SettingsClientProps {
  activeTab: string;
  settingsMap: Record<string, any>;
  depositTiers: any[];
  admins: any[];
  currentAdmin: any;
  catalogItems?: FeaturedCatalogItem[];
}

const TABS = [
  { key: "automation", label: "Automation" },
  { key: "rental-rules", label: "Rental rules" },
  { key: "orders", label: "Orders" },
  { key: "fittings", label: "Fittings" },
  { key: "notifications", label: "Notifications" },
  { key: "shipping", label: "Shipping" },
  { key: "website-content", label: "Website content" },
  { key: "users-roles", label: "Users & roles" },
  { key: "change-password", label: "Change password" },
  { key: "business-info", label: "Business info" },
];

interface DispatchAddress {
  name?: string;
  phone?: string;
  street_address?: string;
  city?: string;
  postal_code?: string;
  latitude?: number | null;
  longitude?: number | null;
}

function ShowroomOriginCard({
  title,
  description,
  addressKey,
  shipping,
  setShipping,
  disabled,
}: {
  title: string;
  description: string;
  addressKey: "primary" | "secondary";
  shipping: any;
  setShipping: (s: any) => void;
  disabled: boolean;
}) {
  const origin: DispatchAddress =
    shipping.dispatch_addresses?.[addressKey] || {};

  const updateOrigin = (patch: Partial<DispatchAddress>) => {
    setShipping({
      ...shipping,
      dispatch_addresses: {
        ...shipping.dispatch_addresses,
        [addressKey]: { ...origin, ...patch },
      },
    });
  };

  const handlePhoneChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    let v = e.target.value.replace(/\D/g, "");
    if (v.startsWith("0")) v = "62" + v.slice(1);
    updateOrigin({ phone: v });
  };

  return (
    <div className="bg-card border border-line rounded-[10px] p-5 space-y-4">
      <div>
        <h3 className="font-serif text-[18px] font-normal mb-1">{title}</h3>
        <p className="text-muted text-[12.5px]">{description}</p>
      </div>

      <div className="grid grid-cols-2 gap-3.5">
        <div>
          <label className="block text-[10.5px] tracking-[0.14em] uppercase text-muted mb-1">
            Contact Name
          </label>
          <input
            disabled={disabled}
            value={origin.name || ""}
            onChange={(e) => updateOrigin({ name: e.target.value })}
            className="w-full text-[13px] border border-line rounded-lg px-3 py-2 bg-[#FDFCFA] focus:ring-2 focus:ring-[#CAD3C5] focus:outline-none disabled:bg-[#F6F4EF] disabled:cursor-not-allowed"
          />
        </div>
        <div>
          <label className="block text-[10.5px] tracking-[0.14em] uppercase text-muted mb-1">
            Phone Number
          </label>
          <input
            type="tel"
            inputMode="numeric"
            disabled={disabled}
            value={origin.phone || ""}
            onChange={handlePhoneChange}
            placeholder="628123456789"
            className="w-full text-[13px] font-mono border border-line rounded-lg px-3 py-2 bg-[#FDFCFA] focus:ring-2 focus:ring-[#CAD3C5] focus:outline-none disabled:bg-[#F6F4EF] disabled:cursor-not-allowed"
          />
          <p className="text-[10.5px] text-muted mt-1">
            Country code prefix — e.g. 62 for Indonesia, no leading zero.
          </p>
        </div>
      </div>

      <div>
        <label className="block text-[10.5px] tracking-[0.14em] uppercase text-muted mb-2">
          Address
        </label>
        <div className={disabled ? "pointer-events-none opacity-70" : ""}>
          <AddressMapPicker
            initialData={{
              street_address: origin.street_address || "",
              city: origin.city || "",
              postal_code: origin.postal_code || "",
              latitude: origin.latitude ?? null,
              longitude: origin.longitude ?? null,
            }}
            onChange={(loc) =>
              updateOrigin({
                street_address: loc.street_address,
                city: loc.city,
                postal_code: loc.postal_code,
                latitude: loc.latitude,
                longitude: loc.longitude,
              })
            }
          />
        </div>
      </div>
    </div>
  );
}

export default function SettingsClient({
  activeTab,
  settingsMap,
  depositTiers: initialDepositTiers,
  admins: initialAdmins,
  currentAdmin,
  catalogItems = [],
}: SettingsClientProps) {
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const isSuperAdmin =
    currentAdmin?.role?.toLowerCase().replace(/[\s_-]+/g, "") === "superadmin";

  const [automation, setAutomation] = useState(
    settingsMap.automation || {
      dress_buffers: [
        { type: "Dress", days: 2 },
        { type: "Kebaya", days: 3 },
        { type: "Kaftan", days: 2 },
        { type: "Set / Outer", days: 2 },
        { type: "Top", days: 1 },
      ],
      accessory_buffers: [
        { type: "Veil", days: 1 },
        { type: "Belt / sash", days: 1 },
        { type: "Jewelry", days: 0 },
        { type: "Bag / clutch", days: 1 },
      ],
    },
  );

  const [rentalRules, setRentalRules] = useState(
    settingsMap.rental_rules || {
      period: {
        rental_days: 3,
        return_deadline: "Day 4 - return only",
        late_fee_day_1: 100000,
        escalation: "Flat daily rate (linear)",
        qc_refund_window: "2 x 24 hours after receipt",
        max_return_reminders: 2,
      },
      late_fee_schedule: [
        { label: "Below Rp 500.000", fee: 100000 },
        { label: "Rp 500.000 - 1.000.000", fee: 140000 },
        { label: "Rp 1.000.001 - 2.000.000", fee: 200000 },
        { label: "Above Rp 2.000.000", fee: 400000 },
      ],
    },
  );
  const [depositTiers, setDepositTiers] = useState(initialDepositTiers);

  const [ordersSettings, setOrdersSettings] = useState(
    settingsMap.orders || {
      draft_stale_days: 30,
      auto_create_return_on_active: true,
    },
  );

  const [fittings, setFittings] = useState(
    settingsMap.fittings || {
      operating_hours: {
        weekday: { regular: "10:00 - 17:00", after_hours: "17:00 - 18:00" },
        saturday: { regular: "10:00 - 13:00", after_hours: "13:00 - 15:00" },
        sunday: { closed: true, note: "Sunday: closed, no bookings possible." },
      },
      session_rules: {
        max_dresses_per_session: 3,
        after_hours_fee: 100000,
        slot_length_hours: 1,
      },
    },
  );

  const [notifications, setNotifications] = useState(
    settingsMap.notifications || {},
  );

  const [shipping, setShipping] = useState(() => {
    const raw = settingsMap.shipping || {};
    const rawPrimary = raw.dispatch_addresses?.primary;
    const rawSecondary = raw.dispatch_addresses?.secondary;

    return {
      ...raw,
      dispatch_addresses: {
        primary:
          typeof rawPrimary === "object" && rawPrimary !== null
            ? rawPrimary
            : {
                name: "KORA Showroom Jakarta",
                phone: "6281234567890",
                street_address:
                  typeof rawPrimary === "string"
                    ? rawPrimary
                    : "Jl. Gunawarman No. 30, Kebayoran Baru",
                city: "Jakarta Selatan",
                postal_code: "12180",
                latitude: -6.23827,
                longitude: 106.81056,
              },
        secondary:
          typeof rawSecondary === "object" && rawSecondary !== null
            ? rawSecondary
            : {
                name: "KORA Studio Semarang",
                phone: "6281234567891",
                street_address:
                  typeof rawSecondary === "string"
                    ? rawSecondary
                    : "Puri Anjasmoro L2 No. 9B",
                city: "Semarang",
                postal_code: "50144",
                latitude: -6.974,
                longitude: 110.393,
              },
      },
      return_address: raw.return_address || {
        drop_off_point:
          "St. Moritz Ambassador Suites Tower, Unit 3808, Jl. Kembangan Kerep No. 1",
      },
      delivery_lead_times: raw.delivery_lead_times || [],
      courier_policy: raw.courier_policy || {
        provider: "Biteship - multi-courier (Paxel, Gosend, JNE, Tiki...)",
        dispatch_mode: "Manual - admin books after address confirmation",
        return_couriers_offered:
          "Paxel - Regular, Gosend - Instant, JNE - REG, Tiki - ONS",
      },
      refund_payout_methods:
        raw.refund_payout_methods || "Bank transfer, Dana, OVO, GoPay, Cash",
      booking_window_days: Number(raw.booking_window_days ?? 3),
      default_item_weight_g: Number(raw.default_item_weight_g ?? 800),
      item_weight_overrides: raw.item_weight_overrides || {},
    };
  });

  const overridesText = useState(() => {
    const obj = shipping.item_weight_overrides || {};
    return Object.entries(obj)
      .map(([k, v]) => `${k}=${v}`)
      .join("\n");
  });
  const [overridesDraft, setOverridesDraft] = overridesText;

  const [websiteContent, setWebsiteContent] = useState<{
    shipping_return_policy: string;
    featured_dresses: FeaturedSlotDraft[];
  }>(() => ({
    shipping_return_policy:
      settingsMap.website_content?.shipping_return_policy || "",
    featured_dresses: normaliseFeaturedSlots(
      settingsMap.website_content?.featured_dresses,
    ),
  }));
  const [slotSearches, setSlotSearches] = useState<string[]>(["", "", ""]);
  const [uploadingSlot, setUploadingSlot] = useState<number | null>(null);

  const catalogBySku = new Map(
    catalogItems.map((item) => [item.sku.toUpperCase(), item]),
  );

  const updateFeaturedSlot = (
    idx: number,
    patch: Partial<FeaturedSlotDraft>,
  ) => {
    setWebsiteContent((prev) => ({
      ...prev,
      featured_dresses: prev.featured_dresses.map((slot, i) =>
        i === idx ? { ...slot, ...patch } : slot,
      ),
    }));
  };

  const moveFeaturedSlot = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target > 2) return;
    setWebsiteContent((prev) => {
      const next = [...prev.featured_dresses];
      [next[idx], next[target]] = [next[target], next[idx]];
      return { ...prev, featured_dresses: next };
    });
  };

  const handleFeaturedImageUpload = async (
    idx: number,
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !isSuperAdmin) return;
    setUploadingSlot(idx);
    setFeedback(null);
    const supabase = createBrowserSupabase();
    const ext = file.name.split(".").pop() || "webp";
    const fileName = `homepage/featured-slot-${idx + 1}-${Date.now()}.${ext}`;
    const { error } = await supabase.storage
      .from("item-images")
      .upload(fileName, file);

    if (error) {
      setFeedback({ type: "error", message: `Upload failed: ${error.message}` });
    } else {
      const url = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/item-images/${fileName}`;
      updateFeaturedSlot(idx, { custom_image: url });
    }
    setUploadingSlot(null);
  };

  const [permissions, setPermissions] = useState(
    settingsMap.permissions || {
      reset_order_draft: "superadmin_only",
      refund_store_credit: "superadmin_only",
      archive_inventory_item: "staff_and_superadmin",
      delete_inventory_item: "superadmin_only",
      staff_edits_product_info: "require_approval",
      cancel_website_orders: "superadmin_only",
      require_qc_review: true,
    },
  );
  const [isAddUserOpen, setIsAddUserOpen] = useState(false);
  const [newUser, setNewUser] = useState({
    name: "",
    email: "",
    password: "",
    role: "staff",
  });

  const [operatingHours, setOperatingHours] = useState<OperatingHours>(() =>
    normaliseOperatingHours(settingsMap.business_info?.operating_hours),
  );

  const updateDay = (key: DayKey, patch: Partial<OperatingHours[DayKey]>) =>
    setOperatingHours((prev) => ({
      ...prev,
      [key]: { ...prev[key], ...patch },
    }));

  const [pwForm, setPwForm] = useState({
    currentPassword: "",
    newPassword: "",
    confirmPassword: "",
  });
  const [pwFeedback, setPwFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);
  const [pwLoading, setPwLoading] = useState(false);

  const handleSave = async (key: string, payload: any) => {
    if (!isSuperAdmin) {
      alert("Unauthorized: Only Super Admins can update system settings.");
      return;
    }
    setLoading(true);
    setFeedback(null);
    const res = await saveAppSetting(key, payload);
    if (res?.error) setFeedback({ type: "error", message: res.error });
    else {
      setFeedback({ type: "success", message: "Changes saved successfully." });
      setTimeout(() => setFeedback(null), 3000);
    }
    setLoading(false);
  };

  const handleSaveRentalRules = async () => {
    if (!isSuperAdmin) {
      alert("Only Super Admins can update rental rules.");
      return;
    }
    setLoading(true);
    setFeedback(null);
    const [a, b] = await Promise.all([
      saveAppSetting("rental_rules", rentalRules),
      saveDepositTiers(depositTiers),
    ]);
    if (a?.error || b?.error)
      setFeedback({
        type: "error",
        message: a?.error || b?.error || "Failed to save.",
      });
    else {
      setFeedback({
        type: "success",
        message: "Rental rules and deposit tiers updated.",
      });
      setTimeout(() => setFeedback(null), 3000);
    }
    setLoading(false);
  };

  const handleSaveShipping = async () => {
    const obj: Record<string, number> = {};
    overridesDraft.split("\n").forEach((line) => {
      const [k, v] = line.split("=").map((s) => s.trim());
      if (k && v && !isNaN(Number(v))) obj[k] = Number(v);
    });
    await handleSave("shipping", { ...shipping, item_weight_overrides: obj });
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    const res = await createAdminUser(newUser);
    if (res?.error) alert(res.error);
    else {
      setIsAddUserOpen(false);
      setNewUser({ name: "", email: "", password: "", role: "staff" });
      alert("User added successfully.");
    }
    setLoading(false);
  };

  const handleRoleChange = async (id: string, role: string) => {
    setLoading(true);
    const res = await updateAdminRole(id, role);
    if (res?.error) alert(res.error);
    setLoading(false);
  };

  const handleDeleteUser = async (id: string) => {
    if (!confirm("Permanently remove this user?")) return;
    setLoading(true);
    const res = await deleteAdminUser(id);
    if (res?.error) alert(res.error);
    setLoading(false);
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwLoading(true);
    setPwFeedback(null);
    const res = await changeOwnPassword(pwForm);
    if (res?.error) setPwFeedback({ type: "error", message: res.error });
    else {
      setPwFeedback({
        type: "success",
        message: "Password updated successfully.",
      });
      setPwForm({ currentPassword: "", newPassword: "", confirmPassword: "" });
    }
    setPwLoading(false);
  };

  return (
    <div>
      <div className="flex gap-4 border-b border-line mb-6 overflow-x-auto">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={`?tab=${t.key}`}
            className={`pb-2.5 text-sm font-medium whitespace-nowrap transition-colors ${
              activeTab === t.key
                ? "text-wine-ink border-b-2 border-wine"
                : "text-muted hover:text-ink"
            }`}
          >
            {t.label}
          </Link>
        ))}
      </div>

      {!isSuperAdmin && activeTab !== "change-password" && (
        <div className="mb-5 p-3.5 bg-[#FBF8EF] border border-[#E8DFC2] text-[#84661E] rounded-xl text-xs flex items-center gap-2.5">
          <Lock className="w-4 h-4 flex-shrink-0" />
          <span>
            <strong>Read-Only Mode:</strong> Signed in as Staff (
            {currentAdmin?.name || "Staff"}). System policies, operating hours,
            and financial deposit tiers can only be altered by Super Admins.
          </span>
        </div>
      )}

      {feedback && (
        <div
          className={`mb-4 p-3 rounded-lg text-xs font-medium border ${
            feedback.type === "success"
              ? "bg-[#F2F6EF] border-[#CAD3C5] text-wine-ink"
              : "bg-bad-bg border-[#D9A79C] text-bad"
          }`}
        >
          {feedback.message}
        </div>
      )}

      {activeTab === "automation" && (
        <div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-5">
            <div className="bg-card border border-line rounded-[10px] p-5">
              <h3 className="font-serif text-[18px] font-normal mb-1">
                Dress turnaround buffer
              </h3>
              <p className="text-muted text-[12.5px] mb-4">
                Days blocked between return deadline and next start date.
              </p>
              <div className="space-y-3">
                {automation.dress_buffers.map((item: any, idx: number) => (
                  <div
                    key={item.type}
                    className="flex items-center justify-between py-1"
                  >
                    <span className="text-[13px] text-ink font-medium">
                      {item.type}
                    </span>
                    <input
                      type="number"
                      min={0}
                      disabled={!isSuperAdmin}
                      value={item.days}
                      onChange={(e) => {
                        const next = [...automation.dress_buffers];
                        next[idx].days = parseInt(e.target.value) || 0;
                        setAutomation({ ...automation, dress_buffers: next });
                      }}
                      className="w-24 text-right text-[13px] border border-line rounded-lg px-3 py-1.5 bg-[#FDFCFA] disabled:bg-[#F6F4EF]"
                    />
                  </div>
                ))}
              </div>
            </div>
            <div className="bg-card border border-line rounded-[10px] p-5">
              <h3 className="font-serif text-[18px] font-normal mb-1">
                Accessory turnaround buffer
              </h3>
              <p className="text-muted text-[12.5px] mb-4">
                Set accessory buffers independently of dresses.
              </p>
              <div className="space-y-3">
                {automation.accessory_buffers.map((item: any, idx: number) => (
                  <div
                    key={item.type}
                    className="flex items-center justify-between py-1"
                  >
                    <span className="text-[13px] text-ink font-medium">
                      {item.type}
                    </span>
                    <input
                      type="number"
                      min={0}
                      disabled={!isSuperAdmin}
                      value={item.days}
                      onChange={(e) => {
                        const next = [...automation.accessory_buffers];
                        next[idx].days = parseInt(e.target.value) || 0;
                        setAutomation({
                          ...automation,
                          accessory_buffers: next,
                        });
                      }}
                      className="w-24 text-right text-[13px] border border-line rounded-lg px-3 py-1.5 bg-[#FDFCFA] disabled:bg-[#F6F4EF]"
                    />
                  </div>
                ))}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => handleSave("automation", automation)}
            disabled={loading || !isSuperAdmin}
            className="font-medium bg-wine text-white rounded-lg px-4 py-2 text-sm hover:bg-[#181E15] transition disabled:opacity-50"
          >
            {loading ? "Saving..." : "Save changes"}
          </button>
        </div>
      )}

      {activeTab === "rental-rules" && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-card border border-line rounded-[10px] p-5">
              <h3 className="font-serif text-[18px] font-normal mb-4">
                Rental period
              </h3>
              <div className="grid grid-cols-2 gap-3.5 mb-3">
                <div>
                  <label className="block text-[10.5px] tracking-wider uppercase text-muted mb-1">
                    Rental Days
                  </label>
                  <input
                    type="number"
                    disabled={!isSuperAdmin}
                    value={rentalRules.period.rental_days}
                    onChange={(e) =>
                      setRentalRules({
                        ...rentalRules,
                        period: {
                          ...rentalRules.period,
                          rental_days: parseInt(e.target.value) || 1,
                        },
                      })
                    }
                    className="w-full text-[13px] border border-line rounded-lg px-3 py-2 bg-[#FDFCFA] disabled:bg-[#F6F4EF]"
                  />
                </div>
                <div>
                  <label className="block text-[10.5px] tracking-wider uppercase text-muted mb-1">
                    Return Deadline
                  </label>
                  <input
                    disabled={!isSuperAdmin}
                    value={rentalRules.period.return_deadline}
                    onChange={(e) =>
                      setRentalRules({
                        ...rentalRules,
                        period: {
                          ...rentalRules.period,
                          return_deadline: e.target.value,
                        },
                      })
                    }
                    className="w-full text-[13px] border border-line rounded-lg px-3 py-2 bg-[#FDFCFA] disabled:bg-[#F6F4EF]"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3.5 mb-3">
                <div>
                  <label className="block text-[10.5px] tracking-wider uppercase text-muted mb-1">
                    Late Fee per Day (Rp)
                  </label>
                  <RupiahInput
                    value={rentalRules.period.late_fee_day_1}
                    onChange={(v) =>
                      setRentalRules({
                        ...rentalRules,
                        period: { ...rentalRules.period, late_fee_day_1: v },
                      })
                    }
                    disabled={!isSuperAdmin}
                  />
                </div>
                <div>
                  <label className="block text-[10.5px] tracking-wider uppercase text-muted mb-1">
                    Escalation
                  </label>
                  <input
                    disabled={!isSuperAdmin}
                    value={rentalRules.period.escalation}
                    onChange={(e) =>
                      setRentalRules({
                        ...rentalRules,
                        period: {
                          ...rentalRules.period,
                          escalation: e.target.value,
                        },
                      })
                    }
                    className="w-full text-[13px] border border-line rounded-lg px-3 py-2 bg-[#FDFCFA] disabled:bg-[#F6F4EF]"
                  />
                </div>
              </div>
            </div>
            <div className="bg-card border border-line rounded-[10px] p-5">
              <h3 className="font-serif text-[18px] font-normal mb-3">
                Deposit tiers
              </h3>
              <table className="w-full text-[13px] mb-3">
                <thead>
                  <tr className="text-[10.5px] uppercase tracking-wider text-muted border-b border-line text-left">
                    <th className="pb-2 font-medium">Rental Price</th>
                    <th className="pb-2 font-medium text-right">
                      Refundable Deposit
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {depositTiers.map((tier: any, i: number) => (
                    <tr
                      key={tier.id || i}
                      className="border-b border-[#F6F4EF] last:border-none"
                    >
                      <td className="py-2.5 text-muted">
                        {i === 0
                          ? `Up to ${formatRupiah(tier.price_up_to)}`
                          : i === depositTiers.length - 1
                            ? `Above ${formatRupiah(depositTiers[i - 1]?.price_up_to)}`
                            : `${formatRupiah(depositTiers[i - 1]?.price_up_to + 1)} - ${formatRupiah(tier.price_up_to)}`}
                      </td>
                      <td className="py-2.5 text-right font-medium text-ink">
                        <RupiahInput
                          value={tier.deposit_value}
                          onChange={(v) => {
                            const u = [...depositTiers];
                            u[i].deposit_value = v;
                            setDepositTiers(u);
                          }}
                          disabled={!isSuperAdmin}
                          className="w-32 text-right text-xs"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <button
            type="button"
            onClick={handleSaveRentalRules}
            disabled={loading || !isSuperAdmin}
            className="font-medium bg-wine text-white rounded-lg px-4 py-2 text-sm hover:bg-[#181E15] transition disabled:opacity-50"
          >
            {loading ? "Saving..." : "Save changes"}
          </button>
        </div>
      )}

      {activeTab === "orders" && (
        <div className="space-y-4">
          <div className="bg-card border border-line rounded-[10px] p-5 max-w-2xl space-y-4">
            <h3 className="font-serif text-[18px] font-normal">
              Order workflow
            </h3>

            <div className="grid grid-cols-2 gap-3.5">
              <div>
                <label className="block text-[10.5px] tracking-wider uppercase text-muted mb-1">
                  Draft Stale Threshold (Days)
                </label>
                <input
                  type="number"
                  min={1}
                  disabled={!isSuperAdmin}
                  value={ordersSettings.draft_stale_days}
                  onChange={(e) =>
                    setOrdersSettings({
                      ...ordersSettings,
                      draft_stale_days: parseInt(e.target.value) || 30,
                    })
                  }
                  className="w-full text-[13px] border border-line rounded-lg px-3 py-2 bg-[#FDFCFA] disabled:bg-[#F6F4EF]"
                />
                <p className="text-[11px] text-muted mt-1">
                  Draft orders older than this get a STALE badge on the Orders
                  list.
                </p>
              </div>
              <div className="flex items-end">
                <label className="flex items-center gap-2 text-[13px] text-ink cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!isSuperAdmin}
                    checked={!!ordersSettings.auto_create_return_on_active}
                    onChange={(e) =>
                      setOrdersSettings({
                        ...ordersSettings,
                        auto_create_return_on_active: e.target.checked,
                      })
                    }
                    className="rounded text-wine focus:ring-wine"
                  />
                  <span>Auto-create return when order becomes Active</span>
                </label>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => handleSave("orders", ordersSettings)}
            disabled={loading || !isSuperAdmin}
            className="font-medium bg-wine text-white rounded-lg px-4 py-2 text-sm hover:bg-[#181E15] transition disabled:opacity-50"
          >
            {loading ? "Saving..." : "Save changes"}
          </button>
        </div>
      )}

      {activeTab === "fittings" && (
        <div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-5">
            <div className="bg-card border border-line rounded-[10px] p-5">
              <h3 className="font-serif text-[18px] font-normal mb-4">
                Operating hours
              </h3>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] text-muted mb-1">
                    WEEKDAY REGULAR
                  </label>
                  <input
                    disabled={!isSuperAdmin}
                    value={fittings.operating_hours.weekday.regular}
                    onChange={(e) =>
                      setFittings({
                        ...fittings,
                        operating_hours: {
                          ...fittings.operating_hours,
                          weekday: {
                            ...fittings.operating_hours.weekday,
                            regular: e.target.value,
                          },
                        },
                      })
                    }
                    className="w-full text-[13px] border border-line rounded-lg px-3 py-2 bg-[#FDFCFA] disabled:bg-[#F6F4EF]"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-muted mb-1">
                    WEEKDAY AFTER HOURS (+FEE)
                  </label>
                  <input
                    disabled={!isSuperAdmin}
                    value={fittings.operating_hours.weekday.after_hours}
                    onChange={(e) =>
                      setFittings({
                        ...fittings,
                        operating_hours: {
                          ...fittings.operating_hours,
                          weekday: {
                            ...fittings.operating_hours.weekday,
                            after_hours: e.target.value,
                          },
                        },
                      })
                    }
                    className="w-full text-[13px] border border-line rounded-lg px-3 py-2 bg-[#FDFCFA] disabled:bg-[#F6F4EF]"
                  />
                </div>
              </div>
            </div>
            <div className="bg-card border border-line rounded-[10px] p-5 space-y-4">
              <h3 className="font-serif text-[18px] font-normal">
                Session rules
              </h3>
              <div>
                <label className="block text-[10.5px] tracking-wider uppercase text-muted mb-1">
                  Max Dresses Per Session
                </label>
                <input
                  type="number"
                  disabled={!isSuperAdmin}
                  value={fittings.session_rules.max_dresses_per_session}
                  onChange={(e) =>
                    setFittings({
                      ...fittings,
                      session_rules: {
                        ...fittings.session_rules,
                        max_dresses_per_session: parseInt(e.target.value) || 1,
                      },
                    })
                  }
                  className="w-full text-[13px] border border-line rounded-lg px-3 py-2 bg-[#FDFCFA] disabled:bg-[#F6F4EF]"
                />
              </div>
              <div>
                <label className="block text-[10.5px] tracking-wider uppercase text-muted mb-1">
                  After-Hours Fitting Fee (Rp)
                </label>
                <RupiahInput
                  value={fittings.session_rules.after_hours_fee}
                  onChange={(v) =>
                    setFittings({
                      ...fittings,
                      session_rules: {
                        ...fittings.session_rules,
                        after_hours_fee: v,
                      },
                    })
                  }
                  disabled={!isSuperAdmin}
                />
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => handleSave("fittings", fittings)}
            disabled={loading || !isSuperAdmin}
            className="font-medium bg-wine text-white rounded-lg px-4 py-2 text-sm hover:bg-[#181E15] transition disabled:opacity-50"
          >
            {loading ? "Saving..." : "Save changes"}
          </button>
        </div>
      )}

      {activeTab === "notifications" && (
        <div>
          <div className="bg-card border border-line rounded-[10px] p-5 mb-5 space-y-4">
            <h3 className="font-serif text-[18px] font-normal mb-1">
              WhatsApp automation
            </h3>
            {Object.entries(notifications).map(([key, item]: [string, any]) => (
              <div
                key={key}
                className="border border-line rounded-lg p-4 bg-[#FDFCFA]"
              >
                <h4 className="font-medium text-[13.5px] text-ink mb-1">
                  {item.title}
                </h4>
                <textarea
                  rows={2}
                  disabled={!isSuperAdmin}
                  value={item.template}
                  onChange={(e) => {
                    const u = { ...notifications };
                    u[key].template = e.target.value;
                    setNotifications(u);
                  }}
                  className="w-full text-[13px] border border-line rounded-lg p-2.5 bg-white disabled:bg-[#F6F4EF]"
                />
              </div>
            ))}
          </div>
          <button
            type="button"
            onClick={() => handleSave("notifications", notifications)}
            disabled={loading || !isSuperAdmin}
            className="font-medium bg-wine text-white rounded-lg px-4 py-2 text-sm hover:bg-[#181E15] transition disabled:opacity-50"
          >
            {loading ? "Saving..." : "Save changes"}
          </button>
        </div>
      )}

      {activeTab === "shipping" && (
        <div className="space-y-4">
          <ShowroomOriginCard
            title="Primary Origin (Showroom)"
            description="Where outbound shipments depart from. Also used as the destination for all returns."
            addressKey="primary"
            shipping={shipping}
            setShipping={setShipping}
            disabled={!isSuperAdmin}
          />

          <ShowroomOriginCard
            title="Secondary Origin (Backup)"
            description="Optional second hub. Not used for shipping today — reserved for future multi-location routing."
            addressKey="secondary"
            shipping={shipping}
            setShipping={setShipping}
            disabled={!isSuperAdmin}
          />

          <div className="bg-card border border-line rounded-[10px] p-5">
            <h3 className="font-serif text-[18px] font-normal mb-1">
              Courier booking rules
            </h3>
            <p className="text-muted text-[12.5px] mb-4">
              Applied to both outbound and return shipments. Guards run
              server-side; the order detail page mirrors them client-side.
            </p>
            <div className="grid grid-cols-2 gap-3.5">
              <div>
                <label className="block text-[10.5px] tracking-wider uppercase text-muted mb-1">
                  Booking Window (Days Before Pickup)
                </label>
                <input
                  type="number"
                  min={0}
                  disabled={!isSuperAdmin}
                  value={shipping.booking_window_days}
                  onChange={(e) =>
                    setShipping({
                      ...shipping,
                      booking_window_days: parseInt(e.target.value) || 0,
                    })
                  }
                  className="w-full text-[13px] border border-line rounded-lg px-3 py-2 bg-[#FDFCFA] disabled:bg-[#F6F4EF]"
                />
                <p className="text-[11px] text-muted mt-1">
                  Book Biteship button stays disabled until this many days
                  before pickup.
                </p>
              </div>
              <div>
                <label className="block text-[10.5px] tracking-wider uppercase text-muted mb-1">
                  Default Item Weight (grams)
                </label>
                <input
                  type="number"
                  min={1}
                  disabled={!isSuperAdmin}
                  value={shipping.default_item_weight_g}
                  onChange={(e) =>
                    setShipping({
                      ...shipping,
                      default_item_weight_g: parseInt(e.target.value) || 1,
                    })
                  }
                  className="w-full text-[13px] border border-line rounded-lg px-3 py-2 bg-[#FDFCFA] disabled:bg-[#F6F4EF]"
                />
                <p className="text-[11px] text-muted mt-1">
                  Applied to any SKU not listed in overrides.
                </p>
              </div>
            </div>

            <div className="mt-4">
              <label className="block text-[10.5px] tracking-wider uppercase text-muted mb-1">
                Per-SKU Weight Overrides
              </label>
              <textarea
                rows={5}
                disabled={!isSuperAdmin}
                value={overridesDraft}
                onChange={(e) => setOverridesDraft(e.target.value)}
                placeholder={"ZM19=1200\nKB04=1500"}
                className="w-full text-[12px] font-mono border border-line rounded-lg p-2.5 bg-[#FDFCFA] disabled:bg-[#F6F4EF]"
              />
              <p className="text-[11px] text-muted mt-1">
                One per line, format{" "}
                <code className="font-mono bg-[#F6F4EF] px-1 rounded">
                  SKU=grams
                </code>
                . Blank or invalid lines are ignored on save.
              </p>
            </div>
          </div>

          <div className="bg-card border border-line rounded-[10px] p-5">
            <h3 className="font-serif text-[18px] font-normal mb-1">
              Delivery lead times &amp; safety buffer
            </h3>
            <p className="text-muted text-[12.5px] mb-4">
              Used to block last-minute event dates on the calendar and compute
              when KORA must ship so courier delays don&apos;t miss the event.
            </p>
            <div className="overflow-x-auto">
              <table className="w-full text-[13px] border-collapse">
                <thead>
                  <tr className="text-[10.5px] uppercase tracking-wider text-muted border-b border-line text-left">
                    <th className="pb-2 font-medium">Region</th>
                    <th className="pb-2 font-medium">Prefix</th>
                    <th className="pb-2 font-medium text-right">
                      Courier (days)
                    </th>
                    <th className="pb-2 font-medium text-right">
                      Safety Buffer (days)
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F6F4EF]">
                  {(shipping.delivery_lead_times || []).map(
                    (row: any, i: number) => {
                      const daysVal = Number(row.days) || 0;
                      const bufferVal =
                        row.buffer_days !== undefined &&
                        row.buffer_days !== null
                          ? Number(row.buffer_days)
                          : defaultBufferForDays(daysVal);
                      return (
                        <tr key={`${row.prefix}-${i}`}>
                          <td className="py-2 pr-3 text-ink">{row.region}</td>
                          <td className="py-2 pr-3 font-mono text-xs text-muted">
                            {row.prefix}
                          </td>
                          <td className="py-2 pl-2 text-right">
                            <input
                              type="number"
                              min={0}
                              disabled={!isSuperAdmin}
                              value={daysVal}
                              onChange={(e) => {
                                const next = [
                                  ...(shipping.delivery_lead_times || []),
                                ];
                                next[i] = {
                                  ...next[i],
                                  days: Math.max(
                                    0,
                                    parseInt(e.target.value, 10) || 0,
                                  ),
                                };
                                setShipping({
                                  ...shipping,
                                  delivery_lead_times: next,
                                });
                              }}
                              className="w-20 text-right text-[13px] border border-line rounded-lg px-2.5 py-1.5 bg-[#FDFCFA] disabled:bg-[#F6F4EF]"
                            />
                          </td>
                          <td className="py-2 pl-2 text-right">
                            <input
                              type="number"
                              min={0}
                              disabled={!isSuperAdmin}
                              value={bufferVal}
                              onChange={(e) => {
                                const next = [
                                  ...(shipping.delivery_lead_times || []),
                                ];
                                next[i] = {
                                  ...next[i],
                                  buffer_days: Math.max(
                                    0,
                                    parseInt(e.target.value, 10) || 0,
                                  ),
                                };
                                setShipping({
                                  ...shipping,
                                  delivery_lead_times: next,
                                });
                              }}
                              className="w-20 text-right text-[13px] border border-line rounded-lg px-2.5 py-1.5 bg-[#FDFCFA] disabled:bg-[#F6F4EF]"
                            />
                          </td>
                        </tr>
                      );
                    },
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <button
            type="button"
            onClick={handleSaveShipping}
            disabled={loading || !isSuperAdmin}
            className="font-medium bg-wine text-white rounded-lg px-4 py-2 text-sm hover:bg-[#181E15] transition disabled:opacity-50"
          >
            {loading ? "Saving..." : "Save changes"}
          </button>
        </div>
      )}

      {activeTab === "website-content" && (
        <div className="space-y-5">
          {/* Homepage Featured Products (3 curated slots) */}
          <div className="bg-card border border-line rounded-[10px] p-5">
            <div className="mb-4">
              <h3 className="font-serif text-[18px] font-normal mb-0.5">
                Homepage Featured Products
              </h3>
              <p className="text-[12.5px] text-muted">
                Choose the 3 SKUs displayed in the homepage showcase. Names,
                prices, and product links stay synced with Inventory; empty
                slots fall back automatically to newest published dresses.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {websiteContent.featured_dresses.map((slot, idx) => {
                const selectedItem = slot.sku
                  ? catalogBySku.get(slot.sku.toUpperCase())
                  : undefined;
                const query = (slotSearches[idx] || "").trim().toLowerCase();
                const matchingItems = catalogItems.filter((item) => {
                  if (!query) return true;
                  return (
                    item.sku.toLowerCase().includes(query) ||
                    item.name.toLowerCase().includes(query) ||
                    item.brand.toLowerCase().includes(query)
                  );
                });
                const previewImage =
                  slot.custom_image.trim() || selectedItem?.coverImage || "";
                const isWarning =
                  selectedItem &&
                  (selectedItem.websiteStatus !== "Published" ||
                    selectedItem.status !== "Available");

                return (
                  <div
                    key={idx}
                    className="border border-line rounded-lg p-3.5 bg-[#FDFCFA] flex flex-col gap-3"
                  >
                    {/* Header: Slot title + reorder / clear */}
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">
                        Slot {idx + 1}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => moveFeaturedSlot(idx, -1)}
                          disabled={!isSuperAdmin || idx === 0}
                          title="Move left"
                          className="p-1 text-muted hover:text-ink border border-line rounded disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                        >
                          <ArrowLeft className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveFeaturedSlot(idx, 1)}
                          disabled={!isSuperAdmin || idx === 2}
                          title="Move right"
                          className="p-1 text-muted hover:text-ink border border-line rounded disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                        >
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                        {(slot.sku || slot.custom_image) && (
                          <button
                            type="button"
                            onClick={() =>
                              updateFeaturedSlot(idx, {
                                sku: "",
                                custom_image: "",
                              })
                            }
                            disabled={!isSuperAdmin}
                            className="ml-1 px-2 py-0.5 text-[11px] text-muted hover:text-bad border border-line rounded cursor-pointer disabled:opacity-40"
                          >
                            Clear
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Preview card */}
                    <div className="flex gap-3 items-start">
                      <div className="w-20 aspect-[3/4] rounded border border-line bg-[#EFEBE2] overflow-hidden flex-shrink-0 flex items-center justify-center text-[10px] text-muted">
                        {previewImage ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={previewImage}
                            alt={selectedItem?.name || `Slot ${idx + 1}`}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <span>Auto</span>
                        )}
                      </div>
                      <div className="min-w-0 flex-1 text-[12px]">
                        {selectedItem ? (
                          <>
                            <div className="font-semibold text-ink truncate">
                              {selectedItem.sku} — {selectedItem.name}
                            </div>
                            <div className="text-muted mt-0.5">
                              {formatRupiah(selectedItem.rentalPrice)}
                            </div>
                            {selectedItem.brand && (
                              <div className="text-[11px] text-muted truncate">
                                {selectedItem.brand}
                              </div>
                            )}
                            {isWarning && (
                              <span className="inline-block mt-1.5 px-1.5 py-0.5 text-[10px] font-medium bg-warn-bg text-warn rounded">
                                {selectedItem.websiteStatus} ·{" "}
                                {selectedItem.status}
                              </span>
                            )}
                          </>
                        ) : (
                          <div className="text-muted leading-snug">
                            No SKU pinned. Will auto-fill from newest published
                            items.
                          </div>
                        )}
                      </div>
                    </div>

                    {/* SKU search & picker */}
                    <div>
                      <label className="block text-[11px] text-muted mb-1">
                        Select product (SKU)
                      </label>
                      <input
                        type="text"
                        placeholder="Search SKU, name, or brand..."
                        disabled={!isSuperAdmin}
                        value={slotSearches[idx] || ""}
                        onChange={(e) => {
                          const v = e.target.value;
                          setSlotSearches((prev) =>
                            prev.map((q, i) => (i === idx ? v : q)),
                          );
                        }}
                        className="w-full text-[12px] border border-line rounded-md px-2.5 py-1.5 mb-1.5 bg-white disabled:bg-[#F6F4EF]"
                      />
                      <select
                        disabled={!isSuperAdmin}
                        value={slot.sku}
                        onChange={(e) =>
                          updateFeaturedSlot(idx, { sku: e.target.value })
                        }
                        className="w-full text-[12.5px] border border-line rounded-md px-2.5 py-1.5 bg-white disabled:bg-[#F6F4EF]"
                      >
                        <option value="">— Auto / None selected —</option>
                        {matchingItems.map((item) => (
                          <option key={item.sku} value={item.sku}>
                            {item.sku} — {item.name} (
                            {formatRupiah(item.rentalPrice)})
                            {item.websiteStatus !== "Published" ? " [Draft]" : ""}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Optional custom editorial image override */}
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-[11px] text-muted">
                          Custom photo URL (optional)
                        </label>
                        {slot.custom_image && (
                          <button
                            type="button"
                            onClick={() =>
                              updateFeaturedSlot(idx, { custom_image: "" })
                            }
                            disabled={!isSuperAdmin}
                            className="text-[10.5px] text-wine-ink hover:underline cursor-pointer disabled:opacity-40"
                          >
                            Use item cover
                          </button>
                        )}
                      </div>
                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          placeholder="Leave blank to use item cover"
                          disabled={!isSuperAdmin}
                          value={slot.custom_image}
                          onChange={(e) =>
                            updateFeaturedSlot(idx, {
                              custom_image: e.target.value,
                            })
                          }
                          className="flex-1 min-w-0 text-[12px] border border-line rounded-md px-2.5 py-1.5 bg-white disabled:bg-[#F6F4EF]"
                        />
                        <label
                          className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium border border-line rounded-md bg-white hover:bg-[#F6F4EF] transition flex-shrink-0 ${
                            !isSuperAdmin || uploadingSlot === idx
                              ? "opacity-50 pointer-events-none"
                              : "cursor-pointer"
                          }`}
                        >
                          <ImagePlus className="w-3.5 h-3.5" />
                          <span>
                            {uploadingSlot === idx ? "..." : "Upload"}
                          </span>
                          <input
                            type="file"
                            accept="image/*"
                            disabled={!isSuperAdmin || uploadingSlot === idx}
                            onChange={(e) => handleFeaturedImageUpload(idx, e)}
                            className="sr-only"
                          />
                        </label>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="bg-card border border-line rounded-[10px] p-5 mb-4 max-w-2xl">
            <h3 className="font-serif text-[18px] font-normal mb-1">
              Shipping & return policy
            </h3>
            <textarea
              rows={5}
              disabled={!isSuperAdmin}
              value={websiteContent.shipping_return_policy}
              onChange={(e) =>
                setWebsiteContent({
                  ...websiteContent,
                  shipping_return_policy: e.target.value,
                })
              }
              className="w-full text-[13px] border border-line rounded-lg p-3 bg-[#FDFCFA] disabled:bg-[#F6F4EF]"
            />
          </div>
          <button
            type="button"
            onClick={() =>
              handleSave("website_content", {
                ...websiteContent,
                featured_dresses: websiteContent.featured_dresses.map((s) => ({
                  sku: s.sku.trim(),
                  custom_image: s.custom_image.trim(),
                })),
              })
            }
            disabled={loading || !isSuperAdmin || uploadingSlot !== null}
            className="font-medium bg-wine text-white rounded-lg px-4 py-2 text-sm hover:bg-[#181E15] transition disabled:opacity-50 cursor-pointer"
          >
            {loading ? "Saving..." : "Save content"}
          </button>
        </div>
      )}

      {activeTab === "users-roles" && (
        <div className="space-y-5">
          <div className="bg-card border border-line rounded-[10px] p-5">
            <div className="flex justify-between items-center mb-4">
              <h3 className="font-serif text-[18px] font-normal">Users</h3>
              <button
                type="button"
                onClick={() => setIsAddUserOpen(true)}
                disabled={!isSuperAdmin}
                className="font-medium bg-wine text-white rounded-lg px-3 py-1.5 text-xs hover:bg-[#181E15] disabled:opacity-50 cursor-pointer"
              >
                + Add User
              </button>
            </div>
            <table className="w-full text-[13px] border-collapse">
              <thead>
                <tr className="text-[10.5px] uppercase tracking-wider text-muted border-b border-line text-left">
                  <th className="pb-2 font-medium">User</th>
                  <th className="pb-2 font-medium">Role</th>
                  <th className="pb-2 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F6F4EF]">
                {initialAdmins.map((u: any) => (
                  <tr key={u.id}>
                    <td className="py-3">
                      <div className="font-medium text-ink">{u.name}</div>
                      <div className="text-xs text-muted">{u.email}</div>
                    </td>
                    <td className="py-3">
                      <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-[#EFEBE2]">
                        {u.role}
                      </span>
                    </td>
                    <td className="py-3 text-right">
                      {isSuperAdmin && u.id !== currentAdmin?.id && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              handleRoleChange(
                                u.id,
                                u.role === "superadmin"
                                  ? "staff"
                                  : "superadmin",
                              )
                            }
                            className="text-wine-ink underline text-xs cursor-pointer mr-3"
                          >
                            Make{" "}
                            {u.role === "superadmin" ? "Staff" : "Superadmin"}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteUser(u.id)}
                            className="text-bad underline text-xs cursor-pointer"
                          >
                            Delete
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="bg-card border border-line rounded-[10px] p-5">
            <h3 className="font-serif text-[18px] font-normal mb-1">
              Workflow permissions
            </h3>
            <p className="text-muted text-[12.5px] mb-4">
              Controls server-side guards in the orders and returns modules.
            </p>
            <div className="space-y-4 max-w-xl">
              <div>
                <label className="block text-[10.5px] tracking-wider uppercase text-muted mb-1">
                  Website Order Cancellation
                </label>
                <select
                  disabled={!isSuperAdmin}
                  value={permissions.cancel_website_orders || "superadmin_only"}
                  onChange={(e) =>
                    setPermissions({
                      ...permissions,
                      cancel_website_orders: e.target.value,
                    })
                  }
                  className="w-full text-[13px] border border-line rounded-lg px-3 py-2 bg-[#FDFCFA] disabled:bg-[#F6F4EF]"
                >
                  <option value="superadmin_only">
                    Superadmin only (recommended)
                  </option>
                  <option value="staff_and_superadmin">
                    Staff + Superadmin allowed
                  </option>
                </select>
                <p className="text-[11px] text-muted mt-1">
                  Website orders still require a gateway refund outside the
                  system.
                </p>
              </div>

              <label className="flex items-center gap-2 text-[13px] text-ink cursor-pointer">
                <input
                  type="checkbox"
                  disabled={!isSuperAdmin}
                  checked={permissions.require_qc_review !== false}
                  onChange={(e) =>
                    setPermissions({
                      ...permissions,
                      require_qc_review: e.target.checked,
                    })
                  }
                  className="rounded text-wine focus:ring-wine"
                />
                <span>Require QC review step before deposit release</span>
              </label>
              <p className="text-[11px] text-muted pl-6 -mt-3">
                When enabled, returns must pass through "Start QC review" before
                releasing the deposit.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => handleSave("permissions", permissions)}
            disabled={loading || !isSuperAdmin}
            className="font-medium bg-wine text-white rounded-lg px-4 py-2 text-sm hover:bg-[#181E15] transition disabled:opacity-50"
          >
            {loading ? "Saving..." : "Save changes"}
          </button>

          {isAddUserOpen && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
              <form
                onSubmit={handleCreateUser}
                className="bg-white rounded-xl max-w-md w-full p-6 shadow-xl border border-line"
              >
                <div className="flex justify-between items-center mb-3">
                  <h3 className="font-serif text-[20px]">Add User</h3>
                  <button
                    type="button"
                    onClick={() => setIsAddUserOpen(false)}
                    className="text-muted hover:text-ink p-1 cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
                <div className="space-y-3 text-xs">
                  <input
                    required
                    placeholder="Full name"
                    value={newUser.name}
                    onChange={(e) =>
                      setNewUser({ ...newUser, name: e.target.value })
                    }
                    className="w-full border border-line rounded-lg px-3 py-2"
                  />
                  <input
                    required
                    type="email"
                    placeholder="Email"
                    value={newUser.email}
                    onChange={(e) =>
                      setNewUser({ ...newUser, email: e.target.value })
                    }
                    className="w-full border border-line rounded-lg px-3 py-2"
                  />
                  <input
                    required
                    type="password"
                    minLength={8}
                    placeholder="Password (min 8 chars)"
                    value={newUser.password}
                    onChange={(e) =>
                      setNewUser({ ...newUser, password: e.target.value })
                    }
                    className="w-full border border-line rounded-lg px-3 py-2"
                  />
                  <select
                    value={newUser.role}
                    onChange={(e) =>
                      setNewUser({ ...newUser, role: e.target.value })
                    }
                    className="w-full border border-line rounded-lg px-3 py-2"
                  >
                    <option value="staff">Staff</option>
                    <option value="superadmin">Super Admin</option>
                  </select>
                </div>
                <div className="flex justify-end gap-2 mt-5">
                  <button
                    type="button"
                    onClick={() => setIsAddUserOpen(false)}
                    className="px-3.5 py-1.5 border border-line rounded-lg text-xs font-medium hover:bg-[#F6F4EF]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={loading}
                    className="px-4 py-1.5 bg-wine text-white rounded-lg text-xs font-medium hover:bg-[#181E15] disabled:opacity-50"
                  >
                    {loading ? "Creating..." : "Create User"}
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      )}

      {activeTab === "change-password" && (
        <div className="bg-card border border-line rounded-[10px] p-5 mb-5 max-w-xl space-y-3.5">
          <div>
            <h3 className="font-serif text-[18px] font-normal mb-1">
              Change your password
            </h3>
            <p className="text-muted text-[12.5px]">
              Signed in as{" "}
              <span className="text-ink font-medium">{currentAdmin?.name}</span>{" "}
              ({currentAdmin?.email}). Your password is stored hashed — no one,
              including other admins, can see it.
            </p>
          </div>

          {pwFeedback && (
            <div
              className={`p-3 rounded-lg text-xs font-medium border ${
                pwFeedback.type === "success"
                  ? "bg-[#F2F6EF] border-[#CAD3C5] text-wine-ink"
                  : "bg-bad-bg border-[#D9A79C] text-bad"
              }`}
            >
              {pwFeedback.message}
            </div>
          )}

          <form onSubmit={handleChangePassword} className="space-y-3.5">
            <div>
              <label className="block text-[10.5px] tracking-wider uppercase text-muted mb-1">
                Current Password <span className="text-bad">*</span>
              </label>
              <input
                type="password"
                required
                autoComplete="current-password"
                value={pwForm.currentPassword}
                onChange={(e) =>
                  setPwForm({ ...pwForm, currentPassword: e.target.value })
                }
                className="w-full text-[13px] border border-line rounded-lg px-3 py-2 bg-[#FDFCFA] focus:ring-2 focus:ring-[#CAD3C5] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[10.5px] tracking-wider uppercase text-muted mb-1">
                New Password <span className="text-bad">*</span>
              </label>
              <input
                type="password"
                required
                autoComplete="new-password"
                minLength={8}
                value={pwForm.newPassword}
                onChange={(e) =>
                  setPwForm({ ...pwForm, newPassword: e.target.value })
                }
                className="w-full text-[13px] border border-line rounded-lg px-3 py-2 bg-[#FDFCFA] focus:ring-2 focus:ring-[#CAD3C5] focus:outline-none"
              />
              <span className="text-[10px] text-muted mt-1 block">
                Minimum 8 characters.
              </span>
            </div>
            <div>
              <label className="block text-[10.5px] tracking-wider uppercase text-muted mb-1">
                Confirm New Password <span className="text-bad">*</span>
              </label>
              <input
                type="password"
                required
                autoComplete="new-password"
                minLength={8}
                value={pwForm.confirmPassword}
                onChange={(e) =>
                  setPwForm({ ...pwForm, confirmPassword: e.target.value })
                }
                className="w-full text-[13px] border border-line rounded-lg px-3 py-2 bg-[#FDFCFA] focus:ring-2 focus:ring-[#CAD3C5] focus:outline-none"
              />
            </div>
            <div className="pt-2">
              <button
                type="submit"
                disabled={pwLoading}
                className="font-medium bg-wine text-white rounded-lg px-4 py-2 text-sm hover:bg-[#181E15] transition disabled:opacity-50 cursor-pointer"
              >
                {pwLoading ? "Updating..." : "Update password"}
              </button>
            </div>
          </form>
        </div>
      )}

      {activeTab === "business-info" && (
        <div className="space-y-4">
          <div className="bg-card border border-line rounded-[10px] p-5 max-w-2xl">
            <div>
              <label className="block text-[10.5px] tracking-wider uppercase text-muted mb-3">
                Operating Hours
              </label>

              <div className="space-y-2">
                {DAY_ORDER.map((key) => {
                  const day = operatingHours[key];
                  return (
                    <div key={key} className="flex items-center gap-3">
                      <span className="w-20 text-[12.5px] text-ink flex-shrink-0">
                        {DAY_LABEL[key]}
                      </span>

                      <label className="inline-flex items-center gap-1.5 cursor-pointer flex-shrink-0 w-[86px]">
                        <input
                          type="checkbox"
                          disabled={!isSuperAdmin}
                          checked={!day.closed}
                          onChange={(e) =>
                            updateDay(key, { closed: !e.target.checked })
                          }
                          className="rounded border-line text-wine focus:ring-wine disabled:opacity-50 cursor-pointer"
                        />
                        <span
                          className={`text-[11.5px] ${
                            day.closed ? "text-muted" : "text-ink"
                          }`}
                        >
                          {day.closed ? "Closed" : "Open"}
                        </span>
                      </label>

                      {day.closed ? (
                        <span className="text-[12px] text-muted italic">
                          No sessions on this day
                        </span>
                      ) : (
                        <>
                          <input
                            type="time"
                            disabled={!isSuperAdmin}
                            value={day.open}
                            onChange={(e) =>
                              updateDay(key, { open: e.target.value })
                            }
                            className="text-[13px] border border-line rounded-lg px-3 py-1.5 bg-[#FDFCFA] focus:ring-2 focus:ring-[#CAD3C5] focus:outline-none disabled:bg-[#F6F4EF] disabled:cursor-not-allowed cursor-pointer"
                          />
                          <span className="text-muted text-[12px]">to</span>
                          <input
                            type="time"
                            disabled={!isSuperAdmin}
                            value={day.close}
                            onChange={(e) =>
                              updateDay(key, { close: e.target.value })
                            }
                            className="text-[13px] border border-line rounded-lg px-3 py-1.5 bg-[#FDFCFA] focus:ring-2 focus:ring-[#CAD3C5] focus:outline-none disabled:bg-[#F6F4EF] disabled:cursor-not-allowed cursor-pointer"
                          />
                        </>
                      )}
                    </div>
                  );
                })}
              </div>

              <p className="text-[11px] text-muted mt-3">
                Shown in the storefront footer. Consecutive days with the same
                hours are grouped automatically (e.g. &ldquo;Monday–Friday: 10
                AM – 5 PM&rdquo;).
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() =>
              handleSave("business_info", { operating_hours: operatingHours })
            }
            disabled={loading || !isSuperAdmin}
            className="font-medium bg-wine text-white rounded-lg px-4 py-2 text-sm hover:bg-[#181E15] transition disabled:opacity-50"
          >
            {loading ? "Saving..." : "Save changes"}
          </button>
        </div>
      )}
    </div>
  );
}
