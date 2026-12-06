"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ChangeEvent, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ImagePlus,
  Loader2,
  Lock,
  Save,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { GlassSelect } from "@/components/glass-select";
import { SessionExpiredLink } from "@/components/session-expired-link";
import { api, ApiError, isSessionExpired, prepareImage, uploadErrorMessage, uploadImage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useCurrency } from "@/lib/currency";
import { carName } from "@/lib/format";
import type { VehicleDetail, VehicleImage } from "@/lib/types";

const FUELS = ["Petrol", "Diesel", "Hybrid", "Electric"];
const TRANSMISSIONS = ["Automatic", "Manual"];
const BODY_TYPES = ["SUV", "Sedan", "Hatchback", "Pickup", "Coupe", "Van", "Wagon"];

export default function EditVehiclePage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { user, loading } = useAuth();
  const { currency, rate, toRwf } = useCurrency();
  const fileRef = useRef<HTMLInputElement>(null);

  const [detail, setDetail] = useState<VehicleDetail | null>(null);
  const [loadError, setLoadError] = useState("");
  const [loadingVehicle, setLoadingVehicle] = useState(true);
  const [forbidden, setForbidden] = useState(false);
  const [images, setImages] = useState<VehicleImage[]>([]);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [signInNeeded, setSignInNeeded] = useState(false);
  const [notice, setNotice] = useState("");
  const [form, setForm] = useState({
    make: "",
    model: "",
    year: "",
    price: "",
    condition: "used" as "new" | "used",
    fuel: "",
    transmission: "Automatic",
    mileage: "",
    engine: "",
    color: "",
    bodyType: "",
    location: "Kigali",
    description: "",
  });

  useEffect(() => {
    let active = true;
    api
      .vehicle(id)
      .then(({ data }) => {
        if (!active) return;
        setDetail(data);
        const v = data.vehicle;
        setImages(v.images ?? []);
        setForm({
          make: v.make,
          model: v.model,
          year: String(v.year),
          price: String(Math.round(v.priceRwf * rate)),
          condition: v.condition,
          fuel: v.fuel ?? "",
          transmission: v.transmission ?? "Automatic",
          mileage: v.mileageKm ? String(v.mileageKm) : "",
          engine: v.engine ?? "",
          color: v.color ?? "",
          bodyType: v.bodyType ?? "",
          location: v.location ?? "Kigali",
          description: v.description ?? "",
        });
        if (user && data.seller.id !== user.id && user.role !== "admin") setForbidden(true);
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(err instanceof ApiError ? err.message : "Could not load this listing");
      })
      .finally(() => active && setLoadingVehicle(false));
    return () => {
      active = false;
    };
  }, [id, user]);

  async function onFiles(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    if (!files.length) return;
    setUploading(true);
    setError("");
    setSignInNeeded(false);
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
      setError(uploadErrorMessage(err, "Image upload failed. Please try again."));
      setSignInNeeded(isSessionExpired(err));
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  // Photos are the only requirement; brand, model, price and the rest are
  // optional, so image-only listings stay editable.
  function validate(): string {
    if (images.length === 0) return "Keep at least one photo on the listing.";
    if (form.year.trim() !== "") {
      const year = Number(form.year);
      if (!Number.isInteger(year) || year < 1950 || year > 2100) return "Enter a valid year between 1950 and 2100.";
    }
    const price = Number(form.price.replace(/[,\s]/g, "") || 0);
    if (!Number.isFinite(price) || price < 0) return "Enter a price greater than zero.";
    if (form.description.length > 2000) return "The description must be 2000 characters or fewer.";
    return "";
  }

  async function save() {
    const problem = validate();
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await api.updateVehicle(id, {
        make: form.make.trim(),
        model: form.model.trim(),
        year: Number(form.year),
        priceRwf: Math.round(toRwf(Number(form.price.replace(/[,\s]/g, "")))),
        condition: form.condition,
        fuel: form.fuel || undefined,
        transmission: form.transmission,
        mileageKm: form.mileage ? Number(form.mileage) : 0,
        engine: form.engine || undefined,
        color: form.color || undefined,
        bodyType: form.bodyType || undefined,
        location: form.location,
        description: form.description || undefined,
        images,
      });
      setNotice("Listing updated");
      router.push(`/cars/${id}`);
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) {
        setError("You can only edit your own listings.");
      } else {
        setError(err instanceof ApiError ? err.message : "Could not save the listing. Is the API running?");
      }
    } finally {
      setBusy(false);
    }
  }

  if (!loading && !user) {
    return (
      <main className="app-column flex min-h-screen flex-col items-center justify-center px-6 text-center">
        <Lock className="size-9" />
        <h1 className="mt-4 text-xl font-extrabold">Administrator only</h1>
        <Link href={`/cars/${id}`} className="mt-4 rounded-full bg-ink px-5 py-2.5 text-sm font-bold text-white">
          Back to the car
        </Link>
      </main>
    );
  }

  if (loadingVehicle) {
    return (
      <main className="app-column bg-[#F4F4F5]">
        <div className="h-16 animate-pulse bg-ink" />
        <div className="m-3 h-96 animate-pulse rounded-2xl bg-white" />
      </main>
    );
  }

  if (forbidden || loadError || !detail) {
    return (
      <main className="app-column flex min-h-screen flex-col items-center justify-center px-6 text-center">
        <Lock className="size-9" />
        <h1 className="mt-4 text-xl font-extrabold">{forbidden ? "You can only edit your own listings" : "Listing not available"}</h1>
        <p className="mt-2 text-sm text-ink/60">{loadError || "This car may have been removed."}</p>
        <Link href={`/cars/${id}`} className="mt-4 rounded-full bg-ink px-5 py-2.5 text-sm font-bold text-white">
          Back to listing
        </Link>
      </main>
    );
  }

  const field = "h-11 w-full rounded-xl border border-ink/15 bg-white px-3 text-[11.5px] font-medium outline-none focus:border-ink";
  const label = "text-[10.5px] font-bold text-ink/60";

  return (
    <main className="app-column bg-[#F4F4F5] pb-24">
      <header className="flex items-center gap-3 bg-ink px-4 py-4 text-white">
        <Link href={`/cars/${id}`} aria-label="Back" className="grid size-8 place-items-center">
          <ArrowLeft className="size-5" />
        </Link>
        <h1 className="flex-1 text-center text-[16px] font-extrabold">Edit Listing</h1>
        <span className="w-8" />
      </header>

      <div className="px-3.5 pt-4 md:mx-auto md:max-w-[860px] md:px-6 md:pt-6">
        <div className="rounded-2xl bg-white p-4">
          <p className="text-[12px] font-extrabold">
            {carName(detail.vehicle.make, detail.vehicle.model)}
          </p>
          <p className="text-[9.5px] text-ink/50">Changes are visible to buyers immediately.</p>

          <div className="mt-4 grid grid-cols-2 gap-2.5">
            <label className={label}>
              Brand
              <input value={form.make} onChange={(e) => setForm({ ...form, make: e.target.value })} maxLength={60} className={`${field} mt-1`} />
            </label>
            <label className={label}>
              Model
              <input value={form.model} onChange={(e) => setForm({ ...form, model: e.target.value })} maxLength={60} className={`${field} mt-1`} />
            </label>
            <label className={label}>
              Year
              <input
                value={form.year}
                onChange={(e) => setForm({ ...form, year: e.target.value })}
                inputMode="numeric"
                className={`${field} mt-1`}
              />
            </label>
            <label className={label}>
              Price ({currency})
              <input
                value={form.price}
                onChange={(e) => setForm({ ...form, price: e.target.value })}
                inputMode="numeric"
                className={`${field} mt-1`}
              />
            </label>
            <label className={label}>
              Fuel
              <GlassSelect
                value={form.fuel}
                onChange={(v) => setForm({ ...form, fuel: v })}
                placeholder="Not specified"
                ariaLabel="Fuel"
                options={[{ value: "", label: "Not specified" }, ...FUELS.map((f) => ({ value: f, label: f }))]}
                className={`${field} mt-1`}

              />
            </label>
            <label className={label}>
              Transmission
              <GlassSelect
                value={form.transmission}
                onChange={(v) => setForm({ ...form, transmission: v })}
                placeholder="Not specified"
                ariaLabel="Transmission"
                options={TRANSMISSIONS.map((t) => ({ value: t, label: t }))}
                className={`${field} mt-1`}

              />
            </label>
            <label className={label}>
              Mileage (km)
              <input
                value={form.mileage}
                onChange={(e) => setForm({ ...form, mileage: e.target.value })}
                inputMode="numeric"
                className={`${field} mt-1`}
              />
            </label>
            <label className={label}>
              Body type
              <GlassSelect
                value={form.bodyType}
                onChange={(v) => setForm({ ...form, bodyType: v })}
                placeholder="Not specified"
                ariaLabel="Body type"
                options={[{ value: "", label: "Not specified" }, ...BODY_TYPES.map((b) => ({ value: b, label: b }))]}
                className={`${field} mt-1`}

              />
            </label>
            <label className={label}>
              Engine
              <input value={form.engine} onChange={(e) => setForm({ ...form, engine: e.target.value })} maxLength={30} className={`${field} mt-1`} />
            </label>
            <label className={label}>
              Colour
              <input value={form.color} onChange={(e) => setForm({ ...form, color: e.target.value })} maxLength={30} className={`${field} mt-1`} />
            </label>
            <label className={label}>
              Location
              <input value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} maxLength={60} className={`${field} mt-1`} />
            </label>
            <div className={label}>
              Condition
              <div className="mt-1 flex h-11 items-center gap-1 rounded-xl bg-[#F4F4F5] p-1">
                {(["used", "new"] as const).map((c) => (
                  <button
                    key={c}
                    onClick={() => setForm({ ...form, condition: c })}
                    className={`h-9 flex-1 rounded-lg text-[11px] font-bold capitalize ${
                      form.condition === c ? "bg-ink text-white" : "text-ink/60"
                    }`}
                  >
                    {c}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <label className={`${label} mt-3 block`}>
            Description
            <textarea
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              rows={4}
              maxLength={2000}
              className="mt-1 w-full rounded-xl border border-ink/15 p-2.5 text-[11.5px] outline-none focus:border-ink"
            />
          </label>

          <p className={`${label} mt-4`}>Photos ({images.length}/20)</p>
          <div className="mt-1.5 grid grid-cols-4 gap-2">
            {images.map((img) => (
              <div key={img.publicId ?? img.url} className="relative aspect-square overflow-hidden rounded-lg bg-[#F1F1F2]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={img.url} alt="" className="h-full w-full object-cover" />
                <button
                  onClick={() => setImages((prev) => prev.filter((p) => p !== img))}
                  aria-label="Remove photo"
                  className="absolute right-1 top-1 grid size-5 place-items-center rounded-full bg-black/70 text-white"
                >
                  <Trash2 className="size-2.5" />
                </button>
              </div>
            ))}
            {images.length < 20 && (
              <button
                onClick={() => fileRef.current?.click()}
                disabled={uploading}
                className="grid aspect-square place-items-center rounded-lg border border-dashed border-ink/25 bg-[#FAFAFA] text-ink/50 disabled:opacity-60"
              >
                {uploading ? <Loader2 className="size-4 animate-spin" /> : <ImagePlus className="size-4" />}
              </button>
            )}
          </div>
          <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={onFiles} className="hidden" />

          {error && (
            <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-[10.5px] font-medium text-red-600">
              {error}{" "}
              {signInNeeded && <SessionExpiredLink next={`/cars/${id}/edit`} />}
            </p>
          )}
          {notice && <p className="mt-3 text-[10.5px] font-medium text-green-700">{notice}</p>}

          <div className="mt-4 flex gap-2">
            <Link
              href={`/cars/${id}`}
              className="flex h-11 flex-1 items-center justify-center rounded-full border border-ink/20 text-[12px] font-bold"
            >
              Cancel
            </Link>
            <button
              onClick={() => void save()}
              disabled={busy}
              className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-full bg-ink text-[12px] font-bold text-white disabled:opacity-60"
            >
              {busy ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Save changes
            </button>
          </div>

          <p className="mt-3 flex items-center gap-1.5 text-[9px] text-ink/45">
            <ShieldCheck className="size-3" /> Only you and administrators can edit this listing.
          </p>
        </div>
      </div>
    </main>
  );
}
