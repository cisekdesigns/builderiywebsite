import {
  INSPO_HERO_ASPECT_RATIO,
  INSPO_PHOTO_ASPECT_RATIO,
} from "@/lib/inspo/types";

export { INSPO_HERO_ASPECT_RATIO };

const ASPECT_TOLERANCE = 0.02;

export function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file);
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Failed to load image."));
    };
    img.src = url;
  });
}

export function isNearAspectRatio(
  width: number,
  height: number,
  aspectRatio: number,
  tolerance = ASPECT_TOLERANCE,
): boolean {
  if (width <= 0 || height <= 0) return false;
  const actual = width / height;
  return Math.abs(actual - aspectRatio) <= tolerance;
}

/**
 * Center-cover crop to the target aspect ratio. Returns a JPEG File.
 */
export async function autoCropImageToAspect(
  file: File,
  aspectRatio: number,
  options?: { outWidth?: number; fileNameSuffix?: string },
): Promise<File> {
  const img = await loadImageFromFile(file);
  const outW = options?.outWidth ?? (aspectRatio >= 1 ? 1600 : 1080);
  const outH = Math.round(outW / aspectRatio);

  const sourceAspect = img.naturalWidth / img.naturalHeight;
  let sx = 0;
  let sy = 0;
  let sw = img.naturalWidth;
  let sh = img.naturalHeight;

  if (sourceAspect > aspectRatio) {
    // Wider than target — crop sides.
    sw = Math.round(img.naturalHeight * aspectRatio);
    sx = Math.round((img.naturalWidth - sw) / 2);
  } else if (sourceAspect < aspectRatio) {
    // Taller than target — crop top/bottom.
    sh = Math.round(img.naturalWidth / aspectRatio);
    sy = Math.round((img.naturalHeight - sh) / 2);
  }

  const canvas = document.createElement("canvas");
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Could not prepare image canvas.");
  }
  ctx.fillStyle = "#111111";
  ctx.fillRect(0, 0, outW, outH);
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, outW, outH);

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", 0.92),
  );
  if (!blob) {
    throw new Error("Could not encode cropped image.");
  }

  const suffix = options?.fileNameSuffix ?? `-${aspectRatioLabel(aspectRatio)}`;
  return new File([blob], file.name.replace(/\.\w+$/, "") + `${suffix}.jpg`, {
    type: "image/jpeg",
  });
}

/**
 * Prepare a magazine photograph: skip re-encode when already ~9:16 JPEG-ready,
 * otherwise center-crop to 9:16.
 */
export async function prepareMagazinePhotograph(file: File): Promise<File> {
  const img = await loadImageFromFile(file);
  if (
    isNearAspectRatio(
      img.naturalWidth,
      img.naturalHeight,
      INSPO_PHOTO_ASPECT_RATIO,
    )
  ) {
    // Already 9:16 — keep original bytes when possible.
    return file;
  }
  return autoCropImageToAspect(file, INSPO_PHOTO_ASPECT_RATIO, {
    outWidth: 1080,
    fileNameSuffix: "-9x16",
  });
}

function aspectRatioLabel(aspectRatio: number): string {
  if (Math.abs(aspectRatio - INSPO_PHOTO_ASPECT_RATIO) < 0.001) return "9x16";
  if (Math.abs(aspectRatio - INSPO_HERO_ASPECT_RATIO) < 0.001) return "4x3";
  return "cropped";
}
