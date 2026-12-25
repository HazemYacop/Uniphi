"use client";

import Image from "next/image";

type FanInstructor = {
  id: string;
  name?: string | null;
  email?: string | null;
  avatarUrl?: string | null;
};

/**
 * Instructor avatars that fan out when the class page visitor hovers or
 * focuses the group. Works with keyboard focus as well as pointer hover.
 */
export default function InstructorAvatarFan({
  instructors,
  label = "Class instructors",
}: {
  instructors: FanInstructor[];
  label?: string;
}) {
  return (
    <div
      className="avatar-fan"
      role="group"
      aria-label={label}
      tabIndex={0}
    >
      {instructors.slice(0, 5).map((instructor, index) => {
        const name = instructor.name?.trim() || instructor.email || "Instructor";
        return (
          <span
            key={instructor.id}
            className="avatar-fan-item"
            style={{
              ["--fan-index" as string]: String(index),
              zIndex: 10 - index,
            }}
            title={name}
          >
            {instructor.avatarUrl ? (
              <Image
                src={instructor.avatarUrl}
                alt=""
                width={44}
                height={44}
                unoptimized
                className="size-full object-cover"
              />
            ) : (
              name.slice(0, 1).toUpperCase()
            )}
          </span>
        );
      })}
    </div>
  );
}
