import { runAction } from "./client";

export type QuizActionState = {
  error: string | null;
  success?: string | null;
  quizId?: string | null;
  redirect?: string | null;
  students?: unknown;
  [key: string]: unknown;
};

const formAction = (name: string) => async (_prev: unknown, formData: FormData) =>
  runAction(name, formData);

export const createQuizAction = formAction("quiz-create");
export const updateQuizSettingsAction = formAction("quiz-update-settings");
export const updateQuizGradesAction = formAction("quiz-update-grades");
export const releaseQuizGradesAction = formAction("quiz-release-grades");
export const updateQuizQuestionAction = formAction("quiz-update-question");
export const addQuizQuestionAction = formAction("quiz-add-question");
export const changeCorrectOptionAction = formAction("quiz-change-correct-option");
export const setQuizQuestionCancelledAction = formAction("quiz-cancel-question");
export const deleteQuizQuestionAction = formAction("quiz-delete-question");
export const reorderQuizQuestionsAction = formAction("quiz-reorder-questions");
export const duplicateQuizAction = formAction("quiz-duplicate");
export const importQuizQuestionsAction = formAction("quiz-import-questions");
export const deleteQuizAction = formAction("quiz-delete");
export const publishQuizAction = formAction("quiz-publish");
export const grantAttemptExtraTimeAction = formAction("quiz-grant-extra-time");

export async function getClassStudentsForQuizAction(classId: string) {
  return runAction("quiz-get-class-students", { classId });
}
