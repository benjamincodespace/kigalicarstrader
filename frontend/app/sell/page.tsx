"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChangeEvent, useRef, useState } from "react";
import {
  Camera,
  Check,
  ChevronDown,
  Fuel,
  Gauge,
  ImagePlus,
  Loader2,
  Lock,
  Send,
  ShieldCheck,
  Tag,
  User,
} from "lucide-react";
import { Logo } from "@/components/logo";
import { api, ApiError, uploadImage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { VehicleImage } from "@/lib/types";

const MAKES = ["Toyota", "Mercedes-Benz", "BMW", "Honda", "Nissan", "Land Rover", "Hyundai", "Volkswagen", "Mazda", "Suzuki"];
const FUELS = ["Petrol", "Diesel", "Hybrid", "Electric"];

export default function SellPage() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);

  const [step, setStep] = useState(1);
  const [images, setImages] = useState<VehicleImage[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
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
    setUploading(true);
    try {
      const { data: params } = await api.uploadSignature("kigalicarstrader/vehicles");
      for (const file of files.slice(0, 8 - images.length)) {
        const uploaded = await uploadImage(file, params);
        setImages((prev) => (prev.length >= 8 ? prev : [...prev, uploaded]));
      }
    } catch (err) {
      setUploadError(
        err instanceof ApiError
          ? err.message
          : "Image upload failed. Check that Cloudinary keys are configured on the API.",
      );
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function publish() {
    setError("");
    setBusy(true);
    try {
      const { data } = await api.createVehicle({
        make: form.make,
        model: form.model,
        year: Number(form.year),
        priceRwf: Number(form.price.replace(/[,\s]/g, "")),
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

  if (!loading && !user) {
    return (
      <main className="app-column flex min-h-screen flex-col items-center justify-center px-6 text-center">
        <Lock className="size-10" />
        <h1 className="mt-4 text-2xl font-extrabold">Log in to sell your car</h1>
        <p className="mt-2 text-sm text-ink/60">Buyers will contact you on your phone number.</p>
        <Link href="/login?redirect=/sell" className="mt-5 rounded-full bg-ink px-6 py-2.5 text-sm font-bold text-white">
          Login
        </Link>
        <Link href="/signup" className="mt-2 rounded-full border border-ink px-6 py-2.5 text-sm font-bold">
          Sign up
        </Link>
      </main>
    );
  }

  return (
    <main className="app-column-dark relative overflow-hidden pb-24 text-white">
      <section className="relative">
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

      <div className="px-3 md:mx-auto md:max-w-[860px] md:px-6">
        <div className="flex items-center justify-between rounded-2xl bg-white px-4 py-3 text-ink">
          {[
            { n: 1, label: "Add Photos", icon: Camera },
            { n: 2, label: "Car Details", icon: Tag },
            { n: 3, label: "Publish Ad", icon: Check },
          ].map((s, i) => {
            const Icon = s.icon;
            const active = step === s.n;
            return (
              <div key={s.n} className="flex flex-1 items-center">
                <button onClick={() => setStep(s.n)} className="flex flex-col items-center gap-1">
                  <span
                    className={`grid size-8 place-items-center rounded-full ${
                      active ? "bg-ink text-white ring-2 ring-ink ring-offset-2" : "border border-ink/25 text-ink/70"
                    }`}
                  >
                    {active ? <Icon className="size-4" /> : <span className="text-[11px] font-bold">{s.n}</span>}
                  </span>
                  <span className={`text-center text-[9px] font-semibold ${active ? "text-ink" : "text-ink/45"}`}>{s.label}</span>
                </button>
                {i < 2 && <span className="mx-2 h-px flex-1 bg-ink/15" />}
              </div>
            );
          })}
        </div>

        <div className="mt-3 rounded-2xl bg-white p-4 text-ink">
          <div className="flex items-center gap-2">
            <Tag className="size-5" strokeWidth={2.2} />
            <div>
              <h2 className="text-[17px] font-extrabold leading-none">Your Car Details</h2>
              <p className="mt-1 text-[10.5px] text-ink/55">Just a few details about your car</p>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2.5">
            <label className="flex h-10 items-center gap-2 rounded-full border border-ink/15 px-3">
              <Tag className="size-4 shrink-0" strokeWidth={2} />
              <select
                value={form.make}
                onChange={(e) => setForm({ ...form, make: e.target.value })}
                className="min-w-0 flex-1 bg-transparent text-[11.5px] font-medium outline-none"
                aria-label="Brand"
              >
                <option value="">Select Brand</option>
                {MAKES.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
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
                onChange={(e) => setForm({ ...form, year: e.target.value })}
                inputMode="numeric"
                placeholder="Year (e.g. 2020)"
                className="min-w-0 flex-1 bg-transparent text-[11.5px] font-medium outline-none placeholder:text-ink/45"
                aria-label="Year"
              />
            </label>

            <label className="flex h-10 items-center gap-2 rounded-full border border-ink/15 px-3">
              <Fuel className="size-4 shrink-0" strokeWidth={2} />
              <select
                value={form.fuel}
                onChange={(e) => setForm({ ...form, fuel: e.target.value })}
                className="min-w-0 flex-1 bg-transparent text-[11.5px] font-medium outline-none"
                aria-label="Fuel"
              >
                <option value="">Fuel Type</option>
                {FUELS.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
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
              <span className="text-[13px] font-bold">RWF</span>
              <input
                value={form.price}
                onChange={(e) => setForm({ ...form, price: e.target.value })}
                inputMode="numeric"
                placeholder="Price (RWF)"
                className="min-w-0 flex-1 bg-transparent text-[11.5px] font-medium outline-none placeholder:text-ink/45"
                aria-label="Price"
              />
            </label>
          </div>

          <div className="mt-3 flex items-center gap-2 rounded-xl bg-[#F4F4F5] p-1">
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

          <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={onFiles} className="hidden" />
          <button
            onClick={() => fileRef.current?.click()}
            disabled={uploading || images.length >= 8}
            className="mt-3 flex w-full flex-col items-center gap-1 rounded-xl border border-dashed border-ink/25 bg-[#FAFAFA] px-4 py-5 disabled:opacity-60"
          >
            {uploading ? <Loader2 className="size-6 animate-spin" /> : <ImagePlus className="size-6" strokeWidth={2} />}
            <span className="text-[12px] font-bold">{uploading ? "Uploading…" : "Add Photos"}</span>
            <span className="text-[10px] text-ink/50">Tap to upload (1–8 photos, max 5 MB each)</span>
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

          {uploadError && <p className="mt-2 text-center text-[10.5px] font-medium text-red-600">{uploadError}</p>}
          {error && <p className="mt-2 text-center text-[10.5px] font-medium text-red-600">{error}</p>}

          <button
            onClick={publish}
            disabled={busy || !form.make || !form.model || !form.year || !form.price}
            className="mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-full bg-ink text-[13px] font-bold text-white disabled:opacity-50"
          >
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
            {busy ? "Publishing…" : "Post My Car"}
          </button>
        </div>

        <div className="mt-3 flex items-center gap-2 rounded-xl bg-white/10 px-3 py-2.5">
          <ShieldCheck className="size-4 shrink-0" />
          <p className="text-[9.5px] text-white/70">Your information is safe and trusted with KIGALI CAR&apos;S TRADE</p>
        </div>
      </div>
    </main>
  );
}
