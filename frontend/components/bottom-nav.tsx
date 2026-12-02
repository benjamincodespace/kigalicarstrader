"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Car, CirclePlus, Home, Send, Settings } from "lucide-react";
import { useAuth } from "@/lib/auth";

const items = [
  { href: "/", label: "Home", icon: Home },
  { href: "/cars", label: "Cars", icon: Car },
  { href: "/sell", label: "Sell", icon: CirclePlus, center: true },
  { href: "/messages", label: "Messages", icon: Send },
  { href: "/account", label: "More", icon: Settings },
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
    if (href === "/account")
      return ["/account", "/favorites", "/dislikes", "/notifications", "/analytics", "/admin"].some((p) =>
        pathname.startsWith(p),
      );
    return pathname.startsWith(href);
  };

  return (
    <nav
      className={`fixed bottom-0 left-1/2 z-40 w-full max-w-[460px] -translate-x-1/2 border-t pb-[env(safe-area-inset-bottom)] backdrop-blur-2xl backdrop-saturate-[1.8] sm:max-w-[600px] md:bottom-5 md:max-w-[600px] md:rounded-full md:border md:px-3 md:py-1.5 md:shadow-[0_12px_36px_rgba(0,0,0,0.22),inset_0_1px_0_rgba(255,255,255,0.55)] ${
        dark ? "border-white/15 bg-ink/65" : "border-white/50 bg-white/60"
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
              className={`relative flex flex-col items-center gap-1 py-2.5 text-[10.5px] font-semibold transition md:gap-1.5 md:py-3.5 md:text-[11.5px] ${
                item.center ? "-mt-7 md:-mt-10" : ""
              } ${
                dark ? (isActive ? "text-white" : "text-white/60") : isActive ? "text-ink" : "text-ink/60"
              }`}
            >
              <span className="relative">
                {item.center ? (
                  <span
                    className={`grid size-[52px] place-items-center rounded-full bg-ink text-white shadow-[0_10px_26px_rgba(0,0,0,0.35)] ring-[5px] ring-white transition-transform active:scale-95 md:size-[56px] ${
                      dark ? "shadow-[0_10px_26px_rgba(0,0,0,0.6)] ring-white/85" : ""
                    }`}
                  >
                    <Icon className="size-7" strokeWidth={2} />
                  </span>
                ) : (
                  <Icon className="size-[21px] md:size-[23px]" strokeWidth={isActive ? 2.4 : 1.9} />
                )}
                {item.href === "/messages" && unread.messages > 0 && (
                  <span className="absolute -right-2.5 -top-1 grid size-4 place-items-center rounded-full bg-[#e8352b] text-[9px] font-bold text-white">
                    {unread.messages > 9 ? "9+" : unread.messages}
                  </span>
                )}
              </span>
              <span>{item.label}</span>
              <span
                className={`absolute bottom-1.5 left-1/2 h-[3px] w-8 -translate-x-1/2 rounded-full md:bottom-2 ${
                  isActive ? (dark ? "bg-white" : "bg-ink") : "bg-transparent"
                }`}
              />
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
