"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Search, X } from "@/components/ui/icons";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export default function RosterSearch({
  basePath,
  value,
  placeholder,
  label,
  clearLabel,
}: {
  basePath: string;
  value: string;
  placeholder: string;
  label: string;
  clearLabel: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(Boolean(value));
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <div className="flex items-center justify-end gap-2">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const text = inputRef.current?.value.trim() ?? "";
          router.push(text ? `${basePath}?q=${encodeURIComponent(text)}` : basePath);
        }}
        className={cn(
          "flex items-center overflow-hidden rounded-full border transition-all duration-200",
          open
            ? "w-full max-w-sm border-input bg-background shadow-sm"
            : "w-0 border-transparent",
        )}
        aria-hidden={!open}
      >
        <label htmlFor="roster-search" className="sr-only">
          {label}
        </label>
        <input
          ref={inputRef}
          id="roster-search"
          name="q"
          type="search"
          defaultValue={value}
          maxLength={100}
          tabIndex={open ? 0 : -1}
          placeholder={placeholder}
          className="h-10 min-w-0 flex-1 bg-transparent px-3.5 text-sm outline-none placeholder:text-muted-foreground"
        />
        <button
          type="submit"
          tabIndex={open ? 0 : -1}
          className="grid h-10 w-10 shrink-0 cursor-pointer place-items-center text-muted-foreground transition-colors hover:text-primary"
          aria-label={label}
        >
          <Search className="size-4" aria-hidden="true" />
        </button>
        {value ? (
          <button
            type="button"
            onClick={() => {
              if (inputRef.current) inputRef.current.value = "";
              router.push(basePath);
            }}
            className="me-1 grid h-8 w-8 shrink-0 cursor-pointer place-items-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            aria-label={clearLabel}
          >
            <X className="size-3.5" aria-hidden="true" />
          </button>
        ) : null}
      </form>

      <button
        type="button"
        onClick={() => {
          if (open) {
            router.push(basePath);
            setOpen(false);
            return;
          }
          setOpen(true);
          window.setTimeout(() => inputRef.current?.focus(), 60);
        }}
        aria-expanded={open}
        aria-controls="roster-search"
        aria-label={label}
        title={label}
        className={buttonVariants({
          variant: open ? "secondary" : "outline",
          size: "icon",
          className: "size-10 rounded-full",
        })}
      >
        {open ? (
          <X className="size-4" aria-hidden="true" />
        ) : (
          <Search className="size-4" aria-hidden="true" />
        )}
      </button>
    </div>
  );
}
