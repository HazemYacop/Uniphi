import * as React from "react"
import { Input as InputPrimitive } from "@base-ui/react/input"
import { cn } from "@/lib/utils"

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <InputPrimitive
      type={type}
      data-slot="input"
      className={cn(
        "h-9 w-full min-w-0 rounded-md border border-input bg-card px-3 py-1 text-base transition-[border-color,box-shadow] duration-150 outline-none file:me-3 file:inline-flex file:h-7 file:cursor-pointer file:items-center file:rounded-sm file:border file:border-foreground/15 file:bg-secondary file:px-2.5 file:text-xs file:font-medium file:text-secondary-foreground placeholder:text-muted-foreground hover:border-[color-mix(in_oklch,var(--foreground)_28%,var(--input))] focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/20 disabled:pointer-events-none disabled:cursor-not-allowed disabled:bg-input/40 disabled:opacity-60 aria-invalid:border-destructive aria-invalid:ring-2 aria-invalid:ring-destructive/15 md:text-sm",
        className
      )}
      {...props}
    />
  )
}

export { Input }
