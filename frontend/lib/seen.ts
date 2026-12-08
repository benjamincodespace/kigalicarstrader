"use client";

import { useCallback, useEffect, useRef } from "react";

/**
 * The listings the buyer has already scrolled past, as their ids.
 *
 * Feeds rank the whole loaded list so a great car on a later page can climb
 * above weak cars from the first, but a card moving under the buyer's eyes is
 * worse than a slightly wrong order. Every card carries `data-car-id`, and the
 * ones that have reached the screen are remembered here so their places can be
 * held (see `rankKeepingSeen`).
 *
 * Cards above the screen count as well: they were passed on the way down. The
 * card currently being read joins once its top is a little into the viewport,
 * so it stays put while the ones below it may still be re-ordered.
 *
 * The container appears only once the first batch is on screen, so the ref
 * returned here attaches the observer when it mounts and picks up later cards
 * as they are appended.
 */
export function useSeenCards() {
  const seen = useRef<Set<string>>(new Set());
  const node = useRef<HTMLElement | null>(null);
  const watch = useRef<() => void>(() => {});

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const id = (entry.target as HTMLElement).dataset.carId;
          if (id) seen.current.add(id);
        }
      },
      // A very tall top margin makes everything scrolled past count as visible;
      // the negative bottom margin keeps the last stretch of the screen unseen.
      { rootMargin: "100000px 0px -12% 0px" },
    );
    let changes: MutationObserver | null = null;

    watch.current = () => {
      const root = node.current;
      if (!root) return;
      // Observing an element twice is a no-op, so a fresh sweep is enough.
      root.querySelectorAll<HTMLElement>("[data-car-id]").forEach((card) => observer.observe(card));
      if (!changes) {
        changes = new MutationObserver(() => watch.current());
        changes.observe(root, { childList: true, subtree: true });
      }
    };
    watch.current();

    return () => {
      observer.disconnect();
      changes?.disconnect();
    };
  }, []);

  const attach = useCallback((next: HTMLElement | null) => {
    node.current = next;
    watch.current();
  }, []);

  /**
   * Records what is on screen right now. The observer catches up a frame late,
   * so an arriving batch asks this first: the cards being read are then never
   * moved, even when the next page lands in the same instant.
   */
  const markVisible = useCallback(() => {
    const root = node.current;
    if (!root) return;
    const fold = window.innerHeight * 0.88;
    root.querySelectorAll<HTMLElement>("[data-car-id]").forEach((card) => {
      const id = card.dataset.carId;
      if (id && card.getBoundingClientRect().top < fold) seen.current.add(id);
    });
  }, []);

  return [attach, seen, markVisible] as const;
}
