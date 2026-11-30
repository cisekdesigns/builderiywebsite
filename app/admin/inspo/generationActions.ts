"use server";

import { randomUUID } from "crypto";
import { revalidatePath } from "next/cache";
import { requireInspoAdmin } from "@/lib/inspo/auth";
import {
  INSPO_GENERATION_DEFAULT_QUALITY,
  INSPO_GENERATION_MODEL,
  normalizeInspoGenerationQuality,
  type InspoGenerationItemWithPreview,
  type InspoGenerationJobRow,
  type InspoGenerationOutputKind,
  type InspoGenerationQuality,
} from "@/lib/inspo/generation";
import { coverImagePath, magazineImagePath } from "@/lib/inspo/paths";
import { createInspoSignedUrlMap } from "@/lib/inspo/storage";
import { INSPO_IMAGES_BUCKET } from "@/lib/inspo/types";

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  );
}

type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };

async function loadMaxQuantity(
  supabase: Awaited<ReturnType<typeof requireInspoAdmin>>["supabase"],
): Promise<number> {
  const { data } = await supabase
    .from("inspo_admin_settings")
    .select("max_quantity_per_job, default_model, default_quality")
    .eq("id", 1)
    .maybeSingle();
  return data?.max_quantity_per_job ?? 12;
}

async function loadSettings(
  supabase: Awaited<ReturnType<typeof requireInspoAdmin>>["supabase"],
) {
  const { data } = await supabase
    .from("inspo_admin_settings")
    .select("max_quantity_per_job, default_model, default_quality")
    .eq("id", 1)
    .maybeSingle();
  return {
    maxQuantity: data?.max_quantity_per_job ?? 12,
    model: data?.default_model || INSPO_GENERATION_MODEL,
    quality: normalizeInspoGenerationQuality(
      data?.default_quality || INSPO_GENERATION_DEFAULT_QUALITY,
    ),
  };
}

export async function getInspoGenerationSettings(): Promise<
  ActionResult<{
    maxQuantity: number;
    model: string;
    quality: InspoGenerationQuality;
  }>
> {
  try {
    const { supabase } = await requireInspoAdmin();
    const settings = await loadSettings(supabase);
    return { ok: true, data: settings };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error ? error.message : "Failed to load settings.",
    };
  }
}

export async function startInspoGenerationJob(input: {
  collectionId: string;
  prompt: string;
  quantity: number;
  outputKind: InspoGenerationOutputKind;
  quality?: InspoGenerationQuality;
}): Promise<ActionResult<{ jobId: string }>> {
  try {
    const { supabase, user } = await requireInspoAdmin();
    if (!isUuid(input.collectionId)) {
      return { ok: false, error: "Invalid collection." };
    }

    const prompt = input.prompt.trim();
    if (!prompt) {
      return { ok: false, error: "Enter a design prompt." };
    }

    if (
      !Number.isInteger(input.quantity) ||
      input.quantity < 1
    ) {
      return {
        ok: false,
        error: "Number of images must be a positive whole number.",
      };
    }

    if (input.outputKind !== "magazine" && input.outputKind !== "hero") {
      return { ok: false, error: "Choose photograph or hero image output." };
    }

    const quality = normalizeInspoGenerationQuality(
      input.quality ?? INSPO_GENERATION_DEFAULT_QUALITY,
    );

    const { data: collection, error: collectionError } = await supabase
      .from("inspo_collections")
      .select("id")
      .eq("id", input.collectionId)
      .maybeSingle();
    if (collectionError) return { ok: false, error: collectionError.message };
    if (!collection) return { ok: false, error: "Collection not found." };

    const settings = await loadSettings(supabase);
    if (input.quantity > settings.maxQuantity) {
      return {
        ok: false,
        error: `Number of images cannot exceed ${settings.maxQuantity}.`,
      };
    }

    const jobId = randomUUID();
    const { error: jobError } = await supabase.from("inspo_generation_jobs").insert({
      id: jobId,
      created_by: user.id,
      collection_id: input.collectionId,
      prompt,
      quantity: input.quantity,
      quality,
      model: settings.model || INSPO_GENERATION_MODEL,
      output_kind: input.outputKind,
      state: "queued",
      progress: 0,
    });
    if (jobError) return { ok: false, error: jobError.message };

    const items = Array.from({ length: input.quantity }, (_, index) => ({
      job_id: jobId,
      sequence: index + 1,
      state: "queued" as const,
    }));
    const { error: itemsError } = await supabase
      .from("inspo_generation_job_items")
      .insert(items);
    if (itemsError) return { ok: false, error: itemsError.message };

    return { ok: true, data: { jobId } };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error ? error.message : "Failed to start generation.",
    };
  }
}

