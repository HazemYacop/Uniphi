import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-[70dvh] max-w-lg flex-col items-center justify-center px-5 py-12 text-center">
      <p className="text-sm font-semibold text-primary">404</p>
      <h1 className="display-title mt-2 text-4xl">Page not found</h1>
      <p className="mt-3 text-sm leading-6 text-muted-foreground">
        The page you asked for does not exist, or you no longer have access to it.
      </p>
      <Link href="/" className={buttonVariants({ className: "mt-6 h-11 px-5" })}>
        Go home
      </Link>
    </main>
  );
}
