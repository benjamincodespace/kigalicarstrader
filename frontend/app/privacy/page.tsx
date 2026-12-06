import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Lock } from "lucide-react";
import { DEFAULT_SITE_CONTACT, SITE_NAME } from "@/lib/seo";

export const metadata: Metadata = {
  title: "Privacy policy",
  description:
    "What Kigali Car's Trade collects, where it is stored, how long it is kept and how to have it removed.",
  alternates: { canonical: "/privacy" },
};

const sections: { title: string; body: string[] }[] = [
  {
    title: "1. Scope",
    body: [
      `This policy explains what ${SITE_NAME} does with personal data when you use the website or the app. It follows Rwanda's Law No. 058/2021 on the protection of personal data and with the choices we offer you on the site.`,
    ],
  },
  {
    title: "2. What we collect",
    body: [
      "Account details you type in: name, phone number, email address, location and, if you upload one, a profile photo.",
      "Activity needed for the features you use: the cars you save or hide, your notification preference, the reviews you write, and the enquiries you send to our team.",
      "Basic technical records from our servers, such as the pages requested and the browser used, so we can keep the site fast and spot abuse.",
    ],
  },
  {
    title: "3. Information stored on your device",
    body: [
      "Your language, your preferred currency, the new-cars notification switch and any cars saved while you were signed out are kept in your browser's local storage. They stay on your device, are used only to make the site remember your choices, and disappear when you clear the site data.",
    ],
  },
  {
    title: "4. Cookies and sign-in",
    body: [
      "We do not run advertising or tracking cookies. The site stores a sign-in token so you stay logged in; it is used only to talk to our own API and is removed when you sign out.",
    ],
  },
  {
    title: "5. Third-party content and links",
    body: [
      "Clips in the Shorts tab are played from a third-party video service, and the Messages page links to WhatsApp, Facebook, TikTok, Telegram and X. That video service loads inside the tab, and it and those other services may set their own cookies and see that you came from our site; their policies apply, not ours.",
    ],
  },
  {
    title: "6. How we use your information",
    body: [
      "To run your account, show the listings, remember your preferences, answer your questions on WhatsApp or by phone, send the alerts you asked for, and keep the service secure.",
      "We do not sell your data, and we do not use it for advertising or profiling beyond the simple car-recommendation preferences kept on your device.",
    ],
  },
  {
    title: "7. Who can see it",
    body: [
      "Our administrators can see the details needed to answer you and manage listings. Our hosting and database providers process the data on our instructions. We may disclose data where Rwandan law requires it, and nothing else is shared with third parties.",
    ],
  },
  {
    title: "8. How long we keep it",
    body: [
      "Account data and listings are kept while your account is active. Enquiries are kept long enough to deal with them and to keep a record of sales. When you ask us to delete your account, we remove the personal data that is not needed for a legal or accounting obligation.",
    ],
  },
  {
    title: "9. Your rights",
    body: [
      `You can ask to see the data we hold about you, correct it, or have it deleted, and you can change your language, currency and notification choices at any time in Settings. To make a request, call or WhatsApp ${DEFAULT_SITE_CONTACT.phoneDisplay}.`,
    ],
  },
  {
    title: "10. Security",
    body: [
      "Passwords are stored hashed, access to the database is limited to the team, and traffic between your device and the site is served over HTTPS. No system is perfect, so please use a password you do not reuse elsewhere.",
    ],
  },
  {
    title: "11. Children",
    body: [
      "The site is intended for people aged 18 and over. We do not knowingly collect data from children.",
    ],
  },
  {
    title: "12. Changes and contact",
    body: [
      `If this policy changes, the new version appears on this page with a new date. Questions about your data: call or WhatsApp ${DEFAULT_SITE_CONTACT.phoneDisplay}.`,
    ],
  },
];

export default function PrivacyPage() {
  return (
    <main className="app-column bg-[#F4F4F5] pb-24">
      <header className="flex items-center gap-3 bg-ink px-4 py-4 text-white">
        <Link href="/settings" aria-label="Back to settings" className="grid size-8 place-items-center">
          <ArrowLeft className="size-5" />
        </Link>
        <h1 className="flex-1 text-center text-[16px] font-extrabold tracking-[-0.02em]">Privacy policy</h1>
        <Lock className="size-5" />
      </header>

      <article className="px-3.5 pt-4 md:px-6 md:pt-6 lg:px-8">
        <div className="rounded-2xl bg-white p-5 md:p-6 lg:max-w-[860px]">
          <p className="text-[9.5px] font-semibold uppercase tracking-wide text-ink/40">Last updated 4 December 2026</p>

          <div className="mt-4 space-y-5 text-[11.5px] leading-relaxed text-ink/70">
            {sections.map((section) => (
              <section key={section.title}>
                <h2 className="text-[13px] font-extrabold text-ink">{section.title}</h2>
                {section.body.map((paragraph) => (
                  <p key={paragraph} className="mt-1.5">
                    {paragraph}
                  </p>
                ))}
              </section>
            ))}
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-ink/5 pt-4">
            <Link
              href="/terms"
              className="inline-flex h-9 items-center rounded-full bg-ink px-4 text-[11px] font-bold text-white"
            >
              Terms of service
            </Link>
            <Link
              href="/settings"
              className="inline-flex h-9 items-center rounded-full border border-ink/15 px-4 text-[11px] font-bold text-ink/70"
            >
              Back to settings
            </Link>
          </div>
        </div>
      </article>
    </main>
  );
}