export async function getInspoGenerationJob(jobId: string): Promise<
  ActionResult<{
    job: InspoGenerationJobRow;
    items: InspoGenerationItemWithPreview[];
    maxQuantity: number;
  }>
> {
  try {
    const { supabase } = await requireInspoAdmin();
    if (!isUuid(jobId)) return { ok: false, error: "Invalid job." };

    const { data: job, error: jobError } = await supabase
      .from("inspo_generation_jobs")
      .select(
        "id, collection_id, prompt, quantity, quality, model, output_kind, state, progress, error, created_at, started_at, completed_at",
      )
      .eq("id", jobId)
      .maybeSingle();
    if (jobError) return { ok: false, error: jobError.message };
    if (!job) return { ok: false, error: "Generation job not found." };

    const { data: items, error: itemsError } = await supabase
      .from("inspo_generation_job_items")
      .select(
        "id, job_id, sequence, state, photograph_id, preview_storage_path, width, height, error, created_at, updated_at",
      )
      .eq("job_id", jobId)
      .order("sequence", { ascending: true });
    if (itemsError) return { ok: false, error: itemsError.message };

    const signedByPath = await createInspoSignedUrlMap(
      supabase,
      (items || []).map((item) => item.preview_storage_path),
    );

    const maxQuantity = await loadMaxQuantity(supabase);

    return {
      ok: true,
      data: {
        job: job as InspoGenerationJobRow,
        items: (items || []).map((item) => ({
          ...(item as InspoGenerationItemWithPreview),
          preview_url: item.preview_storage_path
            ? signedByPath[item.preview_storage_path] || null
            : null,
        })),
        maxQuantity,
      },
    };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error ? error.message : "Failed to load generation.",
    };
  }
}

async function copyStorageObject(
  supabase: Awaited<ReturnType<typeof requireInspoAdmin>>["supabase"],
  fromPath: string,
  toPath: string,
) {
  const { data: blob, error: downloadError } = await supabase.storage
    .from(INSPO_IMAGES_BUCKET)
    .download(fromPath);
  if (downloadError || !blob) {
    throw new Error(downloadError?.message || "Failed to download preview.");
  }
  const { error: uploadError } = await supabase.storage
    .from(INSPO_IMAGES_BUCKET)
    .upload(toPath, blob, {
      contentType: blob.type || "image/jpeg",
      upsert: false,
    });
  if (uploadError) {
    throw new Error(uploadError.message);
  }
  return { bytes: blob.size };
}

