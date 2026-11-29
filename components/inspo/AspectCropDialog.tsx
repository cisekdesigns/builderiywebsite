"use client";

import { useEffect, useMemo, useRef, useState } from "react";

type AspectCropDialogProps = {
  file: File;
  aspectRatio: number;
  title?: string;
  onCancel: () => void;
  onConfirm: (cropped: File) => void;
};

function aspectHint(aspectRatio: number): string {
  if (Math.abs(aspectRatio - 9 / 16) < 0.001) return "9:16";
  if (Math.abs(aspectRatio - 4 / 3) < 0.001) return "4:3";
  return aspectRatio.toFixed(2);
}

/**
 * Lightweight aspect cropper: pan + zoom, exports JPEG.
 */
export default function AspectCropDialog({
  file,
  aspectRatio,
  title = "Adjust crop",
  onCancel,
  onConfirm,
}: AspectCropDialogProps) {
  const objectUrl = useMemo(() => URL.createObjectURL(file), [file]);
  const [natural, setNatural] = useState({ w: 0, h: 0 });
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{ x: number; y: number; ox: number; oy: number } | null>(
    null,
  );
  const frameRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    return () => URL.revokeObjectURL(objectUrl);
  }, [objectUrl]);

  const frame = useMemo(() => {
    if (aspectRatio >= 1) {
      const width = 320;
      return { width, height: Math.round(width / aspectRatio) };
    }
    const width = 270;
    return { width, height: Math.round(width / aspectRatio) };
  }, [aspectRatio]);

  function onPointerDown(event: React.PointerEvent) {
    dragRef.current = {
      x: event.clientX,
      y: event.clientY,
      ox: offset.x,
      oy: offset.y,
    };
    (event.target as HTMLElement).setPointerCapture?.(event.pointerId);
  }

  function onPointerMove(event: React.PointerEvent) {
    if (!dragRef.current) return;
    setOffset({
      x: dragRef.current.ox + (event.clientX - dragRef.current.x),
      y: dragRef.current.oy + (event.clientY - dragRef.current.y),
    });
  }

  function onPointerUp() {
    dragRef.current = null;
  }

  async function confirmCrop() {
    if (!natural.w || !natural.h || !frameRef.current) return;

    const canvas = document.createElement("canvas");
    const outW = 1080;
    const outH = Math.round(outW / aspectRatio);
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const img = new Image();
    img.src = objectUrl;
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("Failed to load image for crop."));
    });

    // Displayed image size inside frame at current zoom (cover behavior).
    const baseScale = Math.max(
      frame.width / natural.w,
      frame.height / natural.h,
    );
    const displayScale = baseScale * zoom;
    const dispW = natural.w * displayScale;
    const dispH = natural.h * displayScale;
    const left = (frame.width - dispW) / 2 + offset.x;
    const top = (frame.height - dispH) / 2 + offset.y;

    // Map frame rect back into source image coordinates.
    const sx = (-left) / displayScale;
    const sy = (-top) / displayScale;
    const sw = frame.width / displayScale;
    const sh = frame.height / displayScale;

    ctx.fillStyle = "#111111";
    ctx.fillRect(0, 0, outW, outH);
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, outW, outH);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.92),
    );
    if (!blob) return;

    const label = aspectHint(aspectRatio).replace(":", "x");
    const cropped = new File(
      [blob],
      file.name.replace(/\.\w+$/, "") + `-${label}.jpg`,
      { type: "image/jpeg" },
    );
    onConfirm(cropped);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 px-4">
      <div className="w-full max-w-md rounded-[1.5rem] border border-[#2A2A2A] bg-[#121212] p-5">
        <h3 className="text-sm uppercase tracking-[0.18em] text-[#9A9A9A]">
          {title}
        </h3>
        <p className="mt-2 text-xs text-[#9A9A9A]">
          Drag to reposition. Zoom to fill the {aspectHint(aspectRatio)} frame.
        </p>

        <div className="mt-5 flex justify-center">
          <div
            ref={frameRef}
            className="relative overflow-hidden rounded-xl border border-[#2A2A2A] bg-[#0A0A0A]"
            style={{ width: frame.width, height: frame.height }}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={objectUrl}
              alt="Crop source"
              draggable={false}
              className="absolute max-w-none select-none"
              style={{
                width: natural.w
                  ? natural.w *
                    Math.max(frame.width / natural.w, frame.height / natural.h) *
                    zoom
                  : "100%",
                height: natural.h
                  ? natural.h *
                    Math.max(frame.width / natural.w, frame.height / natural.h) *
                    zoom
                  : "auto",
                left: "50%",
                top: "50%",
                transform: `translate(calc(-50% + ${offset.x}px), calc(-50% + ${offset.y}px))`,
              }}
              onLoad={(e) => {
                const el = e.currentTarget;
                setNatural({ w: el.naturalWidth, h: el.naturalHeight });
              }}
            />
          </div>
        </div>

        <label className="mt-5 block text-xs uppercase tracking-[0.16em] text-[#9A9A9A]">
          Zoom
          <input
            type="range"
            min={1}
            max={3}
            step={0.01}
            value={zoom}
            onChange={(e) => setZoom(Number(e.target.value))}
            className="mt-2 w-full"
          />
        </label>

        <div className="mt-6 flex justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-xl border border-[#2A2A2A] bg-[#1C1C1C] px-4 py-2 text-sm text-[#EDEBE4]"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void confirmCrop()}
            className="rounded-xl border border-[#D8D6D1] bg-[#E6E1D8] px-4 py-2 text-sm font-medium text-[#1F1E1C]"
          >
            Apply Crop
          </button>
        </div>
      </div>
    </div>
  );
}
