"use client";

import { invalidatePeopleCache } from "@/lib/people-device-cache";

import CameraPhotoButton from "@/components/camera-photo-button";

import AgeRangeSelect from "@/components/age-range-select";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { X, Plus, LoaderCircle, MapPin, Camera } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import LocationMap from "@/components/maps/location-map";
import CalendarDateInput, { localDateInput } from "@/components/calendar-date-input";

type Publisher = { id: string; full_name: string | null };
type Props = { publishers: Publisher[] };
type Coordinates = { latitude: number; longitude: number };

const TARGET_PHOTO_SIZE = 200 * 1024;
const MAX_UPLOAD_SIZE = 2 * 1024 * 1024;

async function compressPhoto(file: File): Promise<File> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Please choose an image file.");
  }

  const bitmap = await createImageBitmap(file);
  try {
    const maxWidth = 1600;
    const maxHeight = 1200;
    const scale = Math.min(1, maxWidth / bitmap.width, maxHeight / bitmap.height);
    let width = Math.max(1, Math.round(bitmap.width * scale));
    let height = Math.max(1, Math.round(bitmap.height * scale));

    for (let resizeAttempt = 0; resizeAttempt < 5; resizeAttempt++) {
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Unable to process this image in your browser.");

      context.drawImage(bitmap, 0, 0, width, height);

      for (const quality of [0.82, 0.76, 0.70, 0.64, 0.58]) {
        const blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob(resolve, "image/webp", quality)
        );
        if (!blob || blob.type !== "image/webp") {
          throw new Error("Your browser could not convert this photo to WebP. Try another browser.");
        }

        if (blob.size <= TARGET_PHOTO_SIZE || (resizeAttempt === 4 && blob.size <= MAX_UPLOAD_SIZE)) {
          return new File([blob], `${file.name.replace(/\.[^.]+$/, "") || "house-photo"}.webp`, {
            type: "image/webp",
            lastModified: Date.now(),
          });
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

const inputClass =
  "w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm outline-none focus:border-accent dark:border-slate-700 dark:bg-slate-950";

function createInitialForm(assignedPublisherId = "") {
  return {
    contact_name: "",
    date_recorded: localDateInput(),
    age: "",
    province: "",
    city: "",
    address: "",
    bible_study: false,
    assigned_publisher_id: assignedPublisherId,
  };
}

export default function AddContactDialog({ publishers }: Props) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loadingPublisher, setLoadingPublisher] = useState(true);
  const [error, setError] = useState("");
  const [locationError, setLocationError] = useState("");
  const [coordinates, setCoordinates] = useState<Coordinates | null>(null);
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const [form, setForm] = useState(() => createInitialForm());
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState("");
  const photoInputRef = useRef<HTMLInputElement>(null);

  // Match the authenticated account to its publisher profile.
  useEffect(() => {
    let active = true;

    async function loadCurrentPublisher() {
      setLoadingPublisher(true);
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (!active) return;

      if (authError || !user) {
        setLoadingPublisher(false);
        return;
      }

      setForm((current) => ({
        ...current,
        assigned_publisher_id: publishers.some((publisher) => publisher.id === user.id)
          ? user.id
          : current.assigned_publisher_id,
      }));
      setLoadingPublisher(false);
    }

    loadCurrentPublisher();

    return () => {
      active = false;
    };
  }, [supabase, publishers]);

  function updateField(field: keyof ReturnType<typeof createInitialForm>, value: string | boolean) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  async function selectPhoto(selected: File) {
    setError("");
    try {
      const compressed = await compressPhoto(selected);
      setPhoto(compressed);
      setPhotoPreview(URL.createObjectURL(compressed));
    } catch (error) {
      setPhoto(null);
      setPhotoPreview("");
      setError(error instanceof Error ? error.message : "Unable to compress this photo.");
      if (photoInputRef.current) photoInputRef.current.value = "";
    }
  }

  function resetPhoto() {
    setPhoto(null);
    setPhotoPreview("");
    if (photoInputRef.current) photoInputRef.current.value = "";
  }

  function closeDialog() {
    if (saving) return;
    setOpen(false);
    setError("");
    setLocationError("");
    setCoordinates(null);
    setAccuracy(null);
    resetPhoto();
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    const name = form.contact_name.trim();
    if (!name) {
      setError("Please enter the person's name.");
      return;
    }

    setSaving(true);
    try {
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (authError || !user) {
        throw new Error("Your session has expired. Please sign in again.");
      }

      // Always use the authenticated publisher as the default assignment
      // when their profile is present in the active publishers list.
      const assignedPublisherId = publishers.some((publisher) => publisher.id === user.id)
        ? user.id
        : form.assigned_publisher_id || null;

      const { data: insertedContact, error: insertError } = await supabase
        .from("contacts")
        .insert({
          contact_name: name,
          date_recorded: form.date_recorded,
          age_range: form.age || null,
          province: form.province.trim() || null,
          city: form.city.trim() || null,
          address: form.address.trim() || null,
          bible_study: form.bible_study,
          assigned_publisher_id: assignedPublisherId,
          latitude: coordinates?.latitude ?? null,
          longitude: coordinates?.longitude ?? null,
          created_by: user.id,
        })
        .select("id")
        .single();

      if (insertError) throw new Error(insertError.message);

      if (photo && insertedContact) {
        const imagePath = `${user.id}/${insertedContact.id}/${crypto.randomUUID()}.webp`;
        const { error: uploadError } = await supabase.storage
          .from("contact-photos")
          .upload(imagePath, photo, {
            cacheControl: "3600",
            contentType: "image/webp",
            upsert: false,
          });

        if (uploadError) {
          setError(`Person saved, but the photo could not be uploaded: ${uploadError.message}`);
          invalidatePeopleCache(); router.refresh();
          return;
        }

        const { error: photoUpdateError } = await supabase
          .from("contacts")
          .update({ image_path: imagePath })
          .eq("id", insertedContact.id);

        if (photoUpdateError) {
          setError(`Person saved and photo uploaded, but the photo link could not be saved: ${photoUpdateError.message}`);
          invalidatePeopleCache(); router.refresh();
          return;
        }
      }

      setForm(createInitialForm(assignedPublisherId ?? ""));
      setCoordinates(null);
      setAccuracy(null);
      resetPhoto();
      setOpen(false);
      invalidatePeopleCache(); router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save the person.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => { setForm((current) => ({ ...current, date_recorded: localDateInput() })); setOpen(true); }}
        className="inline-flex items-center justify-center gap-2 rounded-xl bg-accent px-4 py-3 text-sm font-semibold text-white transition-opacity hover:opacity-90"
      >
        <Plus size={18} />
        Add Person
      </button>

      {open && (
        <div
          className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/50 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeDialog();
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="add-contact-title"
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="mb-6 flex items-center justify-between">
              <div>
                <h2 id="add-contact-title" className="text-xl font-bold">Add Person</h2>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  Enter the person&apos;s information and location.
                </p>
              </div>
              <button
                type="button"
                onClick={closeDialog}
                disabled={saving}
                aria-label="Close dialog"
                className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="mb-2 block text-sm font-medium">Person name *</label>
                <input
                  required
                  autoFocus
                  value={form.contact_name}
                  onChange={(e) => updateField("contact_name", e.target.value)}
                  placeholder="Enter full name"
                  className={inputClass}
                />
              </div>

              <div>
                <label htmlFor="person-recorded-date" className="mb-2 block text-sm font-medium">Date recorded *</label>
                <CalendarDateInput id="person-recorded-date" label="Date recorded" value={form.date_recorded} onChange={(value) => updateField("date_recorded", value)} required />
              </div>

              <div>
                <label htmlFor="add-person-age" className="mb-2 block text-sm font-medium">Age Range</label>
                <AgeRangeSelect id="add-person-age" value={form.age} onChange={(value) => updateField("age", value)} className={inputClass} />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-2 block text-sm font-medium">Province</label>
                  <input
                    value={form.province}
                    onChange={(e) => updateField("province", e.target.value)}
                    placeholder="Province"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="mb-2 block text-sm font-medium">City</label>
                  <input
                    value={form.city}
                    onChange={(e) => updateField("city", e.target.value)}
                    placeholder="City or municipality"
                    className={inputClass}
                  />
                </div>
              </div>

              <div>
                <label className="mb-2 block text-sm font-medium">Address</label>
                <textarea
                  rows={3}
                  value={form.address}
                  onChange={(e) => updateField("address", e.target.value)}
                  placeholder="Enter address or location details"
                  className={inputClass}
                />
              </div>

              <div className="space-y-3">
                <div>
                  <label className="mb-2 block text-sm font-medium">House / Landmark Photo</label>
                  <p className="mb-3 text-xs text-slate-500 dark:text-slate-400">
                    Add a photo of the house, gate, or nearby landmark to help publishers identify the location.
                  </p>
                  {photoPreview ? (
                    <div className="space-y-2">
                      <img
                        src={photoPreview}
                        alt="House or landmark preview"
                        className="h-48 w-full rounded-xl border border-slate-200 object-cover dark:border-slate-700"
                      />
                      <p className="text-xs text-slate-500">
                        Compressed WebP · {(photo?.size ?? 0) / 1024 < 1
                          ? `${photo?.size ?? 0} bytes`
                          : `${((photo?.size ?? 0) / 1024).toFixed(0)} KB`}
                      </p>
                      <button
                        type="button"
                        onClick={resetPhoto}
                        className="text-xs font-medium text-red-600 hover:underline"
                      >
                        Remove selected photo
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => photoInputRef.current?.click()}
                      className="flex h-36 w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 text-sm text-slate-600 hover:border-accent hover:text-accent dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300"
                    >
                      <Camera size={24} />
                      <span>Choose house or landmark photo</span>
                      <span className="text-xs text-slate-400">
                        Images are automatically resized and converted to WebP · Target 200 KB
                      </span>
                    </button>
                  )}
                  <div className="mt-2"><CameraPhotoButton onPhoto={(file) => void selectPhoto(file)} /></div>
                  <input
                    ref={photoInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(event) => { const file = event.target.files?.[0]; if (file) void selectPhoto(file); }}
                  />
                </div>
              </div>

              <div className="space-y-3">
                <div>
                  <h3 className="flex items-center gap-2 text-sm font-semibold">
                    <MapPin size={17} className="text-accent" />
                    House / Landmark Location
                  </h3>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Allow GPS to locate you. The map will center on your device and show the estimated accuracy area. Move the pin if the house is nearby.
                  </p>
                </div>

                <LocationMap
                  latitude={coordinates?.latitude ?? null}
                  longitude={coordinates?.longitude ?? null}
                  onChange={(value) => {
                    setCoordinates(value);
                    setAccuracy(null);
                  }}
                  interactive
                  autoLocate
                  accuracy={accuracy}
                  onAccuracyChange={setAccuracy}
                  onLocationError={setLocationError}
                  height={300}
                />

                {locationError && (
                  <p className="rounded-lg bg-amber-50 p-3 text-xs text-amber-800 dark:bg-amber-950 dark:text-amber-200">
                    {locationError}
                  </p>
                )}

                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {coordinates
                    ? `Location: ${coordinates.latitude.toFixed(6)}, ${coordinates.longitude.toFixed(6)}${accuracy !== null ? ` · GPS accuracy approximately ${Math.round(accuracy)} m` : " · Pin manually adjusted"}`
                    : "Waiting for GPS location. You can also tap the map to place a pin."}
                </p>

                {coordinates && (
                  <button
                    type="button"
                    onClick={() => {
                      setCoordinates(null);
                      setAccuracy(null);
                    }}
                    className="text-xs font-medium text-red-600 hover:underline"
                  >
                    Clear location pin
                  </button>
                )}
              </div>

              <div>
                <label className="mb-2 block text-sm font-medium">Assigned publisher</label>
                <select
                  value={form.assigned_publisher_id}
                  onChange={(e) => updateField("assigned_publisher_id", e.target.value)}
                  disabled={loadingPublisher}
                  className={inputClass}
                >
                  <option value="">Unassigned</option>
                  {publishers.map((publisher) => (
                    <option key={publisher.id} value={publisher.id}>
                      {publisher.full_name || "Unnamed publisher"}
                    </option>
                  ))}
                </select>
                {loadingPublisher && (
                  <p className="mt-1 text-xs text-slate-500">Loading your publisher profile...</p>
                )}
              </div>

              <div>
                <label className="mb-2 block text-sm font-medium">Is this person a Bible study?</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => updateField("bible_study", true)}
                    aria-pressed={form.bible_study}
                    className={`rounded-xl border px-4 py-3 text-sm font-medium ${
                      form.bible_study
                        ? "border-accent bg-accent-soft text-accent"
                        : "border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                    }`}
                  >
                    Yes
                  </button>
                  <button
                    type="button"
                    onClick={() => updateField("bible_study", false)}
                    aria-pressed={!form.bible_study}
                    className={`rounded-xl border px-4 py-3 text-sm font-medium ${
                      !form.bible_study
                        ? "border-accent bg-accent-soft text-accent"
                        : "border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                    }`}
                  >
                    No
                  </button>
                </div>
              </div>

              {error && (
                <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300">
                  {error}
                </div>
              )}

              <div className="flex flex-col-reverse gap-3 pt-2 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={closeDialog}
                  disabled={saving}
                  className="rounded-xl border border-slate-200 px-5 py-3 text-sm font-medium hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving || loadingPublisher}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-accent px-5 py-3 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60"
                >
                  {saving && <LoaderCircle size={16} className="animate-spin" />}
                  {saving ? "Saving..." : "Save Person"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </>
  );
}
