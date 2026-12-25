"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { AlertIcon, CheckIcon, CloseIcon, InfoIcon } from "@/components/ui/icons";

type ToastVariant = "success" | "error" | "info";

type Toast = {
  id: number;
  key: string;
  message: string;
  variant: ToastVariant;
  exiting?: boolean;
};

type ToastContextValue = {
  showToast: (message: string, variant?: ToastVariant) => void;
};

const ToastContext = createContext<ToastContextValue | null>(null);

const toastIcons = {
  success: CheckIcon,
  error: AlertIcon,
  info: InfoIcon,
};

const TOAST_LIFETIME = 4200;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextToastId = useRef(0);
  const activeToastKeys = useRef(new Set<string>());
  const timers = useRef(new Map<number, number[]>());

  const removeToast = useCallback((id: number) => {
    timers.current.get(id)?.forEach((timer) => window.clearTimeout(timer));
    timers.current.delete(id);
    setToasts((current) => {
      const dismissed = current.find((toast) => toast.id === id);
      if (dismissed) {
        activeToastKeys.current.delete(dismissed.key);
      }
      return current.filter((toast) => toast.id !== id);
    });
  }, []);

  const dismissToast = useCallback(
    (id: number) => {
      setToasts((current) =>
        current.map((toast) =>
          toast.id === id ? { ...toast, exiting: true } : toast
        )
      );
      const currentTimers = timers.current.get(id) ?? [];
      currentTimers.forEach((timer) => window.clearTimeout(timer));
      const timer = window.setTimeout(() => removeToast(id), 160);
      timers.current.set(id, [timer]);
    },
    [removeToast]
  );

  useEffect(
    () => () => {
      timers.current.forEach((toastTimers) =>
        toastTimers.forEach((timer) => window.clearTimeout(timer))
      );
    },
    []
  );

  const showToast = useCallback(
    (message: string, variant: ToastVariant = "success") => {
      const key = `${variant}:${message}`;
      if (activeToastKeys.current.has(key)) {
        return;
      }
      activeToastKeys.current.add(key);
      const id = ++nextToastId.current;
      setToasts((current) => [
        ...current.slice(-2),
        { id, key, message, variant },
      ]);
      const timer = window.setTimeout(() => dismissToast(id), TOAST_LIFETIME);
      timers.current.set(id, [timer]);
    },
    [dismissToast]
  );

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      <div
        aria-label="Notifications"
        className="toastRegion pointer-events-none fixed bottom-4 right-4 z-[100] flex w-[min(23rem,calc(100vw-2rem))] flex-col gap-2"
      >
        {toasts.map((toast, index) => {
          const Icon = toastIcons[toast.variant];
          return (
            <div
              key={toast.id}
              role={toast.variant === "error" ? "alert" : "status"}
              aria-live={toast.variant === "error" ? "assertive" : "polite"}
              className={`toastItem toast-${toast.variant} ${
                toast.exiting ? "toast-exit" : "toast-enter"
              } pointer-events-auto`}
              style={{ ["--toast-depth" as string]: String(toasts.length - 1 - index) }}
            >
              <span className="toastIcon">
                <Icon className="size-4" />
              </span>
              <p className="min-w-0 flex-1 text-[0.875rem] font-medium leading-5">
                {toast.message}
              </p>
              <button
                type="button"
                className="toastClose"
                aria-label="Dismiss notification"
                onClick={() => dismissToast(toast.id)}
              >
                <CloseIcon className="size-4" />
              </button>
              <span
                className="toastProgress"
                style={{ animationDuration: `${TOAST_LIFETIME}ms` }}
                aria-hidden="true"
              />
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error("useToast must be used within a ToastProvider.");
  }
  return context;
}
