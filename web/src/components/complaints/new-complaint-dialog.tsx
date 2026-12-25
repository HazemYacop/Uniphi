"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { MessageSquarePlus, X } from "@/components/ui/icons";
import type { ComplaintQuizOption } from "@/lib/complaints";
import { Button } from "@/components/ui/button";
import ComplaintForm from "@/components/complaints/complaint-form";
import type { Locale } from "@/lib/i18n";
import { getComplaintCopy } from "@/lib/complaint-copy";

export default function NewComplaintDialog({
  quizzes,
  locale = "en",
}: {
  quizzes: ComplaintQuizOption[];
  locale?: Locale;
}) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [formKey, setFormKey] = useState(0);
  const copy = getComplaintCopy(locale);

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
        className="h-11 gap-2"
        disabled={!quizzes.length}
        title={quizzes.length ? undefined : copy.onePerQuiz}
        aria-haspopup="dialog"
        onClick={() => {
          setFormKey((key) => key + 1);
          setOpen(true);
        }}
      >
        <MessageSquarePlus className="size-4" aria-hidden="true" />
        {copy.newComplaint}
      </Button>

      <dialog
        ref={dialogRef}
        aria-labelledby="new-complaint-title"
        className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-xl overflow-y-auto rounded-3xl border border-border bg-background p-0 text-foreground shadow-2xl backdrop:bg-black/45"
        onClose={() => setOpen(false)}
        onClick={(event) => {
          if (event.target === event.currentTarget) setOpen(false);
        }}
      >
        <div className="relative p-5 sm:p-6">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="absolute end-4 top-4"
            aria-label={copy.closeNew}
            onClick={() => setOpen(false)}
          >
            <X className="size-5" aria-hidden="true" />
          </Button>
          <div className="space-y-1.5 pe-8">
            <h2 id="new-complaint-title" className="text-xl font-semibold tracking-tight">
              {copy.newComplaint}
            </h2>
            <p className="text-sm leading-6 text-muted-foreground">
              {copy.newDescription}
            </p>
          </div>
          <div className="mt-5">
            <ComplaintForm
              key={formKey}
              quizzes={quizzes}
              locale={locale}
              onSuccess={(complaintId) => {
                setOpen(false);
                if (complaintId) {
                  router.push(`/student/complaints/${complaintId}`);
                } else {
                  router.refresh();
                }
              }}
            />
          </div>
        </div>
      </dialog>
    </>
  );
}
