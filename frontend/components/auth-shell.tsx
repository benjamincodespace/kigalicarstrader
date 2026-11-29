import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { Logo } from "./logo";

export function AuthShell({
  heading,
  subtitle,
  title,
  text,
  icon: Icon,
  children,
}: {
  heading: string;
  subtitle: string;
  title: string;
  text: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  children: React.ReactNode;
}) {
  return (
    <main className="app-column-dark relative overflow-hidden">
      <div className="relative pb-16">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/images/hero-home.jpg" alt="" className="absolute inset-0 h-full w-full object-cover object-[72%_center]" />
        <div className="absolute inset-0 bg-[linear-gradient(100deg,rgba(0,0,0,0.95)_0%,rgba(0,0,0,0.86)_40%,rgba(0,0,0,0.25)_100%)]" />
        <div className="relative flex flex-col items-center px-5 pt-5 text-white md:px-10 md:pt-8">
          <Logo />
          <div className="mt-9 w-full max-w-[300px] self-start md:mt-12 md:max-w-[520px] md:self-center">
            <h1 className="text-[36px] font-extrabold leading-[0.98] tracking-[-0.04em]">{heading}</h1>
            <p className="mt-2 text-[13.5px] leading-snug text-white/85">{subtitle}</p>
            <svg viewBox="0 0 120 10" className="mt-4 h-3 w-32" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
              <path d="M2 7c30-5 70-6 116-2" strokeLinecap="round" />
            </svg>
          </div>
        </div>
      </div>

      <div className="relative -mt-10 rounded-t-[34px] bg-white px-5 pb-8 pt-12 md:mx-auto md:mb-10 md:max-w-[520px] md:rounded-[34px] md:px-8 md:pb-10">
        <div className="absolute -top-7 left-1/2 grid size-14 -translate-x-1/2 place-items-center rounded-full bg-ink text-white ring-4 ring-white">
          <Icon className="size-6" strokeWidth={2.2} />
        </div>
        <h2 className="text-center text-[27px] font-extrabold tracking-[-0.03em]">{title}</h2>
        <p className="mt-1 text-center text-[12px] text-ink/60">{text}</p>

        <div className="mt-5">{children}</div>

        <div className="mt-4 flex items-center gap-2 rounded-xl bg-[#F3F3F4] px-3 py-2.5">
          <ShieldCheck className="size-4 shrink-0" />
          <p className="text-[9.5px] leading-tight text-ink/70">
            Your information is safe and secure with KIGALI CAR&apos;S TRADE
          </p>
        </div>
      </div>

      <div className="relative bg-ink pb-10 pt-6 text-white">
        <div className="flex items-center justify-center gap-2 text-[11px] italic text-white/70">
          <span className="h-px w-8 bg-white/30" />
          Drive Your Dream in Kigali
          <span className="h-px w-8 bg-white/30" />
        </div>
        <p className="mt-2 text-center text-[9px] text-white/40">
          <Link href="/" className="underline underline-offset-2">
            Back to marketplace
          </Link>
        </p>
      </div>
    </main>
  );
}
