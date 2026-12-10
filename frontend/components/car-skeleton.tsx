/** Frosted-glass placeholders shown while a page fetches its cars. */

function Shine({ light = false }: { light?: boolean }) {
  return (
    <span
      aria-hidden
      className={`absolute inset-0 -translate-x-full animate-[shimmer_1.2s_ease-in-out_infinite] ${
        light ? "bg-[linear-gradient(90deg,transparent,rgba(255,255,255,0.85),transparent)]" : "bg-[linear-gradient(90deg,transparent,rgba(255,255,255,0.22),transparent)]"
      }`}
    />
  );
}

function Bar({ className = "", light = false }: { className?: string; light?: boolean }) {
  return (
    <div className={`relative overflow-hidden rounded-full ${light ? "bg-ink/[0.07]" : "bg-white/15"} ${className}`}>
      <Shine light={light} />
    </div>
  );
}

/**
 * White frosted-glass placeholder, in the style of the iPhone sheets: a
 * translucent white surface, a lit inner edge and a soft outer shadow.
 */
export function CarCardSkeleton({ wide = false, light = false }: { wide?: boolean; light?: boolean }) {
  const glass = light
    ? "relative overflow-hidden rounded-[inherit] border border-white/90 bg-white/85 shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_10px_30px_-18px_rgba(15,23,42,0.35)] backdrop-blur-2xl backdrop-saturate-150"
    : "relative overflow-hidden rounded-[inherit] border border-white/20 bg-white/[0.09] shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_18px_44px_rgba(0,0,0,0.45)] backdrop-blur-2xl";

  const sheen = light
    ? "pointer-events-none absolute inset-0 rounded-[inherit] bg-[linear-gradient(135deg,rgba(255,255,255,0.7),rgba(255,255,255,0.18)_45%,rgba(255,255,255,0.45))]"
    : "pointer-events-none absolute inset-0 rounded-[inherit] bg-[linear-gradient(135deg,rgba(255,255,255,0.22),rgba(255,255,255,0.03)_45%,rgba(255,255,255,0.12))]";

  const imgBg = light ? "bg-ink/[0.05]" : "bg-white/[0.06]";
  const btnBorder = light ? "border-ink/10 bg-white/70" : "border-white/25 bg-white/[0.06]";

  return (
    <div aria-hidden className={`${glass} ${wide ? "rounded-xl md:rounded-2xl" : "rounded-2xl"}`}>
      <span className={sheen} />
      <div className={`relative overflow-hidden ${imgBg} ${wide ? "aspect-[16/9] md:aspect-[2/1]" : "aspect-[4/3]"}`}>
        <Shine light={light} />
      </div>
      <div className={`relative ${wide ? "flex flex-col gap-2.5 p-3 md:p-4" : "flex flex-col gap-2 p-2.5"}`}>
        <Bar light={light} className={wide ? "h-4 w-2/3" : "h-3 w-3/4"} />
        <Bar light={light} className={wide ? "h-2.5 w-1/2" : "h-2 w-2/3"} />
        <Bar light={light} className={wide ? "mt-1 h-5 w-1/3" : "h-3.5 w-1/3"} />
        <div
          className={`mt-1.5 flex items-center justify-center rounded-full border ${btnBorder} ${wide ? "h-10 md:h-11" : "h-7"}`}
        >
          <Bar light={light} className={wide ? "h-3 w-24" : "h-2 w-14"} />
        </div>
      </div>
    </div>
  );
}

/** White frosted-glass placeholder for the wide featured car on the home page. */
export function FeaturedSkeleton() {
  return (
    <div aria-hidden className="relative mt-3 flex gap-3 overflow-hidden rounded-xl border border-white/90 bg-white/85 p-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_10px_30px_-18px_rgba(15,23,42,0.35)] backdrop-blur-2xl backdrop-saturate-150 md:mx-10 md:mt-4 md:gap-6 md:rounded-2xl md:p-5 lg:mx-12 lg:gap-8 lg:p-6">
      <span className="pointer-events-none absolute inset-0 rounded-[inherit] bg-[linear-gradient(135deg,rgba(255,255,255,0.7),rgba(255,255,255,0.18)_45%,rgba(255,255,255,0.45))]" />
      <div className="relative h-[152px] w-[52%] shrink-0 overflow-hidden rounded-lg bg-ink/[0.05] md:h-[230px] md:w-[48%] lg:h-[300px] lg:w-[46%]">
        <Shine light />
      </div>
      <div className="relative flex min-w-0 flex-1 flex-col gap-2.5 py-1">
        <Bar light className="h-4 w-3/4" />
        <Bar light className="h-2.5 w-1/2" />
        <Bar light className="mt-1 h-5 w-1/3" />
        <div className="mt-auto flex h-8 items-center justify-center rounded-full bg-white/70">
          <Bar light className="h-2.5 w-20" />
        </div>
      </div>
    </div>
  );
}
