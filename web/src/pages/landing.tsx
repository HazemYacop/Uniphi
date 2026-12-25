import LandingNavigation from "@/components/landing/landing-navigation";
import LandingHeroVisual from "@/components/landing/landing-hero-visual";
import LandingSteps from "@/components/landing/landing-steps";
import LandingFeatures from "@/components/landing/landing-features";
import LandingReveal from "@/components/landing/landing-reveal";
import PhiMark from "@/components/ui/phi-mark";
import { ArrowRightIcon } from "@/components/ui/icons";
import { useSession } from "@/lib/session";
import { isProfileComplete } from "@/lib/session";

function HeroActions({ dashboardHref }: { dashboardHref: string | null | undefined }) {
  if (dashboardHref === undefined) {
    return <span className="heroPlaceholder" aria-hidden="true" />;
  }
  if (dashboardHref) {
    return (
      <a className="btn btnPrimary btnLg" href={dashboardHref}>
        Open dashboard
        <ArrowRightIcon className="size-4" />
      </a>
    );
  }
  return (
    <>
      <a className="btn btnPrimary btnLg" href="/signup">
        Create student account
        <ArrowRightIcon className="size-4" />
      </a>
      <a className="btn btnQuiet btnLg" href="/login">
        Sign in
      </a>
    </>
  );
}

function InstructorFeatures() {
  return (
    <>
      <div>
        <dt>Live room statistics</dt>
        <dd>Watch joins, submissions, and the score spread update while the quiz runs.</dd>
      </div>
      <div>
        <dt>Server-run deadlines</dt>
        <dd>
          Quizzes open and close on server time, and you can grant extra minutes to a student or the
          whole class.
        </dd>
      </div>
      <div>
        <dt>Grades on your schedule</dt>
        <dd>Answers are graded automatically, then scores stay hidden until you release them.</dd>
      </div>
      <div>
        <dt>Complaints beside the attempt</dt>
        <dd>Read a student&apos;s appeal next to their answers and reply in the same thread.</dd>
      </div>
    </>
  );
}

export default function LandingPage() {
  const { session, loading } = useSession();
  const dashboardHref: string | null | undefined = loading
    ? undefined
    : session?.authenticated && session.user
      ? session.profile && isProfileComplete(session.profile)
        ? session.dashboardPath ?? (session.profile.role === "instructor" ? "/instructor" : "/student")
        : `${session.dashboardPath ?? (session.profile?.role === "instructor" ? "/instructor" : "/student")}/profile`
      : null;

  return (
    <div className="landingPage" id="top" lang="en" dir="ltr">
      <LandingNavigation dashboardHref={dashboardHref} />
      <main id="main-content">
        <section aria-labelledby="hero-title" className="hero">
          <div className="wrap heroInner">
            <div className="heroCopy">
              <h1 id="hero-title" className="heroTitle">
                <span className="heroTitleLine">University quizzes,</span>{" "}
                <span className="heroTitleLine heroAccent">kept simple.</span>
              </h1>
              <p className="heroLead">
                Join your class with one code, answer timed quizzes on your phone, and see your score
                when your instructor releases it.
              </p>
              <div className="heroActions">
                <HeroActions dashboardHref={dashboardHref} />
              </div>
            </div>

            <LandingHeroVisual />
          </div>
        </section>

        <section aria-labelledby="how-title" className="section sectionBorder" id="how">
          <div className="wrap">
            <LandingReveal className="sectionHead">
              <h2 id="how-title" className="sectionTitle">
                From class code to released score.
              </h2>
              <p>
                Everything runs in the browser on your phone or laptop with nothing extra to install.
              </p>
            </LandingReveal>
            <LandingReveal delay={60}>
              <LandingSteps />
            </LandingReveal>
          </div>
        </section>

        <section aria-labelledby="features-title" className="section sectionBorder" id="features">
          <div className="wrap">
            <LandingReveal className="sectionHead">
              <h2 id="features-title" className="sectionTitle">
                Made for the way students quiz.
              </h2>
              <p>
                Four things students reach for most: their classes, a phone-friendly quiz room, grades
                they can review, and a leaderboard that stays optional.
              </p>
            </LandingReveal>
            <LandingReveal delay={60}>
              <LandingFeatures />
            </LandingReveal>
          </div>
        </section>

        <section aria-labelledby="instructors-title" className="instructorBand" id="instructors">
          <div className="wrap">
            <LandingReveal className="instructorGrid">
              <div className="instructorLead">
                <h2 id="instructors-title" className="instructorTitle">
                  For instructors: set the quiz once, monitor the room.
                </h2>
                <p>
                  Create multiple-choice quizzes, schedule the join window, and let the server handle
                  deadlines and grading. Review attempts, handle complaints, and export results
                  afterward.
                </p>
                <a className="btn btnInverse btnLg instructorBtn" href="/login">
                  Instructor sign in
                  <ArrowRightIcon className="size-4" />
                </a>
              </div>

              <dl className="instructorSpecs">
                <InstructorFeatures />
              </dl>
            </LandingReveal>
          </div>
        </section>

        <section className="ctaBand">
          <div className="wrap">
            <LandingReveal className="ctaInner">
              <div className="ctaCopy">
                <h2>Ready for your next quiz?</h2>
              </div>
              <div className="ctaActions">
                {dashboardHref === undefined ? (
                  <span className="heroPlaceholder" aria-hidden="true" />
                ) : dashboardHref ? (
                  <a className="btn btnPrimary btnLg" href={dashboardHref}>
                    Open dashboard
                    <ArrowRightIcon className="size-4" />
                  </a>
                ) : (
                  <>
                    <a className="btn btnPrimary btnLg" href="/signup">
                      Create student account
                      <ArrowRightIcon className="size-4" />
                    </a>
                    <a className="btn btnQuiet btnLg" href="/login">
                      Sign in
                    </a>
                  </>
                )}
              </div>
            </LandingReveal>
          </div>
        </section>
      </main>

      <footer className="siteFooter">
        <div className="wrap footerInner">
          <a aria-label="Uniphi home" className="brand" href="#top">
            <span className="brandMark" aria-hidden="true">
              <PhiMark className="size-4" />
            </span>
            <span>uniphi</span>
          </a>
          <p>University quizzes, kept quiet and on time.</p>
          <div className="footerLinks">
            <a href="#how">How it works</a>
            <a href="#features">Features</a>
            <a href="#instructors">For instructors</a>
            {dashboardHref === undefined ? (
              <span className="heroPlaceholder" aria-hidden="true" />
            ) : (
              <a href={dashboardHref ?? "/login"}>{dashboardHref ? "Dashboard" : "Sign in"}</a>
            )}
          </div>
        </div>
      </footer>
    </div>
  );
}
