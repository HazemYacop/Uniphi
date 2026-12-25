import { useCallback, useEffect } from "react";
import { Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { ClerkProvider, useAuth as useClerkAuth, useClerk } from "@clerk/react";
import { ToastProvider } from "@/components/ui/toast-provider";
import PageTransition from "@/components/ui/page-transition";
import AuthLayout from "@/components/layout/auth-layout";
import DashboardLayout from "@/components/layout/dashboard-layout";
import NotFound from "@/components/layout/not-found";
import LandingPage from "@/pages/landing";
import LoginPage from "@/pages/auth/login";
import SignupPage from "@/pages/auth/signup";
import ForgotPasswordPage from "@/pages/auth/forgot-password";
import UpdatePasswordPage from "@/pages/auth/update-password";
import AuthCallbackPage from "@/pages/auth/callback";
import StudentOverviewPage from "@/pages/student/overview";
import StudentClassesPage from "@/pages/student/classes";
import StudentClassDetailPage from "@/pages/student/class-detail";
import StudentJoinClassPage from "@/pages/student/join-class";
import StudentQuizzesPage from "@/pages/student/quizzes";
import StudentResultsPage from "@/pages/student/results";
import StudentResultDetailPage from "@/pages/student/result-detail";
import StudentProfilePage from "@/pages/student/profile";
import StudentSettingsPage from "@/pages/student/settings";
import StudentLeaderboardPage from "@/pages/student/leaderboard";
import StudentNotificationsPage from "@/pages/student/notifications";
import StudentComplaintsPage from "@/pages/student/complaints";
import StudentComplaintDetailPage from "@/pages/student/complaint-detail";
import InstructorOverviewPage from "@/pages/instructor/overview";
import InstructorClassesPage from "@/pages/instructor/classes";
import InstructorClassDetailPage from "@/pages/instructor/class-detail";
import InstructorClassSettingsPage from "@/pages/instructor/class-settings";
import InstructorQuizzesPage from "@/pages/instructor/quizzes";
import InstructorNewQuizPage from "@/pages/instructor/new-quiz";
import InstructorQuizDetailPage from "@/pages/instructor/quiz-detail";
import InstructorQuizResultsPage from "@/pages/instructor/quiz-results";
import InstructorReviewPage from "@/pages/instructor/review";
import InstructorResultsPage from "@/pages/instructor/results";
import InstructorComplaintsPage from "@/pages/instructor/complaints";
import InstructorComplaintDetailPage from "@/pages/instructor/complaint-detail";
import InstructorInvitationsPage from "@/pages/instructor/invitations";
import InstructorLeaderboardPage from "@/pages/instructor/leaderboard";
import InstructorNotificationsPage from "@/pages/instructor/notifications";
import InstructorProfilePage from "@/pages/instructor/profile";
import InstructorSettingsPage from "@/pages/instructor/settings";
import QuizLobbyPage from "@/pages/exam/lobby";
import QuizTakePage from "@/pages/exam/take";
import QuizSubmittedPage from "@/pages/exam/submitted";
import QuizSimulatePage from "@/pages/exam/simulate";
import JoinLinkPage from "@/pages/join";
import { ensureDevUser, getDevUser, setTokenProvider } from "@/lib/api";
import { setNavigate } from "@/lib/nav";
import { SessionProvider } from "@/lib/session";

function AppRoutes() {
  const location = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
  }, [location.pathname]);

  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route element={<AuthLayout />}>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/signup" element={<SignupPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/update-password" element={<UpdatePasswordPage />} />
        <Route path="/auth/callback" element={<AuthCallbackPage />} />
      </Route>
      <Route path="/join/:code" element={<JoinLinkPage />} />

      <Route path="/student" element={<DashboardLayout role="student" />}>
        <Route index element={<StudentOverviewPage />} />
        <Route path="classes" element={<StudentClassesPage />} />
        <Route path="classes/:classId" element={<StudentClassDetailPage />} />
        <Route path="join-class" element={<StudentJoinClassPage />} />
        <Route path="quizzes" element={<StudentQuizzesPage />} />
        <Route path="quizzes/history" element={<Navigate to="/student/results" replace />} />
        <Route path="results" element={<StudentResultsPage />} />
        <Route path="results/:attemptId" element={<StudentResultDetailPage />} />
        <Route path="profile" element={<StudentProfilePage />} />
        <Route path="settings" element={<StudentSettingsPage />} />
        <Route path="leaderboard" element={<StudentLeaderboardPage />} />
        <Route path="notifications" element={<StudentNotificationsPage />} />
        <Route path="complaints" element={<StudentComplaintsPage />} />
        <Route path="complaints/:complaintId" element={<StudentComplaintDetailPage />} />
      </Route>

      <Route path="/instructor" element={<DashboardLayout role="instructor" />}>
        <Route index element={<InstructorOverviewPage />} />
        <Route path="classes" element={<InstructorClassesPage />} />
        <Route path="classes/:classId" element={<InstructorClassDetailPage />} />
        <Route path="classes/:classId/settings" element={<InstructorClassSettingsPage />} />
        <Route path="quizzes" element={<InstructorQuizzesPage />} />
        <Route path="quizzes/new" element={<InstructorNewQuizPage />} />
        <Route path="quizzes/:quizId" element={<InstructorQuizDetailPage />} />
        <Route path="quizzes/:quizId/results" element={<InstructorQuizResultsPage />} />
        <Route path="quizzes/:quizId/review/:attemptId" element={<InstructorReviewPage />} />
        <Route path="results" element={<InstructorResultsPage />} />
        <Route path="complaints" element={<InstructorComplaintsPage />} />
        <Route path="complaints/:complaintId" element={<InstructorComplaintDetailPage />} />
        <Route path="invitations" element={<InstructorInvitationsPage />} />
        <Route path="leaderboard" element={<InstructorLeaderboardPage />} />
        <Route path="notifications" element={<InstructorNotificationsPage />} />
        <Route path="profile" element={<InstructorProfilePage />} />
        <Route path="settings" element={<InstructorSettingsPage />} />
      </Route>

      <Route path="/quiz/:quizId/lobby" element={<QuizLobbyPage />} />
      <Route path="/quiz/:quizId/take" element={<QuizTakePage />} />
      <Route path="/quiz/:quizId/submitted" element={<QuizSubmittedPage />} />
      <Route path="/simulate/:quizId" element={<QuizSimulatePage />} />
      <Route path="/404" element={<NotFound />} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}

