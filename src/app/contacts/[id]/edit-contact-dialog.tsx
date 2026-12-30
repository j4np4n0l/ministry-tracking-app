"use client";

import { invalidatePeopleCache } from "@/lib/people-device-cache";

import CameraPhotoButton from "@/components/camera-photo-button";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Camera, LoaderCircle, MapPin, Pencil, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import LocationMap from "@/components/maps/location-map";
import AgeRangeSelect from "@/components/age-range-select";
import { displayAgeRange } from "@/lib/age-range";

type Publisher = { id: string; full_name: string | null };
type Contact = {
  id: string;
  contact_name: string;
  age: number | null;
  age_range: string | null;
  province: string | null;
  city: string | null;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  image_path: string | null;
  bible_study: boolean;
  assigned_publisher_id: string | null;
};
type Props = {
  contact: Contact;
  publishers: Publisher[];
  currentPhotoUrl: string | null;
  cities: string[];
};
type Coordinates = { latitude: number; longitude: number };

const TARGET_PHOTO_SIZE = 200 * 1024;
const MAX_UPLOAD_SIZE = 2 * 1024 * 1024;

async function compressPhoto(file: File): Promise<File> {
  if (!file.type.startsWith("image/")) throw new Error("Please choose an image file.");
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 1600 / bitmap.width, 1200 / bitmap.height);
    let width = Math.max(1, Math.round(bitmap.width * scale));
    let height = Math.max(1, Math.round(bitmap.height * scale));
    for (let attempt = 0; attempt < 5; attempt++) {
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Unable to process this image in your browser.");
      context.drawImage(bitmap, 0, 0, width, height);
      for (const quality of [0.82, 0.76, 0.70, 0.64, 0.58]) {
        const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", quality));
        if (!blob || blob.type !== "image/webp") throw new Error("Your browser could not convert this photo to WebP. Try another browser.");
        if (blob.size <= TARGET_PHOTO_SIZE || (attempt === 4 && blob.size <= MAX_UPLOAD_SIZE)) {
          return new File([blob], `${file.name.replace(/\.[^.]+$/, "") || "house-photo"}.webp`, { type: "image/webp", lastModified: Date.now() });
        }
      }
      width = Math.max(1, Math.round(width * 0.82));
      height = Math.max(1, Math.round(height * 0.82));
    }
    throw new Error("This photo is still too large after compression. Please choose a smaller image.");
  } finally {
    bitmap.close();
  }
}

const inputClass = "w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm outline-none focus:border-accent dark:border-slate-700 dark:bg-slate-950";

