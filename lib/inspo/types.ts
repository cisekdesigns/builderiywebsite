export const INSPO_IMAGES_BUCKET = "inspo-images";
/** Magazine photograph stage — matches mobile InspoPhotographStage. */
export const INSPO_PHOTO_ASPECT_RATIO = 9 / 16;
/** Featured hero cover — matches mobile InspoHeroCard imageWrap (4/3). */
export const INSPO_HERO_ASPECT_RATIO = 4 / 3;

export type InspoCollectionStatus = "draft" | "published" | "archived";
export type InspoPhotographStatus = "draft" | "published" | "archived";
export type InspoSourceType = "manual_upload" | "external_api" | "openai_generated";
export type InspoAuthenticity = "authentic" | "ai_concept";

export type InspoCollectionRow = {
  id: string;
  slug: string;
  title: string;
  description: string;
  cover_image_path: string | null;
  status: InspoCollectionStatus;
  is_featured: boolean;
  discover_sort: number | null;
  published_at: string | null;
  created_at: string;
  updated_at: string;
};

export type InspoPhotographRow = {
  id: string;
  collection_id: string | null;
  sort_order: number;
  current_asset_id: string | null;
  image_path: string;
  thumb_path: string | null;
  aspect_ratio: number;
  source_type: InspoSourceType;
  authenticity: InspoAuthenticity;
  status: InspoPhotographStatus;
  removed_from_discovery_at: string | null;
  width: number | null;
  height: number | null;
  bytes: number | null;
  checksum: string | null;
  created_at: string;
  updated_at: string;
};

export type InspoPhotographWithUrl = InspoPhotographRow & {
  signed_url: string | null;
};
