"use server";

import { randomUUID } from "crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { isRedirectError } from "next/dist/client/components/redirect-error";
import { requireInspoAdmin } from "@/lib/inspo/auth";
import {
  coverImagePath,
  extensionFromContentType,
  isValidCoverImagePath,
  isValidMagazineImagePath,
  magazineImagePath,
  uniqueSlug,
} from "@/lib/inspo/paths";
import { INSPO_IMAGES_BUCKET } from "@/lib/inspo/types";

const ALLOWED_IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

/** Per-file ceiling for signed uploads (bytes travel client → Storage, not through Vercel). */
const MAX_INSPO_IMAGE_BYTES = 40 * 1024 * 1024;

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  );
}

type Placement = "draft" | "discover" | "featured";

type InspoAdminClient = Awaited<ReturnType<typeof requireInspoAdmin>>["supabase"];

type UploadTicket =
  | { ok: true; path: string; token: string }
  | { ok: false; error: string };

type NewPhotoPayload = {
  id: string;
  image_path: string;
  bytes: number;
};

type ReplacePhotoPayload = {
  id: string;
  image_path: string;
  bytes: number;
};

function parseJsonArray<T>(raw: string, label: string): T[] {
  try {
    const parsed = JSON.parse(raw || "[]");
    if (!Array.isArray(parsed)) {
      throw new Error(`Invalid ${label}.`);
    }
    return parsed as T[];
  } catch {
    throw new Error(`Invalid ${label}.`);
  }
}

async function nextDiscoverSort(supabase: InspoAdminClient): Promise<number> {
  const { data: maxRow } = await supabase
    .from("inspo_collections")
    .select("discover_sort")
    .eq("status", "published")
    .eq("is_featured", false)
    .not("discover_sort", "is", null)
    .order("discover_sort", { ascending: false })
    .limit(1)
    .maybeSingle();
  return (maxRow?.discover_sort ?? -1) + 1;
}

/** Move a Featured collection into Discover More without a separate UI action. */
async function demoteFeaturedToDiscover(
  supabase: InspoAdminClient,
  collectionId: string,
) {
  const { data: replacement } = await supabase
    .from("inspo_collections")
    .select("id")
    .eq("status", "published")
    .eq("is_featured", false)
    .order("discover_sort", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (replacement?.id) {
    // Atomic RPC: features replacement and moves this collection into Discover.
    const { error } = await supabase.rpc("set_featured_inspo_collection", {
      p_collection_id: replacement.id,
    });
    if (error) throw new Error(error.message);
    return;
  }

  // No replacement: draft clears is_featured via trigger, then republish with sort.
  const { error: draftError } = await supabase
    .from("inspo_collections")
    .update({ status: "draft" })
    .eq("id", collectionId);
  if (draftError) throw new Error(draftError.message);

  const nextSort = await nextDiscoverSort(supabase);
  const { error: republishError } = await supabase
    .from("inspo_collections")
    .update({ status: "published", discover_sort: nextSort })
    .eq("id", collectionId);
  if (republishError) throw new Error(republishError.message);
}

async function applyPlacement(
  supabase: InspoAdminClient,
  collectionId: string,
  placement: Placement,
  wasFeatured: boolean,
) {
  if (placement === "featured") {
    const { error } = await supabase.rpc("set_featured_inspo_collection", {
      p_collection_id: collectionId,
    });
    if (error) throw new Error(error.message);
    return;
  }

  if (placement === "discover") {
    if (wasFeatured) {
      await demoteFeaturedToDiscover(supabase, collectionId);
      return;
    }
    const { data: current } = await supabase
      .from("inspo_collections")
      .select("discover_sort, is_featured")
      .eq("id", collectionId)
      .maybeSingle();
    if (current && !current.is_featured && current.discover_sort == null) {
      const nextSort = await nextDiscoverSort(supabase);
      const { error } = await supabase
        .from("inspo_collections")
        .update({ discover_sort: nextSort })
        .eq("id", collectionId);
      if (error) throw new Error(error.message);
    }
  }
}

export async function createInspoCoverUploadUrl(input: {
  collectionId: string;
  contentType: string;
  fileSize: number;
}): Promise<UploadTicket> {
  try {
    const { supabase } = await requireInspoAdmin();
    const collectionId = String(input.collectionId || "").trim();
    const contentType = String(input.contentType || "").trim();
    const fileSize = Number(input.fileSize);

    if (!isUuid(collectionId)) {
      return { ok: false, error: "Invalid collection." };
    }
    if (!ALLOWED_IMAGE_TYPES.has(contentType)) {
      return { ok: false, error: "Please upload a JPEG, PNG, or WebP image." };
    }
    if (
      !Number.isFinite(fileSize) ||
      fileSize <= 0 ||
      fileSize > MAX_INSPO_IMAGE_BYTES
    ) {
      return {
        ok: false,
        error: "Cover images must be 40 MB or smaller.",
      };
    }

    const path = coverImagePath(
      collectionId,
      extensionFromContentType(contentType),
      randomUUID().slice(0, 8),
    );
    const { data, error } = await supabase.storage
      .from(INSPO_IMAGES_BUCKET)
      .createSignedUploadUrl(path, { upsert: false });

    if (error || !data?.token) {
      return {
        ok: false,
        error: error?.message || "Could not prepare cover upload.",
      };
    }
    return { ok: true, path, token: data.token };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error ? error.message : "Could not prepare cover upload.",
    };
  }
}

