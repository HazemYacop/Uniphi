"use client";

import {
  useEffect,
  useId,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";

type ConfirmSubmitButtonProps = {
  label: string;
  title: string;
  description: string;
  confirmLabel: string;
  pendingLabel: string;
  pending?: boolean;
  disabled?: boolean;
  icon: ReactNode;
  showLabel?: boolean;
  menuItem?: boolean;
  destructive?: boolean;
};

export default function ConfirmSubmitButton({
  label,
  title,
  description,
  confirmLabel,
  pendingLabel,
  pending = false,
  disabled = false,
  icon,
  showLabel = false,
  menuItem = false,
  destructive = false,
}: ConfirmSubmitButtonProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dialogId = useId();
  const [mounted, setMounted] = useState(false);

  function submitParentForm() {
    const form = triggerRef.current?.closest("form");
    dialogRef.current?.close();
    form?.requestSubmit();
  }

  useEffect(() => {
    setMounted(true);
  }, []);

  function closeOnBackdrop(event: MouseEvent<HTMLDialogElement>) {
    if (event.target === event.currentTarget) {
      dialogRef.current?.close();
    }
  }

  const dialog = (
    <dialog
      ref={dialogRef}
      aria-labelledby={`${dialogId}-title`}
      aria-describedby={`${dialogId}-description`}
      className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-2xl border border-border bg-background p-0 text-foreground shadow-2xl backdrop:bg-black/50"
      onClick={closeOnBackdrop}
    >
      <div className="p-5 sm:p-6">
        <h2 id={`${dialogId}-title`} className="break-words text-lg font-semibold">
          {title}
        </h2>
        <p
          id={`${dialogId}-description`}
          className="mt-2 break-words text-sm leading-6 text-muted-foreground"
        >
          {description}
        </p>
        <div className="mt-6 flex flex-wrap justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => dialogRef.current?.close()}
          >
            Cancel
          </Button>
          <Button
            type="button"
            className="bg-red-600 text-white hover:bg-red-700 focus-visible:ring-red-600"
            disabled={pending}
            onClick={submitParentForm}
          >
            {pending ? pendingLabel : confirmLabel}
          </Button>
        </div>
      </div>
    </dialog>
  );

  return (
    <>
      <Button
        ref={triggerRef}
        type="button"
        variant={menuItem ? "ghost" : showLabel ? "outline" : "ghost"}
        size={menuItem ? "default" : showLabel ? "default" : "icon"}
        className={
          menuItem
            ? `h-10 w-full justify-start gap-2 rounded-lg border-transparent bg-transparent px-3 text-sm font-medium shadow-none hover:bg-muted ${destructive ? "text-destructive hover:bg-destructive/10 hover:text-destructive" : "text-foreground"}`
            : `${showLabel ? "h-11 gap-2 border-destructive/30 px-3 text-destructive hover:border-destructive/50 hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-950/50 dark:hover:text-red-300" : "size-10 text-muted-foreground hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-950/50 dark:hover:text-red-300"}`
        }
        aria-label={label}
        title={label}
        disabled={disabled || pending}
        onClick={() => dialogRef.current?.showModal()}
      >
        {icon}
        {menuItem || showLabel ? (
          <span>{pending ? pendingLabel : label}</span>
        ) : null}
      </Button>
      {mounted ? createPortal(dialog, document.body) : null}
    </>
  );
}
