import { ImageOff } from "lucide-react";

/**
 * What a visitor sees when a photo's bytes never arrive: a dropped connection,
 * slow mobile data, storage unreachable, or a link that no longer resolves.
 *
 * Browsers draw their own broken-image icon with the alt text beside it, which
 * reads as a bug in the page. The social apps show a neutral "picture is
 * damaged" mark instead, so the card still looks deliberate and the car's price
 * and name stay the thing being read.
 */
export function BrokenPhoto({
  className = "",
  label,
  iconClassName = "size-7",
}: {
  className?: string;
  /** Optional caption under the mark, for a large photo area. */
  label?: string;
  iconClassName?: string;
}) {
  return (
    <div
      role="img"
      aria-label={label ?? "Photo unavailable"}
      className={`flex flex-col items-center justify-center gap-1.5 bg-muted text-ink/30 ${className}`}
    >
      <ImageOff className={iconClassName} strokeWidth={1.6} aria-hidden />
      {label ? <span className="text-[10.5px] font-semibold tracking-tight">{label}</span> : null}
    </div>
  );
}