export default function EditContactDialog({ contact, publishers, currentPhotoUrl, cities }: Props) {
  const router = useRouter();
  const supabase = createClient();
  const [open, setOpen] = useState(false);
  const [customCity, setCustomCity] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [locationError, setLocationError] = useState("");
  const [coordinates, setCoordinates] = useState<Coordinates | null>(
    contact.latitude !== null && contact.longitude !== null
      ? { latitude: contact.latitude, longitude: contact.longitude }
      : null
  );
  const [form, setForm] = useState({
    contact_name: contact.contact_name,
    age: displayAgeRange(contact.age_range, contact.age),
    province: contact.province ?? "",
    city: contact.city ?? "",
    address: contact.address ?? "",
    bible_study: contact.bible_study,
    assigned_publisher_id: contact.assigned_publisher_id ?? "",
  });
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState(currentPhotoUrl ?? "");
  const photoInputRef = useRef<HTMLInputElement>(null);
  async function selectPhoto(selected: File) {
    setError("");
    try {
      const compressed = await compressPhoto(selected);
      setPhoto(compressed);
      setPhotoPreview(URL.createObjectURL(compressed));
    } catch (error) {
      setPhoto(null);
      setPhotoPreview(currentPhotoUrl ?? "");
      setError(error instanceof Error ? error.message : "Unable to compress this photo.");
      if (photoInputRef.current) photoInputRef.current.value = "";
    }
  }

  function updateField(field: keyof typeof form, value: string | boolean) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  function closeDialog() {
    if (saving) return;
    setOpen(false);
    setCustomCity(false);
    setError("");
    setLocationError("");
    setPhoto(null);
    setPhotoPreview(currentPhotoUrl ?? "");
    setCoordinates(contact.latitude !== null && contact.longitude !== null
      ? { latitude: contact.latitude, longitude: contact.longitude } : null);
    if (photoInputRef.current) photoInputRef.current.value = "";
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const name = form.contact_name.trim();
    if (!name) return setError("Please enter the person's name.");

    setSaving(true);
    try {
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError || !user) throw new Error("Your session has expired. Please sign in again.");

      let imagePath = contact.image_path;
      if (photo) {
        const newPath = `${user.id}/${contact.id}/${crypto.randomUUID()}.webp`;
        const { error: uploadError } = await supabase.storage.from("contact-photos").upload(newPath, photo, {
          cacheControl: "3600", contentType: "image/webp", upsert: false,
        });
        if (uploadError) throw new Error(`Photo upload failed: ${uploadError.message}`);
        imagePath = newPath;
      }

      const previousImagePath = contact.image_path;

      const { error: updateError } = await supabase.from("contacts").update({
        contact_name: name,
        age_range: form.age || null,
        age: form.age === displayAgeRange(contact.age_range, contact.age) ? contact.age : null,
        province: form.province.trim() || null,
        city: form.city.trim() || null,
        address: form.address.trim() || null,
        bible_study: form.bible_study,
        assigned_publisher_id: form.assigned_publisher_id || null,
        latitude: coordinates?.latitude ?? null,
        longitude: coordinates?.longitude ?? null,
        image_path: imagePath,
        updated_by: user.id,
      }).eq("id", contact.id);
      if (updateError) throw new Error(updateError.message);

      // Delete the previous Storage object only after the new path is saved.
      // If deletion fails, keep the dialog open and report the orphaned file.
      if (photo && previousImagePath && previousImagePath !== imagePath) {
        const { error: deleteError } = await supabase.storage
          .from("contact-photos")
          .remove([previousImagePath]);
          console.log("Previous photo path:", previousImagePath);
          console.log("New photo path:", imagePath);
          console.log("Delete error:", deleteError);

        if (deleteError) {
          setError(`Person updated and the new photo is active, but the old photo could not be deleted: ${deleteError.message}`);
          invalidatePeopleCache(); router.refresh();
          return;
        }
      }

      setOpen(false);
      invalidatePeopleCache(); router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to update this person.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800">
        <Pencil size={16} /> Edit Person
      </button>
      {open && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) closeDialog(); }}>
          <section role="dialog" aria-modal="true" aria-labelledby="edit-contact-title" className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-6 flex items-center justify-between">
              <div><h2 id="edit-contact-title" className="text-xl font-bold">Edit Person</h2><p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Update this person’s information, location, and reference photo.</p></div>
              <button type="button" onClick={closeDialog} disabled={saving} aria-label="Close dialog" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"><X size={20} /></button>
            </div>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div><label className="mb-2 block text-sm font-medium">Person name *</label><input required value={form.contact_name} onChange={(e) => updateField("contact_name", e.target.value)} className={inputClass} /></div>
              <div><label htmlFor="edit-person-age" className="mb-2 block text-sm font-medium">Age Range</label><AgeRangeSelect id="edit-person-age" value={form.age} onChange={(value) => updateField("age", value)} className={inputClass} /></div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div><label className="mb-2 block text-sm font-medium">Province</label><input value={form.province} onChange={(e) => updateField("province", e.target.value)} className={inputClass} /></div>
                <div>
                  <label htmlFor="edit-person-city" className="mb-2 block text-sm font-medium">City</label>
                  <select id="edit-person-city" value={customCity ? "__other__" : form.city} onChange={(e) => {
                    const other = e.target.value === "__other__";
                    setCustomCity(other); updateField("city", other ? "" : e.target.value);
                  }} className={inputClass}>
                    <option value="">Select City</option>
                    {!customCity && form.city && !cities.includes(form.city) && <option value={form.city}>{form.city}</option>}
                    {cities.map((city) => <option key={city} value={city}>{city}</option>)}
                    <option value="__other__">Other City</option>
                  </select>
                  {customCity && <input aria-label="City name" value={form.city} onChange={(e) => updateField("city", e.target.value)}
                    placeholder="Enter city name" className={`${inputClass} mt-2`} />}
                </div>
              </div>
              <div><label className="mb-2 block text-sm font-medium">Address</label><textarea rows={3} value={form.address} onChange={(e) => updateField("address", e.target.value)} className={inputClass} /></div>

              <div className="space-y-3">
                <div><label className="mb-2 block text-sm font-medium">House / Landmark Photo</label><p className="mb-3 text-xs text-slate-500 dark:text-slate-400">Choose a new photo to replace the current reference photo. Images are compressed to WebP.</p>
                  {photoPreview ? <div className="space-y-2"><img src={photoPreview} alt="House or landmark preview" className="h-48 w-full rounded-xl border border-slate-200 object-cover dark:border-slate-700" />{photo && <p className="text-xs text-slate-500">Compressed WebP · {(photo.size / 1024).toFixed(0)} KB</p>}</div> : <div className="flex h-28 items-center justify-center rounded-xl border border-dashed border-slate-300 text-sm text-slate-500 dark:border-slate-700">No photo selected</div>}
                  <button type="button" onClick={() => photoInputRef.current?.click()} className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 px-4 py-3 text-sm font-medium hover:border-accent dark:border-slate-700"><Camera size={17} /> {photoPreview ? "Choose a different photo" : "Choose house or landmark photo"}</button>
                  <div className="mt-2"><CameraPhotoButton onPhoto={(file) => void selectPhoto(file)} /></div>
                  <input ref={photoInputRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(event) => { const file = event.target.files?.[0]; if (file) void selectPhoto(file); }} />
                </div>
              </div>

              <div className="space-y-3"><div><h3 className="flex items-center gap-2 text-sm font-semibold"><MapPin size={17} className="text-accent" /> House / Landmark Location</h3><p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Move the pin or tap the map to update the saved location.</p></div>
                <LocationMap latitude={coordinates?.latitude ?? null} longitude={coordinates?.longitude ?? null} onChange={(value) => setCoordinates(value)} interactive autoLocate={false} onLocationError={setLocationError} height={300} />
                {locationError && <p className="rounded-lg bg-amber-50 p-3 text-xs text-amber-800 dark:bg-amber-950 dark:text-amber-200">{locationError}</p>}
                <p className="text-xs text-slate-500 dark:text-slate-400">{coordinates ? `Location: ${coordinates.latitude.toFixed(6)}, ${coordinates.longitude.toFixed(6)}` : "No location pin saved."}</p>
                {coordinates && <button type="button" onClick={() => setCoordinates(null)} className="text-xs font-medium text-red-600 hover:underline">Clear location pin</button>}
              </div>

              <div><label className="mb-2 block text-sm font-medium">Assigned publisher</label><select value={form.assigned_publisher_id} onChange={(e) => updateField("assigned_publisher_id", e.target.value)} className={inputClass}><option value="">Unassigned</option>{publishers.map((publisher) => <option key={publisher.id} value={publisher.id}>{publisher.full_name || "Unnamed publisher"}</option>)}</select></div>
              <div><label className="mb-2 block text-sm font-medium">Is this person a Bible study?</label><div className="grid grid-cols-2 gap-2">{[true, false].map((value) => <button key={String(value)} type="button" onClick={() => updateField("bible_study", value)} aria-pressed={form.bible_study === value} className={`rounded-xl border px-4 py-3 text-sm font-medium ${form.bible_study === value ? "border-accent bg-accent-soft text-accent" : "border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300"}`}>{value ? "Yes" : "No"}</button>)}</div></div>
              {error && <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300">{error}</div>}
              <div className="flex flex-col-reverse gap-3 pt-2 sm:flex-row sm:justify-end"><button type="button" onClick={closeDialog} disabled={saving} className="rounded-xl border border-slate-200 px-5 py-3 text-sm font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800">Cancel</button><button type="submit" disabled={saving} className="inline-flex items-center justify-center gap-2 rounded-xl bg-accent px-5 py-3 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60">{saving && <LoaderCircle size={16} className="animate-spin" />}{saving ? "Saving..." : "Save Changes"}</button></div>
            </form>
          </section>
        </div>
      )}
    </>
  );
}
