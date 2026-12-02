import Link from "next/link";
import { LogIn, MessageCircle, Phone, ShieldCheck, UserPlus } from "lucide-react";
import { AuthShell } from "@/components/auth-shell";
import { waLink } from "@/lib/format";

const ADMIN_PHONE = "+250780439778";

export default function SignupPage() {
  return (
    <AuthShell
      heading="Admins Only"
      subtitle="Accounts are created by the Kigali Car's Trade administration."
      title="Sign Up Closed"
      text="Visitors can no longer create an account"
      icon={UserPlus}
    >
      <div className="space-y-3">
        <div className="flex items-start gap-2 rounded-xl bg-[#F1F1F2] px-3 py-3">
          <ShieldCheck className="mt-0.5 size-4 shrink-0" strokeWidth={2.2} />
          <p className="text-[11px] leading-snug text-ink/70">
            The marketplace is managed by the admin team. Ask the administrator to add your account, then sign in with the
            phone number and password they give you.
          </p>
        </div>

        <a
          href={`tel:${ADMIN_PHONE}`}
          className="flex h-11 w-full items-center justify-center gap-2 rounded-full bg-ink text-[13px] font-bold text-white"
        >
          <Phone className="size-4" strokeWidth={2.4} /> Call on phone
        </a>

        <a
          href={waLink(ADMIN_PHONE, "Hi Kigali Car's Trade! I would like an account.")}
          target="_blank"
          rel="noopener noreferrer"
          className="flex h-11 w-full items-center justify-center gap-2 rounded-full border border-ink text-[13px] font-bold"
        >
          <MessageCircle className="size-4" strokeWidth={2.4} /> Chat on WhatsApp
        </a>

        <p className="text-center text-[10.5px] text-ink/50">0780 439 778</p>

        <Link
          href="/login"
          className="flex h-10 w-full items-center justify-center gap-2 rounded-full text-[12.5px] font-bold underline underline-offset-4"
        >
          <LogIn className="size-4" /> Administrator login
        </Link>
      </div>
    </AuthShell>
  );
}
