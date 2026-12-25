import { useCallback, useEffect, useRef, useState } from "react";
import { apiGet } from "./api";

export type PageDataState<T> = {
  data: T | null;
  error: string | null;
  loading: boolean;
  reload: () => void;
};

/** Fetches a page-loader endpoint and fetches it again on every data refresh. */
export function usePageData<T>(url: string | null): PageDataState<T> {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(Boolean(url));
  const sequence = useRef(0);

  const load = useCallback(
    async (showLoading: boolean) => {
      if (!url) {
        setData(null);
        setError(null);
        setLoading(false);
        return;
      }
      const id = ++sequence.current;
      if (showLoading) setLoading(true);
      const result = await apiGet<T>(url);
      if (id !== sequence.current) return;
      if (result.error) {
        setError(result.error);
      } else {
        setError(null);
        setData(result.data);
      }
      setLoading(false);
    },
    [url]
  );

  useEffect(() => {
    sequence.current++;
    setData(null);
    setError(null);
    setLoading(Boolean(url));
    void load(true);
    const onRefresh = () => {
      void load(false);
    };
    window.addEventListener("uniphi:refresh", onRefresh);
    return () => {
      window.removeEventListener("uniphi:refresh", onRefresh);
      sequence.current++;
    };
  }, [load, url]);

  const reload = useCallback(() => {
    void load(false);
  }, [load]);

  return { data, error, loading, reload };
}