export async function acceptInspoGenerationItem(input: {
  jobId: string;
  itemId: string;
}): Promise<ActionResult<{ photographId?: string }>> {
  try {
    const { supabase } = await requireInspoAdmin();
    if (!isUuid(input.jobId) || !isUuid(input.itemId)) {
      return { ok: false, error: "Invalid generation item." };
    }

    const { data: job, error: jobError } = await supabase
      .from("inspo_generation_jobs")
      .select("id, collection_id, prompt, model, quality, output_kind")
      .eq("id", input.jobId)
      .maybeSingle();
    if (jobError) return { ok: false, error: jobError.message };
    if (!job?.collection_id) {
      return { ok: false, error: "Generation job is missing a collection." };
    }

    const { data: item, error: itemError } = await supabase
      .from("inspo_generation_job_items")
      .select(
        "id, job_id, state, preview_storage_path, width, height, photograph_id",
      )
      .eq("id", input.itemId)
      .eq("job_id", input.jobId)
      .maybeSingle();
    if (itemError) return { ok: false, error: itemError.message };
    if (!item) return { ok: false, error: "Generation item not found." };
    if (item.state === "accepted" && item.photograph_id) {
      return { ok: true, data: { photographId: item.photograph_id } };
    }
    if (item.state !== "completed" || !item.preview_storage_path) {
      return {
        ok: false,
        error: "Only completed previews can be accepted.",
      };
    }

    const { data: collection, error: collectionError } = await supabase
      .from("inspo_collections")
      .select("id, status")
      .eq("id", job.collection_id)
      .maybeSingle();
    if (collectionError) return { ok: false, error: collectionError.message };
    if (!collection) return { ok: false, error: "Collection not found." };

    const photoStatus =
      collection.status === "published" ? "published" : "draft";

    if (job.output_kind === "hero") {
      const versionId = randomUUID().slice(0, 8);
      const coverPath = coverImagePath(job.collection_id, "jpg", versionId);
      const copied = await copyStorageObject(
        supabase,
        item.preview_storage_path,
        coverPath,
      );

      const { error: coverError } = await supabase
        .from("inspo_collections")
        .update({
          cover_image_path: coverPath,
          updated_at: new Date().toISOString(),
        })
        .eq("id", job.collection_id);
      if (coverError) return { ok: false, error: coverError.message };

      const { error: acceptError } = await supabase
        .from("inspo_generation_job_items")
        .update({
          state: "accepted",
          error: null,
        })
        .eq("id", item.id)
        .eq("state", "completed");
      if (acceptError) return { ok: false, error: acceptError.message };

      // Keep preview bytes referenced in raw meta via path; cover is canonical.
      void copied;
      revalidatePath(`/admin/inspo/${job.collection_id}`);
      revalidatePath("/admin/inspo");
      return { ok: true, data: {} };
    }

    const photographId = randomUUID();
    const versionId = randomUUID().slice(0, 8);
    const imagePath = magazineImagePath(photographId, "jpg", versionId);
    const copied = await copyStorageObject(
      supabase,
      item.preview_storage_path,
      imagePath,
    );

    const { data: maxSortRow } = await supabase
      .from("inspo_photographs")
      .select("sort_order")
      .eq("collection_id", job.collection_id)
      .is("removed_from_discovery_at", null)
      .order("sort_order", { ascending: false })
      .limit(1)
      .maybeSingle();
    const nextSort = (maxSortRow?.sort_order ?? -1) + 1;

    const { error: insertError } = await supabase.from("inspo_photographs").insert({
      id: photographId,
      collection_id: job.collection_id,
      sort_order: nextSort,
      image_path: imagePath,
      thumb_path: imagePath,
      aspect_ratio: 9 / 16,
      source_type: "openai_generated",
      authenticity: "ai_concept",
      status: photoStatus,
      width: item.width,
      height: item.height,
      bytes: copied.bytes,
    });
    if (insertError) return { ok: false, error: insertError.message };

    const { error: assetError } = await supabase.rpc(
      "register_inspo_photograph_asset",
      {
        p_photograph_id: photographId,
        p_image_path: imagePath,
        p_thumb_path: imagePath,
        p_width: item.width,
        p_height: item.height,
        p_bytes: copied.bytes,
        p_checksum: null,
        p_source_type: "openai_generated",
        p_make_current: true,
      },
    );
    if (assetError) return { ok: false, error: assetError.message };

    const { error: metaError } = await supabase
      .from("inspo_photograph_generation_meta")
      .upsert({
        photograph_id: photographId,
        prompt: job.prompt,
        model: job.model,
        quality: job.quality,
        cost_usd: null,
        raw_meta: {
          job_id: job.id,
          item_id: item.id,
          preview_storage_path: item.preview_storage_path,
        },
      });
    if (metaError) return { ok: false, error: metaError.message };

    const { error: acceptError } = await supabase
      .from("inspo_generation_job_items")
      .update({
        state: "accepted",
        photograph_id: photographId,
        error: null,
      })
      .eq("id", item.id)
      .eq("state", "completed");
    if (acceptError) return { ok: false, error: acceptError.message };

    revalidatePath(`/admin/inspo/${job.collection_id}`);
    revalidatePath("/admin/inspo");
    return { ok: true, data: { photographId } };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error
          ? error.message
          : "Failed to accept generated image.",
    };
  }
}

