"use client";

import { useEffect, useRef } from "react";
import { GraduationCap, X } from "@/components/ui/icons";
import JoinClassForm from "@/pages/student/join-class-form";
import { Button } from "@/components/ui/button";

export default function JoinClassDialog({
  initialCode = "",
  openOnMount = false,
  nextPath,
}: {
  initialCode?: string;
  openOnMount?: boolean;
  nextPath?: string;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (openOnMount && !dialogRef.current?.open) {
      dialogRef.current?.showModal();
    }
  }, [initialCode, openOnMount]);

  return (
    <>
      <Button
        type="button"
        className="h-11 cursor-pointer gap-2"
        aria-haspopup="dialog"
        onClick={() => dialogRef.current?.showModal()}
      >
        <GraduationCap className="size-4" aria-hidden="true" />
        Join a class
      </Button>
      <dialog
        ref={dialogRef}
        aria-label="Join a class"
        className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-3xl border border-border bg-background p-0 text-foreground shadow-2xl backdrop:bg-black/45"
        onClick={(event) => {
          if (event.target === event.currentTarget) {
            dialogRef.current?.close();
          }
        }}
      >
        <div className="relative p-5 sm:p-7">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="absolute end-4 top-4"
            aria-label="Close join class dialog"
            onClick={() => dialogRef.current?.close()}
          >
            <X className="size-5" aria-hidden="true" />
          </Button>
          <JoinClassForm
            key={initialCode}
            initialCode={initialCode}
            embedded
            nextPath={nextPath}
          />
        </div>
      </dialog>
    </>
  );
}
