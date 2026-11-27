"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Blocks, Car, CirclePlus, Home, Send } from "lucide-react";
import { useAuth } from "@/lib/auth";

const items = [
  { href: "/", label: "Home", icon: Home },
  { href: "/cars", label: "Cars", icon: Car },
  { href: "/sell", label: "Sell", icon: CirclePlus, center: true },
  { href: "/messages", label: "Messages", icon: Send },
  { href: "/account", label: "More", icon: Blocks },
];

export function BottomNav() {
  const pathname = usePathname();
  const { unread } = useAuth();
  const hidden = pathname === "/login" || pathname === "/signup" || /^\/cars\/[a-f0-9]{24}$/.test(pathname);
  if (hidden) return null;

  const dark = pathname === "/";
  const active = (href: string) => {
    if (href === "/") return pathname === "/";
    if (href === "/cars") return pathname === "/cars" || pathname.startsWith("/cars/") && pathname !== "/sell";
    if (href === "/account") return ["/account", "/favorites", "/notifications", "/analytics", "/admin"].some((p) => pathname.startsWith(p));
    return pathname.startsWith(href);
  };

  return (
    <nav
      className={`fixed bottom-0 left-1/2 z-40 w-full max-w-[460px] -translate-x-1/2 border-t pb-[env(safe-area-inset-bottom)] ${
        dark ? "border-white/15 bg-ink" : "border-black/10 bg-white"
      }`}
    >
      <div className="grid grid-cols-5">
        {items.map((item) => {
          const isActive = active(item.href);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`relative flex flex-col items-center gap-1 pb-2 pt-2.5 text-[10.5px] font-semibold transition ${
                dark ? (isActive ? "text-white" : "text-white/60") : isActive ? "text-ink" : "text-ink/60"
              }`}
            >
              <span className="relative">
                {item.center ? (
                  <span
                    className={`grid size-9 place-items-center rounded-full ${
                      dark ? "border border-white/70 bg-ink" : "bg-ink text-white"
                    }`}
                  >
                    <Icon className="size-[18px]" strokeWidth={2.2} />
                  </span>
                ) : (
                  <Icon className="size-[21px]" strokeWidth={isActive ? 2.4 : 1.9} />
                )}
                {item.href === "/messages" && unread.messages > 0 && (
                  <span className="absolute -right-2.5 -top-1 grid size-4 place-items-center rounded-full bg-[#e8352b] text-[9px] font-bold text-white">
                    {unread.messages > 9 ? "9+" : unread.messages}
                  </span>
                )}
              </span>
              <span>{item.label}</span>
              <span className={`h-[3px] w-8 rounded-full ${isActive ? (dark ? "bg-white" : "bg-ink") : "bg-transparent"}`} />
            </Link>
          );
        })}
      </div>
      <a
        href="https://blobewebsite.blobeinc.workers.dev"
        target="_blank"
        rel="noopener noreferrer"
        className={`block pb-1 text-center text-[8px] font-semibold leading-tight hover:underline ${
          dark ? "text-green-400" : "text-green-600"
        }`}
      >
        Powered by Blobe Inc
      </a>
    </nav>
  );
}
