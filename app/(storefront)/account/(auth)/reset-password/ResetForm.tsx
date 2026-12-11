"use client";

import { useState } from "react";
import Link from "next/link";
import { WHATSAPP_ADMINS, CONTACT_EMAIL } from "@/lib/business/contactInfo";

export default function ResetForm() {
  const [email, setEmail] = useState("");
  const [submittedEmail, setSubmittedEmail] = useState<string | null>(null);
  const [error, setError] = useState("");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = email.trim().toLowerCase();
    if (!clean || !clean.includes("@")) {
      setError("Please enter a valid email address.");
      return;
    }
    setError("");
    setSubmittedEmail(clean);
  };

  if (submittedEmail) {
    const waText = encodeURIComponent(
      `Hi KORA! I'd like to reset the password for my account (${submittedEmail}).`,
    );
    return (
      <div className="space-y-6 text-center border border-store-border-strong bg-[#F1EFE1] p-6 sm:p-8">
        <h2 className="font-serif text-[22px] text-store-fg font-normal">
          Continue via WhatsApp
        </h2>
        <p className="text-[12.5px] text-store-fg-muted leading-relaxed">
          For security, our concierge team verifies and resets passwords
          directly. Message us on WhatsApp with your registered email{" "}
          <strong className="text-store-fg font-mono">{submittedEmail}</strong>:
        </p>

        <div className="space-y-2.5 pt-1">
          {WHATSAPP_ADMINS.map((admin) => (
            <a
              key={admin.label}
              href={`${admin.waUrl}?text=${waText}`}
              target="_blank"
              rel="noreferrer"
              className="block w-full py-3 bg-store-accent text-white text-[11px] tracking-[0.2em] uppercase font-medium hover:bg-store-accent-hover transition-colors"
            >
              WhatsApp {admin.label} ({admin.name})
            </a>
          ))}
        </div>

        <p className="text-[11.5px] text-store-fg-muted leading-relaxed pt-2">
          Or email us at{" "}
          <a
            href={`mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent("KORA Password Reset")}&body=${waText}`}
            className="text-store-fg underline underline-offset-4 hover:text-store-accent"
          >
            {CONTACT_EMAIL}
          </a>
          .
        </p>

        <div className="pt-2 flex justify-center gap-6">
          <button
            type="button"
            onClick={() => setSubmittedEmail(null)}
            className="text-[11px] tracking-[0.16em] uppercase text-store-fg-muted underline underline-offset-4 hover:text-store-fg cursor-pointer"
          >
            Use Different Email
          </button>
          <Link
            href="/account/login"
            className="text-[11px] tracking-[0.16em] uppercase text-store-fg-muted underline underline-offset-4 hover:text-store-fg"
          >
            Back to Login
          </Link>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {error && (
        <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-md text-[12px]">
          {error}
        </div>
      )}

      <div>
        <label className="block text-[12.5px] text-store-fg-muted mb-2">
          Email
        </label>
        <input
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="johndoe@gmail.com"
          autoComplete="email"
          className="w-full text-[13.5px] text-store-fg bg-transparent border border-store-border-strong px-4 py-3 focus:outline-none focus:border-store-accent"
        />
      </div>

      <div className="pt-4 flex justify-center gap-3">
        <button
          type="submit"
          className="px-10 py-3.5 bg-store-accent text-white text-[11px] tracking-[0.22em] uppercase font-medium hover:bg-store-accent-hover transition-colors cursor-pointer"
        >
          Continue
        </button>
        <Link
          href="/account/login"
          className="px-10 py-3.5 border border-store-fg text-store-fg text-[11px] tracking-[0.22em] uppercase font-medium hover:bg-store-hover/50 transition-colors"
        >
          Cancel
        </Link>
      </div>
    </form>
  );
}
