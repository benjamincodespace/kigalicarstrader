"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Plus, Search } from "lucide-react";

export type GlassOption = { value: string; label: string };

type Props = {
  value: string;
  onChange: (value: string) => void;
  options: GlassOption[];
  placeholder?: string;
  ariaLabel?: string;
  /** Trigger classes — pass the look the field had before (pill, row, plain text). */
  className?: string;
  /** Extra classes for the floating menu (min width, extras). */
  menuClassName?: string;
  align?: "left" | "right";
  disabled?: boolean;
  /** Adds a search field to the menu, for long option lists. */
  searchable?: boolean;
  /** Lets the person use text that is not in the list (e.g. a new car brand). */
  allowCreate?: boolean;
};

const GAP = 6;
const MENU_MAX = 240;

/**
 * Custom dropdown used everywhere instead of a native <select>, so phones never
 * open the iOS wheel or Android picker dialog. The menu is a frosted glass
 * panel rendered in a portal, so scroll containers and cards cannot clip it.
 */
export function GlassSelect({
  value,
  onChange,
  options,
  placeholder = "Select",
  ariaLabel,
  className = "",
  menuClassName = "",
  align = "left",
  disabled,
  searchable = false,
  allowCreate = false,
}: Props) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [query, setQuery] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  const [pos, setPos] = useState<{ left: number; top?: number; bottom?: number; width: number } | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const listId = useId();

  const selectedIndex = options.findIndex((o) => o.value === value);
  const selected = selectedIndex >= 0 ? options[selectedIndex] : undefined;

  // Search filters the list; typing something new becomes an option of its own
  // when allowCreate is set (a brand the list does not know yet).
  const needle = query.trim().toLowerCase();
  const visible = searchable && needle ? options.filter((o) => o.label.toLowerCase().includes(needle)) : options;
  const created = query.trim().replace(/\s+/g, " ").replace(/^.|\s+\S/g, (m) => m.toUpperCase());
  const showCreate =
    allowCreate && created.length > 0 && created.length <= 40 && !visible.some((o) => o.label.toLowerCase() === needle);

  const place = useCallback(() => {
    const button = buttonRef.current;
    if (!button) return;
    const rect = button.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const rows = (searchable ? visible.length + 1 : visible.length) + (allowCreate ? 1 : 0);
    const height = Math.min(MENU_MAX, rows * 36 + 12);
    const openUp = spaceBelow < height + GAP + 12 && rect.top > height + GAP;
    const width = Math.max(rect.width, 150);
    const left = align === "right" ? rect.right - width : rect.left;
    setPos({
      left: Math.min(Math.max(8, left), Math.max(8, window.innerWidth - width - 8)),
      top: openUp ? undefined : rect.bottom + GAP,
      bottom: openUp ? window.innerHeight - rect.top + GAP : undefined,
      width,
    });
  }, [align, options.length, searchable, allowCreate, visible.length]);

  useLayoutEffect(() => {
    if (!open) return;
    place();
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    return () => {
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
    };
  }, [open, place]);

  useEffect(() => {
    if (!open) return;
    setActive(selectedIndex >= 0 ? selectedIndex : 0);
  }, [open, selectedIndex]);

  useEffect(() => {
    if (!open) {
      setQuery("");
      return;
    }
    if (searchable) searchRef.current?.focus();
    setActive(0);
  }, [open, searchable]);

  // Keep the highlight inside the filtered list while the person types.
  useEffect(() => {
    setActive((i) => Math.min(i, visible.length + (showCreate ? 1 : 0) - 1));
  }, [visible.length, showCreate]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (wrapRef.current?.contains(target) || listRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const row = listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`);
    row?.scrollIntoView({ block: "nearest" });
  }, [open, active]);

  const choose = (option: GlassOption) => {
    onChange(option.value);
    setOpen(false);
  };

  return (
    <div ref={wrapRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            if (!open) {
              setOpen(true);
              return;
            }
            const step = e.key === "ArrowDown" ? 1 : -1;
            setActive((i) => Math.min(options.length - 1, Math.max(0, i + step)));
          } else if (open && (e.key === "Enter" || e.key === " ")) {
            e.preventDefault();
            const option = visible[active];
            if (option) choose(option);
            else if (showCreate) choose({ value: created, label: created });
          }
        }}
        className={`flex min-w-0 items-center justify-between gap-1.5 text-left transition disabled:opacity-50 ${className}`}
      >
        <span className={`truncate ${selected || value ? "" : "opacity-55"}`}>{selected?.label || value || placeholder}</span>
        <ChevronDown
          className={`size-3.5 shrink-0 opacity-55 transition-transform duration-200 ${open ? "rotate-180" : ""}`}
          strokeWidth={2.2}
        />
      </button>

      {open &&
        pos &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            id={listId}
            ref={listRef}
            role="listbox"
            aria-label={ariaLabel}
            style={{
              position: "fixed",
              left: pos.left,
              top: pos.top,
              bottom: pos.bottom,
              width: pos.width,
            }}
            className={`z-[70] max-h-[240px] overflow-y-auto rounded-2xl border border-white/60 bg-white/55 p-1.5 text-ink shadow-[0_18px_45px_rgba(0,0,0,0.22),inset_0_1px_0_rgba(255,255,255,0.85)] backdrop-blur-2xl backdrop-saturate-150 no-scrollbar ${menuClassName}`}
          >
            {searchable && (
              <div className="sticky top-0 z-10 -mx-1.5 -mt-1.5 mb-1 flex items-center gap-1.5 rounded-t-2xl bg-white/80 px-3 py-2 backdrop-blur-xl">
                <Search className="size-3.5 shrink-0 text-ink/45" strokeWidth={2.2} />
                <input
                  ref={searchRef}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                      e.preventDefault();
                      const step = e.key === "ArrowDown" ? 1 : -1;
                      const last = visible.length + (showCreate ? 0 : -1);
                      setActive((i) => Math.min(Math.max(0, last), Math.max(0, i + step)));
                    } else if (e.key === "Enter") {
                      e.preventDefault();
                      if (visible[active]) choose(visible[active]);
                      else if (showCreate) choose({ value: created, label: created });
                    }
                  }}
                  placeholder="Search or type a brand"
                  aria-label="Search options"
                  className="min-w-0 flex-1 bg-transparent text-[11.5px] outline-none placeholder:text-ink/40"
                />
              </div>
            )}
            {visible.map((option, i) => {
              const isSelected = option.value === value;
              return (
                <div
                  key={`${option.value}-${option.label}`}
                  data-index={i}
                  role="option"
                  aria-selected={isSelected}
                  onPointerEnter={() => setActive(i)}
                  onClick={() => choose(option)}
                  className={`flex cursor-pointer items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-[11.5px] font-medium transition ${
                    i === active ? "bg-ink/10" : ""
                  } ${isSelected ? "font-bold" : ""}`}
                >
                  <span className="truncate">{option.label}</span>
                  {isSelected && <Check className="size-3.5 shrink-0" strokeWidth={2.6} />}
                </div>
              );
            })}
            {showCreate && (
              <div
                data-index={visible.length}
                role="option"
                aria-selected={false}
                onPointerEnter={() => setActive(visible.length)}
                onClick={() => choose({ value: created, label: created })}
                className={`flex cursor-pointer items-center gap-2 rounded-xl px-2.5 py-2 text-[11.5px] font-semibold transition ${
                  active === visible.length ? "bg-ink/10" : ""
                }`}
              >
                <Plus className="size-3.5 shrink-0" strokeWidth={2.6} />
                <span className="truncate">Use “{created}”</span>
              </div>
            )}
            {visible.length === 0 && !showCreate && (
              <p className="px-2.5 py-2 text-[11px] text-ink/50">No match</p>
            )}
          </div>,
          document.body,
        )}
    </div>
  );
}
