import PhiMark from "@/components/ui/phi-mark";
import { TimerIcon } from "@/components/ui/icons";

/**
 * Answer-sheet rows shown on the auth panel. Each entry is the picked option
 * (0-3) for that question, or null when the student skipped it.
 */
const sheetRows: Array<number | null> = [0, null, 2, 1, 3, 0];

/** Decorative half of the auth screen: a graded answer sheet on ink paper. */
export default function AuthPanel() {
  return (
    <aside className="authStage relative hidden overflow-hidden bg-[var(--ink-panel)] text-[var(--ink-panel-foreground)] lg:flex lg:h-dvh lg:flex-col">
      <div className="authStageRules" aria-hidden="true" />

      <div className="relative z-10 flex h-full flex-col justify-between gap-8 p-11 xl:p-14">
        <header className="flex items-center justify-between gap-4">
          <span className="inline-flex items-center gap-2 text-[0.7rem] font-semibold uppercase tracking-[0.14em] text-[var(--ink-panel-muted)]">
            <PhiMark className="size-4 text-[var(--accent-emerald)]" />
            UniPhi quiz workspace
          </span>
          <span className="hidden text-[0.7rem] uppercase tracking-[0.12em] text-[var(--ink-panel-muted)] xl:inline">
            Students · Instructors
          </span>
        </header>

        <div className="max-w-[28rem]">
          <h2
            className="display-title text-[clamp(2.15rem,3.4vw,3.1rem)] leading-[1.06] tracking-[-0.03em] text-[var(--ink-panel-foreground)]"
            style={{ textWrap: "balance" }}
          >
            You answer.
            <br />
            We keep the{" "}
            <span className="relative inline-block text-[var(--accent-emerald)]">
              time.
              <svg
                className="absolute -bottom-1 left-0 h-2.5 w-full text-[var(--accent-emerald)]"
                viewBox="0 0 160 12"
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                <path
                  d="M3 8C38 3 96 2 157 6"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                />
              </svg>
            </span>
          </h2>
          <p className="mt-4 max-w-[25rem] text-[0.9rem] leading-6 text-[var(--ink-panel-muted)]">
            Scheduled quizzes, answers that save as you go, and scores you see
            when your instructor releases them.
          </p>
        </div>

        <div className="relative max-w-[27rem]">
          <div className="authSheet" aria-hidden="true">
            <div className="authSheetHead">
              <div>
                <span className="authSheetEyebrow">Discrete Math · Quiz 4</span>
                <span className="authSheetTitle">Question 4 of 8</span>
              </div>
              <span className="authSheetTimer">
                <TimerIcon className="size-3.5" />
                00:42 left
              </span>
            </div>

            <div className="authSheetGrid">
              {sheetRows.map((picked, row) => (
                <div
                  className={`authSheetRow ${picked === null ? "isSkipped" : ""}`}
                  key={row}
                  style={{ ["--row" as string]: row }}
                >
                  <span className="authSheetNum">
                    {String(row + 1).padStart(2, "0")}
                  </span>
                  <span className="authSheetDots">
                    {[0, 1, 2, 3].map((option) => (
                      <span
                        key={option}
                        className={`authBubble ${
                          picked === option ? "isPicked" : ""
                        }`}
                        style={{
                          ["--pick" as string]: `${0.25 + row * 0.14 + option * 0.02}s`,
                        }}
                      >
                        {String.fromCharCode(65 + option)}
                      </span>
                    ))}
                  </span>
                  <span className="authSheetState">
                    {picked === null ? "Skipped" : "Saved"}
                  </span>
                </div>
              ))}
            </div>

            <div className="authSheetFoot">
              <span className="authSheetLive" />
              Answers autosave while you work
            </div>
          </div>
          <p className="mt-4 text-xs leading-5 text-[var(--ink-panel-muted)]">
            Every pick is saved while the server clock runs, so a dropped signal
            does not cost you an answer.
          </p>
        </div>

        <footer className="flex items-center justify-between gap-4 text-[0.7rem] text-[var(--ink-panel-muted)]">
          <span>Instructor accounts are enabled by a UniPhi admin.</span>
          <span className="hidden xl:inline">One code to join a class</span>
        </footer>
      </div>
    </aside>
  );
}
