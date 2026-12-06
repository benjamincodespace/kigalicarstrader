"use client";

import { type ChangeEvent, useState } from "react";
import { Camera, Loader2 } from "lucide-react";
import { SessionExpiredLink } from "@/components/session-expired-link";
import { api, isSessionExpired, prepareImage, uploadErrorMessage, uploadImage } from "@/lib/api";
import { useAuth } from "@/lib/auth";

/**
 * The administrator's own photo and name at the top of the admin page. Tapping
 * the photo opens the picker and saves the new image to their profile.
 */
export function AdminProfileCard() {
  const { user, loading, refresh } = useAuth();
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [signInNeeded, setSignInNeeded] = useState(false);

  const initial = (user?.name ?? "").trim().charAt(0).toUpperCase() || "A";

  async function onPhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // Let the same file be picked again after a failure.
    event.target.value = "";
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
      await api.updateMe({ avatarUrl: uploaded.url, avatarPublicId: uploaded.publicId });
      await refresh();
    } catch (err) {
      setError(uploadErrorMessage(err, "Could not change the photo. Please try again."));
      setSignInNeeded(isSessionExpired(err));
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="flex flex-col items-center text-center">
      <label
        className={`relative ${uploading ? "cursor-wait" : "cursor-pointer"}`}
        aria-label="Change your profile photo"
      >
        <span className="grid size-24 place-items-center overflow-hidden rounded-full bg-white/15 text-[34px] font-extrabold text-white ring-4 ring-white/15">
          {user?.avatarUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={user.avatarUrl} alt="" className="h-full w-full object-cover" />
          ) : (
            initial
          )}
        </span>
        <span className="absolute -bottom-0.5 -right-0.5 grid size-8 place-items-center rounded-full bg-white text-ink ring-[3px] ring-ink">
          {uploading ? <Loader2 className="size-4 animate-spin" /> : <Camera className="size-4" strokeWidth={2.2} />}
        </span>
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          disabled={uploading}
          onChange={onPhoto}
        />
      </label>

      <p className="mt-3 max-w-[260px] truncate text-[19px] font-extrabold tracking-[-0.01em]">
        {loading ? "…" : user?.name || "Admin"}
      </p>
      <p className="mt-1 text-[9.5px] font-semibold uppercase tracking-[0.2em] text-white/45">Administrator</p>
      <p className="mt-2 text-[10.5px] text-white/50">
        {uploading ? "Uploading photo…" : "Tap the photo to change it"}
      </p>
      {error && (
        <p role="alert" className="mt-1.5 max-w-[280px] text-[10.5px] font-medium text-red-300">
          {error}{" "}
          {signInNeeded && <SessionExpiredLink next="/admin" className="font-bold underline underline-offset-2" />}
        </p>
      )}
    </div>
  );
}
