import { runAction } from "./client";

export type NotificationPreferencesState = { error: string | null; success?: string | null };

export async function markNotificationsReadAction(notificationIds: string[]) {
  return runAction("notifications-mark-read", { notificationIds });
}

export async function markAllNotificationsReadAction() {
  return runAction("notifications-mark-all-read", {});
}

export async function updateNotificationPreferencesAction(_prev: unknown, formData: FormData) {
  return runAction("notifications-update-preferences", formData);
}
