"use server";

import { randomUUID } from "crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { isRedirectError } from "next/dist/client/components/redirect-error";
import { requireInspoAdmin } from "@/lib/inspo/auth";
import {
  coverImagePath,
  extensionFromFile,
  magazineImagePath,
  uniqueSlug,
} from "@/lib/inspo/paths";
import { INSPO_IMAGES_BUCKET } from "@/lib/inspo/types";

const ALLOWED_IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

function isUploadedFile(value: FormDataEntryValue | null): value is File {
  return value instanceof File && value.size > 0;
}

function assertAllowedImage(file: File) {
  if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
    throw new Error("Please upload a JPEG, PNG, or WebP image.");
  }
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  );
}

async function uploadInspoImage(
  supabase: Awaited<ReturnType<typeof requireInspoAdmin>>["supabase"],
  file: File,
  path: string,
) {
  assertAllowedImage(file);
  const { error } = await supabase.storage.from(INSPO_IMAGES_BUCKET).upload(path, file, {
    upsert: false,
    contentType: file.type,
  });
  if (error) {
    throw new Error(`Image upload failed: ${error.message}`);
  }
  return path;
}

function redirectWithError(path: string, error: string): never {
  redirect(`${path}?error=${encodeURIComponent(error)}`);
}

type Placement = "draft" | "discover" | "featured";

type InspoAdminClient = Awaited<ReturnType<typeof requireInspoAdmin>>["supabase"];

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

export async function saveInspoCollection(formData: FormData) {
  const { supabase } = await requireInspoAdmin();

  const existingId = String(formData.get("id") || "").trim();
  const proposedId = String(formData.get("new_collection_id") || "").trim();
  const title = String(formData.get("title") || "").trim();
  const description = String(formData.get("description") || "").trim();
  const placementRaw = String(formData.get("placement") || "draft").trim();
  const existingSlug = String(formData.get("slug") || "").trim() || null;
  const existingCover = String(formData.get("existing_cover_path") || "").trim();
  const photoOrderRaw = String(formData.get("photo_order_json") || "[]");

  const collectionId =
    existingId || (isUuid(proposedId) ? proposedId : randomUUID());
  const editPath = `/admin/inspo/${collectionId}`;

  if (!title) {
    redirectWithError(existingId ? editPath : "/admin/inspo/new", "Title is required.");
  }

  if (
    placementRaw !== "draft" &&
    placementRaw !== "discover" &&
    placementRaw !== "featured"
  ) {
    redirectWithError(editPath, "Invalid publishing placement.");
  }
  const placement = placementRaw as Placement;
  const status = placement === "draft" ? "draft" : "published";

  let photoOrder: string[] = [];
  try {
    const parsed = JSON.parse(photoOrderRaw);
    if (Array.isArray(parsed)) {
      photoOrder = parsed.filter((id): id is string => typeof id === "string");
    }
  } catch {
    redirectWithError(editPath, "Invalid photograph order payload.");
  }

  const coverFile = formData.get("cover_image");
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
    if (isUploadedFile(coverFile)) {
      const versionId = randomUUID().slice(0, 8);
      coverPath = await uploadInspoImage(
        supabase,
        coverFile,
        coverImagePath(collectionId, extensionFromFile(coverFile), versionId),
      );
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

    // New photograph uploads (already cropped client-side as JPEG).
    const newPhotoCount = Number(formData.get("new_photo_count") || 0);
    const createdPhotoIds: string[] = [];
    for (let i = 0; i < newPhotoCount; i += 1) {
      const file = formData.get(`new_photo_${i}`);
      if (!isUploadedFile(file)) continue;
      const photographId = randomUUID();
      const versionId = randomUUID().slice(0, 8);
      const imagePath = await uploadInspoImage(
        supabase,
        file,
        magazineImagePath(photographId, extensionFromFile(file), versionId),
      );

      const { error: insertError } = await supabase.from("inspo_photographs").insert({
        id: photographId,
        collection_id: collectionId,
        sort_order: 10000 + i,
        image_path: imagePath,
        thumb_path: imagePath,
        aspect_ratio: 9 / 16,
        source_type: "manual_upload",
        authenticity: "authentic",
        status: status === "published" ? "published" : "draft",
      });
      if (insertError) throw new Error(insertError.message);

      const { error: assetError } = await supabase.rpc(
        "register_inspo_photograph_asset",
        {
          p_photograph_id: photographId,
          p_image_path: imagePath,
          p_thumb_path: imagePath,
          p_width: null,
          p_height: null,
          p_bytes: file.size,
          p_checksum: null,
          p_source_type: "manual_upload",
          p_make_current: true,
        },
      );
      if (assetError) throw new Error(assetError.message);
      createdPhotoIds.push(photographId);
    }

    // Individual replacements.
    const replaceCount = Number(formData.get("replace_count") || 0);
    for (let i = 0; i < replaceCount; i += 1) {
      const photographId = String(formData.get(`replace_photo_id_${i}`) || "").trim();
      const file = formData.get(`replace_photo_file_${i}`);
      if (!isUuid(photographId) || !isUploadedFile(file)) continue;
      const versionId = randomUUID().slice(0, 8);
      const imagePath = await uploadInspoImage(
        supabase,
        file,
        magazineImagePath(photographId, extensionFromFile(file), versionId),
      );
      const { error: replaceError } = await supabase.rpc(
        "replace_inspo_photograph_image",
        {
          p_photograph_id: photographId,
          p_image_path: imagePath,
          p_thumb_path: imagePath,
          p_width: null,
          p_height: null,
          p_bytes: file.size,
          p_checksum: null,
          p_source_type: "manual_upload",
        },
      );
      if (replaceError) throw new Error(replaceError.message);
    }

    // Soft removals (preserve Board snapshots).
    const removeRaw = String(formData.get("remove_photo_ids_json") || "[]");
    let removeIds: string[] = [];
    try {
      const parsed = JSON.parse(removeRaw);
      if (Array.isArray(parsed)) {
        removeIds = parsed.filter((id): id is string => typeof id === "string");
      }
    } catch {
      throw new Error("Invalid photograph removal payload.");
    }
    for (const photographId of removeIds) {
      const { error } = await supabase.rpc("soft_remove_inspo_photograph", {
        p_photograph_id: photographId,
      });
      if (error) throw new Error(error.message);
    }

    const finalOrder = [
      ...photoOrder.filter((id) => !removeIds.includes(id)),
      ...createdPhotoIds,
    ];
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
    const message =
      error instanceof Error ? error.message : "Failed to save collection.";
    redirectWithError(existingId ? editPath : "/admin/inspo/new", message);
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
