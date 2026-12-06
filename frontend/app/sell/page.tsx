"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChangeEvent, useRef, useState } from "react";
import {
  ChevronDown,
  Fuel,
  Gauge,
  ImagePlus,
  Loader2,
  MessageCircle,
  Phone,
  Sparkles,
  Send,
  ShieldCheck,
  Tag,
  User,
} from "lucide-react";
import { Logo } from "@/components/logo";
import { GlassSelect } from "@/components/glass-select";
import { SessionExpiredLink } from "@/components/session-expired-link";
import { api, ApiError, isSessionExpired, prepareImage, uploadErrorMessage, uploadImage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useCurrency } from "@/lib/currency";
import { displayPhone, useSiteSettings } from "@/lib/site-settings";
import type { VehicleImage } from "@/lib/types";

// Suggested brands; the picker is searchable and accepts a brand it does not
// list, so a new make never blocks a listing.
const MAKES = [
  "Volkswagen",
  "Toyota",
  "Suzuki",
  "Nissan",
  "Mitsubishi",
  "Leapmotor",
  "Kia",
  "Foton",
  "Changan",
  "BYD",
  "Mercedes-Benz",
  "BMW",
  "Honda",
  "Hyundai",
  "Land Rover",
  "Mazda",
];
const FUELS = ["Petrol", "Diesel", "Hybrid", "Electric"];

// Keeps only the digits, so "5,500,000" or "RWF 5 500 000" all parse the same.
function priceValue(text: string) {
  return Number(text.replace(/[^\d]/g, "") || 0);
}

