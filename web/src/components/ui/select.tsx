"use client";

import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown } from "@/components/ui/icons";
import { cn } from "@/lib/utils";

export type SelectOption = {
  value: string;
  label: string;
  disabled?: boolean;
};

type SelectProps = {
  id?: string;
  name?: string;
  options: SelectOption[];
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  menuClassName?: string;
  ariaLabel?: string;
  compact?: boolean;
};

type MenuPosition = {
  top: number;
  left: number;
  width: number;
  maxHeight: number;
  placement: "top" | "bottom";
};

/**
 * Custom animated dropdown. Renders options as divs/buttons and keeps the
 * selected value in a hidden input so normal form actions still work.
 * The menu is portalled to the nearest dialog (or body) so containers with
 * overflow hidden cannot clip it.
 */
export default function Select({
  id,
  name,
  options,
  value,
  defaultValue = "",
  onChange,
  placeholder = "Select an option",
  disabled = false,
  className,
  menuClassName,
  ariaLabel,
  compact = false,
}: SelectProps) {
  const generatedId = useId();
  const selectId = id ?? `select-${generatedId}`;
  const listboxId = `${selectId}-listbox`;
  const controlled = value !== undefined;
  const [internalValue, setInternalValue] = useState(defaultValue);
  const currentValue = controlled ? value : internalValue;
  const [phase, setPhase] = useState<"closed" | "open" | "closing">("closed");
  const [highlighted, setHighlighted] = useState(-1);
  const [menuPosition, setMenuPosition] = useState<MenuPosition | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const closeTimerRef = useRef<number | null>(null);
  const open = phase === "open";
  const mounted = phase !== "closed";

  const selectedIndex = options.findIndex(
    (option) => option.value === currentValue
  );
  const selected = selectedIndex >= 0 ? options[selectedIndex] : null;

  const clearCloseTimer = useCallback(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  const closeMenu = useCallback(() => {
    if (phase !== "open") return;
    clearCloseTimer();
    setPhase("closing");
    closeTimerRef.current = window.setTimeout(() => {
      setPhase("closed");
      closeTimerRef.current = null;
    }, 140);
  }, [clearCloseTimer, phase]);

  const openMenu = useCallback(() => {
    if (disabled) return;
    clearCloseTimer();
    setHighlighted(selectedIndex >= 0 ? selectedIndex : 0);
    setPhase("open");
  }, [clearCloseTimer, disabled, selectedIndex]);

  const choose = useCallback(
    (option: SelectOption) => {
      if (option.disabled) return;
      if (!controlled) setInternalValue(option.value);
      onChange?.(option.value);
      clearCloseTimer();
      setPhase("closing");
      closeTimerRef.current = window.setTimeout(() => {
        setPhase("closed");
        closeTimerRef.current = null;
      }, 140);
      buttonRef.current?.focus();
    },
    [clearCloseTimer, controlled, onChange]
  );

  const updatePosition = useCallback(() => {
    const button = buttonRef.current;
    if (!button) return;

    const rect = button.getBoundingClientRect();
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    const width = Math.min(
      Math.max(rect.width, 176),
      Math.max(160, viewportWidth - 16)
    );
    const direction = window.getComputedStyle(button).direction;
    let left =
      direction === "rtl" ? rect.right - width : rect.left;
    left = Math.min(
      Math.max(8, left),
      Math.max(8, viewportWidth - width - 8)
    );

    const naturalHeight = Math.min(256, options.length * 41 + 14);
    const spaceBelow = viewportHeight - rect.bottom - 8;
    const spaceAbove = rect.top - 8;
    const placeBelow = spaceBelow >= naturalHeight || spaceBelow >= spaceAbove;
    const available = Math.max(80, placeBelow ? spaceBelow : spaceAbove);
    const maxHeight = Math.min(256, available);
    const height = Math.min(naturalHeight, maxHeight);
    const top = placeBelow
      ? rect.bottom + 8
      : Math.max(8, rect.top - 8 - height);

    setMenuPosition({
      top,
      left,
      width,
      maxHeight,
      placement: placeBelow ? "bottom" : "top",
    });
  }, [options.length]);

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;

    function handlePointerDown(event: PointerEvent) {
      const target = event.target as Node;
      if (
        !rootRef.current?.contains(target) &&
        !menuRef.current?.contains(target)
      ) {
        closeMenu();
      }
    }

    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    document.addEventListener("pointerdown", handlePointerDown);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
      document.removeEventListener("pointerdown", handlePointerDown);
    };
  }, [closeMenu, open, updatePosition]);

  useEffect(() => clearCloseTimer, [clearCloseTimer]);

  useEffect(() => {
    if (phase === "closed") setMenuPosition(null);
  }, [phase]);

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (disabled) return;
    if (event.key === "Escape") {
      if (open) {
        event.preventDefault();
        closeMenu();
        buttonRef.current?.focus();
      }
      return;
    }
    if (!open) {
      if (
        event.key === "ArrowDown" ||
        event.key === "ArrowUp" ||
        event.key === "Enter" ||
        event.key === " "
      ) {
        event.preventDefault();
        openMenu();
      }
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setHighlighted((index) => {
        let next = index;
        for (let step = 0; step < options.length; step += 1) {
          next = (next + 1) % options.length;
          if (!options[next].disabled) return next;
        }
        return index;
      });
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setHighlighted((index) => {
        let next = index;
        for (let step = 0; step < options.length; step += 1) {
          next = (next - 1 + options.length) % options.length;
          if (!options[next].disabled) return next;
        }
        return index;
      });
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      const option = options[highlighted];
      if (option) choose(option);
    } else if (event.key === "Tab") {
      closeMenu();
    }
  }

  const portalTarget =
    typeof document !== "undefined"
      ? ((rootRef.current?.closest("dialog") as HTMLElement | null) ??
        document.body)
      : null;

  return (
    <div
      ref={rootRef}
      className={cn("relative w-full", className)}
      onKeyDown={handleKeyDown}
    >
      {name ? <input type="hidden" name={name} value={currentValue} /> : null}
      <button
        ref={buttonRef}
        id={selectId}
        type="button"
        role="combobox"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        disabled={disabled}
        onClick={() => {
          if (open) closeMenu();
          else openMenu();
        }}
        className={cn(
          "flex w-full cursor-pointer items-center justify-between gap-2 rounded-[0.6rem] border border-input bg-card text-start text-sm text-foreground outline-none transition-[border-color,box-shadow]",
          "hover:border-[color-mix(in_oklch,var(--foreground)_28%,var(--input))] focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/20",
          "disabled:cursor-not-allowed disabled:opacity-50",
          compact ? "h-9 px-3" : "h-10 px-3",
          open && "border-ring ring-3 ring-ring/20"
        )}
      >
        <span
          className={cn(
            "min-w-0 flex-1 truncate",
            !selected && "text-muted-foreground"
          )}
        >
          {selected ? selected.label : placeholder}
        </span>
        <ChevronDown
          className={cn(
            "size-4 shrink-0 text-muted-foreground transition-transform duration-200",
            open && "rotate-180 text-foreground"
          )}
          aria-hidden="true"
        />
      </button>

      {mounted && menuPosition && portalTarget
        ? createPortal(
            <div
              ref={menuRef}
              id={listboxId}
              role="listbox"
              data-select-menu="true"
              aria-labelledby={selectId}
              style={{
                position: "fixed",
                top: menuPosition.top,
                left: menuPosition.left,
                width: menuPosition.width,
              }}
              className={cn(
                "z-[200] origin-top",
                phase === "closing"
                  ? menuPosition.placement === "top"
                    ? "select-menu-exit-top"
                    : "select-menu-exit"
                  : menuPosition.placement === "top"
                    ? "select-menu-enter-top"
                    : "select-menu-enter",
                menuClassName
              )}
            >
              <div
                className="overflow-y-auto rounded-[0.8rem] border border-border bg-popover p-1.5 text-popover-foreground shadow-[var(--shadow-lift)]"
                style={{ maxHeight: menuPosition.maxHeight }}
              >
                {options.map((option, index) => {
                  const isSelected = option.value === currentValue;
                  const isHighlighted = index === highlighted;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      disabled={option.disabled}
                      tabIndex={-1}
                      onMouseEnter={() => setHighlighted(index)}
                      onClick={() => choose(option)}
                      className={cn(
                        "flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-3.5 py-2.5 text-start text-sm transition-colors",
                        "disabled:cursor-not-allowed disabled:opacity-40",
                        isSelected
                          ? "bg-primary/10 font-semibold text-foreground"
                          : "text-muted-foreground",
                        isHighlighted && !isSelected && "bg-muted text-foreground",
                        isHighlighted && isSelected && "bg-primary/15"
                      )}
                    >
                      <span className="min-w-0 flex-1 truncate">{option.label}</span>
                      {isSelected ? (
                        <Check
                          className="size-4 shrink-0 text-primary"
                          aria-hidden="true"
                        />
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </div>,
            portalTarget
          )
        : null}
    </div>
  );
}
