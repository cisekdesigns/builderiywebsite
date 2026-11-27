export const GUIDE_STEP_ADVICE_AUDIO_BUCKET = "guide-step-advice-audio";

export const MAX_STEP_ADVICE_AUDIO_BYTES = 5 * 1024 * 1024;

export const ALLOWED_STEP_ADVICE_AUDIO_TYPES = new Set([
  "audio/mpeg",
  "audio/mp4",
  "audio/x-m4a",
  "audio/m4a",
]);

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isUuid(value: string): boolean {
  return UUID_PATTERN.test(value);
}

export function adviceAudioExtension(
  contentType: string,
): "mp3" | "m4a" | null {
  if (contentType === "audio/mpeg") return "mp3";
  if (
    contentType === "audio/mp4" ||
    contentType === "audio/x-m4a" ||
    contentType === "audio/m4a"
  ) {
    return "m4a";
  }
  return null;
}

export function stepAdviceAudioObjectPath(
  guideId: string,
  stepId: string,
  versionId: string,
  ext: "mp3" | "m4a",
): string {
  return `guides/${guideId}/steps/${stepId}/${versionId}.${ext}`;
}

export function isSafeStepAdviceAudioPath(
  guideId: string,
  stepId: string,
  path: string,
): boolean {
  if (!isUuid(guideId) || !isUuid(stepId)) return false;
  const prefix = `guides/${guideId}/steps/${stepId}/`;
  return (
    path.startsWith(prefix) &&
    !path.includes("..") &&
    !path.includes("\\") &&
    /^guides\/[0-9a-f-]+\/steps\/[0-9a-f-]+\/[0-9a-f-]+\.(mp3|m4a)$/i.test(path)
  );
}

export function safeAdviceAudioFileName(name: string): string {
  const base = name.split(/[/\\]/).pop() || "advice-audio";
  const cleaned = base.replace(/[^\w.\- ()]/g, "").slice(0, 120);
  return cleaned || "advice-audio";
}

export function normalizeAdviceText(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}
