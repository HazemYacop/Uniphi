"use client";

import { useEffect } from "react";
import { useToast } from "@/components/ui/toast-provider";

type UpdateNoticeProps = {
  queryParam: string;
  message: string;
  variant?: "success" | "error" | "info";
};

export default function UpdateNotice({
  queryParam,
  message,
  variant = "success",
}: UpdateNoticeProps) {
  const { showToast } = useToast();

  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get(queryParam) === "1") {
      showToast(message, variant);
      url.searchParams.delete(queryParam);
      window.history.replaceState(
        null,
        "",
        `${url.pathname}${url.search}${url.hash}`
      );
    }
  }, [message, queryParam, showToast, variant]);

  return null;
}