export async function createInspoPhotographUploadUrl(input: {
  photographId: string;
  contentType: string;
  fileSize: number;
}): Promise<UploadTicket> {
  try {
    const { supabase } = await requireInspoAdmin();
    const photographId = String(input.photographId || "").trim();
    const contentType = String(input.contentType || "").trim();
    const fileSize = Number(input.fileSize);

    if (!isUuid(photographId)) {
      return { ok: false, error: "Invalid photograph." };
    }
    if (!ALLOWED_IMAGE_TYPES.has(contentType)) {
      return { ok: false, error: "Please upload a JPEG, PNG, or WebP image." };
    }
    if (
      !Number.isFinite(fileSize) ||
      fileSize <= 0 ||
      fileSize > MAX_INSPO_IMAGE_BYTES
    ) {
      return {
        ok: false,
        error: "Photographs must be 40 MB or smaller.",
      };
    }

    const path = magazineImagePath(
      photographId,
      extensionFromContentType(contentType),
      randomUUID().slice(0, 8),
    );
    const { data, error } = await supabase.storage
      .from(INSPO_IMAGES_BUCKET)
      .createSignedUploadUrl(path, { upsert: false });

    if (error || !data?.token) {
      return {
        ok: false,
        error: error?.message || "Could not prepare photograph upload.",
      };
    }
    return { ok: true, path, token: data.token };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error
          ? error.message
          : "Could not prepare photograph upload.",
    };
  }
}

type SaveInspoCollectionResult =
  | { ok: false; error: string; persisted_photo_ids: string[] }
  | void;

/**
 * Idempotent new-photograph ensure for Save retries.
 * - Missing row → insert + ensure asset
 * - Same collection + same image_path → reuse existing asset row (never duplicate-insert)
 * - Same collection + different valid magazine path for this id → update paths + register new asset
 *   (retry may upload a new versioned object before client clears pending state)
 * - Wrong collection or foreign path → hard error (never reassign IDs)
 * Returns only after photograph row + matching current asset association are verified.
 */
