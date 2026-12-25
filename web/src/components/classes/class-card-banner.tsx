import type { ReactNode } from "react";
import ClassBackdrop from "@/components/classes/class-backdrop";

/**
 * Card header with a flat deep class tone and a quiet class name.
 */
export default function ClassCardBanner({
  name,
  eyebrow,
  background,
  icon,
  children,
}: {
  name: string;
  eyebrow?: string;
  background?: string | null;
  icon?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="relative isolate overflow-hidden px-5 pb-5 pt-5 text-white">
      <ClassBackdrop background={background} />
      <div className="relative z-10 flex items-start gap-3.5">
        {icon ? (
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-white/10 text-white ring-1 ring-white/15">
            {icon}
          </span>
        ) : null}
        <div className="min-w-0 flex-1">
          {eyebrow ? (
            <p className="text-[0.68rem] font-medium tracking-[0.02em] text-white/65">
              {eyebrow}
            </p>
          ) : null}
          <h2 className="mt-0.5 break-words text-lg font-semibold leading-snug tracking-[-0.02em] [text-wrap:balance]">
            {name}
          </h2>
        </div>
      </div>
      {children ? <div className="relative z-10 mt-4">{children}</div> : null}
    </div>
  );
}
