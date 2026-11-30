"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import {
  acceptInspoGenerationItem,
  getInspoGenerationJob,
  getInspoGenerationSettings,
  regenerateInspoGenerationItem,
  rejectInspoGenerationItem,
  startInspoGenerationJob,
} from "@/app/admin/inspo/generationActions";
import {
  INSPO_GENERATION_DEFAULT_QUALITY,
  INSPO_GENERATION_HERO_SIZE,
  INSPO_GENERATION_MAGAZINE_SIZE,
  INSPO_GENERATION_MODEL,
  type InspoGenerationItemWithPreview,
  type InspoGenerationJobRow,
  type InspoGenerationOutputKind,
  type InspoGenerationQuality,
} from "@/lib/inspo/generation";

type GenerateImagesModalProps = {
  collectionId: string;
  onClose: () => void;
  onAccepted: () => void;
};

function statusLabel(state: string): string {
  switch (state) {
    case "queued":
      return "Queued";
    case "processing":
      return "Generating…";
    case "completed":
      return "Ready to review";
    case "accepted":
      return "Accepted";
    case "rejected":
      return "Rejected";
    case "failed":
      return "Failed";
    case "cancelled":
      return "Cancelled";
    default:
      return state;
  }
}

export default function GenerateImagesModal({
  collectionId,
  onClose,
  onAccepted,
}: GenerateImagesModalProps) {
  const [prompt, setPrompt] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [outputKind, setOutputKind] =
    useState<InspoGenerationOutputKind>("magazine");
  const [quality, setQuality] = useState<InspoGenerationQuality>(
    INSPO_GENERATION_DEFAULT_QUALITY,
  );
  const [maxQuantity, setMaxQuantity] = useState(12);
  const [modelLabel, setModelLabel] = useState(INSPO_GENERATION_MODEL);
  const [error, setError] = useState<string | null>(null);
  const [job, setJob] = useState<InspoGenerationJobRow | null>(null);
  const [items, setItems] = useState<InspoGenerationItemWithPreview[]>([]);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    void getInspoGenerationSettings().then((result) => {
      if (result.ok) {
        setMaxQuantity(result.data.maxQuantity);
        setModelLabel(result.data.model);
        setQuality(result.data.quality || INSPO_GENERATION_DEFAULT_QUALITY);
      }
    });
  }, []);

  const refreshJob = useCallback(async (jobId: string) => {
    const result = await getInspoGenerationJob(jobId);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setJob(result.data.job);
    setItems(result.data.items);
    setMaxQuantity(result.data.maxQuantity);
    setError(result.data.job.error);
  }, []);

  useEffect(() => {
    if (!job?.id) return;
    const active = ["queued", "processing"].includes(job.state) ||
      items.some((item) => ["queued", "processing"].includes(item.state));
    if (!active) return;

    const timer = window.setInterval(() => {
      void refreshJob(job.id);
    }, 2500);
    return () => window.clearInterval(timer);
  }, [job?.id, job?.state, items, refreshJob]);

  function startJob() {
    setError(null);
    const parsed = Number(quantity);
    if (!Number.isInteger(parsed) || parsed < 1) {
      setError("Number of images must be a positive whole number.");
      return;
    }
    if (parsed > maxQuantity) {
      setError(`Number of images cannot exceed ${maxQuantity}.`);
      return;
    }
    if (!prompt.trim()) {
      setError("Enter a design prompt.");
      return;
    }

    startTransition(() => {
      void startInspoGenerationJob({
        collectionId,
        prompt,
        quantity: parsed,
        outputKind,
        quality,
      }).then(async (result) => {
        if (!result.ok) {
          setError(result.error);
          return;
        }
        await refreshJob(result.data.jobId);
      });
    });
  }

  function runItemAction(
    action: "accept" | "reject" | "regenerate",
    itemId: string,
  ) {
    if (!job) return;
    setError(null);
    startTransition(() => {
      void (async () => {
        if (action === "accept") {
          const result = await acceptInspoGenerationItem({
            jobId: job.id,
            itemId,
          });
          if (!result.ok) {
            setError(result.error);
            return;
          }
          await refreshJob(job.id);
          onAccepted();
          return;
        }
        if (action === "reject") {
          const result = await rejectInspoGenerationItem({
            jobId: job.id,
            itemId,
          });
          if (!result.ok) {
            setError(result.error);
            return;
          }
          await refreshJob(job.id);
          return;
        }
        const result = await regenerateInspoGenerationItem({
          jobId: job.id,
          itemId,
        });
        if (!result.ok) {
          setError(result.error);
          return;
        }
        await refreshJob(result.data.jobId);
      })();
    });
  }

  const sizeLabel =
    outputKind === "hero"
      ? `${INSPO_GENERATION_HERO_SIZE} (4:3)`
      : `${INSPO_GENERATION_MAGAZINE_SIZE} (9:16)`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-[#2A2A2A] bg-[#121212] p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h3 className="text-sm font-medium uppercase tracking-[0.18em] text-[#EDEBE4]">
              Generate Images
            </h3>
            <p className="mt-2 text-xs text-[#9A9A9A]">
              Uses {modelLabel} server-side. Generation continues if you close
              this browser. Review each image before adding it to the
              collection.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-[#2A2A2A] bg-[#1C1C1C] px-3 py-1.5 text-xs text-[#EDEBE4]"
          >
            Close
          </button>
        </div>

        {!job ? (
          <div className="mt-6 space-y-5">
            <label className="block space-y-2">
              <span className="text-[10px] uppercase tracking-[0.16em] text-[#9A9A9A]">
                Design prompt
              </span>
              <textarea
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                rows={5}
                className="w-full rounded-xl border border-[#2A2A2A] bg-[#0A0A0A] px-3 py-3 text-sm text-[#EDEBE4] outline-none focus:border-[#5A5A5A]"
                placeholder="Describe the scene, materials, lighting, and composition…"
              />
            </label>

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block space-y-2">
                <span className="text-[10px] uppercase tracking-[0.16em] text-[#9A9A9A]">
                  Number of images
                </span>
                <input
                  type="number"
                  min={1}
                  max={maxQuantity}
                  step={1}
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  className="w-full rounded-xl border border-[#2A2A2A] bg-[#0A0A0A] px-3 py-2.5 text-sm text-[#EDEBE4] outline-none focus:border-[#5A5A5A]"
                />
                <span className="block text-[11px] text-[#6A6A6A]">
                  Max {maxQuantity} per job (server setting).
                </span>
              </label>

              <label className="block space-y-2">
                <span className="text-[10px] uppercase tracking-[0.16em] text-[#9A9A9A]">
                  Image quality
                </span>
                <select
                  value={quality}
                  onChange={(e) =>
                    setQuality(e.target.value as InspoGenerationQuality)
                  }
                  className="w-full rounded-xl border border-[#2A2A2A] bg-[#0A0A0A] px-3 py-2.5 text-sm text-[#EDEBE4] outline-none focus:border-[#5A5A5A]"
                >
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                </select>
                <span className="block text-[11px] text-[#6A6A6A]">
                  Default High. Matches gpt-image-2.6-sunburst quality values.
                </span>
              </label>

              <fieldset className="space-y-2 sm:col-span-2">
                <legend className="text-[10px] uppercase tracking-[0.16em] text-[#9A9A9A]">
                  Output
                </legend>
                <label className="flex items-center gap-2 text-sm text-[#EDEBE4]">
                  <input
                    type="radio"
                    name="outputKind"
                    checked={outputKind === "magazine"}
                    onChange={() => setOutputKind("magazine")}
                  />
                  Collection photographs (9:16)
                </label>
                <label className="flex items-center gap-2 text-sm text-[#EDEBE4]">
                  <input
                    type="radio"
                    name="outputKind"
                    checked={outputKind === "hero"}
                    onChange={() => setOutputKind("hero")}
                  />
                  Hero / cover image (4:3)
                </label>
                <p className="text-[11px] text-[#6A6A6A]">Size: {sizeLabel}</p>
              </fieldset>
            </div>

            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-[#2A2A2A] bg-[#1C1C1C] px-4 py-2 text-sm text-[#EDEBE4]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={pending}
                onClick={startJob}
                className="rounded-xl border border-[#D8D6D1] bg-[#E6E1D8] px-4 py-2 text-sm font-medium text-[#1F1E1C] disabled:opacity-60"
              >
                {pending ? "Starting…" : "Start generation"}
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-6 space-y-4">
            <div className="rounded-xl border border-[#2A2A2A] bg-[#1C1C1C] p-4 text-xs text-[#9A9A9A]">
              <p>
                Job {job.state} · {job.progress}% ·{" "}
                {job.output_kind === "hero" ? "Hero 4:3" : "Magazine 9:16"} ·{" "}
                Quality {String(job.quality || "high")}
              </p>
              <p className="mt-2 line-clamp-3 text-[#EDEBE4]">{job.prompt}</p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {items.map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl border border-[#3A3A3A] bg-[#1C1C1C] p-3"
                >
                  {item.preview_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={item.preview_url}
                      alt={`Generated ${item.sequence}`}
                      className={
                        job.output_kind === "hero"
                          ? "aspect-[4/3] w-full rounded-lg object-cover"
                          : "aspect-[9/16] w-full rounded-lg object-cover"
                      }
                    />
                  ) : (
                    <div
                      className={
                        job.output_kind === "hero"
                          ? "flex aspect-[4/3] items-center justify-center rounded-lg bg-[#0A0A0A] text-xs text-[#6A6A6A]"
                          : "flex aspect-[9/16] items-center justify-center rounded-lg bg-[#0A0A0A] text-xs text-[#6A6A6A]"
                      }
                    >
                      {statusLabel(item.state)}
                    </div>
                  )}

                  <p className="mt-2 text-[10px] uppercase tracking-[0.14em] text-[#9A9A9A]">
                    #{item.sequence} · {statusLabel(item.state)}
                    {item.state === "accepted" ? " · Generated" : ""}
                  </p>
                  {item.error ? (
                    <p className="mt-1 text-xs text-[#C45B4A]">{item.error}</p>
                  ) : null}

                  {item.state === "completed" ? (
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() => runItemAction("accept", item.id)}
                        className="rounded-lg border border-[#D8D6D1] bg-[#E6E1D8] px-3 py-1.5 text-xs font-medium text-[#1F1E1C] disabled:opacity-60"
                      >
                        Accept
                      </button>
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() => runItemAction("reject", item.id)}
                        className="rounded-lg border border-[#A64632]/50 px-3 py-1.5 text-xs text-[#EDEBE4] disabled:opacity-60"
                      >
                        Reject
                      </button>
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() => runItemAction("regenerate", item.id)}
                        className="rounded-lg border border-[#2A2A2A] px-3 py-1.5 text-xs text-[#EDEBE4] disabled:opacity-60"
                      >
                        Regenerate
                      </button>
                    </div>
                  ) : null}

                  {item.state === "failed" ? (
                    <div className="mt-3">
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() => runItemAction("regenerate", item.id)}
                        className="rounded-lg border border-[#2A2A2A] px-3 py-1.5 text-xs text-[#EDEBE4] disabled:opacity-60"
                      >
                        Retry
                      </button>
                    </div>
                  ) : null}
                </div>
              ))}
            </div>

            <div className="flex flex-wrap justify-between gap-3">
              <button
                type="button"
                disabled={pending}
                onClick={() => {
                  setJob(null);
                  setItems([]);
                  setError(null);
                }}
                className="rounded-xl border border-[#2A2A2A] bg-[#1C1C1C] px-4 py-2 text-sm text-[#EDEBE4] disabled:opacity-60"
              >
                New job
              </button>
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-[#D8D6D1] bg-[#E6E1D8] px-4 py-2 text-sm font-medium text-[#1F1E1C]"
              >
                Done
              </button>
            </div>
          </div>
        )}

        {error ? (
          <p className="mt-4 text-sm text-[#C45B4A]">{error}</p>
        ) : null}
      </div>
    </div>
  );
}
