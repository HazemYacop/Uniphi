"use client";

import { useActionState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import {
  CheckIcon,
  Spinner,
  KeyIcon,
  RefreshIcon,
  ArrowRightIcon,
} from "@/components/ui/icons";
import type {
  ComplaintMessage,
  ComplaintStatus,
} from "@/lib/complaints";
import {
  markComplaintReadAction,
  sendComplaintMessageAction,
  setComplaintStatusAction,
  type ComplaintActionState,
} from "@/lib/actions/complaints";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast-provider";
import type { Locale } from "@/lib/i18n";
import { getComplaintCopy } from "@/lib/complaint-copy";
import { cn } from "@/lib/utils";

const EMPTY: ComplaintActionState = { error: null, success: null, complaintId: null };

function formatTime(iso: string, locale: Locale) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en", {
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

function dayKey(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toDateString();
}

export default function ComplaintChat({
  complaintId,
  status,
  messages,
  viewerRole,
  allowStatusToggle = false,
  locale = "en",
}: {
  complaintId: string;
  status: ComplaintStatus;
  messages: ComplaintMessage[];
  viewerRole: "student" | "instructor";
  allowStatusToggle?: boolean;
  locale?: Locale;
}) {
  const router = useRouter();
  const { showToast } = useToast();
  const formRef = useRef<HTMLFormElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const markingRef = useRef(false);
  const handledSendRef = useRef<ComplaintActionState | null>(null);
  const handledStatusRef = useRef<ComplaintActionState | null>(null);
  const [sendState, sendAction, sending] = useActionState(
    sendComplaintMessageAction,
    EMPTY
  );
  const [statusState, statusAction, updatingStatus] = useActionState(
    setComplaintStatusAction,
    EMPTY
  );
  const copy = getComplaintCopy(locale);
  const dateLocale = locale === "ar" ? "ar-EG" : "en";

  const hasUnreadFromOther = messages.some(
    (message) => message.sender_role !== viewerRole && !message.read_at
  );

  useEffect(() => {
    if (!hasUnreadFromOther || markingRef.current) return;
    markingRef.current = true;
    void markComplaintReadAction(complaintId).finally(() => {
      markingRef.current = false;
      router.refresh();
    });
  }, [complaintId, hasUnreadFromOther, router]);

  useEffect(() => {
    if (handledSendRef.current === sendState) return;
    handledSendRef.current = sendState;
    if (sendState.error) {
      showToast(sendState.error, "error");
    } else if (sendState.success) {
      formRef.current?.reset();
      router.refresh();
    }
  }, [router, sendState, showToast]);

  useEffect(() => {
    if (handledStatusRef.current === statusState) return;
    handledStatusRef.current = statusState;
    if (statusState.error) showToast(statusState.error, "error");
    else if (statusState.success) {
      showToast(statusState.success, "success");
      router.refresh();
    }
  }, [router, showToast, statusState]);

  useEffect(() => {
    const node = scrollRef.current;
    if (!node) return;
    node.scrollTop = node.scrollHeight;
  }, [messages.length]);

  const closed = status === "closed";

  return (
    <section className="overflow-hidden rounded-3xl border border-border bg-card shadow-sm">
      <div
        ref={scrollRef}
        className="flex max-h-[min(62dvh,38rem)] min-h-[18rem] flex-col gap-3 overflow-y-auto bg-muted/25 p-4 sm:p-5"
      >
        {messages.length ? (
          messages.map((message, index) => {
            const own = message.sender_role === viewerRole;
            const previous = messages[index - 1];
            const showDay =
              !previous || dayKey(previous.created_at) !== dayKey(message.created_at);
            return (
              <div key={message.id} className="space-y-3">
                {showDay ? (
                  <p className="text-center text-[0.7rem] font-medium uppercase tracking-wider text-muted-foreground">
                    {new Intl.DateTimeFormat(dateLocale, {
                      weekday: "short",
                      month: "short",
                      day: "numeric",
                    }).format(new Date(message.created_at))}
                  </p>
                ) : null}
                <div
                  className={cn(
                    "flex items-end gap-2",
                    own ? "flex-row-reverse" : "flex-row"
                  )}
                >
                  <span
                    className={cn(
                      "grid size-8 shrink-0 place-items-center rounded-full text-xs font-semibold",
                      own
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted text-muted-foreground ring-1 ring-border"
                    )}
                    aria-hidden="true"
                  >
                    {message.sender_name.trim().slice(0, 1).toUpperCase() || "?"}
                  </span>
                  <div
                    className={cn(
                      "max-w-[88%] space-y-1 sm:max-w-[75%]",
                      own ? "items-end text-end" : "items-start text-start"
                    )}
                  >
                    <p className="px-1 text-[0.7rem] font-medium text-muted-foreground">
                      {own ? copy.you : message.sender_name} ·{" "}
                      {formatTime(message.created_at, locale)}
                    </p>
                    <p
                      className={cn(
                        "whitespace-pre-wrap break-words rounded-2xl px-3.5 py-2.5 text-sm leading-6 shadow-sm",
                        own
                          ? "rounded-ee-md bg-primary text-primary-foreground"
                          : "rounded-es-md border border-border bg-background text-foreground"
                      )}
                    >
                      {message.body}
                    </p>
                  </div>
                </div>
              </div>
            );
          })
        ) : (
          <p className="m-auto text-sm text-muted-foreground">
            {copy.noMessages}
          </p>
        )}
      </div>

      <div className="border-t border-border p-3 sm:p-4">
        {closed ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <KeyIcon className="size-4" aria-hidden="true" />
              {copy.chatClosed}
            </p>
            {allowStatusToggle ? (
              <form action={statusAction}>
                <input type="hidden" name="complaintId" value={complaintId} />
                <input type="hidden" name="status" value="open" />
                <Button
                  type="submit"
                  variant="outline"
                  className="h-10 gap-2"
                  disabled={updatingStatus}
                >
                  {updatingStatus ? (
                    <Spinner className="size-4" />
                  ) : (
                    <RefreshIcon className="size-4" aria-hidden="true" />
                  )}
                  {copy.reopen}
                </Button>
              </form>
            ) : null}
          </div>
        ) : (
          <>
            {allowStatusToggle ? (
              <form
                action={statusAction}
                className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted/35 px-3 py-2"
              >
                <input type="hidden" name="complaintId" value={complaintId} />
                <input type="hidden" name="status" value="closed" />
                <p className="text-xs text-muted-foreground">
                  {copy.closeHint}
                </p>
                <Button
                  type="submit"
                  variant="outline"
                  className="h-9 gap-2"
                  disabled={updatingStatus}
                >
                  {updatingStatus ? (
                    <Spinner className="size-4" />
                  ) : (
                    <CheckIcon className="size-4" aria-hidden="true" />
                  )}
                  {copy.closeComplaint}
                </Button>
              </form>
            ) : null}
            {sendState.error ? (
              <p role="alert" className="mb-2 text-sm text-destructive">
                {sendState.error}
              </p>
            ) : null}
            <form ref={formRef} action={sendAction} className="space-y-2">
              <input type="hidden" name="complaintId" value={complaintId} />
              <label htmlFor="complaint-chat-message" className="sr-only">
                {copy.messageLabel}
              </label>
              <textarea
                id="complaint-chat-message"
                name="message"
                required
                minLength={2}
                maxLength={2000}
                rows={2}
                placeholder={
                  viewerRole === "instructor"
                    ? copy.replyPlaceholder
                    : copy.messagePlaceholder
                }
                className="w-full resize-y rounded-xl border border-input bg-card px-3 py-2.5 text-sm outline-none transition-shadow focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/25"
              />
              <div className="flex justify-end">
                <Button type="submit" className="h-10 gap-2" disabled={sending}>
                  {sending ? (
                    <Spinner className="size-4" />
                  ) : (
                    <ArrowRightIcon className="size-4" aria-hidden="true" />
                  )}
                  {sending ? copy.sending : copy.send}
                </Button>
              </div>
            </form>
          </>
        )}
      </div>
    </section>
  );
}
