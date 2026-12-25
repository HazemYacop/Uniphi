# Uniphi design system

**Direction:** Evergreen Slate. Crisp near-white paper, deep obsidian pine, mineral evergreen, and soft mint for dark mode. Calm, editorial, quiet; no yellow/gold accent, no animated hero background, no glass, orbs, dot grids, meshes, shimmers, or gradient text.

## Typography

- **One Latin family: Instrument Sans** (`--font-sans-face`) for display, UI, code, and tabular numerals. Manrope, Inter, Geist, Space Grotesk, and mono display faces are not used.
- **Arabic: Alexandria** (`--font-arabic-face`), applied automatically under `html[lang="ar"]` with letter-spacing reset in `app/globals.css`.
- Headlines use `.display-title` or page-specific title classes with tight tracking (`-0.02em` to `-0.035em`) and balanced wrapping. Page headers avoid repeating an "eyebrow" label that already appears in the workspace bar.

## Colour and surfaces

Tokens live once in `app/globals.css` (`:root` light, `.dark` dark), mapped through Tailwind `@theme inline`. Status colours are normalized to evergreen/mint, neutral muted surfaces, and destructive red; amber, sky, violet, teal, and slate accents are not used.

| Role | Light | Dark |
| --- | --- | --- |
| Paper / background | near-white green-tinted neutral | deep forest |
| Card | crisp paper | lifted forest |
| Primary | evergreen | soft mint |
| Ink panel (sidebar, instructor band) | obsidian pine | darker pine |
| Muted / borders | soft sage-grey | desaturated pine |

Radii are a low scale with a **6px base** (`--radius: 0.375rem`); `rounded-2xl` and `rounded-3xl` are capped at 12px. Cards use hairline borders and `none`/minimal shadows; larger shadows are reserved for overlays and lifted cards.

## Components and motion

- **Shared primitives:** `components/ui/button.tsx`, `card.tsx`, `input.tsx`, `label.tsx`, `select.tsx`, `skeleton.tsx`, and the custom stroke icon set in `components/ui/icons.tsx` (no third-party icon imports). The icon system includes `ContrastIcon`/`SunIcon` for the theme toggle.
- **App shell:** fixed viewport-height (`h-dvh`) solid-pine sidebar on desktop with an animated collapse, hover-to-expand preview, animated active indicator (mint pill, no side stripe), a 32px collapse button with an 18px chevron, and 22px header icons including the notification bell. Mobile uses a slide-in overlay menu; the top bar stays sticky, with the server clock, language menu, notifications, and profile menu.
- **Page transitions:** `components/ui/page-transition.tsx` renders a quiet non-blocking progress layer: a 2px sliding evergreen thread along the top edge and a small centered Phi status badge. Navigation is never intercepted or delayed; nothing appears until a route passes 220ms, then holds briefly, finishes, and fades. Route-level `loading.tsx` skeletons were removed so fast navigations never flash a skeleton, while layout-level Suspense keeps hard loads intact. The sidebar scrolls independently because `app/template.tsx` does not wrap pages in a transform/overflow container.
- **Landing page:** hero headline **"University quizzes, kept simple."** is set on two explicit lines at every width; a plain-language lead explains class codes, phone quizzes, and released scores, and two CTAs sit with no supporting note beneath them. The hero visual is a flat quiz card whose timer counts down the whole 15-minute quiz (`MM:SS`) while the sample question/selection loops. Sections: "From class code to released score." steps, "Made for the way students quiz." numbered editorial timeline with four scroll-played mini-demos (one join code, phone quiz room with autosave, released score with review and complaint follow-up, opt-in Phi leaderboard with leave-anytime truth), dark instructor band with four real capabilities (live room statistics, server-run deadlines, instructor-scheduled grade release, complaints beside the attempt), CTA band with heading only, and a quiet footer. Landing copy is English and explicitly LTR (`lang="en" dir="ltr"`) so punctuation and arrows stay correct when the app language is Arabic.
- **Dashboard interactions:** Upcoming/Past quiz tabs animate a sliding active pill and stagger incoming cards with no page reload, syncing `?view=` through `history.pushState` while keeping deep links and back/forward working. The New complaint dialog is wider with Class and Quiz selects side-by-side to save vertical space, collapsing to the same width on mobile. Background polling is intentionally disabled (unread complaint badges and notifications refresh on navigation/actions) except for live quiz statistics, which refresh every 10 seconds while a live results page is open and focused.
- **Signature motion:** odometer rolling numbers run slowly (at least 1.2s, 1.7s on landing feature demos) with a per-digit stagger, starting when a feature demo enters view; stackable toasts with progress; theme toggle ink wipe from the click origin (`theme-wipe`); gentle reveal-on-scroll fades on the landing page; and 180–560ms easing. All motion respects `prefers-reduced-motion`.
- **States:** skeleton loaders (`.skeleton`), focus rings using `--ring`, error/success tokens, empty states with a quiet icon tile, and reduced-motion fallbacks.

## Layout rules

1. Consistent spacing and shared max-widths; generous section breathing room on the landing, tighter data density in dashboards.
2. Primary actions sit near the top of each page heading; never repeat the same action twice on one screen.
3. Remove hairlines, boxed titles, and uppercase labels unless they carry grouping information.
4. Mobile-first; dashboard layouts mirror correctly in RTL, with `dir="auto"` on user-entered quiz/question text and logical properties (`ms-*`, `me-*`, `start-*`, `end-*`) for controls.
5. Real copy only: describe implemented behaviour plainly, no invented stats, testimonials, or features.
