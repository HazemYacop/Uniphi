import {
  KeyIcon,
  MailIcon,
  BellIcon,
} from "@/components/ui/icons";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import PasswordSettings from "@/components/settings/password-settings";
import EmailSettings from "@/components/settings/email-settings";
import NotificationPreferencesPanel from "@/components/settings/notification-preferences";
import DeleteAccountCard from "@/components/settings/delete-account-card";
import type { NotificationPreferences } from "@/lib/notifications";

export default function SettingsView({
  role,
  userEmail,
  preferences,
}: {
  role: "student" | "instructor";
  userEmail: string;
  preferences: NotificationPreferences;
}) {
  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <header>
        <h1 className="display-title text-[1.625rem] sm:text-[1.875rem]">
          Settings
        </h1>
        <p className="mt-1.5 text-sm text-muted-foreground">
          Manage your sign-in details and notification preferences.
        </p>
      </header>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2.5">
                <span className="grid size-8 place-items-center rounded-md bg-secondary text-primary">
                  <MailIcon className="size-[18px]" aria-hidden="true" />
                </span>
                Email address
              </CardTitle>
              <CardDescription>
                Change the email you use to sign in with a verification code.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <EmailSettings currentEmail={userEmail} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2.5">
                <span className="grid size-8 place-items-center rounded-md bg-secondary text-primary">
                  <KeyIcon className="size-[18px]" aria-hidden="true" />
                </span>
                Password
              </CardTitle>
              <CardDescription>
                Send yourself a one-time code to set a new password.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <PasswordSettings userEmail={userEmail} />
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2.5">
              <span className="grid size-8 place-items-center rounded-md bg-secondary text-primary">
                <BellIcon className="size-[18px]" aria-hidden="true" />
              </span>
              Notification preferences
            </CardTitle>
            <CardDescription>
              Choose which updates appear in your notifications.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <NotificationPreferencesPanel preferences={preferences} role={role} />
          </CardContent>
        </Card>
      </div>

      <DeleteAccountCard role={role} />
    </div>
  );
}
