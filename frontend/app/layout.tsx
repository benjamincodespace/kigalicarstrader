import type { Metadata, Viewport } from "next";
import "./globals.css";
import { AuthProvider } from "@/lib/auth";
import { BottomNav } from "@/components/bottom-nav";

export const metadata: Metadata = {
  title: {
    default: "Kigali Car's Trade — Find Your Next Car",
    template: "%s | Kigali Car's Trade",
  },
  description:
    "Buy and sell new and used cars in Kigali, Rwanda. Chat with sellers, save favourites and list your car in minutes.",
  applicationName: "Kigali Car's Trade",
  keywords: ["cars", "Kigali", "Rwanda", "buy cars", "sell cars", "automotive marketplace"],
  openGraph: {
    title: "Kigali Car's Trade",
    description: "Buy and sell new and used cars in Kigali, Rwanda.",
    type: "website",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#111214",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700;800&display=swap"
        />
      </head>
      <body>
        <AuthProvider>
          {children}
          <footer className="mx-auto w-full max-w-[460px] pb-[calc(80px+env(safe-area-inset-bottom))] pt-4 text-center">
            <a
              href="https://blobewebsite.blobeinc.workers.dev"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[10px] font-semibold text-green-600 hover:underline"
            >
              Powered by Blobe Inc
            </a>
          </footer>
          <BottomNav />
        </AuthProvider>
      </body>
    </html>
  );
}
