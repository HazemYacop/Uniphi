import type { ReactNode } from "react";
import { Outlet } from "react-router-dom";
import Link from "next/link";
import PhiMark from "@/components/ui/phi-mark";
import AuthPanel from "@/components/auth/auth-panel";

export default function AuthLayout({ children }: { children?: ReactNode }) {
  return (
    <div className="min-h-dvh bg-background lg:grid lg:h-dvh lg:grid-cols-[minmax(0,1.02fr)_minmax(0,0.98fr)] lg:overflow-hidden">
      <main className="flex min-h-dvh flex-col justify-center overflow-y-auto px-5 py-8 sm:px-8 lg:h-dvh lg:px-14 xl:px-20">
        <div className="mx-auto w-full max-w-[26rem]">
          <div className="mb-9">
            <Link href="/" className="inline-flex items-center gap-2.5">
              <span className="grid size-9 place-items-center rounded-xl bg-primary text-primary-foreground">
                <PhiMark className="size-5" />
              </span>
              <span className="text-2xl font-semibold tracking-tight text-foreground">uniphi</span>
            </Link>
          </div>
          <div className="animate-update">{children ?? <Outlet />}</div>
          <p className="mt-8 text-xs text-muted-foreground">A calm place for university quizzes.</p>
        </div>
      </main>

      <AuthPanel />
    </div>
  );
}