async function ensureNewPhotograph(
  supabase: InspoAdminClient,
  input: {
    collectionId: string;
    photographId: string;
    imagePath: string;
    bytes: number | null;
    sortOrder: number;
    status: "published" | "draft";
  },
): Promise<void> {
  const { collectionId, photographId, imagePath, bytes, sortOrder, status } =
    input;

  const { data: existing, error: existingError } = await supabase
    .from("inspo_photographs")
    .select("id, collection_id, image_path, thumb_path, current_asset_id")
    .eq("id", photographId)
    .maybeSingle();
  if (existingError) throw new Error(existingError.message);

  if (existing) {
    if (existing.collection_id !== collectionId) {
      throw new Error(
        "Photograph ID already belongs to a different collection.",
      );
    }
    const existingPath = String(existing.image_path || "");
    if (
      existingPath !== imagePath &&
      !isValidMagazineImagePath(photographId, existingPath)
    ) {
      throw new Error(
        "Existing photograph asset path does not match this photograph.",
      );
    }
    if (existingPath !== imagePath) {
      // Retry uploaded a new versioned object under the same photograph folder.
      const { error: updateError } = await supabase
        .from("inspo_photographs")
        .update({
          image_path: imagePath,
          thumb_path: imagePath,
          bytes: bytes,
          updated_at: new Date().toISOString(),
        })
        .eq("id", photographId)
        .eq("collection_id", collectionId);
      if (updateError) throw new Error(updateError.message);
    }
  } else {
    const { error: insertError } = await supabase.from("inspo_photographs").insert({
      id: photographId,
      collection_id: collectionId,
      sort_order: sortOrder,
      image_path: imagePath,
      thumb_path: imagePath,
      aspect_ratio: 9 / 16,
      source_type: "manual_upload",
      authenticity: "authentic",
      status,
      bytes: bytes,
    });
    if (insertError) {
      // Concurrent retry may have inserted between select and insert.
      if (insertError.code === "23505") {
        const { data: raced, error: racedError } = await supabase
          .from("inspo_photographs")
          .select("id, collection_id, image_path")
          .eq("id", photographId)
          .maybeSingle();
        if (racedError) throw new Error(racedError.message);
        if (!raced || raced.collection_id !== collectionId) {
          throw new Error(insertError.message);
        }
        if (
          raced.image_path !== imagePath &&
          !isValidMagazineImagePath(photographId, String(raced.image_path || ""))
        ) {
          throw new Error(insertError.message);
        }
      } else {
        throw new Error(insertError.message);
      }
    }
  }

  await ensurePhotographAsset(supabase, {
    photographId,
    imagePath,
    bytes,
  });
  await verifyPhotographAssetAssociation(supabase, {
    photographId,
    imagePath,
  });
}

/**
 * Reuse an existing asset for this image_path when it already belongs to the
 * photograph. Only call register_inspo_photograph_asset when no matching asset
 * row exists (RPC always inserts; duplicates hit image_path unique).
 */
async function ensurePhotographAsset(
  supabase: InspoAdminClient,
  input: {
    photographId: string;
    imagePath: string;
    bytes: number | null;
  },
): Promise<void> {
  const { photographId, imagePath, bytes } = input;

  const { data: existingAsset, error: assetLookupError } = await supabase
    .from("inspo_photograph_assets")
    .select("id, photograph_id, image_path")
    .eq("image_path", imagePath)
    .maybeSingle();
  if (assetLookupError) throw new Error(assetLookupError.message);

  if (existingAsset) {
    if (existingAsset.photograph_id !== photographId) {
      throw new Error(
        "Image path already registered to a different photograph.",
      );
    }

    const { data: photo, error: photoError } = await supabase
      .from("inspo_photographs")
      .select("id, current_asset_id, image_path, thumb_path")
      .eq("id", photographId)
      .maybeSingle();
    if (photoError) throw new Error(photoError.message);
    if (!photo) throw new Error("Photograph not found after asset lookup.");

    if (
      photo.current_asset_id !== existingAsset.id ||
      String(photo.image_path || "") !== imagePath ||
      String(photo.thumb_path || "") !== imagePath
    ) {
      const { error: linkError } = await supabase
        .from("inspo_photographs")
        .update({
          current_asset_id: existingAsset.id,
          image_path: imagePath,
          thumb_path: imagePath,
          bytes: bytes,
          updated_at: new Date().toISOString(),
        })
        .eq("id", photographId);
      if (linkError) throw new Error(linkError.message);
    }
    return;
  }

  const { error: assetError } = await supabase.rpc(
    "register_inspo_photograph_asset",
    {
      p_photograph_id: photographId,
      p_image_path: imagePath,
      p_thumb_path: imagePath,
      p_width: null,
      p_height: null,
      p_bytes: bytes,
      p_checksum: null,
      p_source_type: "manual_upload",
      p_make_current: true,
    },
  );
  if (assetError) throw new Error(assetError.message);
}

