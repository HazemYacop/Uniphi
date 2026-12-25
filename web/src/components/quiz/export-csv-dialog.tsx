"use client";

import { useRef, useState } from "react";
import { ArrowDownToLine, X } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import { apiFetch } from "@/lib/api";

export default function ExportCsvDialog({ quizId }: { quizId: string }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [includeLogs, setIncludeLogs] = useState(false);

  async function download() {
    const url = `/api/quizzes/${quizId}/export${includeLogs ? "?logs=1" : ""}`;
    try {
      const response = await apiFetch(url);
      if (!response.ok) return;
      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = objectUrl;
      anchor.download = `quiz-${quizId}-results.csv`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(objectUrl);
    } finally {
      dialogRef.current?.close();
    }
  }

  return (
    <>
      <Button
        type="button"
        className="h-11 gap-2"
        aria-haspopup="dialog"
        onClick={() => dialogRef.current?.showModal()}
      >
        <ArrowDownToLine className="size-4" aria-hidden="true" />
        Export CSV
      </Button>
      <dialog
        ref={dialogRef}
        aria-labelledby="export-csv-title"
        className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border border-border bg-background p-0 text-foreground shadow-2xl backdrop:bg-black/50"
        onClick={(event) => {
          if (event.target === event.currentTarget) dialogRef.current?.close();
        }}
      >
        <div className="p-5 sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 id="export-csv-title" className="text-lg font-semibold">
                Export results CSV
              </h2>
              <p className="mt-1 text-sm leading-6 text-muted-foreground">
                Choose whether the student activity log should be included with
                the results.
              </p>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Close export dialog"
              onClick={() => dialogRef.current?.close()}
            >
              <X className="size-4" aria-hidden="true" />
            </Button>
          </div>
          <label className="mt-5 flex cursor-pointer items-start gap-3 rounded-xl border border-border bg-muted/30 p-3.5">
            <input
              type="checkbox"
              checked={includeLogs}
              onChange={(event) => setIncludeLogs(event.target.checked)}
              className="mt-1 size-4 shrink-0 cursor-pointer accent-primary"
            />
            <span>
              <span className="block text-sm font-semibold">
                Include event logs
              </span>
              <span className="mt-0.5 block text-xs leading-5 text-muted-foreground">
                Adds activity event counts, warnings, and a readable summary to
                each student row. You can also download the full logs
                separately.
              </span>
            </span>
          </label>
          <div className="mt-5 flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => dialogRef.current?.close()}
            >
              Cancel
            </Button>
            <Button type="button" className="gap-2" onClick={download}>
              <ArrowDownToLine className="size-4" aria-hidden="true" />
              {includeLogs ? "Export CSV with logs" : "Export CSV"}
            </Button>
          </div>
        </div>
      </dialog>
    </>
  );
}
