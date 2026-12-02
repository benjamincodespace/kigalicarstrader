/** Filter options and frosted styling shared by the sheet and the desktop panel. */

export const PRICE_MAX = 100_000_000;

export const YEAR_OPTIONS = [
  { value: "", label: "Any Year" },
  ...Array.from({ length: 10 }, (_, i) => new Date().getFullYear() - i).map((y) => ({
    value: String(y),
    label: String(y),
  })),
];

export const FUEL_OPTIONS = [
  { value: "", label: "Any Fuel" },
  ...["Petrol", "Diesel", "Hybrid", "Electric"].map((f) => ({ value: f, label: f })),
];

export const LOCATION_OPTIONS = [
  { value: "", label: "Any location" },
  ...["Kigali", "Huye", "Musanze", "Rubavu"].map((l) => ({ value: l, label: l })),
];

export const POPULAR_FILTERS: { label: string; patch: Record<string, string> }[] = [
  { label: "Automatic", patch: { transmission: "Automatic" } },
  { label: "Diesel", patch: { fuel: "Diesel" } },
  { label: "SUV", patch: { bodyType: "SUV" } },
  { label: "Used", patch: { condition: "used" } },
];

export type FilterPatch = Record<string, string | undefined>;

// Frosted field styling shared by the filter sheet and the desktop panel.
export const glassField =
  "mt-1 h-10 w-full rounded-xl border border-white/70 bg-white/70 px-3 text-[11.5px] font-medium backdrop-blur-xl shadow-[0_4px_16px_rgba(0,0,0,0.06)]";
