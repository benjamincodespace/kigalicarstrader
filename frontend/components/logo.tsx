import Link from "next/link";

export function Logo({ size = "md" }: { size?: "sm" | "md" }) {
  const sm = size === "sm";
  return (
    <Link
      href="/"
      aria-label="Kigali Car's Trade home"
      className="inline-flex flex-col items-center leading-none text-current"
    >
      {/* The shop's own mark: the two-car illustration from the brand logo. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/images/kigali-emblem.png"
        alt=""
        width={792}
        height={278}
        className={`w-auto rounded-[7px] shadow-[0_2px_10px_rgba(0,0,0,0.18)] ${
          sm ? "h-7" : "h-9"
        }`}
      />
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