async function verifyPhotographAssetAssociation(
  supabase: InspoAdminClient,
  input: { photographId: string; imagePath: string },
): Promise<void> {
  const { photographId, imagePath } = input;
  const { data: photo, error: photoError } = await supabase
    .from("inspo_photographs")
    .select("id, current_asset_id, image_path")
    .eq("id", photographId)
    .maybeSingle();
  if (photoError) throw new Error(photoError.message);
  if (!photo?.current_asset_id) {
    throw new Error("Photograph asset association missing after save.");
  }
  if (String(photo.image_path || "") !== imagePath) {
    throw new Error("Photograph image path mismatch after asset ensure.");
  }

  const { data: asset, error: assetError } = await supabase
    .from("inspo_photograph_assets")
    .select("id, photograph_id, image_path")
    .eq("id", photo.current_asset_id)
    .maybeSingle();
  if (assetError) throw new Error(assetError.message);
  if (
    !asset ||
    asset.photograph_id !== photographId ||
    String(asset.image_path || "") !== imagePath
  ) {
    throw new Error("Photograph asset verification failed after save.");
  }
}

export async function saveInspoCollection(
  formData: FormData,
): Promise<SaveInspoCollectionResult> {
  const { supabase } = await requireInspoAdmin();
  const persistedPhotoIds: string[] = [];

  const existingId = String(formData.get("id") || "").trim();
  const proposedId = String(formData.get("new_collection_id") || "").trim();
  const title = String(formData.get("title") || "").trim();
  const description = String(formData.get("description") || "").trim();
  const placementRaw = String(formData.get("placement") || "draft").trim();
  const existingSlug = String(formData.get("slug") || "").trim() || null;
  const existingCover = String(formData.get("existing_cover_path") || "").trim();
  const uploadedCoverPath = String(formData.get("cover_image_path") || "").trim();
  const photoOrderRaw = String(formData.get("photo_order_json") || "[]");
  const newPhotosRaw = String(formData.get("new_photos_json") || "[]");
  const replacePhotosRaw = String(formData.get("replace_photos_json") || "[]");
  const removeRaw = String(formData.get("remove_photo_ids_json") || "[]");

  const collectionId =
    existingId || (isUuid(proposedId) ? proposedId : randomUUID());
  const editPath = `/admin/inspo/${collectionId}`;

  if (!title) {
    return { ok: false, error: "Title is required.", persisted_photo_ids: [] };
  }

  if (
    placementRaw !== "draft" &&
    placementRaw !== "discover" &&
    placementRaw !== "featured"
  ) {
    return {
      ok: false,
      error: "Invalid publishing placement.",
      persisted_photo_ids: [],
    };
  }
  const placement = placementRaw as Placement;
  const status = placement === "draft" ? "draft" : "published";

  let photoOrder: string[] = [];
  let newPhotos: NewPhotoPayload[] = [];
  let replacePhotos: ReplacePhotoPayload[] = [];
  let removeIds: string[] = [];
  try {
    const parsedOrder = JSON.parse(photoOrderRaw);
    if (Array.isArray(parsedOrder)) {
      photoOrder = parsedOrder.filter((id): id is string => typeof id === "string");
    } else {
      throw new Error("Invalid photograph order payload.");
    }
    newPhotos = parseJsonArray<NewPhotoPayload>(newPhotosRaw, "new photographs payload");
    replacePhotos = parseJsonArray<ReplacePhotoPayload>(
      replacePhotosRaw,
      "replacement photographs payload",
    );
    removeIds = parseJsonArray<string>(removeRaw, "photograph removal payload").filter(
      (id): id is string => typeof id === "string" && isUuid(id),
    );
  } catch (parseError) {
    return {
      ok: false,
      error:
        parseError instanceof Error
          ? parseError.message
          : "Invalid photograph payload.",
      persisted_photo_ids: [],
    };
  }

  const slug = uniqueSlug(title, existingSlug);

  try {
    const { data: existing } = existingId
      ? await supabase
          .from("inspo_collections")
          .select("id, is_featured, cover_image_path")
          .eq("id", existingId)
          .maybeSingle()
      : { data: null };

    let coverPath = existingCover || existing?.cover_image_path || null;
    if (uploadedCoverPath) {
      if (!isValidCoverImagePath(collectionId, uploadedCoverPath)) {
        throw new Error("Invalid cover image path.");
      }
      coverPath = uploadedCoverPath;
    }

    // Omit is_featured: authenticated has no INSERT/UPDATE grant on that column
    // (Featured is set only via set_featured_inspo_collection). Default false applies.
    const writableFields = {
      slug,
      title,
      description,
      cover_image_path: coverPath,
      status,
      updated_at: new Date().toISOString(),
    };

    if (existingId) {
      const { error } = await supabase
        .from("inspo_collections")
        .update(writableFields)
        .eq("id", collectionId);
      if (error) throw new Error(error.message);
    } else {
      // Discover gets a real sort now; Featured starts with null until the RPC runs.
      const discoverSort =
        placement === "discover" ? await nextDiscoverSort(supabase) : null;
      const { error } = await supabase.from("inspo_collections").insert({
        id: collectionId,
        ...writableFields,
        discover_sort: discoverSort,
      });
      if (error) throw new Error(error.message);
    }

    // New photographs — bytes already in Storage via signed upload.
    // Idempotent: retries after a partial save must not hit inspo_photographs_pkey.
    const createdPhotoIds: string[] = [];
    for (let i = 0; i < newPhotos.length; i += 1) {
      const entry = newPhotos[i];
      const photographId = String(entry?.id || "").trim();
      const imagePath = String(entry?.image_path || "").trim();
      const bytes = Number(entry?.bytes);
      if (!isUuid(photographId) || !imagePath) {
        throw new Error("Invalid new photograph payload.");
      }
      if (!isValidMagazineImagePath(photographId, imagePath)) {
        throw new Error("Invalid photograph storage path.");
      }

      await ensureNewPhotograph(supabase, {
        collectionId,
        photographId,
        imagePath,
        bytes: Number.isFinite(bytes) && bytes > 0 ? bytes : null,
        sortOrder: 10000 + i,
        status: status === "published" ? "published" : "draft",
      });
      createdPhotoIds.push(photographId);
      persistedPhotoIds.push(photographId);
    }

    // Individual replacements — bytes already in Storage via signed upload.
    for (const entry of replacePhotos) {
      const photographId = String(entry?.id || "").trim();
      const imagePath = String(entry?.image_path || "").trim();
      const bytes = Number(entry?.bytes);
      if (!isUuid(photographId) || !imagePath) {
        throw new Error("Invalid replacement photograph payload.");
      }
      if (!isValidMagazineImagePath(photographId, imagePath)) {
        throw new Error("Invalid replacement storage path.");
      }
      const { error: replaceError } = await supabase.rpc(
        "replace_inspo_photograph_image",
        {
          p_photograph_id: photographId,
          p_image_path: imagePath,
          p_thumb_path: imagePath,
          p_width: null,
          p_height: null,
          p_bytes: Number.isFinite(bytes) && bytes > 0 ? bytes : null,
          p_checksum: null,
          p_source_type: "manual_upload",
        },
      );
      if (replaceError) throw new Error(replaceError.message);
    }

    // Soft removals (preserve Board snapshots).
    for (const photographId of removeIds) {
      const { error } = await supabase.rpc("soft_remove_inspo_photograph", {
        p_photograph_id: photographId,
      });
      if (error) throw new Error(error.message);
    }

    // Reorder must list every active photograph exactly once. Prefer the
    // client order, then append any active IDs the form omitted (partial-save
    // retries / stale photoIds). Drop soft-removed or unknown IDs.
    const { data: activeRows, error: activeError } = await supabase
      .from("inspo_photographs")
      .select("id")
      .eq("collection_id", collectionId)
      .is("removed_from_discovery_at", null)
      .order("sort_order", { ascending: true });
    if (activeError) throw new Error(activeError.message);

    const activeIds = (activeRows || []).map((row) => String(row.id));
    const activeSet = new Set(activeIds);
    const preferredOrder = [
      ...new Set([
        ...photoOrder.filter((id) => !removeIds.includes(id)),
        ...createdPhotoIds,
      ]),
    ].filter((id) => activeSet.has(id));
    const missingActiveIds = activeIds.filter(
      (id) => !preferredOrder.includes(id),
    );
    const finalOrder = [...preferredOrder, ...missingActiveIds];

    if (finalOrder.length > 0) {
      const { error: reorderError } = await supabase.rpc(
        "reorder_inspo_photographs",
        {
          p_collection_id: collectionId,
          p_photograph_ids: finalOrder,
        },
      );
      if (reorderError) throw new Error(reorderError.message);
    }

    // Sync photograph publish state with collection for active photos.
    await supabase
      .from("inspo_photographs")
      .update({
        status: status === "published" ? "published" : "draft",
      })
      .eq("collection_id", collectionId)
      .is("removed_from_discovery_at", null);

    await applyPlacement(
      supabase,
      collectionId,
      placement,
      Boolean(existing?.is_featured),
    );

    revalidatePath("/admin/inspo");
    revalidatePath(editPath);
    redirect(`${editPath}?saved=1`);
  } catch (error) {
    if (isRedirectError(error)) {
      throw error;
    }
    return {
      ok: false,
      error:
        error instanceof Error ? error.message : "Failed to save collection.",
      persisted_photo_ids: persistedPhotoIds,
    };
  }
}

