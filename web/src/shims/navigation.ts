import { useMemo } from "react";
import {
  useLocation,
  useNavigate,
  useParams as useRRParams,
  useSearchParams as useRRSPS,
} from "react-router-dom";
import { navigate, refreshData } from "@/lib/nav";

export function redirect(to: string): never {
  navigate(to, { replace: true });
  throw new Error("NEXT_REDIRECT");
}

export function permanentRedirect(to: string): never {
  return redirect(to);
}

export function notFound(): never {
  navigate("/404", { replace: true });
  throw new Error("NEXT_NOT_FOUND");
}

export function useRouter() {
  const rrNavigate = useNavigate();
  return useMemo(
    () => ({
      push: (to: string) => rrNavigate(to),
      replace: (to: string) => rrNavigate(to, { replace: true }),
      back: () => window.history.back(),
      forward: () => window.history.forward(),
      refresh: refreshData,
      prefetch: () => {},
    }),
    [rrNavigate]
  );
}

export function usePathname() {
  return useLocation().pathname;
}

export function useSearchParams(): URLSearchParams {
  return useRRSPS()[0];
}

export function useParams() {
  return useRRParams();
}

export function useSelectedLayoutSegment() {
  return null;
}

export function useSelectedLayoutSegments() {
  return [];
}
