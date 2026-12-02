"use client";

import { MessageCircle } from "lucide-react";

export default function MessagesPage() {
  return (
    <main className="app-column min-h-screen px-5 pb-28 pt-6">
      <h1 className="text-[26px] font-extrabold tracking-[-0.03em]">Messages</h1>
      <div className="mt-20 flex flex-col items-center text-center">
        <span className="grid size-14 place-items-center rounded-full bg-ink/5 text-ink/35">
          <MessageCircle className="size-6" strokeWidth={1.8} />
        </span>
        <p className="mt-4 text-[14px] font-extrabold">No messages yet</p>
        <p className="mt-1 max-w-[240px] text-[11.5px] leading-snug text-ink/50">
          Messaging is being rebuilt. It will show up here when it is back.
        </p>
      </div>
    </main>
  );
}