export async function deleteInspoCollection(collectionId: string) {
  const { supabase } = await requireInspoAdmin();
  if (!isUuid(collectionId)) {
    redirect("/admin/inspo?error=" + encodeURIComponent("Invalid collection."));
  }

  // Soft-remove all active photographs first so Board snapshots remain.
  const { data: photos } = await supabase
    .from("inspo_photographs")
    .select("id")
    .eq("collection_id", collectionId)
    .is("removed_from_discovery_at", null);

  for (const photo of photos || []) {
    await supabase.rpc("soft_remove_inspo_photograph", {
      p_photograph_id: photo.id,
    });
  }

  // Draft first so the unpublish trigger clears is_featured (no UPDATE grant on it).
  const { error: draftError } = await supabase
    .from("inspo_collections")
    .update({ status: "draft" })
    .eq("id", collectionId);
  if (draftError) {
    redirect(
      `/admin/inspo/${collectionId}?error=${encodeURIComponent(draftError.message)}`,
    );
  }
  const { error: archiveError } = await supabase
    .from("inspo_collections")
    .update({ status: "archived", discover_sort: null })
    .eq("id", collectionId);
  if (archiveError) {
    redirect(
      `/admin/inspo/${collectionId}?error=${encodeURIComponent(
        archiveError.message,
      )}`,
    );
  }

  revalidatePath("/admin/inspo");
  redirect("/admin/inspo?saved=1");
}

export async function reorderDiscoverCollections(orderedIds: string[]) {
  const { supabase } = await requireInspoAdmin();
  const { error } = await supabase.rpc("reorder_inspo_discover", {
    p_collection_ids: orderedIds,
  });
  if (error) {
    return { ok: false as const, error: error.message };
  }
  revalidatePath("/admin/inspo");
  return { ok: true as const };
}
