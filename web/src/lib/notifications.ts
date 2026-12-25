export type DashboardNotification = {
  id: string;
  type: string;
  title: string;
  body: string;
  href: string;
  created_at: string;
  read_at: string | null;
};

export type NotificationPreferences = {
  quiz_published: boolean;
  quiz_reminder: boolean;
  quiz_submitted: boolean;
  grade_released: boolean;
  class_joined: boolean;
  browser_push: boolean;
  new_complaint: boolean;
};

export const defaultNotificationPreferences: NotificationPreferences = {
  quiz_published: true,
  quiz_reminder: true,
  quiz_submitted: false,
  grade_released: true,
  class_joined: false,
  browser_push: false,
  new_complaint: false,
};

export const notificationsPageSize = 20;
