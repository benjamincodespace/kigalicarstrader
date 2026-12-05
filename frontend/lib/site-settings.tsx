"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api } from "./api";
import { waLink } from "./format";
import type { ContactNumber, SiteSettings, SocialLinks } from "./types";

/**
 * Used until the API answers (and if it cannot): the numbers the marketplace has
 * always advertised. The administrator edits the live values in /admin.
 */
export const DEFAULT_SITE_SETTINGS: SiteSettings = {
  contacts: [{ label: "Sales", phone: "+250780439778" }],
  whatsapp: "+250780439778",
  socials: {
    facebook: "https://www.facebook.com/share/1Fgf7RJRbX/",
    instagram: "https://www.instagram.com/kigalicarstrade",
    tiktok: "https://vm.tiktok.com/ZS95FB3uwq3WW-QxtXC/",
    x: "https://x.com/kigalicarstrader",
    telegram: "https://t.me/+250732852094",
  },
  storyMusic: ["https://cdn.pixabay.com/audio/2025/01/09/audio_717ba964c0.mp3"],
};

interface SiteSettingsState {
  settings: SiteSettings;
  socials: SocialLinks;
  /** The number the call buttons use. */
  primary: ContactNumber;
  /** The number the WhatsApp buttons open. */
  whatsappPhone: string;
  telHref: string;
  whatsapp: (message?: string) => string;
  refresh: () => Promise<void>;
  save: (next: SiteSettings) => Promise<SiteSettings>;
}

const SiteSettingsContext = createContext<SiteSettingsState | null>(null);

/** 0780439778 / +250780439778 → 0780 439 778 */
export function displayPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  const national = digits.startsWith("250") ? `0${digits.slice(3)}` : digits;
  if (national.length !== 10) return phone;
  return `${national.slice(0, 4)} ${national.slice(4, 7)} ${national.slice(7)}`;
}

export function SiteSettingsProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<SiteSettings>(DEFAULT_SITE_SETTINGS);

  const refresh = useCallback(async () => {
    try {
      const { data } = await api.siteSettings();
      if (data?.contacts?.length) setSettings(data);
    } catch {
      /* keep the defaults */
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const save = useCallback(async (next: SiteSettings) => {
    const { data } = await api.updateSiteSettings(next);
    setSettings(data);
    return data;
  }, []);

  const value = useMemo<SiteSettingsState>(() => {
    const primary = settings.contacts[0] ?? DEFAULT_SITE_SETTINGS.contacts[0];
    const whatsappPhone = settings.whatsapp || primary.phone;
    return {
      settings,
      socials: settings.socials,
      primary,
      whatsappPhone,
      telHref: `tel:${primary.phone}`,
      whatsapp: (message = "Hi Kigali Car's Trade!") => waLink(whatsappPhone, message),
      refresh,
      save,
    };
  }, [settings, refresh, save]);

  return <SiteSettingsContext.Provider value={value}>{children}</SiteSettingsContext.Provider>;
}

export function useSiteSettings(): SiteSettingsState {
  const ctx = useContext(SiteSettingsContext);
  if (!ctx) throw new Error("useSiteSettings must be used inside SiteSettingsProvider");
  return ctx;
}
