"use client";

import Link from "next/link";

/**
 * The way back in when the API answered 401: the action needs a session that
 * expired. Login returns to the page the person was on, so they can retry the
 * upload straight away.
 */
export function SessionExpiredLink({ next, className }: { next: string; className?: string }) {
  return (
    <Link
      href={`/login?redirect=${encodeURIComponent(next)}`}
      className={className ?? "font-bold underline underline-offset-2"}
    >
      Sign in again
    </Link>
  );
}
