type NavigateOptions = { replace?: boolean };
type NavigateFn = (to: string, options?: NavigateOptions) => void;

let navigateFn: NavigateFn = (to, options) => {
  if (typeof window === "undefined") return;
  if (options?.replace) window.location.replace(to);
  else window.location.assign(to);
};

export function setNavigate(fn: NavigateFn): void {
  navigateFn = fn;
}

export function navigate(to: string, options?: NavigateOptions): void {
  navigateFn(to, options);
}

/** Tells every data hook on the page to fetch its data again. */
export function refreshData(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event("uniphi:refresh"));
}
