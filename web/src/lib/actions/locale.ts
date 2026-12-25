import { runAction } from "./client";
import { LOCALE_COOKIE } from "@/lib/i18n";

export async function setLocaleAction(locale: string): Promise<void> {
  const next = locale === "ar" ? "ar" : "en";
  document.cookie = `${LOCALE_COOKIE}=${next};path=/;max-age=${60 * 60 * 24 * 365};samesite=lax`;
  document.documentElement.lang = next;
  document.documentElement.dir = next === "ar" ? "rtl" : "ltr";
  try {
    await runAction("locale", { locale: next });
  } catch {
    // The cookie is already set; a reload still applies the language.
  }
  window.location.reload();
}