export async function rejectInspoGenerationItem(input: {
  jobId: string;
  itemId: string;
}): Promise<ActionResult<{ ok: true }>> {
  try {
    const { supabase } = await requireInspoAdmin();
    if (!isUuid(input.jobId) || !isUuid(input.itemId)) {
      return { ok: false, error: "Invalid generation item." };
    }

    const { data: item, error: itemError } = await supabase
      .from("inspo_generation_job_items")
      .select("id, state, preview_storage_path")
      .eq("id", input.itemId)
      .eq("job_id", input.jobId)
      .maybeSingle();
    if (itemError) return { ok: false, error: itemError.message };
    if (!item) return { ok: false, error: "Generation item not found." };
    if (item.state === "accepted") {
      return { ok: false, error: "Accepted images cannot be rejected here." };
    }

    if (item.preview_storage_path) {
      await supabase.storage
        .from(INSPO_IMAGES_BUCKET)
        .remove([item.preview_storage_path]);
    }

    const { error: rejectError } = await supabase
      .from("inspo_generation_job_items")
      .update({
        state: "rejected",
        preview_storage_path: null,
        error: null,
      })
      .eq("id", item.id);
    if (rejectError) return { ok: false, error: rejectError.message };

    return { ok: true, data: { ok: true } };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error
          ? error.message
          : "Failed to reject generated image.",
    };
  }
}

export async function regenerateInspoGenerationItem(input: {
  jobId: string;
  itemId: string;
}): Promise<ActionResult<{ jobId: string }>> {
  try {
    const { supabase, user } = await requireInspoAdmin();
    if (!isUuid(input.jobId) || !isUuid(input.itemId)) {
      return { ok: false, error: "Invalid generation item." };
    }

    const { data: job, error: jobError } = await supabase
      .from("inspo_generation_jobs")
      .select(
        "id, collection_id, prompt, quality, model, output_kind",
      )
      .eq("id", input.jobId)
      .maybeSingle();
    if (jobError) return { ok: false, error: jobError.message };
    if (!job?.collection_id) {
      return { ok: false, error: "Generation job is missing a collection." };
    }

    const { data: item, error: itemError } = await supabase
      .from("inspo_generation_job_items")
      .select("id, preview_storage_path, state")
      .eq("id", input.itemId)
      .eq("job_id", input.jobId)
      .maybeSingle();
    if (itemError) return { ok: false, error: itemError.message };
    if (!item) return { ok: false, error: "Generation item not found." };
    if (item.state === "accepted") {
      return {
        ok: false,
        error: "Accepted images cannot be regenerated from this job item.",
      };
    }

    if (item.preview_storage_path) {
      await supabase.storage
        .from(INSPO_IMAGES_BUCKET)
        .remove([item.preview_storage_path]);
    }

    await supabase
      .from("inspo_generation_job_items")
      .update({
        state: "rejected",
        preview_storage_path: null,
        error: "Superseded by regeneration.",
      })
      .eq("id", item.id);

    const settings = await loadSettings(supabase);
    const newJobId = randomUUID();
    const { error: insertJobError } = await supabase
      .from("inspo_generation_jobs")
      .insert({
        id: newJobId,
        created_by: user.id,
        collection_id: job.collection_id,
        prompt: job.prompt,
        quantity: 1,
        quality: normalizeInspoGenerationQuality(
          job.quality || INSPO_GENERATION_DEFAULT_QUALITY,
        ),
        model: job.model || settings.model || INSPO_GENERATION_MODEL,
        output_kind: job.output_kind,
        state: "queued",
        progress: 0,
      });
    if (insertJobError) return { ok: false, error: insertJobError.message };

    const { error: insertItemError } = await supabase
      .from("inspo_generation_job_items")
      .insert({
        job_id: newJobId,
        sequence: 1,
        state: "queued",
      });
    if (insertItemError) return { ok: false, error: insertItemError.message };

    return { ok: true, data: { jobId: newJobId } };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error
          ? error.message
          : "Failed to regenerate image.",
    };
  }
}
