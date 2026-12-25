"use client";

import { useState } from "react";
import { Check, Copy } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast-provider";

type CopyButtonProps = {
  value: string;
  label: string;
  className?: string;
  variant?: "default" | "outline" | "secondary" | "ghost";
};

export default function CopyButton({
  value,
  label,
  className,
  variant = "outline",
}: CopyButtonProps) {
  const [status, setStatus] = useState<"idle" | "copied" | "error">("idle");
  const { showToast } = useToast();

  async function copyValue() {
    try {
      const copiedValue = value.startsWith("/")
        ? `${window.location.origin}${value}`
        : value;
      await navigator.clipboard.writeText(copiedValue);
      setStatus("copied");
      showToast(`${label} copied to clipboard.`);
    } catch {
      setStatus("error");
      showToast(`Could not copy ${label.toLowerCase()}.`, "error");
    }
  }

  return (
    <div className={className?.includes("w-full") ? "w-full" : "flex items-center gap-2"}>
      <Button
        type="button"
        variant={variant}
        size="sm"
        onClick={copyValue}
        aria-label={status === "copied" ? `${label} copied` : label}
        className={`min-h-10 gap-2 ${className ?? ""}`}
      >
        {status === "copied" ? (
          <Check className="size-4" aria-hidden="true" />
        ) : (
          <Copy className="size-4" aria-hidden="true" />
        )}
        {status === "copied" ? "Copied" : label}
      </Button>
      <span className="sr-only" aria-live="polite">
        {status === "copied"
          ? `${label} copied to clipboard.`
          : status === "error"
            ? `Could not copy ${label.toLowerCase()}. Select and copy it manually.`
            : ""}
      </span>
    </div>
  );
}
