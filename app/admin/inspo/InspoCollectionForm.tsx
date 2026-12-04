"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  createInspoCoverUploadUrl,
  createInspoPhotographUploadUrl,
  deleteInspoCollection,
  saveInspoCollection,
} from "@/app/admin/inspo/actions";
import AspectCropDialog from "@/components/inspo/AspectCropDialog";
import GenerateImagesModal from "@/components/inspo/GenerateImagesModal";
import InspoHeroCardPreview from "@/components/inspo/InspoHeroCardPreview";
import {
  INSPO_HERO_ASPECT_RATIO,
  prepareMagazinePhotograph,
} from "@/lib/inspo/imageCrop";
import { createClient } from "@/lib/supabase/client";
import {
  INSPO_IMAGES_BUCKET,
  INSPO_PHOTO_ASPECT_RATIO,
  type InspoCollectionRow,
  type InspoPhotographWithUrl,
} from "@/lib/inspo/types";

type PendingPhoto = {
  key: string;
  /** Stable id used for Storage path + DB insert on save. */
  photographId: string;
  file: File;
  previewUrl: string;
  /** Original file kept so Adjust Crop can reopen the source. */
  sourceFile: File;
};

type CropTarget =
  | { mode: "cover"; file: File }
  | { mode: "pending"; key: string; file: File }
  | { mode: "replace"; photographId: string; file: File };

/** Combined publish state + placement for Save Changes. */
type Placement = "draft" | "discover" | "featured";

function initialPlacement(collection: InspoCollectionRow | null): Placement {
  if (!collection || collection.status !== "published") return "draft";
  if (collection.is_featured) return "featured";
  return "discover";
}

type InspoCollectionFormProps = {
  collection?: InspoCollectionRow | null;
  photographs?: InspoPhotographWithUrl[];
  coverSignedUrl?: string | null;
  error?: string | null;
  saved?: boolean;
};