export default function SellPage() {
  const { user, loading } = useAuth();
  const { currency, rate, toRwf } = useCurrency();
  const { telHref, whatsapp, primary } = useSiteSettings();
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);

  const [images, setImages] = useState<VehicleImage[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [uploadSignInNeeded, setUploadSignInNeeded] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [aiText, setAiText] = useState("");
  const [aiBusy, setAiBusy] = useState(false);
  const [aiNote, setAiNote] = useState("");
  const [aiFailed, setAiFailed] = useState(false);
  const [form, setForm] = useState({
    make: "",
    model: "",
    year: "",
    fuel: "",
    mileage: "",
    price: "",
    condition: "used" as "new" | "used",
    transmission: "Automatic",
    location: "Kigali",
    description: "",
  });

  async function onFiles(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    if (!files.length) return;
    setUploadError("");
    setUploadSignInNeeded(false);
    setUploading(true);
    try {
      for (const file of files.slice(0, 20 - images.length)) {
        // Shrink the photo in the browser first, so a phone upload is quick.
        const photo = await prepareImage(file);
        const { data: params } = await api.uploadSignature(
          "kigalicarstrader/vehicles",
          photo.name.split(".").pop() ?? "jpg",
          photo.size,
        );
        const uploaded = await uploadImage(photo, params);
        setImages((prev) => (prev.length >= 20 ? prev : [...prev, uploaded]));
      }
    } catch (err) {
      setUploadError(uploadErrorMessage(err, "Image upload failed. Please try again."));
      setUploadSignInNeeded(isSessionExpired(err));
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  // A photo is the only requirement: the brand, model, year, price and every
  // other detail can be left empty. A listing without a price shows "Price on
  // request".
  function validate(): string {
    if (images.length === 0) return "Add at least one photo of the car.";
    if (form.year.trim() !== "") {
      const year = Number(form.year.trim());
      if (!Number.isInteger(year) || year < 1950 || year > 2100) return "Enter a valid year between 1950 and 2100.";
    }
    if (form.price.trim() !== "" && priceValue(form.price) <= 0) {
      return `Enter a price in ${currency}, or leave it empty.`;
    }
    if (form.description.length > 2000) return "The description must be 2000 characters or fewer.";
    return "";
  }

  // Gemini reads the pasted advert and fills every field it can. Anything it
  // cannot find is left as it was, so the admin only corrects what is wrong.
  async function autoFill() {
    setAiBusy(true);
    setAiNote("");
    setAiFailed(false);
    try {
      const { data } = await api.parseListing(aiText);
      setForm((prev) => ({
        ...prev,
        make: data.make || prev.make,
        model: data.model || prev.model,
        year: data.year ? String(data.year) : prev.year,
        fuel: data.fuel || prev.fuel,
        transmission: data.transmission || prev.transmission,
        mileage: data.mileageKm ? String(data.mileageKm) : prev.mileage,
        price: data.priceRwf ? String(Math.round(data.priceRwf * rate)) : prev.price,
        condition: data.condition === "new" ? "new" : "used",
        location: data.location || prev.location,
        description: data.description || prev.description,
      }));
      setAiNote("Fields filled — check them, then publish.");
    } catch (err) {
      setAiFailed(true);
      if (err instanceof ApiError) {
        setAiNote(err.message);
      } else {
        // fetch itself failed: offline, or the API dropped the connection.
        console.error("AI auto-fill request failed", err);
        setAiNote("Could not reach the server. Check your connection and try again — the API may still be waking up.");
      }
    } finally {
      setAiBusy(false);
    }
  }

  async function publish() {
    const problem = validate();
    if (problem) {
      setError(problem);
      return;
    }
    setError("");
    setBusy(true);
    try {
      const { data } = await api.createVehicle({
        make: form.make.trim(),
        model: form.model.trim(),
        year: form.year.trim() ? Number(form.year.trim()) : 0,
        priceRwf: form.price.trim() ? Math.round(toRwf(priceValue(form.price))) : 0,
        condition: form.condition,
        fuel: form.fuel || undefined,
        transmission: form.transmission,
        mileageKm: form.mileage ? Number(form.mileage) : 0,
        location: form.location,
        description: form.description || undefined,
        images,
      });
      router.push(`/cars/${data.id}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not publish the listing. Is the API running?");
    } finally {
      setBusy(false);
    }
  }

  // Hold the page while the session is checked, so the admin form is never
  // rendered for visitors (or into the static HTML).
  if (loading) {
    return <main className="app-column min-h-screen" />;
  }

  // Visitors cannot publish, so the Sell tab opens the same contact screen
  // as the More page. Administrators keep the listing form below.
  if (user?.role !== "admin") {
    return (
      <main className="app-column flex min-h-screen flex-col items-center justify-center px-6 text-center">
        <User className="size-10" />
        <h1 className="mt-4 text-2xl font-extrabold">Call or chat with our team</h1>
        <p className="mt-2 max-w-[290px] text-sm leading-snug text-ink/60">
          Our team will guide you through selling your car safely, confidently, and at the best possible price.
        </p>
        <a
          href={telHref}
          className="mt-5 flex h-11 w-full max-w-[260px] items-center justify-center gap-2 rounded-full bg-ink px-6 text-sm font-bold text-white"
        >
          <Phone className="size-4" strokeWidth={2.4} /> Call
        </a>
        <a
          href={whatsapp("Hi Kigali Car's Trade! I want to sell my car.")}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-2 flex h-11 w-full max-w-[260px] items-center justify-center gap-2 rounded-full border border-ink px-6 text-sm font-bold"
        >
          <MessageCircle className="size-4" strokeWidth={2.4} /> Chat on WhatsApp
        </a>
        <p className="mt-2 text-[11px] text-ink/50">{displayPhone(primary.phone)}</p>
      </main>
    );
  }

  return (
    <main className="app-column-dark relative overflow-hidden pb-24 text-white">
      <section className="relative min-h-[260px] md:min-h-[340px]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/images/hero-cars.jpg" alt="" className="absolute inset-0 h-[260px] w-full object-cover object-[70%_center] opacity-80 md:h-[340px]" />
        <div className="absolute inset-0 h-[260px] bg-[linear-gradient(90deg,rgba(0,0,0,0.96)_0%,rgba(0,0,0,0.86)_45%,rgba(0,0,0,0.25)_100%)] md:h-[340px]" />
        <div className="relative px-4 pb-4 pt-4 md:px-10 md:pb-8 md:pt-6">
          <div className="flex items-start justify-between">
            <Logo size="sm" />
          </div>
          <div className="mt-6 max-w-[240px] md:mt-10 md:max-w-[420px]">
            <h1 className="text-[33px] font-extrabold leading-[0.98] tracking-[-0.04em] md:text-[48px]">
              Sell Your Car
              <br />
              in Minutes!
            </h1>
            <p className="mt-2 text-[12.5px] leading-snug text-white/85">
              List your car easily and reach more buyers in Kigali.
            </p>
            <svg viewBox="0 0 120 10" className="mt-3 h-3 w-28" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
              <path d="M2 7c30-5 70-6 116-2" strokeLinecap="round" />
            </svg>
          </div>
        </div>
      </section>

      <div className="px-4 pt-2 md:w-full md:px-6 md:pt-5 lg:px-10 xl:px-14">
        <div className="md:grid md:grid-cols-[minmax(280px,340px)_minmax(0,1fr)] md:items-stretch md:gap-5 lg:grid-cols-[minmax(320px,380px)_minmax(0,1fr)] lg:gap-6">
        {/* Paste the advert: the API asks Gemini for the fields. */}
        <div className="-mx-4 border-y border-[#1a73e8]/25 bg-[linear-gradient(135deg,#eef5ff_0%,#ffffff_65%)] px-4 py-3 text-ink md:mx-0 md:flex md:h-full md:flex-col md:rounded-2xl md:border md:px-3 md:py-3">
          <div className="flex items-center gap-2">
            <Sparkles className="size-4 text-[#1a73e8]" />
            <div>
              <h2 className="text-[13px] font-extrabold leading-none">Auto-fill with AI</h2>
              <p className="mt-1 text-[9.5px] text-ink/55">
                Paste the advert (Kinyarwanda, English or French) and the form fills itself.
              </p>
            </div>
          </div>
          <textarea
            value={aiText}
            onChange={(e) => setAiText(e.target.value)}
            rows={6}
            maxLength={4000}
            placeholder={"❌❌❌ Prius shya !!!❌❌❌\nBrand : Toyota Prius\nYear : 2011\nFuel : Hybrid\nTransmission : Automatic\nPrice: 10,5M"}
            className="mt-2 h-[132px] w-full resize-y rounded-xl border border-ink/15 bg-white p-3 text-[11.5px] leading-snug text-ink caret-ink outline-none placeholder:text-ink/35 md:h-auto md:min-h-[132px] md:max-h-[240px] md:flex-1 md:py-2.5"
          />
          <button
            type="button"
            onClick={() => void autoFill()}
            disabled={aiBusy || aiText.trim().length < 8}
            className="mt-2 flex h-10 w-full items-center justify-center gap-2 rounded-full bg-[#1a73e8] text-[11.5px] font-bold text-white disabled:opacity-50 md:mt-auto"
          >
            {aiBusy ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
            {aiBusy ? "Reading the advert…" : "Fill the form with AI"}
          </button>
          {aiNote && (
            <p className={`mt-2 text-center text-[10px] font-medium ${aiFailed ? "text-red-600" : "text-emerald-700"}`}>
              {aiNote}
            </p>
          )}
          {!aiNote && (
            <p className="mt-1.5 text-center text-[9px] text-ink/45">
              Up to 5 tries a minute. Text that is not a car advert is refused instead of guessing.
            </p>
          )}
        </div>
        <div className="-mx-4 mt-3 rounded-none bg-white p-4 text-ink md:mx-0 md:mt-0 md:rounded-2xl md:p-5">
          {/* Step 1: Add Photos */}
          <div className="flex items-center gap-2">
            <ImagePlus className="size-5" strokeWidth={2.2} />
            <div>
              <h2 className="text-[17px] font-extrabold leading-none">Add Photos</h2>
              <p className="mt-1 text-[10.5px] text-ink/55">Upload 1–20 photos of your car</p>
            </div>
          </div>

          <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={onFiles} className="hidden" />
          <button
            onClick={() => fileRef.current?.click()}
            disabled={uploading || images.length >= 20}
            className="mt-3 flex w-full flex-col items-center gap-1 rounded-xl border border-dashed border-ink/25 bg-[#FAFAFA] px-4 py-5 disabled:opacity-60"
          >
            {uploading ? <Loader2 className="size-6 animate-spin" /> : <ImagePlus className="size-6" strokeWidth={2} />}
            <span className="text-[12px] font-bold">{uploading ? "Uploading…" : "Add Photos"}</span>
            <span className="text-[10px] text-ink/50">Tap to upload (1–20 photos, max 10 MB each)</span>
          </button>

          {images.length > 0 && (
            <div className="mt-3 flex gap-2 overflow-x-auto no-scrollbar">
              {images.map((img) => (
                <div key={img.publicId ?? img.url} className="relative h-16 w-20 shrink-0 overflow-hidden rounded-lg bg-[#F1F1F2]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={img.url} alt="" className="h-full w-full object-cover" />
                  <button
                    onClick={() => setImages((prev) => prev.filter((p) => p !== img))}
                    aria-label="Remove photo"
                    className="absolute right-0.5 top-0.5 grid size-4 place-items-center rounded-full bg-black/70 text-[9px] text-white"
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          )}

          {uploadError && (
            <p className="mt-2 text-center text-[10.5px] font-medium text-red-600">
              {uploadError}{" "}
              {uploadSignInNeeded && <SessionExpiredLink next="/sell" />}
            </p>
          )}

          {/* Step 2: Car Details */}
          <div className="mt-5 flex items-center gap-2">
            <Tag className="size-5" strokeWidth={2.2} />
            <div>
              <h2 className="text-[17px] font-extrabold leading-none">Car Details</h2>
              <p className="mt-1 text-[10.5px] text-ink/55">Optional — add whatever you know</p>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 2xl:grid-cols-3">
            <label className="flex h-10 items-center gap-2 rounded-full border border-ink/15 px-3">
              <Tag className="size-4 shrink-0" strokeWidth={2} />
              <GlassSelect
                value={form.make}
                onChange={(v) => setForm({ ...form, make: v })}
                placeholder="Select Brand"
                ariaLabel="Brand"
                options={MAKES.map((m) => ({ value: m, label: m }))}
                searchable
                allowCreate
                className="min-w-0 flex-1 text-[11.5px] font-medium"
                menuClassName="min-w-[220px]"
              />
            </label>

            <label className="flex h-10 items-center gap-2 rounded-full border border-ink/15 px-3">
              <ChevronDown className="size-4 shrink-0" strokeWidth={2} />
              <input
                value={form.model}
                onChange={(e) => setForm({ ...form, model: e.target.value })}
                placeholder="Model (e.g. RAV4)"
                className="min-w-0 flex-1 bg-transparent text-[11.5px] font-medium outline-none placeholder:text-ink/45"
                aria-label="Model"
              />
            </label>

            <label className="flex h-10 items-center gap-2 rounded-full border border-ink/15 px-3">
              <Tag className="size-4 shrink-0" strokeWidth={2} />
              <input
                value={form.year}
                onChange={(e) => setForm({ ...form, year: e.target.value.replace(/[^\d]/g, "") })}
                inputMode="numeric"
                placeholder="Year (optional)"
                className="min-w-0 flex-1 bg-transparent text-[11.5px] font-medium outline-none placeholder:text-ink/45"
                aria-label="Year"
              />
            </label>

            <label className="flex h-10 items-center gap-2 rounded-full border border-ink/15 px-3">
              <Fuel className="size-4 shrink-0" strokeWidth={2} />
              <GlassSelect
                value={form.fuel}
                onChange={(v) => setForm({ ...form, fuel: v })}
                placeholder="Fuel Type"
                ariaLabel="Fuel"
                options={FUELS.map((f) => ({ value: f, label: f }))}
                className="min-w-0 flex-1 text-[11.5px] font-medium"
                menuClassName="min-w-[150px]"
              />
            </label>

            <label className="flex h-10 items-center gap-2 rounded-full border border-ink/15 px-3">
              <Gauge className="size-4 shrink-0" strokeWidth={2} />
              <input
                value={form.mileage}
                onChange={(e) => setForm({ ...form, mileage: e.target.value })}
                inputMode="numeric"
                placeholder="Mileage (optional)"
                className="min-w-0 flex-1 bg-transparent text-[11.5px] font-medium outline-none placeholder:text-ink/45"
                aria-label="Mileage"
              />
            </label>

            <label className="flex h-10 items-center gap-2 rounded-full border border-ink/15 px-3">
              <span className="text-[13px] font-bold">{currency}</span>
              <input
                value={form.price}
                onChange={(e) => setForm({ ...form, price: e.target.value.replace(/[^\d]/g, "") })}
                inputMode="numeric"
                placeholder={`Price (${currency}) — optional`}
                className="min-w-0 flex-1 bg-transparent text-[11.5px] font-medium outline-none placeholder:text-ink/45"
                aria-label={`Price in ${currency}`}
              />
            </label>
          </div>

          <div className="mt-3 flex items-center gap-2 rounded-xl bg-[#F4F4F5] p-1 md:max-w-[480px]">
            {(["used", "new"] as const).map((c) => (
              <button
                key={c}
                onClick={() => setForm({ ...form, condition: c })}
                className={`h-8 flex-1 rounded-lg text-[11px] font-bold capitalize ${
                  form.condition === c ? "bg-ink text-white" : "text-ink/60"
                }`}
              >
                {c}
              </button>
            ))}
          </div>

          <textarea
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            placeholder="Describe your car (optional)"
            rows={2}
            maxLength={2000}
            className="mt-3 w-full rounded-xl border border-ink/15 p-2.5 text-[11.5px] outline-none placeholder:text-ink/45"
          />

          {error && <p className="mt-2 text-center text-[10.5px] font-medium text-red-600">{error}</p>}

          {/* Step 3: Publish Ad — a photo is required, so the button waits for one. */}
          <button
            onClick={publish}
            disabled={busy || uploading || images.length === 0}
            className="mt-4 flex h-11 w-full items-center justify-center gap-2 rounded-full bg-ink text-[13px] font-bold text-white disabled:opacity-50 md:mx-auto md:max-w-[420px]"
          >
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
            {busy ? "Publishing…" : "Post My Car"}
          </button>
          {images.length === 0 && !uploading && (
            <p className="mt-2 text-center text-[10px] text-ink/50">Add at least one photo to publish.</p>
          )}
        </div>
        </div>

        <div className="mt-3 flex items-center gap-2 rounded-xl bg-white/10 px-3 py-2.5">
          <ShieldCheck className="size-4 shrink-0" />
          <p className="text-[9.5px] text-white/70">Your information is safe and trusted with KIGALI CAR&apos;S TRADE</p>
        </div>
      </div>
    </main>
  );
}