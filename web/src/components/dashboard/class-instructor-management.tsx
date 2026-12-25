"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import {
  addClassInstructorAction,
  cancelClassInstructorInviteAction,
  removeClassInstructorAction,
  transferClassOwnershipAction,
  type ClassInstructorActionState,
} from "@/lib/actions/class-instructors";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import ConfirmSubmitButton from "@/components/ui/confirm-submit-button";
import { Crown, MailPlus, MoreVertical, UserMinus } from "@/components/ui/icons";

export type ClassInstructor = {
  instructor_id: string;
  full_name: string | null;
  email: string;
  is_owner: boolean;
};

export type PendingClassInstructorInvite = {
  instructor_id: string;
  full_name: string | null;
  email: string;
  created_at: string;
};

const EMPTY_STATE: ClassInstructorActionState = {
  error: null,
  success: null,
};

type ClassInstructorManagementProps = {
  classId: string;
  currentUserId: string;
  instructors: ClassInstructor[];
  pendingInvites?: PendingClassInstructorInvite[];
};

export default function ClassInstructorManagement({
  classId,
  currentUserId,
  instructors,
  pendingInvites = [],
}: ClassInstructorManagementProps) {
  const owner = instructors.find((instructor) => instructor.is_owner);
  const isOwner = owner?.instructor_id === currentUserId;
  const [addState, addAction, addPending] = useActionState(
    addClassInstructorAction,
    EMPTY_STATE
  );

  return (
    <Card className="h-full overflow-visible">
      <CardHeader>
        <CardTitle>Class instructors</CardTitle>
        <p className="text-sm text-muted-foreground">
          {isOwner
            ? "Admins can manage this class and its quizzes. Only you can manage this instructor list or transfer ownership."
            : "These instructors can manage this class and its quizzes. Only the owner can change this list or transfer ownership."}
          {" "}
          Invited instructors become admins only after they accept the invitation.
        </p>
      </CardHeader>
      <CardContent className="space-y-5">
        {isOwner ? (
          <form action={addAction} className="flex flex-col gap-3 sm:flex-row">
            <input type="hidden" name="classId" value={classId} />
            <div className="min-w-0 flex-1">
              <label
                htmlFor={`instructor-email-${classId}`}
                className="mb-1.5 block text-sm font-medium"
              >
                Add an instructor by account email
              </label>
              <input
                id={`instructor-email-${classId}`}
                name="email"
                type="email"
                autoComplete="email"
                required
                placeholder="instructor@example.com"
                className="h-11 w-full rounded-md border border-input bg-background px-3 text-sm shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>
            <Button type="submit" disabled={addPending} className="mt-auto h-11">
              {addPending ? "Sending invite..." : "Invite instructor"}
            </Button>
          </form>
        ) : null}
        {addState.error || addState.success ? (
          <p
            role={addState.error ? "alert" : "status"}
            className={
              addState.error
                ? "text-sm text-destructive"
                : "text-sm text-muted-foreground"
            }
          >
            {addState.error ?? addState.success}
          </p>
        ) : null}

        <ul className="divide-y rounded-lg border">
          {instructors.map((instructor) => (
            <InstructorRow
              key={instructor.instructor_id}
              classId={classId}
              instructor={instructor}
              isOwner={isOwner}
              isCurrentUser={instructor.instructor_id === currentUserId}
            />
          ))}
        </ul>

        {pendingInvites.length ? (
          <div className="space-y-2">
            <p className="text-sm font-medium">Pending invitations</p>
            <ul className="divide-y rounded-lg border border-dashed">
              {pendingInvites.map((invite) => (
                <PendingInviteRow
                  key={invite.instructor_id}
                  classId={classId}
                  invite={invite}
                  canManage={isOwner}
                />
              ))}
            </ul>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

function PendingInviteRow({
  classId,
  invite,
  canManage,
}: {
  classId: string;
  invite: PendingClassInstructorInvite;
  canManage: boolean;
}) {
  const [state, action, pending] = useActionState(
    cancelClassInstructorInviteAction,
    EMPTY_STATE
  );
  const label = invite.full_name?.trim() || invite.email;

  return (
    <li className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <p className="font-medium">{label}</p>
        <p className="break-all text-sm text-muted-foreground">{invite.email}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1 rounded-full border border-primary/30 bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary">
          <MailPlus className="size-3" aria-hidden="true" />
          Invite pending
        </span>
        {canManage ? (
          <form action={action}>
            <input type="hidden" name="classId" value={classId} />
            <input
              type="hidden"
              name="instructorId"
              value={invite.instructor_id}
            />
            <Button
              type="submit"
              variant="outline"
              className="h-8 px-2.5 text-xs"
              disabled={pending}
            >
              {pending ? "Cancelling..." : "Cancel invite"}
            </Button>
          </form>
        ) : null}
      </div>
      {state.error ? (
        <p role="alert" className="w-full text-sm text-destructive">
          {state.error}
        </p>
      ) : null}
    </li>
  );
}

function InstructorRow({
  classId,
  instructor,
  isOwner,
  isCurrentUser,
}: {
  classId: string;
  instructor: ClassInstructor;
  isOwner: boolean;
  isCurrentUser: boolean;
}) {
  const [removeState, removeAction, removePending] = useActionState(
    removeClassInstructorAction,
    EMPTY_STATE
  );
  const [transferState, transferAction, transferPending] = useActionState(
    transferClassOwnershipAction,
    EMPTY_STATE
  );
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const label = instructor.full_name?.trim() || instructor.email;
  const canManage = isOwner && !instructor.is_owner;

  useEffect(() => {
    if (!menuOpen) return;
    function handlePointerDown(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setMenuOpen(false);
    }
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [menuOpen]);

  return (
    <li className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <p className="font-medium">
          {label}
          {isCurrentUser ? (
            <span className="ml-2 text-sm font-normal text-muted-foreground">
              (you)
            </span>
          ) : null}
        </p>
        <p className="break-all text-sm text-muted-foreground">
          {instructor.email}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-medium">
          {instructor.is_owner ? "Owner" : "Admin"}
        </span>
        {canManage ? (
          <div ref={menuRef} className="relative">
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="size-8"
              aria-label={`More actions for ${label}`}
              title="More actions"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              disabled={transferPending || removePending}
              onClick={() => setMenuOpen((open) => !open)}
            >
              <MoreVertical className="size-4" aria-hidden="true" />
            </Button>
            {menuOpen ? (
              <div
                role="menu"
                aria-label={`Actions for ${label}`}
                className="absolute end-0 top-full z-30 mt-1.5 w-48 rounded-xl border border-border bg-background p-1.5 shadow-lg"
              >
                <form action={transferAction} onClick={() => setMenuOpen(false)}>
                  <input type="hidden" name="classId" value={classId} />
                  <input
                    type="hidden"
                    name="instructorId"
                    value={instructor.instructor_id}
                  />
                  <ConfirmSubmitButton
                    label="Make owner"
                    title={`Make ${label} the owner?`}
                    description="They become the owner of this class. You stay on as an admin."
                    confirmLabel="Make owner"
                    pendingLabel="Transferring..."
                    menuItem
                    disabled={transferPending || removePending}
                    pending={transferPending}
                    icon={<Crown className="size-4" aria-hidden="true" />}
                  />
                </form>
                <form action={removeAction} onClick={() => setMenuOpen(false)}>
                  <input type="hidden" name="classId" value={classId} />
                  <input
                    type="hidden"
                    name="instructorId"
                    value={instructor.instructor_id}
                  />
                  <ConfirmSubmitButton
                    label="Remove"
                    title={`Remove ${label}?`}
                    description="They lose admin access to this class. Their account stays the same."
                    confirmLabel="Remove admin"
                    pendingLabel="Removing..."
                    menuItem
                    destructive
                    disabled={removePending || transferPending}
                    pending={removePending}
                    icon={<UserMinus className="size-4" aria-hidden="true" />}
                  />
                </form>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
      {removeState.error || transferState.error ? (
        <p role="alert" className="w-full text-sm text-destructive">
          {removeState.error ?? transferState.error}
        </p>
      ) : null}
      {removeState.success || transferState.success ? (
        <p role="status" className="w-full text-sm text-muted-foreground">
          {removeState.success ?? transferState.success}
        </p>
      ) : null}
    </li>
  );
}
