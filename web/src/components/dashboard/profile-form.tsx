"use client";

import Image from "next/image";
import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import { useRouter } from "next/navigation";
import { CircleUserRound, Loader2 } from "@/components/ui/icons";
import { useToast } from "@/components/ui/toast-provider";
import { Button } from "@/components/ui/button";
import ImageFilePicker from "@/components/ui/image-file-picker";
import AvatarCropDialog from "@/components/ui/avatar-crop-dialog";
import {
  uploadProfileImageAction,
  deleteProfileImageAction,
  updateProfileAction,
} from "@/lib/actions/profile-images";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface ProfileFormProps {
  role: "student" | "instructor";
  initialFullName: string;
  initialStudentId: string;
  userId: string;
  userEmail: string;
  initialAvatarPath: string | null;
  initialAvatarUrl: string | null;
  profileComplete: boolean;
  returnTo?: string;
}

const avatarTypes: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};
const maxAvatarSize = 3 * 1024 * 1024;

function ProfileFormInner({
  role,
  initialFullName,
  initialStudentId,
  userId,
  userEmail,
  initialAvatarPath,
  initialAvatarUrl,
  profileComplete,
  returnTo,
}: ProfileFormProps) {
  const router = useRouter();
  const { showToast } = useToast();
  const [fullName, setFullName] = useState(initialFullName);
  const [studentId, setStudentId] = useState(initialStudentId);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState(initialAvatarUrl);
  const previewObjectUrl = useRef<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cropSource, setCropSource] = useState<File | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(
    () => () => {
      if (previewObjectUrl.current) {
        URL.revokeObjectURL(previewObjectUrl.current);
      }
    },
    []
  );

  function handleAvatarChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0] ?? null;
    if (!file) {
      if (previewObjectUrl.current) {
        URL.revokeObjectURL(previewObjectUrl.current);
        previewObjectUrl.current = null;
      }
      setAvatarFile(null);
      setAvatarPreview(initialAvatarUrl);
      return;
    }
    if (!avatarTypes[file.type]) {
      event.currentTarget.value = "";
      if (previewObjectUrl.current) {
        URL.revokeObjectURL(previewObjectUrl.current);
        previewObjectUrl.current = null;
      }
      setAvatarFile(null);
      setAvatarPreview(initialAvatarUrl);
      setError("Use a JPG, PNG, or WebP profile picture.");
      showToast("Use a JPG, PNG, or WebP profile picture.", "error");
      return;
    }
    if (file.size > maxAvatarSize) {
      event.currentTarget.value = "";
      if (previewObjectUrl.current) {
        URL.revokeObjectURL(previewObjectUrl.current);
        previewObjectUrl.current = null;
      }
      setAvatarFile(null);
      setAvatarPreview(initialAvatarUrl);
      setError("Profile pictures must be 3 MB or smaller.");
      showToast("Profile pictures must be 3 MB or smaller.", "error");
      return;
    }

    setError(null);
    // Open the cropper first; the file is only uploaded after confirmation.
    event.currentTarget.value = "";
    setCropSource(file);
  }

  function applyCroppedAvatar(cropped: File) {
    setCropSource(null);
    if (previewObjectUrl.current) {
      URL.revokeObjectURL(previewObjectUrl.current);
    }
    previewObjectUrl.current = URL.createObjectURL(cropped);
    setAvatarPreview(previewObjectUrl.current);
    setAvatarFile(cropped);
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);

    const trimmedName = fullName.trim();
    const trimmedId = studentId.trim();

    if (!trimmedName) {
      setError("Full name is required.");
      showToast("Full name is required.", "error");
      return;
    }
    if (role === "student" && !trimmedId) {
      setError("Student ID is required.");
      showToast("Student ID is required.", "error");
      return;
    }

    setIsSaving(true);
    try {
      let finalAvatarPath = initialAvatarPath;
      if (avatarFile) {
        const uploadData = new FormData();
        uploadData.append("avatar", avatarFile);
        const uploadResult = await uploadProfileImageAction(
          { error: null, avatarPath: null },
          uploadData
        );
        if (uploadResult.error || !uploadResult.avatarPath) {
          const message = uploadResult.error ?? "Could not upload profile picture.";
          setError(message);
          showToast(message, "error");
          return;
        }
        finalAvatarPath = uploadResult.avatarPath;
      }

      const updateData = new FormData();
      updateData.append("fullName", trimmedName);
      updateData.append("studentId", trimmedId);
      updateData.append("avatarPath", finalAvatarPath ?? "");
      const updateResult = await updateProfileAction(
        { error: null, avatarPath: null },
        updateData
      );

      if (updateResult.error) {
        if (finalAvatarPath && finalAvatarPath !== initialAvatarPath) {
          const cleanupData = new FormData();
          await deleteProfileImageAction({ error: null, avatarPath: null }, cleanupData);
        }
        setError(updateResult.error);
        showToast(updateResult.error, "error");
        return;
      }

      if (initialAvatarPath && finalAvatarPath && finalAvatarPath !== initialAvatarPath) {
        const cleanupData = new FormData();
        cleanupData.append("avatarPath", initialAvatarPath);
        await deleteProfileImageAction({ error: null, avatarPath: null }, cleanupData);
      }

      showToast("Profile updated.", "success");
      router.push(returnTo ?? (role === "student" ? "/student" : "/instructor"));
      router.refresh();
    } catch (submitError) {
      const message = submitError instanceof Error ? submitError.message : "Could not save your profile.";
      setError(message);
      showToast(message, "error");
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-3xl">
      <div className="mb-6">
        <p className="text-sm font-medium text-primary">
          {profileComplete ? "Account settings" : "Required account setup"}
        </p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">
          {profileComplete
            ? "Edit your profile"
            : `Complete your ${role} profile`}
        </h1>
        <p className="mt-2 text-muted-foreground">
          {role === "student"
            ? "Your name and student ID help instructors recognize you in their class rosters."
            : "Keep the name shown to students and instructors up to date."}
        </p>
      </div>
      {!profileComplete ? (
        <div className="mb-5 rounded-xl border border-border bg-muted/70 p-4">
          <p className="text-sm font-semibold">Why am I seeing this?</p>
          <p className="mt-1 text-sm leading-6 text-muted-foreground">
            Complete this one-time step before using Uniphi. Your profile
            picture is optional.
          </p>
        </div>
      ) : null}
      <Card className="overflow-hidden">
        <CardHeader>
          <CardTitle className="text-2xl">
            {role === "student" ? "Student details" : "Profile details"}
          </CardTitle>
          <CardDescription>
            {profileComplete
              ? "Update the profile details associated with your account."
              : role === "student"
              ? "Enter the name and student ID you use at your university."
              : "Enter the name you want to show to your students."}
          </CardDescription>
        </CardHeader>
        <form onSubmit={handleSubmit}>
          <CardContent className="space-y-5">
            {error ? (
              <div
                role="alert"
                className="animate-update rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
              >
                {error}
              </div>
            ) : null}

            <div className="grid gap-2 sm:grid-cols-[10rem_minmax(0,1fr)] sm:items-center sm:gap-6">
              <Label htmlFor="profile-picture">
                Profile picture{" "}
              </Label>
              <div className="flex flex-wrap items-center gap-4">
                <span className="relative grid size-20 shrink-0 place-items-center overflow-hidden rounded-full border border-primary/20 bg-primary/5 text-primary">
                  {avatarPreview ? (
                    <Image
                      src={avatarPreview}
                      alt=""
                      width={80}
                      height={80}
                      unoptimized
                      className="size-full object-cover"
                    />
                  ) : (
                    <CircleUserRound className="size-10" aria-hidden="true" />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <ImageFilePicker
                    id="profile-picture"
                    onChange={handleAvatarChange}
                  />
                  <p className="mt-1 text-xs leading-5 text-muted-foreground">
                    JPG, PNG, or WebP, up to 3 MB.
                  </p>
                </div>
              </div>
            </div>

            <div className="grid gap-2 sm:grid-cols-[10rem_minmax(0,1fr)] sm:items-center sm:gap-6">
              <Label htmlFor="fullName">Full name</Label>
              <Input
                id="fullName"
                type="text"
                autoComplete="name"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Ahmed Mohamed"
                className="h-11"
              />
            </div>

            {role === "student" ? (
              <div className="grid gap-2 sm:grid-cols-[10rem_minmax(0,1fr)] sm:items-center sm:gap-6">
                <Label htmlFor="studentId">Student ID</Label>
                <Input
                  id="studentId"
                  type="text"
                  autoComplete="off"
                  required
                  value={studentId}
                  onChange={(e) => setStudentId(e.target.value)}
                  placeholder="20231234"
                  className="h-11"
                />
              </div>
            ) : null}
            <Button
                type="submit"
                className="h-11 w-full"
                disabled={isSaving}
                aria-busy={isSaving}
            >
              {isSaving ? (
                <Loader2 className="me-2 size-4 animate-spin" />
              ) : null}
              {isSaving ? "Saving..." : profileComplete ? "Save changes" : "Continue"}
            </Button>
          </CardContent>
        </form>
      </Card>
      {cropSource ? (
        <AvatarCropDialog
          file={cropSource}
          onCancel={() => setCropSource(null)}
          onConfirm={applyCroppedAvatar}
        />
      ) : null}
    </div>
  );
}

export default function ProfileForm(props: ProfileFormProps) {
  return <ProfileFormInner {...props} />;
}
