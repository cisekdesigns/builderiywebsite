import { INSPO_IMAGES_BUCKET } from "@/lib/inspo/types";

export function extensionFromFile(file: File): string {
  const fromName = file.name.split(".").pop()?.toLowerCase();
  if (fromName && /^[a-z0-9]+$/.test(fromName) && fromName.length <= 5) {
    return fromName === "jpeg" ? "jpg" : fromName;
  }
  if (file.type === "image/jpeg") return "jpg";
  if (file.type === "image/png") return "png";
  if (file.type === "image/webp") return "webp";
  return "jpg";
}

export function coverImagePath(collectionId: string, ext: string, versionId: string) {
  return `collections/${collectionId}/cover-${versionId}.${ext}`;
}

export function magazineImagePath(photographId: string, ext: string, versionId: string) {
  return `photographs/${photographId}/magazine-${versionId}.${ext}`;
}

export function thumbImagePath(photographId: string, ext: string, versionId: string) {
  return `photographs/${photographId}/thumb-${versionId}.${ext}`;
}

export function slugifyTitle(title: string): string {
  const base = title
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
  return base || "inspo-collection";
}

export function uniqueSlug(title: string, existing?: string | null): string {
  if (existing) return existing;
  return `${slugifyTitle(title)}-${Date.now().toString(36).slice(-4)}`;
}

export { INSPO_IMAGES_BUCKET };
