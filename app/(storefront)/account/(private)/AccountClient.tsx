"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Upload, ChevronDown } from "lucide-react";
import {
  updateCustomerProfile,
  deleteCustomerAddress,
  setDefaultCustomerAddress,
} from "@/app/actions/customerProfile";
import type { CustomerSession } from "@/app/actions/customerAuth";
import ChangePasswordModal from "./ChangePasswordModal";
import AddressModal from "./AddressModal";
import IdVerificationModal from "@/components/storefront/IdVerificationModal";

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
  latestKtp: { photo_url: string; status: string; created_at: string } | null;
  ktpRequired?: boolean;
}

function friendlyStatus(raw: string): string {
  switch (raw) {
    case "Verified":
      return "Verified";
    case "KTP Pending":
      return "Pending review";
    case "Not Submitted":
      return "Not submitted";
    case "Inactive":
      return "Inactive";
    default:
      return raw;
  }
}

function todayWibISO(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(
    new Date(),
  );
}

export default function AccountClient({
  customer,
  addresses,
  latestKtp,
  ktpRequired = false,
}: Props) {
  const router = useRouter();
  const ktpUploaded = Boolean(latestKtp) || customer.status !== "Not Submitted";
  const maxDob = todayWibISO();

  const [profile, setProfile] = useState({
    firstName: customer.firstName || "",
    lastName: customer.lastName || "",
    dob: customer.dob ? customer.dob.slice(0, 10) : "",
    phone: customer.phone || "",
  });
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(
    null,
  );

  const [changePwOpen, setChangePwOpen] = useState(false);
  const [ktpOpen, setKtpOpen] = useState(Boolean(ktpRequired && !ktpUploaded));
  const [addressModalOpen, setAddressModalOpen] = useState(false);
  const [editingAddress, setEditingAddress] = useState<Address | null>(null);

  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => setMsg(null), 3000);
    return () => clearTimeout(t);
  }, [msg]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const digits = profile.phone.replace(/\D/g, "");
    if (digits.length < 9 || digits.length > 15) {
      setMsg({
        type: "err",
        text: "Please enter a valid WhatsApp number (9–15 digits).",
      });
      return;
    }
    setSaving(true);
    setMsg(null);

    const res = await updateCustomerProfile(profile);
    if (res.error) {
      setMsg({ type: "err", text: res.error });
    } else {
      setMsg({ type: "ok", text: "Profile updated." });
      router.refresh();
    }
    setSaving(false);
  };

  const openAddressModal = (addr?: Address) => {
    setEditingAddress(addr || null);
    setAddressModalOpen(true);
  };

  const handleDeleteAddress = async (id: number) => {
    if (!confirm("Delete this address?")) return;
    const res = await deleteCustomerAddress(id);
    if (res?.error) {
      setMsg({ type: "err", text: res.error });
      return;
    }
    router.refresh();
  };

  const handleSetDefault = async (id: number) => {
    const res = await setDefaultCustomerAddress(id);
    if (res?.error) {
      setMsg({ type: "err", text: res.error });
      return;
    }
    router.refresh();
  };

  return (
    <div className="space-y-16">
      <section>
        <h2 className="font-serif text-[28px] sm:text-[32px] text-store-fg mb-8 font-normal">
          Account
        </h2>

        {ktpRequired && !ktpUploaded && (
          <div className="mb-6 p-4 border border-amber-200 bg-amber-50 text-amber-900 rounded-md text-[12.5px] flex flex-wrap items-center justify-between gap-3">
            <span>
              Please upload your ID (KTP) before proceeding to checkout.
            </span>
            <button
              type="button"
              onClick={() => setKtpOpen(true)}
              className="text-[11px] tracking-[0.16em] uppercase underline underline-offset-4 font-medium hover:text-amber-950 cursor-pointer"
            >
              Upload ID Now
            </button>
          </div>
        )}

        {ktpRequired && ktpUploaded && (
          <div className="mb-6 p-4 border border-green-200 bg-green-50 text-green-900 rounded-md text-[12.5px] flex flex-wrap items-center justify-between gap-3">
            <span>Your ID is uploaded. You&apos;re ready for checkout!</span>
            <Link
              href="/checkout"
              className="text-[11px] tracking-[0.16em] uppercase underline underline-offset-4 font-medium hover:text-green-950"
            >
              Continue to Checkout
            </Link>
          </div>
        )}

        {msg && (
          <div
            className={`mb-6 p-3 rounded-md text-[12px] ${
              msg.type === "ok"
                ? "bg-green-50 border border-green-200 text-green-800"
                : "bg-red-50 border border-red-200 text-red-700"
            }`}
          >
            {msg.text}
          </div>
        )}

        <form onSubmit={handleSaveProfile} className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div>
              <label className="block text-[12.5px] text-store-fg-muted mb-2">
                First Name
              </label>
              <input
                required
                value={profile.firstName}
                onChange={(e) =>
                  setProfile({ ...profile, firstName: e.target.value })
                }
                className="w-full text-[13.5px] text-store-fg bg-transparent border border-store-border-strong px-4 py-3 focus:outline-none focus:border-store-accent"
              />
            </div>
            <div>
              <label className="block text-[12.5px] text-store-fg-muted mb-2">
                Last Name
              </label>
              <input
                value={profile.lastName}
                onChange={(e) =>
                  setProfile({ ...profile, lastName: e.target.value })
                }
                className="w-full text-[13.5px] text-store-fg bg-transparent border border-store-border-strong px-4 py-3 focus:outline-none focus:border-store-accent"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div>
              <label className="block text-[12.5px] text-store-fg-muted mb-2">
                Date of Birth
              </label>
                <input
                type="date"
                value={profile.dob}
                onChange={(e) =>
                  setProfile({ ...profile, dob: e.target.value })
                }
                max={maxDob}
                className="w-full text-[13.5px] text-store-fg bg-transparent border border-store-border-strong px-4 py-3 focus:outline-none focus:border-store-accent"
              />
            </div>
            <div>
              <label className="block text-[12.5px] text-store-fg-muted mb-2">
                Email
              </label>
              <input
                disabled
                value={customer.email || ""}
                className="w-full text-[13.5px] text-store-fg-muted bg-store-bg border border-store-border px-4 py-3"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div>
              <label className="block text-[12.5px] text-store-fg-muted mb-2">
                WhatsApp Number
              </label>
              <input
                required
                value={profile.phone}
                onChange={(e) =>
                  setProfile({ ...profile, phone: e.target.value })
                }
                className="w-full text-[13.5px] text-store-fg bg-transparent border border-store-border-strong px-4 py-3 focus:outline-none focus:border-store-accent font-mono"
              />
            </div>
            <div>
              <label className="block text-[12.5px] text-store-fg-muted mb-2">
                Password
              </label>
              <input
                disabled
                type="password"
                value="••••••••"
                className="w-full text-[13.5px] text-store-fg-muted bg-store-bg border border-store-border px-4 py-3 font-mono"
              />
              <button
                type="button"
                onClick={() => setChangePwOpen(true)}
                className="block mt-2 text-[11px] tracking-[0.16em] uppercase text-store-fg-muted underline underline-offset-4 hover:text-store-fg cursor-pointer"
              >
                Change Password
              </button>
            </div>
          </div>

          <div className="pt-2">
            <label className="block text-[12.5px] text-store-fg-muted mb-2">
              ID (KTP)
            </label>
            {ktpUploaded ? (
              <div className="border border-store-border bg-store-bg px-5 py-4 flex items-center justify-between gap-4 max-w-[560px]">
                <div>
                  <p className="text-[13px] text-store-fg">
                    ID uploaded — status:{" "}
                    <strong>
                      {friendlyStatus(latestKtp?.status || customer.status)}
                    </strong>
                  </p>
                  <p className="text-[11.5px] text-store-fg-muted mt-0.5">
                    {latestKtp?.created_at
                      ? `Uploaded ${new Date(latestKtp.created_at).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}`
                      : "Awaiting admin review"}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setKtpOpen(true)}
                  className="text-[11px] tracking-[0.16em] uppercase text-store-fg-muted underline underline-offset-4 hover:text-store-fg cursor-pointer whitespace-nowrap"
                >
                  Replace
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setKtpOpen(true)}
                className="w-full max-w-[560px] border border-dashed border-store-fg/30 hover:border-store-accent py-10 px-6 transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-center gap-3 text-store-fg-muted">
                  <Upload className="w-5 h-5" strokeWidth={1.5} />
                  <span className="text-[13px] tracking-wide">
                    Upload Your ID (KTP) Photo Here
                  </span>
                </div>
              </button>
            )}
          </div>

          <div className="pt-4">
            <button
              type="submit"
              disabled={saving}
              className="px-10 py-3 bg-store-accent text-white text-[11px] tracking-[0.22em] uppercase font-medium hover:bg-store-accent-hover transition-colors disabled:opacity-50 cursor-pointer"
            >
              {saving ? "Saving…" : "Save Changes"}
            </button>
          </div>
        </form>
      </section>

      <section>
        <div className="flex items-center justify-between gap-4 mb-8">
          <h2 className="font-serif text-[28px] sm:text-[32px] text-store-fg font-normal">
            Address
          </h2>
          <button
            type="button"
            onClick={() => openAddressModal()}
            className="px-5 py-2.5 bg-store-accent text-white text-[10.5px] tracking-[0.2em] uppercase font-medium hover:bg-store-accent-hover transition-colors cursor-pointer"
          >
            + Add New Address
          </button>
        </div>

        {addresses.length === 0 ? (
          <p className="text-[13px] text-store-fg-muted">
            No saved addresses yet.
          </p>
        ) : (
          <div className="space-y-4">
            {addresses.map((addr) => (
              <AddressRow
                key={addr.id}
                address={addr}
                onEdit={() => openAddressModal(addr)}
                onDelete={() => handleDeleteAddress(addr.id)}
                onSetDefault={() => handleSetDefault(addr.id)}
              />
            ))}
          </div>
        )}
      </section>

      <ChangePasswordModal
        isOpen={changePwOpen}
        onClose={() => setChangePwOpen(false)}
      />

      <AddressModal
        isOpen={addressModalOpen}
        onClose={() => {
          setAddressModalOpen(false);
          setEditingAddress(null);
        }}
        initial={editingAddress}
        onSaved={() => router.refresh()}
      />

      <IdVerificationModal
        isOpen={ktpOpen}
        onClose={() => setKtpOpen(false)}
        onProceed={() => {
          setKtpOpen(false);
          router.refresh();
        }}
        mode="account"
        hasExistingId={ktpUploaded}
      />
    </div>
  );
}

