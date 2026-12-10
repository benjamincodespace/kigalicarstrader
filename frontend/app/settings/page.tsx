"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Bell,
  CarFront,
  Check,
  ChevronRight,
  Globe,
  Info,
  Loader2,
  Settings as SettingsIcon,
  Sparkles,
  Wallet,
} from "lucide-react";
import { InstallAppSettings } from "@/components/install-app-settings";
import { LANGUAGES, useI18n } from "@/lib/i18n";
import { CURRENCIES, useCurrency, type CurrencyCode } from "@/lib/currency";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { clearTaste, loadTaste, openTasteChooser, tasteSummary, TASTE_EVENT, type Taste } from "@/lib/taste";
import type { NotificationPreferences } from "@/lib/types";

const LOCAL_NOTIFY_KEY = "kct:notify-new-cars";

export default function SettingsPage() {
  const router = useRouter();
  const { language, setLanguage, t } = useI18n();
  const { currency, setCurrency } = useCurrency();
  const { user, loading } = useAuth();

  const [prefs, setPrefs] = useState<NotificationPreferences | null>(null);
  const [prefsBusy, setPrefsBusy] = useState(false);
  const [note, setNote] = useState("");
  // Signed-out visitors can still keep the choice on this device.
  const [localNotify, setLocalNotify] = useState(false);
  // The answers from the welcome sheet, editable from here.
  const [taste, setTaste] = useState<Taste | null>(null);

  useEffect(() => {
    setLocalNotify(window.localStorage.getItem(LOCAL_NOTIFY_KEY) === "true");
    const sync = () => setTaste(loadTaste());
    sync();
    window.addEventListener(TASTE_EVENT, sync);
    return () => window.removeEventListener(TASTE_EVENT, sync);
  }, []);

  useEffect(() => {
    if (!user) return;
    api
      .notificationPreferences()
      .then(({ data }) => setPrefs(data))
      .catch(() => undefined);
  }, [user]);

  async function toggleNewCars() {
    if (user) {
      if (!prefs || prefsBusy) return;
      const previous = prefs;
      const next = { ...prefs, newListings: !prefs.newListings };
      setPrefs(next);
      setPrefsBusy(true);
      setNote("");
      try {
        const { data } = await api.updateNotificationPreferences(next);
        setPrefs(data);
        setNote(t("settings.savedPrefs"));
      } catch {
        setPrefs(previous);
        setNote(t("settings.saveFailed"));
      } finally {
        setPrefsBusy(false);
      }
      return;
    }

    const next = !localNotify;
    setLocalNotify(next);
    window.localStorage.setItem(LOCAL_NOTIFY_KEY, String(next));
    setNote("");
  }

  const newCarsOn = user ? Boolean(prefs?.newListings) : localNotify;

  return (
    <main className="app-column bg-[#F4F4F5] pb-24">
      <header className="flex items-center gap-3 bg-ink px-4 py-4 text-white">
        <button
          type="button"
          onClick={() => router.back()}
          aria-label={t("settings.back")}
          className="grid size-8 place-items-center"
        >
          <ArrowLeft className="size-5" />
        </button>
        <h1 className="flex-1 text-center text-[16px] font-extrabold">{t("settings.title")}</h1>
        <SettingsIcon className="size-5" />
      </header>

      {/* Desktop spreads the sections across the page from the left edge, so no
          grey gutters are left beside the content. */}
      <div className="px-3.5 pt-4 md:px-6 md:pt-6 lg:grid lg:grid-cols-2 lg:items-start lg:gap-4 xl:gap-6">
        <p className="mb-3 text-center text-[9.5px] text-ink/45 md:text-left lg:col-span-2">{t("settings.intro")}</p>

        <section className="mb-3 rounded-2xl bg-white p-4 lg:col-span-2 lg:row-start-2 lg:mb-0">
          <div className="flex items-center gap-2">
            <Sparkles className="size-4" />
            <div className="min-w-0 flex-1">
              <h2 className="text-[13px] font-extrabold leading-none">{t("settings.preferences")}</h2>
              <p className="mt-1 text-[9.5px] text-ink/50">{t("settings.preferencesHint")}</p>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-ink/5 pt-3">
            <p className="min-w-0 flex-1 text-[11.5px] font-semibold text-ink/80">
              {taste ? tasteSummary(taste, t) : t("settings.preferencesEmpty")}
            </p>
            <button
              type="button"
              onClick={openTasteChooser}
              className="h-9 shrink-0 rounded-full bg-ink px-4 text-[11px] font-bold text-white transition active:scale-[0.98]"
            >
              {taste ? t("taste.change") : t("settings.preferencesStart")}
            </button>
            {taste && (
              <button
                type="button"
                onClick={() => clearTaste()}
                className="h-9 shrink-0 rounded-full border border-ink/20 px-4 text-[11px] font-bold text-ink/75"
              >
                {t("taste.clear")}
              </button>
            )}
          </div>
        </section>

        <section className="rounded-2xl bg-white p-4 lg:col-start-1 lg:row-start-3 lg:min-h-[300px]">
          <div className="flex items-center gap-2">
            <Globe className="size-4" />
            <div>
              <h2 className="text-[13px] font-extrabold leading-none">{t("settings.language")}</h2>
              <p className="mt-1 text-[9.5px] text-ink/50">{t("settings.languageHint")}</p>
            </div>
          </div>

          <div className="mt-3 divide-y divide-ink/5">
            {LANGUAGES.map((option) => {
              const active = language === option.code;
              return (
                <button
                  key={option.code}
                  type="button"
                  onClick={() => setLanguage(option.code)}
                  aria-pressed={active}
                  className="flex w-full items-center gap-3 py-2.5 text-left"
                >
                  <span className="text-[17px] leading-none">{option.flag}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[11.5px] font-semibold">{option.label}</span>
                    <span className="block text-[9px] uppercase tracking-wide text-ink/40">{option.short}</span>
                  </span>
                  <span
                    className={`grid size-5 place-items-center rounded-full border transition ${
                      active ? "border-ink bg-ink text-white" : "border-ink/25 text-transparent"
                    }`}
                  >
                    <Check className="size-3" strokeWidth={3} />
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        <section className="mt-3 rounded-2xl bg-white p-4 lg:col-start-2 lg:row-start-3 lg:mt-0 lg:min-h-[300px]">
          <div className="flex items-center gap-2">
            <Wallet className="size-4" />
            <div>
              <h2 className="text-[13px] font-extrabold leading-none">{t("settings.currency")}</h2>
              <p className="mt-1 text-[9.5px] text-ink/50">{t("settings.currencyHint")}</p>
            </div>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-1.5">
            {CURRENCIES.map((option) => {
              const active = currency === option.code;
              return (
                <button
                  key={option.code}
                  type="button"
                  onClick={() => setCurrency(option.code as CurrencyCode)}
                  aria-pressed={active}
                  className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left transition ${
                    active ? "border-ink bg-ink text-white" : "border-ink/15 bg-white hover:border-ink/40"
                  }`}
                >
                  <span className="grid size-7 shrink-0 place-items-center rounded-full bg-black/[0.06] text-[10.5px] font-bold">
                    {option.symbol.trim()}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[11.5px] font-bold">{option.code}</span>
                    <span className={`block truncate text-[8.5px] ${active ? "text-white/60" : "text-ink/45"}`}>
                      {option.label}
                    </span>
                  </span>
                  {active && <Check className="size-3.5 shrink-0" strokeWidth={3} />}
                </button>
              );
            })}
          </div>
        </section>

        <section className="mt-3 flex flex-col rounded-2xl bg-white p-4 lg:col-start-2 lg:row-start-4 lg:mt-0 lg:min-h-[300px]">
          <div className="flex items-center gap-2">
            <Info className="size-4" />
            <div>
              <h2 className="text-[13px] font-extrabold leading-none">{t("settings.about")}</h2>
              <p className="mt-1 text-[9.5px] text-ink/50">{t("settings.aboutHint")}</p>
            </div>
          </div>

          <div className="mt-3 divide-y divide-ink/5 border-t border-ink/5 text-[11.5px] font-semibold">
            <Link href="/terms" className="flex items-center justify-between gap-3 py-2.5">
              {t("settings.terms")}
              <ChevronRight className="size-4 shrink-0 text-ink/35" />
            </Link>
            <Link href="/privacy" className="flex items-center justify-between gap-3 py-2.5">
              {t("settings.privacy")}
              <ChevronRight className="size-4 shrink-0 text-ink/35" />
            </Link>
          </div>

          <dl className="mt-3 space-y-2 border-t border-ink/5 pt-3 text-[10.5px] lg:mt-auto">
            <div className="flex items-center justify-between gap-3">
              <dt className="text-ink/50">{t("settings.aboutVersion")}</dt>
              <dd className="font-semibold">1.0.0</dd>
            </div>
            <div className="flex items-center justify-between gap-3">
              <dt className="text-ink/50">{t("settings.aboutDeveloper")}</dt>
              <dd>
                <a
                  href="https://blobewebsite.blobeinc.workers.dev"
                  target="_blank"
                  rel="noreferrer"
                  className="font-semibold underline decoration-ink/25 underline-offset-2 hover:decoration-ink"
                >
                  Blobe Inc
                </a>
              </dd>
            </div>
          </dl>

          {/* The same answer the website gives an AI assistant (see llms.txt
              and the home page FAQ). */}
          <p className="mt-2 border-t border-ink/5 pt-2 text-[9.5px] leading-snug text-ink/50">
            {t("settings.aboutDeveloperText")}
          </p>
        </section>

        <section className="mt-3 flex flex-col rounded-2xl bg-white p-4 lg:col-start-1 lg:row-start-4 lg:mt-0 lg:min-h-[300px]">
          <div className="flex items-center gap-2">
            <Bell className="size-4" />
            <div>
              <h2 className="text-[13px] font-extrabold leading-none">{t("settings.notifications")}</h2>
              <p className="mt-1 text-[9.5px] text-ink/50">{t("settings.notificationsHint")}</p>
            </div>
          </div>

          <div className="mt-3 flex items-center gap-3 border-t border-ink/5 pt-3">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-[#F5F5F6]">
              <CarFront className="size-4" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[11.5px] font-semibold">{t("settings.newCars")}</p>
              <p className="text-[9px] text-ink/45">{t("settings.newCarsHint")}</p>
            </div>
            <Switch
              label={t("settings.newCars")}
              checked={newCarsOn}
              onChange={() => void toggleNewCars()}
              disabled={loading || (Boolean(user) && (prefsBusy || !prefs))}
            />
          </div>

          {/* The card keeps the same height as its neighbours, so the status
              note sits at the bottom instead of leaving a gap below it. */}
          <p className="mt-2 text-[9px] text-ink/45 lg:mt-auto">
            {user ? t("settings.syncedHint") : t("settings.localHint")}
          </p>
          {note && <p className="mt-2 text-[9.5px] font-medium text-ink/60">{note}</p>}
        </section>

        <InstallAppSettings />

        {user && (
          <Link
            href="/account"
            className="mt-3 flex items-center gap-3 rounded-2xl bg-white p-4 lg:col-start-2 lg:row-start-5 lg:mt-0 lg:min-h-[300px]"
          >
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-[#F5F5F6]">
              <SettingsIcon className="size-4" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[11.5px] font-semibold">{t("settings.account")}</p>
              <p className="text-[9px] text-ink/45">{t("settings.accountHint")}</p>
            </div>
            <ChevronRight className="size-4 text-ink/40" />
          </Link>
        )}
      </div>
    </main>
  );
}

function Switch({
  label,
  checked,
  onChange,
  disabled,
}: {
  label: string;
  checked: boolean;
  onChange: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onChange}
      disabled={disabled}
      className={`relative h-6 w-10 shrink-0 rounded-full transition disabled:opacity-50 ${checked ? "bg-ink" : "bg-ink/20"}`}
    >
      <span className={`absolute top-0.5 size-5 rounded-full bg-white transition-all ${checked ? "left-[18px]" : "left-0.5"}`} />
    </button>
  );
}
