import Link from "next/link";
import { WHATSAPP_ADMINS, CONTACT_EMAIL } from "@/lib/business/contactInfo";

export const metadata = {
  title: "Password Reset | KORA",
};

export default function ResetSentPage() {
  return (
    <div className="w-full bg-store-bg">
      <div className="max-w-[480px] mx-auto px-6 py-24 sm:py-32 text-center">
        <h1 className="font-serif text-[32px] sm:text-[40px] text-store-fg font-normal tracking-[0.01em] mb-4">
          Password Reset Assistance
        </h1>
        <p className="text-[13px] text-store-fg-muted mb-8 leading-relaxed">
          Message our concierge team on WhatsApp or email{" "}
          <a
            href={`mailto:${CONTACT_EMAIL}`}
            className="text-store-fg underline underline-offset-4 hover:text-store-accent"
          >
            {CONTACT_EMAIL}
          </a>{" "}
          with your registered email so we can verify your account and reset
          your password.
        </p>

        <div className="space-y-2.5 max-w-[320px] mx-auto mb-10">
          {WHATSAPP_ADMINS.map((admin) => (
            <a
              key={admin.label}
              href={`${admin.waUrl}?text=${encodeURIComponent("Hi KORA! I'd like to reset my account password.")}`}
              target="_blank"
              rel="noreferrer"
              className="block w-full py-3 bg-store-accent text-white text-[11px] tracking-[0.2em] uppercase font-medium hover:bg-store-accent-hover transition-colors"
            >
              WhatsApp {admin.label} ({admin.name})
            </a>
          ))}
        </div>

        <Link
          href="/account/login"
          className="inline-block px-10 py-3.5 border border-store-fg text-store-fg text-[11px] tracking-[0.22em] uppercase font-medium hover:bg-store-hover/50 transition-colors"
        >
          Back to Login
        </Link>
      </div>
    </div>
  );
}