function AddressRow({
  address,
  onEdit,
  onDelete,
  onSetDefault,
}: {
  address: Address;
  onEdit: () => void;
  onDelete: () => void;
  onSetDefault: () => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onOutside = (e: MouseEvent | TouchEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("mousedown", onOutside);
    document.addEventListener("touchstart", onOutside);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onOutside);
      document.removeEventListener("touchstart", onOutside);
      window.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  return (
    <div className="border border-store-border bg-transparent px-6 py-5">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-3 mb-2">
            <p className="text-[14px] text-store-fg font-medium">
              {address.label}
            </p>
            {address.is_default && (
              <span className="text-[9.5px] tracking-wider uppercase bg-store-accent text-white px-2 py-0.5">
                Default
              </span>
            )}
          </div>
          <p className="text-[12.5px] text-store-fg-muted leading-snug">
            {address.street_address}
            <br />
            {address.city}
            {address.postal_code ? `, ${address.postal_code}` : ""}
          </p>
        </div>

        <div className="flex items-center gap-3 flex-shrink-0">
          {!address.is_default && (
            <button
              type="button"
              onClick={onSetDefault}
              className="px-4 py-2 bg-store-accent text-white text-[10.5px] tracking-[0.16em] uppercase font-medium hover:bg-store-accent-hover transition-colors cursor-pointer whitespace-nowrap"
            >
              Set as Default
            </button>
          )}

          <div ref={menuRef} className="relative">
            <button
              type="button"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((v) => !v)}
              className="px-4 py-2 border border-store-border-strong text-[10.5px] tracking-[0.16em] uppercase text-store-fg-muted hover:text-store-fg transition-colors cursor-pointer flex items-center gap-1.5"
            >
              More
              <ChevronDown className="w-3 h-3" strokeWidth={1.6} />
            </button>
            {menuOpen && (
              <div className="absolute right-0 top-full mt-1 w-32 bg-store-bg border border-store-border-strong shadow-lg z-20">
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onEdit();
                  }}
                  className="block w-full text-left px-4 py-2.5 text-[11px] tracking-wide text-store-fg-muted hover:text-store-fg hover:bg-store-hover/40 cursor-pointer"
                >
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onDelete();
                  }}
                  className="block w-full text-left px-4 py-2.5 text-[11px] tracking-wide text-red-600 hover:bg-red-50 cursor-pointer"
                >
                  Delete
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
