import Image from "next/image";
import {
  WeddingIcon,
  BirthdayIcon,
  BridalShowerIcon,
  GraduationIcon,
  DateNightIcon,
  WhatsAppIcon,
  EmailIcon,
  InstagramIcon,
} from "@/components/icons";
import { getOperatingHours } from "@/lib/settings/businessInfo.server";
import { formatOperatingHoursLines } from "@/lib/settings/businessInfo";
import {
  BRAND_NAME,
  CONTACT_EMAIL,
  GOOGLE_MAPS_URL,
  INSTAGRAM_URL,
  SHOWROOM_ADDRESS,
  WHATSAPP_ADMINS,
} from "@/lib/business/contactInfo";

export const metadata = {
  title: "About KORA",
  description:
    "KORA was created to help you show up to every special occasion feeling confident and beautifully dressed — without the need to buy a new dress for every moment.",
};

const OCCASIONS = [
  { Icon: WeddingIcon, label: "Weddings" },
  { Icon: BirthdayIcon, label: "Birthdays" },
  { Icon: BridalShowerIcon, label: "Bridal Showers" },
  { Icon: GraduationIcon, label: "Graduations" },
  { Icon: DateNightIcon, label: "Date Nights" },
];

export default async function AboutPage() {
  const hours = await getOperatingHours();
  const hoursLines = formatOperatingHoursLines(hours);
  const instagramHandle = `@${INSTAGRAM_URL.replace(/\/+$/, "").split("/").pop() || "daysinkora"}`;

  return (
    <div className="w-full">
      {/* Hero — data-preload gates PageLoader on this image (LCP). */}
      <section className="relative w-full min-h-[440px] sm:min-h-[560px] lg:min-h-[640px] flex items-center justify-center overflow-hidden">
        <Image
          src="/images/about/hero.jpg"
          alt=""
          fill
          priority
          data-preload=""
          sizes="100vw"
          className="object-cover"
          style={{ objectPosition: "center 40%" }}
        />
        <div className="absolute inset-0 bg-black/15" />

        <div className="relative z-10 max-w-[900px] mx-auto px-6 sm:px-10 text-center">
          <h1 className="font-serif font-normal text-white tracking-[0.005em] leading-[1.35] text-[26px] sm:text-[34px] lg:text-[42px]">
            KORA was created to help you show up to{" "}
            <em className="italic uppercase">every special occasion</em> feeling{" "}
            <em className="italic uppercase">confident</em> and{" "}
            <em className="italic uppercase">beautifully dressed</em> without
            the need to buy a new dress for{" "}
            <em className="italic uppercase">every moment</em>
          </h1>
        </div>
      </section>

      <section className="w-full bg-store-bg py-20 sm:py-24 px-6">
        <div className="max-w-[1200px] mx-auto text-center">
          <h2 className="font-serif text-[30px] sm:text-[40px] font-normal tracking-[0.01em] text-store-fg leading-tight mb-3">
            For the girl with a full calendar
          </h2>
          <p className="text-[13px] text-store-fg-muted mb-14">
            Because the best pieces deserve more than one story 🤍
          </p>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-x-6 gap-y-12">
            {OCCASIONS.map(({ Icon, label }) => (
              <div key={label} className="flex flex-col items-center gap-5">
                <Icon className="w-14 h-14 text-store-accent" />
                <span className="text-[12.5px] text-store-fg tracking-wide">
                  {label}
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="w-full bg-store-bg pb-20 sm:pb-24 px-6">
        <div className="max-w-[1200px] mx-auto">
          <div className="relative w-full aspect-[1400/440] overflow-hidden mb-14">
            <Image
              src="/images/about/showroom.jpg"
              alt="KORA showroom on Jl. Darmawangsa VI"
              fill
              sizes="(max-width: 1200px) 100vw, 1200px"
              className="object-cover"
              style={{ objectPosition: "center" }}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-10 sm:gap-8 text-center sm:text-left">
            <h3 className="font-serif text-[26px] sm:text-[30px] text-store-fg font-normal leading-tight">
              Showroom
              <br />
              Location
            </h3>

            <div>
              <p className="font-serif text-[17px] text-store-fg mb-2">
                {BRAND_NAME} (Level 4)
              </p>
              <a
                href={GOOGLE_MAPS_URL}
                target="_blank"
                rel="noreferrer"
                className="text-[12.5px] text-store-fg-muted leading-relaxed hover:text-store-fg transition-colors whitespace-pre-line inline-block"
              >
                {SHOWROOM_ADDRESS}
              </a>
            </div>

            <div>
              <p className="font-serif text-[17px] text-store-fg mb-2">
                Working Hours
              </p>
              <div className="text-[12.5px] text-store-fg-muted leading-relaxed space-y-0.5">
                {hoursLines.map((line) => (
                  <p key={line}>{line}</p>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="w-full bg-sand py-20 sm:py-24 px-6">
        <div className="max-w-[1100px] mx-auto text-center">
          <h2 className="font-serif text-[30px] sm:text-[38px] text-store-fg mb-3 font-normal">
            Contact Us
          </h2>
          <p className="text-[12.5px] text-store-fg-muted mb-14 max-w-md mx-auto leading-relaxed">
            Have a question or need help with a booking? Message us on WhatsApp
            — we&apos;re happy to help.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-14">
            <div className="flex flex-col items-center gap-4">
              <WhatsAppIcon className="w-10 h-10 text-store-accent" />
              <p className="font-serif text-[17px] text-store-fg">WhatsApp</p>
              <div className="text-[12px] text-store-fg-muted leading-relaxed space-y-1">
                {WHATSAPP_ADMINS.map((admin) => (
                  <p key={admin.label}>
                    {admin.label} ({admin.name}):{" "}
                    <a
                      href={admin.waUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="hover:text-store-fg underline underline-offset-2"
                    >
                      {admin.display}
                    </a>
                  </p>
                ))}
              </div>
            </div>

            <div className="flex flex-col items-center gap-4">
              <EmailIcon className="w-10 h-10 text-store-accent" />
              <p className="font-serif text-[17px] text-store-fg">Email</p>
              <a
                href={`mailto:${CONTACT_EMAIL}`}
                className="text-[12px] text-store-fg-muted underline underline-offset-2 hover:text-store-fg"
              >
                {CONTACT_EMAIL}
              </a>
            </div>

            <div className="flex flex-col items-center gap-4">
              <InstagramIcon className="w-10 h-10 text-store-accent" />
              <p className="font-serif text-[17px] text-store-fg">Instagram</p>
              <a
                href={INSTAGRAM_URL}
                target="_blank"
                rel="noreferrer"
                className="text-[12px] text-store-fg-muted underline underline-offset-2 hover:text-store-fg"
              >
                {instagramHandle}
              </a>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
