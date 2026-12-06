"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChangeEvent, useEffect, useState } from "react";
import { GlassSelect } from "@/components/glass-select";
import {
  ArrowLeft,
  Bell,
  Camera,
  ChevronRight,
  Globe,
  Loader2,
  Lock,
  Mail,
  Phone,
  Save,
  Search,
  Trash2,
  User,
  Users,
} from "lucide-react";
import { SessionExpiredLink } from "@/components/session-expired-link";
import { api, ApiError, isSessionExpired, prepareImage, uploadErrorMessage, uploadImage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useCurrency, CURRENCIES, type CurrencyCode } from "@/lib/currency";
import { useI18n } from "@/lib/i18n";
import type { NotificationPreferences, SavedSearch } from "@/lib/types";

export default function EditProfilePage() {
  const { user, loading, refresh } = useAuth();
  const { setLanguage } = useI18n();
  const { setCurrency } = useCurrency();
  const router = useRouter();
  const [form, setForm] = useState({ name: "", email: "", bio: "", location: "", language: "en", currency: "RWF" });
  const [avatar, setAvatar] = useState<{ url: string; publicId: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  	const [error, setError] = useState("");
  	const [signInNeeded, setSignInNeeded] = useState(false);
	const [saved, setSaved] = useState(false);
	const [prefs, setPrefs] = useState<NotificationPreferences | null>(null);
	const [prefsBusy, setPrefsBusy] = useState(false);
	const [prefsNote, setPrefsNote] = useState("");
	const [searches, setSearches] = useState<SavedSearch[]>([]);
	const [removingSearch, setRemovingSearch] = useState("");

	useEffect(() => {
		if (!user) return;
		api.notificationPreferences().then(({ data }) => setPrefs(data)).catch(() => undefined);
		api.savedSearches().then(({ data }) => setSearches(data)).catch(() => undefined);
	}, [user]);

	async function togglePref(key: keyof NotificationPreferences) {
		if (!prefs || prefsBusy) return;
		const previous = prefs;
		const next = { ...prefs, [key]: !prefs[key] };
		setPrefs(next);
		setPrefsBusy(true);
		setPrefsNote("");
		try {
			const { data } = await api.updateNotificationPreferences(next);
			setPrefs(data);
			setPrefsNote("Preferences saved");
		} catch (err) {
			setPrefs(previous);
			setPrefsNote(err instanceof ApiError ? err.message : "Could not save preferences");
		} finally {
			setPrefsBusy(false);
		}
	}

	async function removeSavedSearch(id: string) {
		setRemovingSearch(id);
		try {
			await api.deleteSavedSearch(id);
			setSearches((prev) => prev.filter((s) => s.id !== id));
		} catch {
			setPrefsNote("Could not remove the saved search");
		} finally {
			setRemovingSearch("");
		}
	}

	useEffect(() => {
		if (!user) return;
    setForm({
      name: user.name,
      email: user.email ?? "",
      bio: user.bio ?? "",
      location: user.location ?? "Kigali",
      language: user.language ?? "en",
      currency: user.currency ?? "RWF",
    });
  }, [user]);

  async function onAvatar(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError("");
    setSignInNeeded(false);
    setUploading(true);
    try {
      const photo = await prepareImage(file);
      const { data: params } = await api.uploadSignature(
        "kigalicarstrader/avatars",
        photo.name.split(".").pop() ?? "jpg",
        photo.size,
      );
      const uploaded = await uploadImage(photo, params);
      setAvatar(uploaded);
    } catch (err) {
      setError(uploadErrorMessage(err, "Could not upload the photo"));
      setSignInNeeded(isSessionExpired(err));
    } finally {
      setUploading(false);
    }
  }

  async function save() {
    setBusy(true);
    setError("");
    setSignInNeeded(false);
    setSaved(false);
    try {
      await api.updateMe({
        name: form.name,
        email: form.email,
        bio: form.bio,
        location: form.location,
        language: form.language,
        currency: form.currency,
        ...(avatar ? { avatarUrl: avatar.url, avatarPublicId: avatar.publicId } : {}),
      });
      await refresh();
      setSaved(true);
      router.push("/account");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not save your profile");
    } finally {
      setBusy(false);
    }
  }

  if (!loading && !user) {
    return (
      <main className="app-column flex min-h-screen flex-col items-center justify-center px-6 text-center">
        <Lock className="size-9" />
        <h1 className="mt-4 text-xl font-extrabold">Administrator only</h1>
        <Link href="/" className="mt-4 rounded-full bg-ink px-5 py-2.5 text-sm font-bold text-white">
          Back to home
        </Link>
      </main>
    );
  }

  return (
    <main className="app-column bg-[#F4F4F5] pb-24">
      <header className="flex items-center gap-3 bg-ink px-4 py-4 text-white">
        <Link href="/account" aria-label="Back" className="grid size-8 place-items-center">
          <ArrowLeft className="size-5" />
        </Link>
        <h1 className="flex-1 text-center text-[16px] font-extrabold">Edit Profile &amp; Settings</h1>
        <Users className="size-5" />
      </header>

      <div className="px-3.5 pt-4 md:mx-auto md:max-w-[860px] md:px-6 md:pt-6">
        <div className="rounded-2xl bg-white p-4">
          <div className="flex items-center gap-4">
            <div className="relative">
              <span className="grid size-16 place-items-center overflow-hidden rounded-full bg-[#F1F1F2]">
                {avatar?.url || user?.avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={avatar?.url ?? user?.avatarUrl} alt="" className="h-full w-full object-cover" />
                ) : (
                  <User className="size-9 text-ink/40" />
                )}
              </span>
              <label className="absolute -bottom-1 -right-1 grid size-6 cursor-pointer place-items-center rounded-full bg-ink text-white">
                {uploading ? <Loader2 className="size-3 animate-spin" /> : <Camera className="size-3" />}
                <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={onAvatar} />
              </label>
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[15px] font-extrabold">{form.name || "Your name"}</p>
              <p className="text-[10.5px] text-ink/55">{user?.phone}</p>
              <label className="mt-1.5 inline-flex h-7 cursor-pointer items-center rounded-full border border-ink px-3 text-[9.5px] font-bold">
                {uploading ? "Uploading…" : "Change Photo"}
                <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={onAvatar} />
              </label>
            </div>
          </div>

          <div className="mt-4 space-y-2">
            <label className="flex items-center gap-3 rounded-xl bg-[#F5F5F6] px-3 py-2.5">
              <User className="size-4" />
              <span className="w-24 text-[10.5px] font-semibold text-ink/60">Username</span>
              <input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="min-w-0 flex-1 bg-transparent text-right text-[11.5px] font-medium outline-none"
              />
            </label>
            <label className="flex items-center gap-3 rounded-xl bg-[#F5F5F6] px-3 py-2.5">
              <Phone className="size-4" />
              <span className="w-24 text-[10.5px] font-semibold text-ink/60">Telephone</span>
              <input value={user?.phone ?? ""} readOnly className="min-w-0 flex-1 bg-transparent text-right text-[11.5px] font-medium text-ink/60 outline-none" />
            </label>
            <label className="flex items-center gap-3 rounded-xl bg-[#F5F5F6] px-3 py-2.5">
              <Mail className="size-4" />
              <span className="w-24 text-[10.5px] font-semibold text-ink/60">Email</span>
              <input
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="you@example.com"
                className="min-w-0 flex-1 bg-transparent text-right text-[11.5px] font-medium outline-none placeholder:text-ink/40"
              />
            </label>
            <label className="flex items-center gap-3 rounded-xl bg-[#F5F5F6] px-3 py-2.5">
              <Globe className="size-4" />
              <span className="w-24 text-[10.5px] font-semibold text-ink/60">Language</span>
              <GlassSelect
                value={form.language}
                onChange={(v) => {
                  setForm({ ...form, language: v });
                  // Apply the choice to the site right away, not only after saving.
                  if (v === "en" || v === "rw" || v === "fr" || v === "sw") setLanguage(v);
                }}
                options={[
                  { value: "en", label: "English" },
                  { value: "rw", label: "Kinyarwanda" },
                  { value: "fr", label: "Français" },
                  { value: "sw", label: "Kiswahili" },
                ]}
                ariaLabel="Language"
                align="right"
                className="min-w-0 flex-1 justify-end text-right text-[11.5px] font-medium"
                menuClassName="min-w-[150px]"
              />
              <ChevronRight className="size-3.5 text-ink/30" />
            </label>
            <label className="flex items-center gap-3 rounded-xl bg-[#F5F5F6] px-3 py-2.5">
              <span className="text-[12px] font-bold">$</span>
              <span className="w-24 text-[10.5px] font-semibold text-ink/60">Currency</span>
              <GlassSelect
                value={form.currency}
                onChange={(v) => {
                  setForm({ ...form, currency: v });
                  setCurrency(v as CurrencyCode);
                }}
                options={CURRENCIES.map((c) => ({ value: c.code, label: c.code }))}
                ariaLabel="Currency"
                align="right"
                className="min-w-0 flex-1 justify-end text-right text-[11.5px] font-medium"
                menuClassName="min-w-[130px]"
              />
              <ChevronRight className="size-3.5 text-ink/30" />
            </label>
            <textarea
              value={form.bio}
              onChange={(e) => setForm({ ...form, bio: e.target.value })}
              placeholder="About you"
              rows={2}
              maxLength={500}
              className="w-full rounded-xl bg-[#F5F5F6] px-3 py-2.5 text-[11.5px] outline-none"
            />
          </div>

          {error && (
            <p className="mt-3 text-center text-[10.5px] font-medium text-red-600">
              {error}{" "}
              {signInNeeded && <SessionExpiredLink next="/account/edit" />}
            </p>
          )}
          {saved && <p className="mt-3 text-center text-[10.5px] font-medium text-green-600">Saved</p>}

          <button
            onClick={save}
            disabled={busy || uploading}
            className="mt-4 flex h-11 w-full items-center justify-center gap-2 rounded-full bg-ink text-[12.5px] font-bold text-white disabled:opacity-60"
          >
            <Save className="size-4" /> {busy ? "Saving…" : "Save Changes"}
          </button>
        	        </div>

	        <div id="notifications" className="mt-3 scroll-mt-4 rounded-2xl bg-white p-4">
	          <div className="flex items-center gap-2">
	            <Bell className="size-4" />
	            <div>
	              <h2 className="text-[13px] font-extrabold leading-none">Notifications</h2>
	              <p className="mt-1 text-[9.5px] text-ink/50">Choose what reaches you and where.</p>
	            </div>
	          </div>

	          {!prefs ? (
	            <p className="mt-3 flex items-center gap-2 text-[10.5px] text-ink/50">
	              <Loader2 className="size-3.5 animate-spin" /> Loading preferences…
	            </p>
	          ) : (
	            <div className="mt-3 divide-y divide-ink/5">
	              {(
	                [
	                  { key: "newListings", label: "New car listings", hint: "Cars posted in the marketplace" },
		                  { key: "comments", label: "Comments & replies", hint: "Activity on your listings and comments" },
	                  { key: "favorites", label: "Favourites & car activity", hint: "Saves, reports and listing decisions" },
	                  { key: "savedSearches", label: "Saved search matches", hint: "New cars matching your filters" },
	                  { key: "priceDrops", label: "Price drop alerts", hint: "When a saved car gets cheaper" },
	                  { key: "accountSecurity", label: "Account & security", hint: "Verification and password changes" },
	                ] as { key: keyof NotificationPreferences; label: string; hint: string }[]
	              ).map((row) => (
	                <div key={row.key} className="flex items-center gap-3 py-2.5">
	                  <div className="min-w-0 flex-1">
	                    <p className="text-[11px] font-semibold">{row.label}</p>
	                    <p className="text-[9px] text-ink/45">{row.hint}</p>
	                  </div>
	                  <Switch
	                    label={row.label}
	                    checked={prefs[row.key]}
	                    onChange={() => void togglePref(row.key)}
	                    disabled={prefsBusy}
	                  />
	                </div>
	              ))}
	              <div className="pt-2.5">
	                <p className="text-[9px] font-bold uppercase tracking-wide text-ink/40">Channels</p>
	                <div className="mt-1 flex items-center gap-3 py-2">
	                  <div className="min-w-0 flex-1">
	                    <p className="text-[11px] font-semibold">Push notifications</p>
	                    <p className="text-[9px] text-ink/45">Delivered once a push provider is configured</p>
	                  </div>
	                  <Switch label="Push notifications" checked={prefs.push} onChange={() => void togglePref("push")} disabled={prefsBusy} />
	                </div>
	                <div className="flex items-center gap-3 py-2">
	                  <div className="min-w-0 flex-1">
	                    <p className="text-[11px] font-semibold">Email notifications</p>
	                    <p className="text-[9px] text-ink/45">Delivered once an email provider is configured</p>
	                  </div>
	                  <Switch label="Email notifications" checked={prefs.email} onChange={() => void togglePref("email")} disabled={prefsBusy} />
	                </div>
	              </div>
	            </div>
	          )}
	          {prefsNote && <p className="mt-2 text-[9.5px] font-medium text-ink/60">{prefsNote}</p>}
	        </div>

	        <div className="mt-3 rounded-2xl bg-white p-4">
	          <div className="flex items-center gap-2">
	            <Search className="size-4" />
	            <div>
	              <h2 className="text-[13px] font-extrabold leading-none">Saved searches</h2>
	              <p className="mt-1 text-[9.5px] text-ink/50">Get notified when a matching car is listed.</p>
	            </div>
	          </div>
	          <div className="mt-3 space-y-1.5">
	            {searches.map((s) => (
	              <div key={s.id} className="flex items-center gap-2 rounded-xl bg-[#F5F5F6] px-3 py-2">
	                {/* Opening the search replays the stored filters and the
	                    order it was saved with. */}
	                <Link href={`/cars?${new URLSearchParams(s.params).toString()}`} className="min-w-0 flex-1">
	                  <p className="truncate text-[11px] font-bold">{s.name}</p>
	                  <p className="truncate text-[9px] text-ink/50">
	                    {Object.entries(s.params)
	                      .map(([k, v]) => `${k}: ${v}`)
	                      .join(" · ")}
	                  </p>
	                </Link>
	                <button
	                  onClick={() => void removeSavedSearch(s.id)}
	                  disabled={removingSearch === s.id}
	                  aria-label={`Delete saved search ${s.name}`}
	                  className="grid size-7 place-items-center rounded-full text-ink/40 hover:bg-black/5 hover:text-red-500 disabled:opacity-50"
	                >
	                  {removingSearch === s.id ? <Loader2 className="size-3.5 animate-spin" /> : <Trash2 className="size-3.5" />}
	                </button>
	              </div>
	            ))}
	            {searches.length === 0 && (
	              <p className="rounded-xl bg-[#F5F5F6] px-3 py-4 text-center text-[10px] text-ink/50">
	                No saved searches yet. Apply filters on the Cars page and tap Save search.
	              </p>
	            )}
	          </div>
	        </div>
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
