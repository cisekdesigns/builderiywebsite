import {
  INSPO_HERO_ASPECT_RATIO,
  INSPO_PHOTO_ASPECT_RATIO,
} from "@/lib/inspo/types";

/** OpenAI gpt-image-2.6-sunburst sizes (edges ÷16, within documented pixel limits). */
export const INSPO_GENERATION_MODEL = "gpt-image-2.6-sunburst";
/** Exact 9:16 magazine photograph output. */
export const INSPO_GENERATION_MAGAZINE_SIZE = "1152x2048";
/** Exact 4:3 hero/cover output. */
export const INSPO_GENERATION_HERO_SIZE = "1536x1152";

export type InspoGenerationOutputKind = "magazine" | "hero";

/** gpt-image-2.6-sunburst supports auto|low|medium|high|xhigh|max; Admin exposes low/medium/high. */
export type InspoGenerationQuality = "low" | "medium" | "high";

export const INSPO_GENERATION_QUALITIES: InspoGenerationQuality[] = [
  "low",
  "medium",
  "high",
];

export const INSPO_GENERATION_DEFAULT_QUALITY: InspoGenerationQuality = "high";

export function normalizeInspoGenerationQuality(
  value: unknown,
): InspoGenerationQuality {
  if (value === "low" || value === "medium" || value === "high") {
    return value;
  }
  return INSPO_GENERATION_DEFAULT_QUALITY;
}

export type InspoGenerationJobState =
  | "queued"
  | "processing"
  | "completed"
  | "failed"
  | "cancelled";

export type InspoGenerationItemState =
  | "queued"
  | "processing"
  | "completed"
  | "failed"
  | "cancelled"
  | "accepted"
  | "rejected";

export type InspoGenerationJobRow = {
  id: string;
  collection_id: string | null;
  prompt: string;
  quantity: number;
  quality: InspoGenerationQuality | string;
  model: string;
  output_kind: InspoGenerationOutputKind;
  state: InspoGenerationJobState;
  progress: number;
  error: string | null;
  created_at: string;
  started_at: string | null;
  completed_at: string | null;
};

export type InspoGenerationItemRow = {
  id: string;
  job_id: string;
  sequence: number;
  state: InspoGenerationItemState;
  photograph_id: string | null;
  preview_storage_path: string | null;
  width: number | null;
  height: number | null;
  error: string | null;
  created_at: string;
  updated_at: string;
};

export type InspoGenerationItemWithPreview = InspoGenerationItemRow & {
  preview_url: string | null;
};

export function aspectForOutputKind(kind: InspoGenerationOutputKind): number {
  return kind === "hero" ? INSPO_HERO_ASPECT_RATIO : INSPO_PHOTO_ASPECT_RATIO;
}

export function sizeForOutputKind(kind: InspoGenerationOutputKind): string {
  return kind === "hero"
    ? INSPO_GENERATION_HERO_SIZE
    : INSPO_GENERATION_MAGAZINE_SIZE;
}

export function generationPreviewPath(jobId: string, itemId: string): string {
  return `generations/${jobId}/${itemId}.jpg`;
}
