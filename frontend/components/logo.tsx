import Link from "next/link";

export function Logo({ size = "md" }: { size?: "sm" | "md" }) {
  const sm = size === "sm";
  return (
    <Link
      href="/"
      aria-label="Kigali Car's Trade home"
      className="inline-flex flex-col items-center leading-none text-current"
    >
      <svg
        viewBox="0 0 168 26"
        className={sm ? "h-4 w-24" : "h-6 w-36"}
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        aria-hidden
      >
        <path d="M6 23C24 12 52 4 84 4c26 0 46 7 62 19" opacity=".95" />
        <path d="M30 22c14-7 30-10 46-10 16 0 30 3 44 10" opacity=".45" />
        <path d="M4 24h160" opacity=".25" />
      </svg>
      <span
        className={
          sm
            ? "mt-1 text-[13px] font-extrabold tracking-[-0.02em]"
            : "mt-1.5 text-[19px] font-extrabold tracking-[-0.03em]"
        }
      >
        KIGALI CAR&apos;S TRADE
      </span>
      <span className={sm ? "mt-1 flex items-center gap-1.5 text-[6.5px]" : "mt-1.5 flex items-center gap-2 text-[8px]"}>
        <span className="h-px w-6 bg-current opacity-40" />
        <span className="font-semibold uppercase tracking-[0.24em] opacity-80">Buy</span>
        <span className="opacity-50">•</span>
        <span className="font-semibold uppercase tracking-[0.24em] opacity-80">Sell</span>
        <span className="opacity-50">•</span>
        <span className="font-semibold uppercase tracking-[0.24em] opacity-80">Trade</span>
        <span className="h-px w-6 bg-current opacity-40" />
      </span>
    </Link>
  );
}
