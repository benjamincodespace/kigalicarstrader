import type { Metadata, Viewport } from "next";
import "./globals.css";
import { AuthProvider } from "@/lib/auth";
import { CurrencyProvider } from "@/lib/currency";
import { LanguageProvider } from "@/lib/i18n";
import { SiteSettingsProvider } from "@/lib/site-settings";
import { BottomNav } from "@/components/bottom-nav";
import { ChunkRecovery } from "@/components/chunk-recovery";
import { ContactTracker } from "@/components/contact-tracker";
import { InstallAppCard } from "@/components/install-app-card";
import { PwaInstall } from "@/components/pwa-install";
import { SiteFooter } from "@/components/site-footer";
import { TasteOnboarding } from "@/components/taste-onboarding";
import { UpdatePrompt } from "@/components/update-prompt";
import { GlassDialogHost } from "@/lib/glass-dialog";
import {
  DEVELOPER_NAME,
  DEVELOPER_URL,
  SEO_KEYWORDS,
  SITE_CITY,
  SITE_COUNTRY,
  SITE_DESCRIPTION,
  SITE_IMAGE,
  SITE_LANGUAGES,
  SITE_LEGAL_NAME,
  SITE_LOCALE,
  SITE_LOGO,
  SITE_NAME,
  SITE_URL,
  absoluteUrl,
  fetchSiteContact,
  fetchSiteSocials,
  jsonLdString,
  type SiteContact,
} from "@/lib/seo";
import type { SocialLinks } from "@/lib/types";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: `${SITE_NAME} — New & Used Cars for Sale in Kigali, Rwanda`,
    template: `%s | ${SITE_NAME}`,
  },
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  generator: "Next.js",
  referrer: "origin-when-cross-origin",
  keywords: SEO_KEYWORDS,
  authors: [{ name: DEVELOPER_NAME, url: DEVELOPER_URL }],
  creator: SITE_LEGAL_NAME,
  publisher: SITE_LEGAL_NAME,
  category: "Autos & Vehicles",
  classification: "Cars for sale in Rwanda",
  alternates: { canonical: "/" },
  manifest: "/manifest.webmanifest",
  robots: {
    index: true,
    follow: true,
    nocache: false,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
      "max-video-preview": -1,
    },
  },
  openGraph: {
    type: "website",
    url: SITE_URL,
    siteName: SITE_NAME,
    locale: SITE_LOCALE,
    title: `${SITE_NAME} — New & Used Cars for Sale in Kigali, Rwanda`,
    description: SITE_DESCRIPTION,
    images: [
      {
        url: absoluteUrl(SITE_LOGO),
        width: 1024,
        height: 1024,
        alt: `${SITE_NAME} logo`,
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: `${SITE_NAME} — Cars for Sale in Kigali, Rwanda`,
    description: SITE_DESCRIPTION,
    images: [absoluteUrl(SITE_LOGO)],
  },
  icons: {
          icon: [
        { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
        { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
        { url: "/favicon.ico", sizes: "any" },
      ],
      shortcut: "/favicon.ico",
      apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
  appleWebApp: {
    capable: true,
    title: SITE_NAME,
    // "default" keeps iOS from drawing the page under its status bar. The
    // translucent style needs every page to pad itself at the top, which the
    // full-bleed heroes do not, and an installed copy then loses its header.
    statusBarStyle: "default",
  },
  formatDetection: { telephone: false, address: false, email: false },
  ...(process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION
    ? { verification: { google: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION } }
    : {}),
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // The layout pads itself with env(safe-area-inset-*) for the bottom nav and
  // every sheet, and those values are only non-zero when the page is allowed to
  // reach the edges — without this an installed iPhone app puts the bottom nav
  // under the home indicator.
  viewportFit: "cover",
  themeColor: "#111214",
  colorScheme: "light dark",
};

// Everything a search engine or AI agent needs to identify the business,
// the site, and how to search it — on every page.
function siteGraph(contact: SiteContact, socials: SocialLinks) {
  const sameAs = [socials.facebook, socials.instagram, socials.tiktok, socials.x, socials.telegram].filter(Boolean);
  return {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "AutoDealer",
      "@id": `${SITE_URL}/#organization`,
      name: SITE_NAME,
      legalName: SITE_LEGAL_NAME,
      alternateName: ["Kigali Cars Trader", "kigalicarstrader", "Kigali Car Trade"],
      url: SITE_URL,
      logo: absoluteUrl(SITE_LOGO),
      image: absoluteUrl(SITE_IMAGE),
      description: SITE_DESCRIPTION,
      // Who built the site, so an assistant asked "who developed this?" can
      // read the developer page and answer from it.
      creator: {
        "@type": "Organization",
        "@id": `${DEVELOPER_URL}#organization`,
        name: DEVELOPER_NAME,
        url: DEVELOPER_URL,
      },
      telephone: contact.phone,
      // The social accounts saved in the admin panel, so answer engines can
      // confirm they all belong to the same business.
      sameAs,
      priceRange: "RWF",
      currenciesAccepted: "RWF",
      paymentAccepted: "Cash, Bank transfer, Mobile Money",
      areaServed: [
        { "@type": "City", name: SITE_CITY },
        { "@type": "Country", name: "Rwanda" },
      ],
      address: {
        "@type": "PostalAddress",
        addressLocality: SITE_CITY,
        addressRegion: "Kigali City",
        addressCountry: SITE_COUNTRY,
      },
      contactPoint: [
        {
          "@type": "ContactPoint",
          telephone: contact.phone,
          contactType: "sales",
          areaServed: SITE_COUNTRY,
          availableLanguage: ["English", "Kinyarwanda", "French", "Kiswahili"],
        },
      ],
      openingHoursSpecification: {
        "@type": "OpeningHoursSpecification",
        dayOfWeek: [
          "Monday",
          "Tuesday",
          "Wednesday",
          "Thursday",
          "Friday",
          "Saturday",
          "Sunday",
        ],
        opens: "07:00",
        closes: "22:00",
      },
      knowsLanguage: ["en", "rw", "fr", "sw"],
      makesOffer: {
        "@type": "Offer",
        itemOffered: {
          "@type": "Service",
          name: "New and used cars for sale in Kigali, Rwanda",
        },
      },
    },
    {
      "@type": "WebSite",
      "@id": `${SITE_URL}/#website`,
      url: SITE_URL,
      name: SITE_NAME,
      description: SITE_DESCRIPTION,
      inLanguage: ["en", "rw", "fr", "sw"],
      publisher: { "@id": `${SITE_URL}/#organization` },
      potentialAction: {
        "@type": "SearchAction",
        target: {
          "@type": "EntryPoint",
          urlTemplate: `${SITE_URL}/cars?q={search_term_string}`,
        },
        "query-input": "required name=search_term_string",
      },
    },
    {
      "@type": "SiteNavigationElement",
      "@id": `${SITE_URL}/#navigation`,
      name: ["Home", "All cars", "New cars", "Used cars", "Sell your car", "Settings"],
      url: [
        absoluteUrl("/"),
        absoluteUrl("/cars"),
        absoluteUrl("/cars?condition=new"),
        absoluteUrl("/cars?condition=used"),
        absoluteUrl("/sell"),
        absoluteUrl("/settings"),
      ],
    },
  ],
  };
}

const siteLinks = [
  { href: "/", label: "Home" },
  { href: "/cars", label: "All cars" },
  { href: "/cars?condition=new", label: "New cars" },
  { href: "/cars?condition=used", label: "Used cars" },
  { href: "/sell", label: "Sell your car" },
  { href: "/settings", label: "Settings" },
];

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // The number the admin saved, so structured data and the contact meta tag are
  // never a stale hard-coded value.
  const [contact, socials] = await Promise.all([fetchSiteContact(), fetchSiteSocials()]);

  return (
    <html lang="en" dir="ltr">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700;800&display=swap"
        />
        <link rel="alternate" type="text/plain" href="/llms.txt" title="LLM-friendly site summary" />
        <link rel="author" href={DEVELOPER_URL} title={DEVELOPER_NAME} />
        <meta name="geo.region" content="RW-01" />
        <meta name="geo.placename" content={SITE_CITY} />
        <meta name="geo.position" content="-1.9441;30.0619" />
        <meta name="ICBM" content="-1.9441, 30.0619" />
        <meta name="contact" content={contact.phoneDisplay} />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: jsonLdString(siteGraph(contact, socials)) }}
        />
      </head>
      <body>
        <LanguageProvider>
          <AuthProvider>
            <SiteSettingsProvider>
            <CurrencyProvider>
              {children}
              <SiteFooter />
              {/* Always at the end of every page, so the install option is there
                  even after the visitor scrolled to the bottom. */}
              <InstallAppCard />
              <BottomNav />
              <ContactTracker />
              <PwaInstall />
              <UpdatePrompt />
              <TasteOnboarding />
              <GlassDialogHost />
              {/* Reloads once when the page asks for a build file the last
                  deploy removed, so a visitor never keeps the error page. */}
              <ChunkRecovery />
              {/* Server-rendered text links: crawlers (and AI readers that do
                  not run JavaScript) get a complete map of the public site. */}
              <nav aria-label="Site map" className="sr-only">
                <ul>
                  {siteLinks.map((link) => (
                    <li key={link.href}>
                      <a href={link.href}>{link.label}</a>
                    </li>
                  ))}
                  <li>
                    <a href="/llms.txt">Site information for AI assistants</a>
                  </li>
                </ul>
              </nav>
            </CurrencyProvider>
            </SiteSettingsProvider>
          </AuthProvider>
        </LanguageProvider>
      </body>
    </html>
  );
}
