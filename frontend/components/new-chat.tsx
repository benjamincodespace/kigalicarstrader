"use client";

import { useEffect, useMemo, useState } from "react";
import { BadgeCheck, Loader2, MessageCircle, Search, User, X } from "lucide-react";
import { api } from "@/lib/api";

export type ChatPerson = {
  id: string;
  name: string;
  avatarUrl?: string;
  verified?: boolean;
  /** A listing to open the thread against; absent for people with no cars. */
  vehicleId?: string;
  vehicleLabel?: string;
};

type Props = {
  open: boolean;
  onClose: () => void;
  onPick: (person: ChatPerson) => void;
  meId?: string;
};

/**
 * Frosted member directory: every registered account, with the sellers we can
 * already see in the showroom as a fallback for older APIs. Picking somebody
 * opens (or creates) a conversation with them.
 */
export function NewChatSheet({ open, onClose, onPick, meId }: Props) {
  const [people, setPeople] = useState<ChatPerson[]>([]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState("");
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    setFailed("");
    (async () => {
      try {
        const { data } = await api.users();
        if (!active) return;
        setPeople(
          data
            .filter((u) => u.id !== meId)
            .map((u) => ({
              id: u.id,
              name: u.name,
              avatarUrl: u.avatarUrl,
              verified: u.verified,
              vehicleLabel: u.location ?? undefined,
            })),
        );
      } catch {
        // Older API without a member directory: list the people who do sell cars.
        try {
          const { data: cars } = await api.vehicles({ pageSize: 24, sort: "newest" });
          const seen = new Map<string, ChatPerson>();
          for (const car of cars) {
            if (!car.sellerId || car.sellerId === meId || seen.has(car.sellerId)) continue;
            seen.set(car.sellerId, {
              id: car.sellerId,
              name: "",
              vehicleId: car.id,
              vehicleLabel: `${car.make} ${car.model}`,
            });
          }
          const profiles = await Promise.all(
            [...seen.values()].map(async (person) => {
              const found = await api
                .user(person.id)
                .then((r) => r.data)
                .catch(() => null);
              return { ...person, name: found?.name ?? "Seller", avatarUrl: found?.avatarUrl, verified: found?.verified };
            }),
          );
          if (!active) return;
          setPeople(profiles.filter((p) => p.name !== "Seller" || p.vehicleId));
          if (profiles.length === 0) setFailed("No members to show yet.");
        } catch {
          if (active) setFailed("Could not load members. Check your connection.");
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [open, meId]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return people;
    return people.filter((p) => p.name.toLowerCase().includes(q) || p.vehicleLabel?.toLowerCase().includes(q));
  }, [people, query]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-ink/30 backdrop-blur-sm md:items-center" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[82vh] w-full max-w-[440px] flex-col rounded-t-[28px] border border-white/60 bg-white/70 pb-[env(safe-area-inset-bottom)] text-ink shadow-[0_24px_60px_rgba(0,0,0,0.28),inset_0_1px_0_rgba(255,255,255,0.9)] backdrop-blur-2xl backdrop-saturate-150 md:rounded-[28px]"
      >
        <div className="flex items-center justify-between px-5 pb-2 pt-4">
          <div>
            <p className="text-[16px] font-extrabold leading-none tracking-[-0.02em]">New chat</p>
            <p className="mt-1 text-[10.5px] text-ink/55">Everyone registered on Kigali Car&apos;s Trade</p>
          </div>
          <button onClick={onClose} aria-label="Close" className="grid size-8 place-items-center rounded-full bg-white/70">
            <X className="size-4" />
          </button>
        </div>

        <div className="px-4 pb-2">
          <div className="flex h-10 items-center gap-2 rounded-full border border-white/70 bg-white/70 px-3.5 backdrop-blur-xl">
            <Search className="size-4 shrink-0 text-ink/50" strokeWidth={2.2} />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search people…"
              aria-label="Search people"
              className="min-w-0 flex-1 bg-transparent text-[12px] outline-none placeholder:text-ink/45"
            />
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-4 no-scrollbar">
          {loading && (
            <p className="flex items-center justify-center gap-2 py-10 text-[11.5px] text-ink/55">
              <Loader2 className="size-4 animate-spin" /> Loading members…
            </p>
          )}

          {!loading &&
            visible.map((person) => (
              <button
                key={person.id}
                onClick={() => onPick(person)}
                className="flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition hover:bg-white/60 active:scale-[0.99]"
              >
                {person.avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={person.avatarUrl} alt="" className="size-10 shrink-0 rounded-full object-cover" />
                ) : (
                  <span className="grid size-10 shrink-0 place-items-center rounded-full bg-ink text-white">
                    <User className="size-5" strokeWidth={2.2} />
                  </span>
                )}
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1">
                    <span className="truncate text-[13px] font-bold">{person.name || "Seller"}</span>
                    {person.verified && <BadgeCheck className="size-3.5 shrink-0 text-ink/70" strokeWidth={2.4} />}
                  </span>
                  <span className="block truncate text-[10.5px] text-ink/55">
                    {person.vehicleLabel ? `Sells ${person.vehicleLabel}` : "Registered member"}
                  </span>
                </span>
                <MessageCircle className="size-4 shrink-0 text-ink/40" />
              </button>
            ))}

          {!loading && !failed && visible.length === 0 && (
            <p className="px-4 py-10 text-center text-[11.5px] text-ink/55">
              {query ? "Nobody matches that search." : "No members to show yet."}
            </p>
          )}

          {!loading && failed && <p className="px-4 py-10 text-center text-[11.5px] text-ink/55">{failed}</p>}
        </div>
      </div>
    </div>
  );
}
