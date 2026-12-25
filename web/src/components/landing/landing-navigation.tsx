"use client";

import { useEffect, useRef, useState } from "react";
import { useClerk } from "@clerk/nextjs";
import PhiMark from "@/components/ui/phi-mark";
import { readTheme, toggleTheme } from "@/lib/theme";
import {
  ArrowRightIcon,
  CloseIcon,
  ContrastIcon,
  LogOutIcon,
  MenuIcon,
  SunIcon,
} from "@/components/ui/icons";

interface LandingNavigationProps {
  dashboardHref: string | null | undefined;
}

const links = [
  { href: "#how", label: "How it works" },
  { href: "#features", label: "Features" },
  { href: "#instructors", label: "For instructors" },
];

export default function LandingNavigation({ dashboardHref }: LandingNavigationProps) {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const dialogRef = useRef<HTMLDialogElement>(null);
  const { signOut } = useClerk();
  const [signingOut, setSigningOut] = useState(false);

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await signOut({ redirectUrl: "/login?signedout=1" });
    } catch {
      setSigningOut(false);
    }
  }

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  useEffect(() => {
    setTheme(readTheme());
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const closeMenu = () => setOpen(false);

  return (
    <header className={`siteHeader ${scrolled ? "isScrolled" : ""}`}>
      <a className="skipLink" href="#main-content">
        Skip to content
      </a>
      <div className="wrap navInner">
        <a aria-label="Uniphi home" className="brand" href="#top">
          <span className="brandMark" aria-hidden="true">
            <PhiMark className="size-5" />
          </span>
          <span>uniphi</span>
        </a>

        <nav aria-label="Primary" className="navLinks">
          {links.map((link) => (
            <a href={link.href} key={link.href}>
              {link.label}
            </a>
          ))}
        </nav>

        <div className="navActions">
          <button
            type="button"
            className="navIconButton"
            aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            onClick={(event) => {
              setTheme(toggleTheme({ x: event.clientX, y: event.clientY }));
            }}
          >
            {theme === "dark" ? (
              <SunIcon className="size-[18px]" />
            ) : (
              <ContrastIcon className="size-[18px]" />
            )}
          </button>
          {dashboardHref === undefined ? (
            <span className="navPlaceholder" aria-hidden="true" />
          ) : dashboardHref ? (
            <>
              <button
                className="navSignIn cursor-pointer disabled:opacity-60"
                type="button"
                disabled={signingOut}
                onClick={() => void handleSignOut()}
              >
                {signingOut ? "Signing out..." : "Sign out"}
              </button>
              <a className="navSignUp" href={dashboardHref}>
                Dashboard
                <ArrowRightIcon className="size-4" />
              </a>
            </>
          ) : (
            <>
              <a className="navSignIn" href="/login">
                Sign in
              </a>
              <a className="navSignUp" href="/signup">
                Get started
                <ArrowRightIcon className="size-4" />
              </a>
            </>
          )}
        </div>

        <button
          aria-controls="landing-mobile-menu"
          aria-expanded={open}
          aria-label={open ? "Close menu" : "Open menu"}
          className="navToggle"
          onClick={() => setOpen((current) => !current)}
          type="button"
        >
          {open ? <CloseIcon className="size-5" /> : <MenuIcon className="size-5" />}
        </button>
      </div>

      <dialog
        aria-labelledby="landing-menu-title"
        className="mobileDialog"
        id="landing-mobile-menu"
        onCancel={closeMenu}
        onClose={closeMenu}
        onClick={(event) => {
          if (event.target === event.currentTarget) closeMenu();
        }}
        ref={dialogRef}
      >
        <div className="dialogHead">
          <span id="landing-menu-title" className="brand">
            <span className="brandMark" aria-hidden="true">
              <PhiMark className="size-5" />
            </span>
            <span>uniphi</span>
          </span>
          <button
            aria-label="Close menu"
            className="dialogClose"
            onClick={closeMenu}
            type="button"
          >
            <CloseIcon className="size-5" />
          </button>
        </div>
        <nav aria-label="Mobile" className="mobileNav">
          {links.map((link) => (
            <a href={link.href} key={link.href} onClick={closeMenu}>
              {link.label}
            </a>
          ))}
        </nav>
        <div className="dialogActions">
          {dashboardHref === undefined ? (
            <span className="navPlaceholder" aria-hidden="true" />
          ) : dashboardHref ? (
            <>
              <a className="dialogSignUp" href={dashboardHref} onClick={closeMenu}>
                Go to dashboard
                <ArrowRightIcon className="size-4" />
              </a>
              <button
                className="dialogSignIn cursor-pointer disabled:opacity-60"
                type="button"
                disabled={signingOut}
                onClick={() => {
                  closeMenu();
                  void handleSignOut();
                }}
              >
                <LogOutIcon className="size-4" />
                {signingOut ? "Signing out..." : "Sign out"}
              </button>
            </>
          ) : (
            <>
              <a className="dialogSignUp" href="/signup" onClick={closeMenu}>
                Get started
                <ArrowRightIcon className="size-4" />
              </a>
              <a className="dialogSignIn" href="/login" onClick={closeMenu}>
                Sign in
              </a>
            </>
          )}
        </div>
      </dialog>
    </header>
  );
}
