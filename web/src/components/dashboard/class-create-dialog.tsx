"use client";

import { useEffect, useRef, useState } from "react";
import { Plus, X } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import ClassCreateForm from "./class-create-form";

export default function ClassCreateDialog() {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <>
      <Button
        type="button"
        className="h-11 cursor-pointer gap-2"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <Plus className="size-4" aria-hidden="true" />
        Create class
      </Button>
      <dialog
        ref={dialogRef}
        aria-label="Create a class"
        className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-3xl border border-border bg-background p-0 text-foreground shadow-2xl backdrop:bg-black/45"
        onClose={() => setOpen(false)}
        onClick={(event) => {
          if (event.target === event.currentTarget) setOpen(false);
        }}
      >
        <div className="relative p-5 sm:p-7">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="absolute end-4 top-4"
            aria-label="Close create class dialog"
            onClick={() => setOpen(false)}
          >
            <X className="size-5" aria-hidden="true" />
          </Button>
          <ClassCreateForm embedded />
        </div>
      </dialog>
    </>
  );
}
