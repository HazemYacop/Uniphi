import type { Locale } from "@/lib/i18n";

const COPY = {
  en: {
    class: "Class",
    pickClass: "Choose a class",
    quiz: "Quiz",
    pickQuiz: "Choose a quiz",
    onePerQuiz: "You can send only one complaint per quiz.",
    issueLabel: "What is the issue?",
    issuePlaceholder:
      "Explain clearly what was graded incorrectly or what went wrong.",
    warningTitle: "Warning before you submit",
    warningBody:
      "If this complaint is a troll or bad-faith report, you will receive a penalty in your grades.",
    submit: "Submit complaint",
    submitting: "Submitting complaint...",
    newComplaint: "New complaint",
    newDescription:
      "Choose the class and quiz, describe the issue, and confirm the warning before submitting. You can send one complaint per quiz.",
    closeNew: "Close new complaint dialog",
    noMessages: "No messages yet.",
    you: "You",
    chatClosed: "This complaint is closed.",
    reopen: "Reopen complaint",
    closeHint: "Close the chat when the issue is resolved.",
    closeComplaint: "Close complaint",
    messageLabel: "Message",
    replyPlaceholder: "Write a reply to the student...",
    messagePlaceholder: "Write a message to your instructor...",
    send: "Send",
    sending: "Sending...",
  },
  ar: {
    class: "الفصل",
    pickClass: "اختر فصلاً",
    quiz: "الاختبار",
    pickQuiz: "اختر اختبارًا",
    onePerQuiz: "يمكنك إرسال شكوى واحدة فقط لكل اختبار.",
    issueLabel: "ما المشكلة؟",
    issuePlaceholder: "اشرح بوضوح ما الذي صُحّح بشكل خاطئ أو ما الذي حدث.",
    warningTitle: "تحذير قبل الإرسال",
    warningBody:
      "إذا كانت هذه الشكوى مزحة أو غير صادقة، فستتلقى خصمًا في درجاتك.",
    submit: "إرسال الشكوى",
    submitting: "جارٍ إرسال الشكوى...",
    newComplaint: "شكوى جديدة",
    newDescription:
      "اختر الاختبار، واشرح المشكلة، وأكد التحذير قبل الإرسال. يمكنك إرسال شكوى واحدة فقط لكل اختبار.",
    closeNew: "إغلاق نافذة الشكوى الجديدة",
    noMessages: "لا توجد رسائل بعد.",
    you: "أنت",
    chatClosed: "هذه الشكوى مغلقة.",
    reopen: "إعادة فتح الشكوى",
    closeHint: "أغلق المحادثة عندما تُحل المشكلة.",
    closeComplaint: "إغلاق الشكوى",
    messageLabel: "الرسالة",
    replyPlaceholder: "اكتب ردًا للطالب...",
    messagePlaceholder: "اكتب رسالة لمدرّسك...",
    send: "إرسال",
    sending: "جارٍ الإرسال...",
  },
} as const;

export function getComplaintCopy(locale: Locale = "en") {
  return COPY[locale] ?? COPY.en;
}
