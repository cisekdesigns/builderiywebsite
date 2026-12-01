import { INSPO_IMAGES_BUCKET } from "@/lib/inspo/types";

export function extensionFromContentType(contentType: string): string {
  if (contentType === "image/jpeg") return "jpg";
  if (contentType === "image/png") return "png";
  if (contentType === "image/webp") return "webp";
  return "jpg";
}

export function extensionFromFile(file: File): string {
  const fromName = file.name.split(".").pop()?.toLowerCase();
  if (fromName && /^[a-z0-9]+$/.test(fromName) && fromName.length <= 5) {
    return fromName === "jpeg" ? "jpg" : fromName;
  }
  return extensionFromContentType(file.type);
}

/** Reject path injection — cover objects must live under this collection. */
export function isValidCoverImagePath(
  collectionId: string,
  path: string,
): boolean {
  return new RegExp(
    `^collections/${collectionId}/cover-[a-zA-Z0-9_-]+\\.(jpe?g|png|webp)$`,
  ).test(path);
}

/** Reject path injection — magazine objects must live under this photograph. */
export function isValidMagazineImagePath(
  photographId: string,
  path: string,
): boolean {
  return new RegExp(
    `^photographs/${photographId}/magazine-[a-zA-Z0-9_-]+\\.(jpe?g|png|webp)$`,
  ).test(path);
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
