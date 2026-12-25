"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Loader2, ZoomIn, X } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";

const STAGE = 280;
const OUTPUT = 512;

/**
 * Square avatar cropper. The student drags and zooms, then confirms.
 * The result is downscaled to 512x512 WebP before upload to save bandwidth.
 */
export default function AvatarCropDialog({
  file,
  onCancel,
  onConfirm,
}: {
  file: File;
  onCancel: () => void;
  onConfirm: (cropped: File) => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const dragState = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);
  const [url, setUrl] = useState<string>("");
  const [natural, setNatural] = useState({ width: 1, height: 1 });
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const objectUrl = URL.createObjectURL(file);
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [file]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  const cover = useMemo(() => {
    const scale = Math.max(STAGE / natural.width, STAGE / natural.height);
    return { width: natural.width * scale, height: natural.height * scale };
  }, [natural]);

  function clampOffset(next: { x: number; y: number }, nextZoom = zoom) {
    const maxX = Math.max(0, (cover.width * nextZoom - STAGE) / 2);
    const maxY = Math.max(0, (cover.height * nextZoom - STAGE) / 2);
    return {
      x: Math.min(maxX, Math.max(-maxX, next.x)),
      y: Math.min(maxY, Math.max(-maxY, next.y)),
    };
  }

  async function confirm() {
    const image = imageRef.current;
    if (!image) return;
    setSaving(true);
    try {
      const canvas = document.createElement("canvas");
      canvas.width = OUTPUT;
      canvas.height = OUTPUT;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Canvas unavailable");
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, OUTPUT, OUTPUT);
      const ratio = OUTPUT / STAGE;
      const drawWidth = cover.width * zoom * ratio;
      const drawHeight = cover.height * zoom * ratio;
      const drawX = (OUTPUT - drawWidth) / 2 + offset.x * ratio;
      const drawY = (OUTPUT - drawHeight) / 2 + offset.y * ratio;
      context.drawImage(image, drawX, drawY, drawWidth, drawHeight);
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/webp", 0.86)
      );
      if (!blob) throw new Error("Could not crop image");
      const baseName = file.name.replace(/\.[^.]+$/, "") || "avatar";
      const cropped = new File([blob], `${baseName}.webp`, {
        type: "image/webp",
        lastModified: Date.now(),
      });
      onConfirm(cropped);
    } catch {
      onCancel();
    } finally {
      setSaving(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-label="Crop profile picture"
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border border-border bg-background p-0 text-foreground shadow-2xl backdrop:bg-black/60"
      onCancel={(event) => {
        event.preventDefault();
        onCancel();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onCancel();
      }}
    >
      <div className="p-5 sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">Crop your picture</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Drag to move and use the slider to zoom. The picture is saved at 512 × 512.
            </p>
          </div>
          <Button type="button" variant="ghost" size="icon" aria-label="Close cropper" onClick={onCancel}>
            <X className="size-4" aria-hidden="true" />
          </Button>
        </div>

        <div
          className="relative mx-auto mt-5 touch-none overflow-hidden rounded-full border-2 border-primary/40 bg-muted shadow-inner"
          style={{ width: STAGE, height: STAGE }}
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId);
            dragState.current = { x: event.clientX, y: event.clientY, ox: offset.x, oy: offset.y };
          }}
          onPointerMove={(event) => {
            const drag = dragState.current;
            if (!drag) return;
            setOffset(
              clampOffset({
                x: drag.ox + (event.clientX - drag.x),
                y: drag.oy + (event.clientY - drag.y),
              })
            );
          }}
          onPointerUp={() => {
            dragState.current = null;
          }}
          onPointerCancel={() => {
            dragState.current = null;
          }}
        >
          {url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              ref={imageRef}
              src={url}
              alt=""
              draggable={false}
              onLoad={(event) => {
                const image = event.currentTarget;
                setNatural({
                  width: image.naturalWidth || 1,
                  height: image.naturalHeight || 1,
                });
              }}
              className="pointer-events-none absolute left-1/2 top-1/2 max-w-none select-none"
              style={{
                width: cover.width,
                height: cover.height,
                transform: `translate(calc(-50% + ${offset.x}px), calc(-50% + ${offset.y}px)) scale(${zoom})`,
              }}
            />
          ) : null}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-full ring-1 ring-inset ring-white/40"
          />
        </div>

        <label className="mt-5 flex items-center gap-3 text-sm">
          <ZoomIn className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span className="sr-only">Zoom</span>
          <input
            type="range"
            min={1}
            max={3}
            step={0.01}
            value={zoom}
            onChange={(event) => {
              const nextZoom = Number(event.target.value);
              setZoom(nextZoom);
              setOffset((current) => clampOffset(current, nextZoom));
            }}
            className="h-2 w-full cursor-pointer accent-primary"
          />
        </label>

        <div className="mt-5 flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onCancel} disabled={saving}>
            Cancel
          </Button>
          <Button type="button" onClick={() => void confirm()} disabled={saving || !url}>
            {saving ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
            {saving ? "Preparing..." : "Use this picture"}
          </Button>
        </div>
      </div>
    </dialog>
  );
}
