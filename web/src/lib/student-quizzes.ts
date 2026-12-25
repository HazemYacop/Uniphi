export const studentResultsPageSize = 10;

export type StudentQuizStatus = "upcoming" | "in_progress" | "cancelled" | "finished";

export type StudentQuiz = {
  id: string;
  class_id: string;
  title: string;
  start_at: string;
  duration_minutes: number;
  status: StudentQuizStatus;
  audience: "class" | "selected";
};
