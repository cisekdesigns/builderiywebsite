import type { SupabaseClient } from "@supabase/supabase-js";
import { INSPO_IMAGES_BUCKET } from "@/lib/inspo/types";

const SIGNED_URL_TTL_SECONDS = 60 * 60;

export async function createInspoSignedUrl(
  supabase: SupabaseClient,
  path: string | null | undefined,
  expiresIn = SIGNED_URL_TTL_SECONDS,
): Promise<string | null> {
  if (!path) return null;

  const { data, error } = await supabase.storage
    .from(INSPO_IMAGES_BUCKET)
    .createSignedUrl(path, expiresIn);

  if (error || !data?.signedUrl) {
    return null;
  }

  return data.signedUrl;
}

export async function createInspoSignedUrlMap(
  supabase: SupabaseClient,
  paths: Array<string | null | undefined>,
): Promise<Record<string, string>> {
  const unique = Array.from(
    new Set(paths.filter((path): path is string => Boolean(path))),
  );
  if (unique.length === 0) return {};

  const { data, error } = await supabase.storage
    .from(INSPO_IMAGES_BUCKET)
    .createSignedUrls(unique, SIGNED_URL_TTL_SECONDS);

  if (error || !data) {
    return {};
  }

  const map: Record<string, string> = {};
  for (const entry of data) {
    if (entry.path && entry.signedUrl) {
      map[entry.path] = entry.signedUrl;
    }
  }
  return map;
}
