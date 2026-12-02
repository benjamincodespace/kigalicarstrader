"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CarFront, CirclePlus, Home, Send, Settings } from "lucide-react";
import { motion, useReducedMotion } from "framer-motion";

const items = [
  { href: "/", label: "Home", icon: Home },
  { href: "/cars", label: "Cars", icon: CarFront },
  { href: "/sell", label: "Sell", icon: CirclePlus, center: true },
  { href: "/messages", label: "Messages", icon: Send },
  { href: "/account", label: "More", icon: Settings },
];

// How long the page has to stand still before the bar slides back in.
const REST_DELAY = 300;
// Ignore the tiny scroll jitter a trackpad produces mid-gesture.
const MIN_DELTA = 6;

export function BottomNav() {
  const pathname = usePathname();
  const reduceMotion = useReducedMotion();
  const [hidden, setHidden] = useState(false);
  const settle = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let lastY = window.scrollY;

    const onScroll = () => {
      const y = window.scrollY;
      const delta = y - lastY;

      if (Math.abs(delta) >= MIN_DELTA) {
        lastY = y;
        // Slide away while travelling down the page, come back on the way up.
        if (delta > 0 && y > 96) setHidden(true);
        else if (delta < 0) setHidden(false);
      }

      // The moment the page stops moving, the bar returns.
      if (settle.current) clearTimeout(settle.current);
      settle.current = setTimeout(() => setHidden(false), REST_DELAY);
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (settle.current) clearTimeout(settle.current);
    };
  }, []);

  useEffect(() => {
    setHidden(false);
  }, [pathname]);

  const hiddenRoute =
    pathname === "/login" || pathname === "/signup" || /^\/cars\/[a-f0-9]{24}$/.test(pathname);
  if (hiddenRoute) return null;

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
    <motion.nav
      initial={false}
      animate={{
        x: "-50%",
        y: hidden && !reduceMotion ? "140%" : "0%",
        opacity: hidden && !reduceMotion ? 0 : 1,
        scale: hidden && !reduceMotion ? 0.96 : 1,
      }}
      transition={
        reduceMotion
          ? { duration: 0 }
          : { type: "spring", stiffness: 420, damping: 34, mass: 0.9, opacity: { duration: 0.22 } }
      }
      className={`fixed bottom-0 left-1/2 z-40 w-full max-w-[460px] border-t pb-[env(safe-area-inset-bottom)] backdrop-blur-2xl backdrop-saturate-[1.8] will-change-transform sm:max-w-[600px] md:bottom-5 md:max-w-[600px] md:rounded-full md:border md:px-3 md:py-1 md:shadow-[0_12px_36px_rgba(0,0,0,0.22),inset_0_1px_0_rgba(255,255,255,0.55)] ${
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
              className={`relative flex flex-col items-center gap-1 py-2.5 text-[10.5px] font-semibold transition md:py-2 md:text-[10.5px] ${
                item.center ? "-mt-7 md:-mt-9" : ""
              } ${
                dark ? (isActive ? "text-white" : "text-white/60") : isActive ? "text-ink" : "text-ink/60"
              }`}
            >
              <span className="relative">
                {item.center ? (
                  <span
                    className={`grid size-[52px] place-items-center rounded-full bg-ink text-white shadow-[0_10px_26px_rgba(0,0,0,0.35)] ring-[5px] ring-white transition-transform active:scale-95 md:size-[48px] ${
                      dark ? "shadow-[0_10px_26px_rgba(0,0,0,0.6)] ring-white/85" : ""
                    }`}
                  >
                    <Icon className="size-7" strokeWidth={2} />
                  </span>
                ) : (
                  <Icon className="size-[21px] md:size-[20px]" strokeWidth={isActive ? 2.4 : 1.9} />
                )}
              </span>
              <span>{item.label}</span>
              <span
                className={`absolute bottom-1.5 left-1/2 h-[3px] w-8 -translate-x-1/2 rounded-full md:bottom-[3px] ${
                  isActive ? (dark ? "bg-white" : "bg-ink") : "bg-transparent"
                }`}
              />
            </Link>
          );
        })}
      </div>
    </motion.nav>
  );
}