export default function InspoCollectionForm({
  collection = null,
  photographs = [],
  coverSignedUrl = null,
  error = null,
  saved = false,
}: InspoCollectionFormProps) {
  const isNew = !collection;
  const [title, setTitle] = useState(collection?.title || "");
  const [description, setDescription] = useState(collection?.description || "");
  const [placement, setPlacement] = useState<Placement>(() =>
    initialPlacement(collection),
  );
  const [coverPreview, setCoverPreview] = useState<string | null>(coverSignedUrl);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [coverSourceFile, setCoverSourceFile] = useState<File | null>(null);
  const [photoIds, setPhotoIds] = useState(
    photographs.map((photo) => photo.id),
  );
  const [removedIds, setRemovedIds] = useState<string[]>([]);
  const [pendingPhotos, setPendingPhotos] = useState<PendingPhoto[]>([]);
  const [replacements, setReplacements] = useState<
    Record<string, { file: File; previewUrl: string; sourceFile: File }>
  >({});
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [clientError, setClientError] = useState<string | null>(null);
  const [showSavedBanner, setShowSavedBanner] = useState(saved);
  const [uploadProgress, setUploadProgress] = useState<string | null>(null);

  // Server-action redirect updates `saved` without always remounting this client
  // form; re-show the banner after a successful save.
  useEffect(() => {
    if (saved) {
      setShowSavedBanner(true);
      setClientError(null);
    }
  }, [saved]);
  const [cropTarget, setCropTarget] = useState<CropTarget | null>(null);
  const [generateOpen, setGenerateOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const formRef = useRef<HTMLFormElement>(null);
  const preparingRef = useRef(false);
  const savingRef = useRef(false);
  /**
   * Paths already uploaded this editing session for a pending photographId.
   * Retries reuse the same Storage object instead of minting a new version.
   */
  const uploadedPendingPathsRef = useRef<
    Map<string, { image_path: string; bytes: number }>
  >(new Map());
  const router = useRouter();
  const pathname = usePathname();
  const newCollectionId = useMemo(
    () => collection?.id || crypto.randomUUID(),
    [collection?.id],
  );

  function clearSavedBannerFromUrl() {
    setShowSavedBanner(false);
    if (
      typeof window !== "undefined" &&
      window.location.search.includes("saved=")
    ) {
      router.replace(pathname, { scroll: false });
    }
  }

  function releasePendingPhoto(item: PendingPhoto) {
    if (item.previewUrl.startsWith("blob:")) {
      URL.revokeObjectURL(item.previewUrl);
    }
    uploadedPendingPathsRef.current.delete(item.photographId);
  }

  /** Move successfully persisted pending photos into the existing-photo order. */
  function promotePersistedPendingPhotos(persistedIds: string[]) {
    if (persistedIds.length === 0) return;
    const persisted = new Set(persistedIds);
    setPendingPhotos((prev) => {
      const keep: PendingPhoto[] = [];
      for (const item of prev) {
        if (persisted.has(item.photographId)) {
          releasePendingPhoto(item);
          continue;
        }
        keep.push(item);
      }
      return keep;
    });
    setPhotoIds((prev) => {
      const next = [...prev];
      for (const id of persistedIds) {
        if (!next.includes(id)) next.push(id);
      }
      return next;
    });
    router.refresh();
  }

  const visiblePhotos = photoIds
    .filter((id) => !removedIds.includes(id))
    .map((id) => photographs.find((photo) => photo.id === id))
    .filter((photo): photo is InspoPhotographWithUrl => Boolean(photo));

  function enqueueCover(files: FileList | File[]) {
    const list = Array.from(files).filter((file) =>
      file.type.startsWith("image/"),
    );
    if (list.length === 0) {
      setClientError("Please choose a JPEG, PNG, or WebP cover image.");
      return;
    }
    setClientError(null);
    setCoverSourceFile(list[0]);
    setCropTarget({ mode: "cover", file: list[0] });
  }

  async function enqueuePhotographs(files: FileList | File[]) {
    const list = Array.from(files).filter((file) =>
      file.type.startsWith("image/"),
    );
    if (list.length === 0) {
      setClientError("Please choose JPEG, PNG, or WebP images.");
      return;
    }
    if (preparingRef.current) return;
    preparingRef.current = true;
    setClientError(null);

    const prepared: PendingPhoto[] = [];
    try {
      for (let i = 0; i < list.length; i += 1) {
        const sourceFile = list[i];
        setUploadProgress(
          `Preparing photographs… ${i + 1} of ${list.length}`,
        );
        const file = await prepareMagazinePhotograph(sourceFile);
        prepared.push({
          key: crypto.randomUUID(),
          photographId: crypto.randomUUID(),
          file,
          previewUrl: URL.createObjectURL(file),
          sourceFile,
        });
      }
      setPendingPhotos((prev) => [...prev, ...prepared]);
    } catch (prepareError) {
      prepared.forEach((item) => {
        if (item.previewUrl.startsWith("blob:")) {
          URL.revokeObjectURL(item.previewUrl);
        }
      });
      setClientError(
        prepareError instanceof Error
          ? prepareError.message
          : "Failed to prepare photographs.",
      );
    } finally {
      setUploadProgress(null);
      preparingRef.current = false;
    }
  }

  function onCropConfirm(cropped: File) {
    if (!cropTarget) return;

    if (cropTarget.mode === "cover") {
      if (coverPreview?.startsWith("blob:")) URL.revokeObjectURL(coverPreview);
      setCoverFile(cropped);
      setCoverPreview(URL.createObjectURL(cropped));
      setCoverSourceFile(cropTarget.file);
    } else if (cropTarget.mode === "pending") {
      setPendingPhotos((prev) =>
        prev.map((item) => {
          if (item.key !== cropTarget.key) return item;
          if (item.previewUrl.startsWith("blob:")) {
            URL.revokeObjectURL(item.previewUrl);
          }
          return {
            ...item,
            file: cropped,
            previewUrl: URL.createObjectURL(cropped),
            sourceFile: cropTarget.file,
          };
        }),
      );
    } else {
      const previous = replacements[cropTarget.photographId];
      if (previous?.previewUrl.startsWith("blob:")) {
        URL.revokeObjectURL(previous.previewUrl);
      }
      setReplacements((prev) => ({
        ...prev,
        [cropTarget.photographId]: {
          file: cropped,
          previewUrl: URL.createObjectURL(cropped),
          sourceFile: cropTarget.file,
        },
      }));
    }

    setCropTarget(null);
  }

  function movePhoto(from: number, to: number) {
    if (to < 0 || to >= photoIds.length) return;
    setPhotoIds((prev) => {
      const visible = prev.filter((id) => !removedIds.includes(id));
      const hidden = prev.filter((id) => removedIds.includes(id));
      const nextVisible = [...visible];
      const [item] = nextVisible.splice(from, 1);
      nextVisible.splice(to, 0, item);
      return [...nextVisible, ...hidden];
    });
  }

  function removeExistingPhoto(id: string) {
    if (
      !window.confirm(
        "Remove this photograph from the collection? Saved user Board copies will be preserved.",
      )
    ) {
      return;
    }
    setRemovedIds((prev) => [...prev, id]);
    setReplacements((prev) => {
      const next = { ...prev };
      const existing = next[id];
      if (existing?.previewUrl.startsWith("blob:")) {
        URL.revokeObjectURL(existing.previewUrl);
      }
      delete next[id];
      return next;
    });
  }

  function removePendingPhoto(key: string) {
    setPendingPhotos((prev) => {
      const target = prev.find((item) => item.key === key);
      if (target) {
        releasePendingPhoto(target);
      }
      return prev.filter((item) => item.key !== key);
    });
  }

  async function uploadFileToSignedUrl(
    file: File,
    ticket: { path: string; token: string },
  ) {
    const supabase = createClient();
    const { error } = await supabase.storage
      .from(INSPO_IMAGES_BUCKET)
      .uploadToSignedUrl(ticket.path, ticket.token, file, {
        contentType: file.type || "image/jpeg",
      });
    if (error) {
      throw new Error(error.message || "Image upload failed.");
    }
    return ticket.path;
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!formRef.current) return;
    if (preparingRef.current) {
      setClientError("Please wait for photograph preparation to finish.");
      return;
    }
    if (savingRef.current || pending) {
      return;
    }
    savingRef.current = true;
    clearSavedBannerFromUrl();
    setClientError(null);

    const form = formRef.current;
    const collectionIdForUpload = String(
      form.querySelector<HTMLInputElement>('input[name="id"]')?.value ||
        form.querySelector<HTMLInputElement>('input[name="new_collection_id"]')
          ?.value ||
        newCollectionId,
    ).trim();

    const replaceEntries = Object.entries(replacements);
    const pendingNeedingUpload = pendingPhotos.filter(
      (item) => !uploadedPendingPathsRef.current.has(item.photographId),
    );
    const totalUploads =
      (coverFile ? 1 : 0) + pendingNeedingUpload.length + replaceEntries.length;
    let uploadedCount = 0;

    try {
      let coverImagePath = "";
      if (coverFile) {
        setUploadProgress(
          totalUploads > 1
            ? `Uploading cover… 1 of ${totalUploads}`
            : "Uploading cover…",
        );
        const ticket = await createInspoCoverUploadUrl({
          collectionId: collectionIdForUpload,
          contentType: coverFile.type || "image/jpeg",
          fileSize: coverFile.size,
        });
        if (!ticket.ok) throw new Error(ticket.error);
        coverImagePath = await uploadFileToSignedUrl(coverFile, ticket);
        uploadedCount += 1;
      }

      const newPhotosPayload: Array<{
        id: string;
        image_path: string;
        bytes: number;
      }> = [];
      for (let i = 0; i < pendingPhotos.length; i += 1) {
        const item = pendingPhotos[i];
        const cached = uploadedPendingPathsRef.current.get(item.photographId);
        if (cached) {
          newPhotosPayload.push({
            id: item.photographId,
            image_path: cached.image_path,
            bytes: cached.bytes,
          });
          continue;
        }

        setUploadProgress(
          `Uploading photographs… ${uploadedCount + 1} of ${totalUploads}`,
        );
        const ticket = await createInspoPhotographUploadUrl({
          photographId: item.photographId,
          contentType: item.file.type || "image/jpeg",
          fileSize: item.file.size,
        });
        if (!ticket.ok) throw new Error(ticket.error);
        const imagePath = await uploadFileToSignedUrl(item.file, ticket);
        const entry = {
          id: item.photographId,
          image_path: imagePath,
          bytes: item.file.size,
        };
        uploadedPendingPathsRef.current.set(item.photographId, {
          image_path: imagePath,
          bytes: item.file.size,
        });
        newPhotosPayload.push(entry);
        uploadedCount += 1;
      }

      const replacePhotosPayload: Array<{
        id: string;
        image_path: string;
        bytes: number;
      }> = [];
      for (const [photographId, value] of replaceEntries) {
        setUploadProgress(
          `Uploading replacements… ${uploadedCount + 1} of ${totalUploads}`,
        );
        const ticket = await createInspoPhotographUploadUrl({
          photographId,
          contentType: value.file.type || "image/jpeg",
          fileSize: value.file.size,
        });
        if (!ticket.ok) throw new Error(ticket.error);
        const imagePath = await uploadFileToSignedUrl(value.file, ticket);
        replacePhotosPayload.push({
          id: photographId,
          image_path: imagePath,
          bytes: value.file.size,
        });
        uploadedCount += 1;
      }

      setUploadProgress("Saving collection…");
      const formData = new FormData(form);
      if (coverImagePath) {
        formData.set("cover_image_path", coverImagePath);
      }
      formData.set(
        "photo_order_json",
        JSON.stringify(photoIds.filter((id) => !removedIds.includes(id))),
      );
      formData.set("remove_photo_ids_json", JSON.stringify(removedIds));
      formData.set("new_photos_json", JSON.stringify(newPhotosPayload));
      formData.set("replace_photos_json", JSON.stringify(replacePhotosPayload));

      startTransition(() => {
        void (async () => {
          try {
            const result = await saveInspoCollection(formData);
            if (result && result.ok === false) {
              promotePersistedPendingPhotos(result.persisted_photo_ids || []);
              setShowSavedBanner(false);
              setClientError(result.error);
            }
          } catch (saveError) {
            // Successful saves redirect; Next throws a special redirect error.
            const digest =
              saveError &&
              typeof saveError === "object" &&
              "digest" in saveError
                ? String((saveError as { digest?: string }).digest || "")
                : "";
            if (!digest.startsWith("NEXT_REDIRECT")) {
              setShowSavedBanner(false);
              setClientError(
                saveError instanceof Error
                  ? saveError.message
                  : "Failed to save collection.",
              );
            }
          } finally {
            setUploadProgress(null);
            savingRef.current = false;
          }
        })();
      });
    } catch (uploadError) {
      // Keep coverFile / pendingPhotos / replacements so the admin can retry.
      // Already-uploaded pending paths remain cached for the next attempt.
      setUploadProgress(null);
      savingRef.current = false;
      setShowSavedBanner(false);
      setClientError(
        uploadError instanceof Error
          ? uploadError.message
          : "Image upload failed.",
      );
    }
  }

  const cropAspect =
    cropTarget?.mode === "cover"
      ? INSPO_HERO_ASPECT_RATIO
      : INSPO_PHOTO_ASPECT_RATIO;

  return (
    <form ref={formRef} onSubmit={onSubmit} className="space-y-6">
      <input type="hidden" name="id" value={collection?.id || ""} />
      <input type="hidden" name="new_collection_id" value={newCollectionId} />
      <input type="hidden" name="slug" value={collection?.slug || ""} />
      <input
        type="hidden"
        name="existing_cover_path"
        value={collection?.cover_image_path || ""}
      />
      <input type="hidden" name="placement" value={placement} />

      {showSavedBanner && !(clientError || error) ? (
        <p className="rounded-xl border border-[#3DDC84]/40 bg-[#3DDC84]/10 px-4 py-3 text-sm text-[#EDEBE4]">
          Collection saved.
        </p>
      ) : null}
      {clientError || error ? (
        <p className="rounded-xl border border-[#A64632]/50 bg-[#A64632]/15 px-4 py-3 text-sm text-[#EDEBE4]">
          {clientError || error}
        </p>
      ) : null}
      {uploadProgress || pending ? (
        <p className="rounded-xl border border-[#2A2A2A] bg-[#121212] px-4 py-3 text-sm text-[#9A9A9A]">
          {uploadProgress || "Working…"}
        </p>
      ) : null}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_auto]">
        <section className="rounded-[1.5rem] border border-[#2A2A2A] bg-[#121212] p-6 space-y-4">
          <h2 className="text-xs uppercase tracking-[0.22em] text-[#9A9A9A]">
            Collection
          </h2>
          <label className="block">
            <span className="text-sm text-[#9A9A9A]">Title</span>
            <input
              name="title"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="mt-2 w-full rounded-xl border border-[#2A2A2A] bg-[#1C1C1C] px-4 py-3 text-[#EDEBE4] outline-none focus:border-[#D8D6D1]"
            />
          </label>
          <label className="block">
            <span className="text-sm text-[#9A9A9A]">Description</span>
            <textarea
              name="description"
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="mt-2 w-full rounded-xl border border-[#2A2A2A] bg-[#1C1C1C] px-4 py-3 text-[#EDEBE4] outline-none focus:border-[#D8D6D1]"
            />
          </label>

          <div>
            <span className="text-sm text-[#9A9A9A]">Hero / Cover Image</span>
            <div
              className="mt-2 rounded-xl border border-dashed border-[#3A3A3A] bg-[#1C1C1C] px-4 py-6 text-center"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                if (e.dataTransfer.files?.length) {
                  enqueueCover(e.dataTransfer.files);
                }
              }}
            >
              <p className="text-sm text-[#9A9A9A]">
                Drag & drop a cover image, or choose a file. Cropped to 4:3 to
                match the mobile Featured hero.
              </p>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="mt-3 block w-full text-sm text-[#EDEBE4]"
                onChange={(e) => {
                  if (e.target.files?.length) {
                    enqueueCover(e.target.files);
                    e.target.value = "";
                  }
                }}
              />
            </div>
            {coverPreview ? (
              <div className="mt-4 space-y-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={coverPreview}
                  alt="Cover preview"
                  className="aspect-[4/3] w-full max-w-md rounded-xl object-cover"
                />
                {coverSourceFile || coverFile ? (
                  <button
                    type="button"
                    className="rounded-lg border border-[#2A2A2A] px-3 py-1.5 text-xs text-[#EDEBE4]"
                    onClick={() => {
                      const source = coverSourceFile || coverFile;
                      if (!source) return;
                      setCropTarget({ mode: "cover", file: source });
                    }}
                  >
                    Adjust Crop
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>

          <div>
            <span className="text-sm text-[#9A9A9A]">Publishing</span>
            <div className="mt-2 flex flex-wrap gap-2">
              {(
                [
                  { value: "draft", label: "Draft" },
                  {
                    value: "discover",
                    label: "Published — Discover More",
                  },
                  { value: "featured", label: "Published — Featured" },
                ] as const
              ).map((option) => (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => setPlacement(option.value)}
                  className={`rounded-xl px-4 py-2 text-sm ${
                    placement === option.value
                      ? "border border-[#D8D6D1] bg-[#E6E1D8] text-[#1F1E1C]"
                      : "border border-[#2A2A2A] bg-[#1C1C1C] text-[#EDEBE4]"
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>
            <p className="mt-2 text-xs text-[#9A9A9A]">
              Applied on Save Changes. Featured automatically moves the previous
              Featured collection into Discover More.
            </p>
          </div>
        </section>

        <aside className="lg:sticky lg:top-6">
          <InspoHeroCardPreview
            title={title}
            description={description}
            coverImageUrl={coverPreview}
          />
        </aside>
      </div>

      <section className="rounded-[1.5rem] border border-[#2A2A2A] bg-[#121212] p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xs uppercase tracking-[0.22em] text-[#9A9A9A]">
            Photographs
          </h2>
          <p className="text-xs text-[#9A9A9A]">
            Auto 9:16 · optional adjust · drag to reorder
          </p>
        </div>

        <div
          className="rounded-xl border border-dashed border-[#3A3A3A] bg-[#1C1C1C] px-4 py-8 text-center"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            if (e.dataTransfer.files?.length) {
              void enqueuePhotographs(e.dataTransfer.files);
            }
          }}
        >
          <p className="text-sm text-[#EDEBE4]">Bulk drag & drop photographs</p>
          <p className="mt-1 text-xs text-[#9A9A9A]">
            Images are auto-cropped to 9:16. Already 9:16 photos are kept as-is.
            Use Adjust Crop on any preview if needed.
          </p>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            className="mt-4 block w-full text-sm text-[#EDEBE4]"
            onChange={(e) => {
              if (e.target.files?.length) {
                void enqueuePhotographs(e.target.files);
                e.target.value = "";
              }
            }}
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {visiblePhotos.map((photo, index) => {
            const preview =
              replacements[photo.id]?.previewUrl || photo.signed_url;
            return (
              <div
                key={photo.id}
                draggable
                onDragStart={() => setDragIndex(index)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (dragIndex == null) return;
                  movePhoto(dragIndex, index);
                  setDragIndex(null);
                }}
                className="rounded-xl border border-[#2A2A2A] bg-[#1C1C1C] p-3"
              >
                <div className="overflow-hidden rounded-lg bg-[#0A0A0A]">
                  {preview ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={preview}
                      alt=""
                      className="aspect-[9/16] w-full object-cover"
                    />
                  ) : (
                    <div className="flex aspect-[9/16] items-center justify-center text-xs text-[#9A9A9A]">
                      No preview
                    </div>
                  )}
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  {replacements[photo.id] ? (
                    <button
                      type="button"
                      className="rounded-lg border border-[#2A2A2A] px-3 py-1.5 text-xs text-[#EDEBE4]"
                      onClick={() => {
                        const source = replacements[photo.id].sourceFile;
                        setCropTarget({
                          mode: "replace",
                          photographId: photo.id,
                          file: source,
                        });
                      }}
                    >
                      Adjust Crop
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="rounded-lg border border-[#2A2A2A] px-3 py-1.5 text-xs text-[#EDEBE4]"
                    onClick={() => {
                      const input = document.createElement("input");
                      input.type = "file";
                      input.accept = "image/jpeg,image/png,image/webp";
                      input.onchange = () => {
                        const file = input.files?.[0];
                        if (!file) return;
                        void (async () => {
                          try {
                            setUploadProgress("Preparing replacement…");
                            const prepared = await prepareMagazinePhotograph(file);
                            const previous = replacements[photo.id];
                            if (previous?.previewUrl.startsWith("blob:")) {
                              URL.revokeObjectURL(previous.previewUrl);
                            }
                            setReplacements((prev) => ({
                              ...prev,
                              [photo.id]: {
                                file: prepared,
                                previewUrl: URL.createObjectURL(prepared),
                                sourceFile: file,
                              },
                            }));
                          } catch (replaceError) {
                            setClientError(
                              replaceError instanceof Error
                                ? replaceError.message
                                : "Failed to prepare replacement.",
                            );
                          } finally {
                            setUploadProgress(null);
                          }
                        })();
                      };
                      input.click();
                    }}
                  >
                    Replace
                  </button>
                  <button
                    type="button"
                    className="rounded-lg border border-[#A64632]/50 px-3 py-1.5 text-xs text-[#EDEBE4]"
                    onClick={() => removeExistingPhoto(photo.id)}
                  >
                    Remove
                  </button>
                </div>
                <p className="mt-2 text-[10px] uppercase tracking-[0.14em] text-[#9A9A9A]">
                  {photo.source_type === "openai_generated"
                    ? "Generated"
                    : photo.authenticity === "ai_concept"
                      ? "AI concept"
                      : "Authentic"}
                </p>
              </div>
            );
          })}

          {pendingPhotos.map((item) => (
            <div
              key={item.key}
              className="rounded-xl border border-[#3A3A3A] bg-[#1C1C1C] p-3"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={item.previewUrl}
                alt=""
                className="aspect-[9/16] w-full rounded-lg object-cover"
              />
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  className="rounded-lg border border-[#2A2A2A] px-3 py-1.5 text-xs text-[#EDEBE4]"
                  onClick={() =>
                    setCropTarget({
                      mode: "pending",
                      key: item.key,
                      file: item.sourceFile,
                    })
                  }
                >
                  Adjust Crop
                </button>
                <button
                  type="button"
                  className="rounded-lg border border-[#A64632]/50 px-3 py-1.5 text-xs text-[#EDEBE4]"
                  onClick={() => removePendingPhoto(item.key)}
                >
                  Remove
                </button>
              </div>
              <p className="mt-2 text-[10px] uppercase tracking-[0.14em] text-[#9A9A9A]">
                Pending upload
              </p>
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-[1.5rem] border border-[#2A2A2A] bg-[#121212] p-6 space-y-3">
        <h2 className="text-xs uppercase tracking-[0.22em] text-[#9A9A9A]">
          Tools
        </h2>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            disabled
            className="cursor-not-allowed rounded-xl border border-[#2A2A2A] bg-[#1C1C1C] px-4 py-2 text-sm text-[#6A6A6A]"
          >
            Import Photos
          </button>
          <button
            type="button"
            disabled={isNew}
            onClick={() => setGenerateOpen(true)}
            className="rounded-xl border border-[#2A2A2A] bg-[#1C1C1C] px-4 py-2 text-sm text-[#EDEBE4] transition hover:border-[#5A5A5A] disabled:cursor-not-allowed disabled:text-[#6A6A6A]"
          >
            Generate Images
          </button>
        </div>
        <p className="text-xs text-[#9A9A9A]">
          {isNew
            ? "Save the collection first to generate images. Import Photos remains unchanged."
            : "Generate AI concept images for this collection. Import Photos remains unchanged."}
        </p>
      </section>

      <div className="flex flex-wrap gap-3">
        <button
          type="submit"
          disabled={pending || preparingRef.current}
          className="rounded-2xl border border-[#D8D6D1] bg-[#E6E1D8] px-5 py-3 text-sm font-medium text-[#1F1E1C] transition hover:bg-[#EDEBE4] disabled:opacity-60"
        >
          Save Changes
        </button>

        {!isNew ? (
          <button
            type="button"
            disabled={pending}
            className="rounded-2xl border border-[#A64632]/60 bg-[#A64632]/15 px-5 py-3 text-sm text-[#EDEBE4]"
            onClick={() => {
              if (
                !window.confirm(
                  "Delete this collection from discovery? Photographs saved to user Boards will be preserved.",
                )
              ) {
                return;
              }
              startTransition(() => {
                void deleteInspoCollection(collection.id);
              });
            }}
          >
            Delete
          </button>
        ) : null}
      </div>

      {generateOpen && collection ? (
        <GenerateImagesModal
          collectionId={collection.id}
          onClose={() => setGenerateOpen(false)}
          onAccepted={() => {
            // Refresh server-rendered photographs/cover after accept.
            window.location.reload();
          }}
        />
      ) : null}

      {cropTarget ? (
        <AspectCropDialog
          file={cropTarget.file}
          aspectRatio={cropAspect}
          title={
            cropTarget.mode === "cover"
              ? "Crop cover image (4:3)"
              : cropTarget.mode === "replace"
                ? "Adjust replacement photograph (9:16)"
                : "Adjust magazine photograph (9:16)"
          }
          onCancel={() => setCropTarget(null)}
          onConfirm={onCropConfirm}
        />
      ) : null}
    </form>
  );
}
