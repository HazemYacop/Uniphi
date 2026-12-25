"use client";

import { useRef } from "react";
import Image from "next/image";
import { Maximize2, X } from "@/components/ui/icons";

export default function ExpandableImage({
  src,
  alt,
  className,
  expandLabel = "Click to enlarge image",
  closeLabel = "Close image",
  compact = false,
}: {
  src: string;
  alt: string;
  className?: string;
  expandLabel?: string;
  closeLabel?: string;
  compact?: boolean;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  return (
    <>
      <span
        className={`group/image relative block overflow-hidden rounded-xl border border-border bg-muted/40 ${
          compact ? "max-w-full" : "w-full"
        }`}
      >
        <Image
          src={src}
          alt={alt}
          width={960}
          height={540}
          unoptimized
          className={
            className ??
            "max-h-80 w-full object-contain transition-transform duration-200 group-hover/image:scale-[1.01]"
          }
        />
        <button
          type="button"
          title={expandLabel}
          aria-label={expandLabel}
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            dialogRef.current?.showModal();
          }}
          className="absolute end-2 top-2 grid size-9 cursor-zoom-in place-items-center rounded-lg bg-background/90 text-muted-foreground shadow-sm backdrop-blur transition-colors hover:bg-background hover:text-foreground"
        >
          <Maximize2 className="size-4" aria-hidden="true" />
        </button>
      </span>

      <dialog
        ref={dialogRef}
        aria-label={alt}
        className="m-auto max-h-[94dvh] w-[96vw] max-w-5xl overflow-hidden rounded-2xl border border-border bg-background p-0 shadow-2xl backdrop:bg-black/80"
        onClick={(event) => {
          if (event.target === event.currentTarget) dialogRef.current?.close();
        }}
      >
        <div className="relative flex max-h-[90dvh] items-center justify-center bg-black/90 p-2 sm:p-4">
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            aria-label={closeLabel}
            className="absolute end-3 top-3 z-10 grid size-10 cursor-pointer place-items-center rounded-full bg-white/15 text-white backdrop-blur transition-colors hover:bg-white/25"
          >
            <X className="size-5" aria-hidden="true" />
          </button>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={src}
            alt={alt}
            className="max-h-[86dvh] w-auto max-w-full rounded-lg object-contain"
          />
        </div>
      </dialog>
    </>
  );
}
