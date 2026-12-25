"use client";

import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
} from "react";
import { ImagePlus, X } from "@/components/ui/icons";

type ImageFilePickerProps = {
  id: string;
  name?: string;
  accept?: string;
  buttonLabel?: string;
  compressImage?: boolean;
  onChange?: (event: ChangeEvent<HTMLInputElement>) => void;
};

async function compressImageFile(file: File) {
  const bitmap = await createImageBitmap(file);
  const maxDimension = 2400;
  const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));

  try {
    const context = canvas.getContext("2d");
    if (!context) {
      throw new Error("Could not prepare this image for compression.");
    }
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const compressed = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (blob) =>
          blob
            ? resolve(blob)
            : reject(new Error("Could not compress this image.")),
        "image/webp",
        0.9
      );
    });

    if (compressed.size >= file.size) {
      return file;
    }
    const baseName = file.name.replace(/\.[^.]+$/, "") || "question-image";
    return new File([compressed], `${baseName}.webp`, {
      type: "image/webp",
      lastModified: file.lastModified,
    });
  } finally {
    bitmap.close();
  }
}

export default function ImageFilePicker({
  id,
  name,
  accept = "image/png,image/jpeg,image/webp",
  buttonLabel = "Choose image",
  compressImage = false,
  onChange,
}: ImageFilePickerProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const compressingRef = useRef(false);
  const previewRef = useRef<string | null>(null);
  const [compressing, setCompressing] = useState(false);
  const [fileName, setFileName] = useState("");
  const [compressionMessage, setCompressionMessage] = useState("");
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const setPreview = (file: File | null) => {
    if (previewRef.current) {
      URL.revokeObjectURL(previewRef.current);
      previewRef.current = null;
    }
    if (!file) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(file);
    previewRef.current = url;
    setPreviewUrl(url);
  };

  useEffect(() => {
    const form = inputRef.current?.closest("form");
    if (!form) return;

    function resetFileName() {
      setFileName("");
      setCompressionMessage("");
      setPreview(null);
    }

    function preventSubmitDuringCompression(event: Event) {
      if (compressingRef.current) {
        event.preventDefault();
        setCompressionMessage("Wait for image compression to finish before submitting.");
      }
    }

    form.addEventListener("reset", resetFileName);
    form.addEventListener("submit", preventSubmitDuringCompression, true);
    return () => {
      form.removeEventListener("reset", resetFileName);
      form.removeEventListener("submit", preventSubmitDuringCompression, true);
      if (previewRef.current) {
        URL.revokeObjectURL(previewRef.current);
        previewRef.current = null;
      }
    };
  }, []);

  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    setCompressionMessage("");

    if (!file || !compressImage) {
      onChange?.(event);
      setFileName(file?.name ?? "");
      setPreview(file ?? null);
      return;
    }

    compressingRef.current = true;
    setCompressing(true);
    setFileName(file.name);
    setPreview(file);
    setCompressionMessage("Compressing image...");
    void compressImageFile(file)
      .then((compressedFile) => {
        if (inputRef.current !== input || !input.isConnected) return;
        const transfer = new DataTransfer();
        transfer.items.add(compressedFile);
        input.files = transfer.files;
        setFileName(compressedFile.name);
        setCompressionMessage(
          compressedFile === file
            ? "This image is already optimized; the original will be uploaded."
            : "Image compressed and ready to upload."
        );
      })
      .catch(() => {
        setCompressionMessage(
          "Could not compress the image; the original will be uploaded."
        );
      })
      .finally(() => {
        compressingRef.current = false;
        setCompressing(false);
      });
  }

  function clearSelection() {
    if (inputRef.current) {
      inputRef.current.value = "";
    }
    setFileName("");
    setCompressionMessage("");
    setPreview(null);
  }

  return (
    <div>
      <input
        ref={inputRef}
        id={id}
        name={name}
        type="file"
        accept={accept}
        onChange={handleChange}
        disabled={compressing}
        className="peer sr-only"
      />
      <label
        htmlFor={id}
        className="flex min-h-12 cursor-pointer items-center justify-between gap-3 rounded-xl border border-input bg-card p-1.5 transition-colors hover:border-primary/50 hover:bg-primary/5 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring"
      >
        <span className="inline-flex min-h-9 shrink-0 items-center gap-2 rounded-lg bg-primary px-3 text-sm font-semibold text-primary-foreground shadow-sm">
          <ImagePlus className="size-4" aria-hidden="true" />
          {buttonLabel}
        </span>
        <span
          title={fileName || "No image selected"}
          aria-live="polite"
          className="min-w-0 flex-1 truncate px-2 text-sm text-muted-foreground"
        >
          {fileName || "No image selected"}
        </span>
      </label>
      {previewUrl ? (
        <div className="relative mt-2 w-fit">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={previewUrl}
            alt="Selected image preview"
            className="max-h-40 rounded-xl border border-border object-contain"
          />
          <button
            type="button"
            onClick={clearSelection}
            aria-label="Remove the selected image"
            title="Remove the selected image"
            className="absolute -end-2 -top-2 grid size-6 cursor-pointer place-items-center rounded-full border border-border bg-card text-muted-foreground shadow-sm transition-colors hover:bg-destructive hover:text-white"
          >
            <X className="size-3.5" aria-hidden="true" />
          </button>
        </div>
      ) : null}
      {compressionMessage ? (
        <p className="mt-1 text-xs text-muted-foreground" aria-live="polite">
          {compressionMessage}
        </p>
      ) : null}
    </div>
  );
}