function ClerkApp() {
  const navigate = useNavigate();
  useEffect(() => {
    setNavigate((to, options) => navigate(to, options));
  }, [navigate]);

  const { getToken, isLoaded, isSignedIn } = useClerkAuth();
  const clerk = useClerk();
  // The session fetch starts as soon as the token provider is ready.
  setTokenProvider(() => getToken());

  const signOut = useCallback(async () => {
    try {
      await clerk.signOut();
    } catch {
      // Ignore sign-out errors and still leave the dashboard.
    }
    navigate("/login?signedout=1");
  }, [clerk, navigate]);

  return (
    <SessionProvider key={isSignedIn ? "in" : "out"} ready={isLoaded} signOut={signOut}>
      <AppRoutes />
    </SessionProvider>
  );
}

function DevApp() {
  const navigate = useNavigate();
  useEffect(() => {
    setNavigate((to, options) => navigate(to, options));
  }, [navigate]);

  // Local development: create a default student profile on the first visit.
  let signedOut = false;
  try {
    signedOut = window.localStorage.getItem("uniphi_dev_signed_out") === "1";
  } catch {
    signedOut = false;
  }
  if (!signedOut) {
    ensureDevUser();
  }
  setTokenProvider(null);

  const signOut = useCallback(async () => {
    try {
      window.localStorage.removeItem("uniphi_dev_user");
      window.localStorage.setItem("uniphi_dev_signed_out", "1");
    } catch {
      // Ignore storage errors.
    }
    navigate("/login?signedout=1");
  }, [navigate]);

  // Re-mount the provider when the dev user changes.
  const devKey = getDevUser()?.id ?? "none";
  return (
    <SessionProvider key={devKey} ready signOut={signOut}>
      <AppRoutes />
    </SessionProvider>
  );
}

export default function App() {
  const publishableKey = import.meta.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY as
    | string
    | undefined;
  return (
    <ToastProvider>
      {publishableKey ? (
        <ClerkProvider publishableKey={publishableKey}>
          <ClerkApp />
        </ClerkProvider>
      ) : (
        <DevApp />
      )}
      <PageTransition />
    </ToastProvider>
  );
}
