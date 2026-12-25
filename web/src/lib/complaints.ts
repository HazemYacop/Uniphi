export type ComplaintStatus = "open" | "closed";

export type ComplaintMessageRole = "student" | "instructor";

export type ComplaintMessage = {
  id: string;
  complaint_id: string;
  sender_id: string | null;
  sender_role: ComplaintMessageRole;
  body: string;
  read_at: string | null;
  created_at: string;
  sender_name: string;
};

export type StudentComplaint = {
  id: string;
  quiz_id: string;
  quiz_title: string;
  class_name: string;
  status: ComplaintStatus;
  created_at: string;
  last_message: string;
  last_message_at: string;
  last_sender_role: ComplaintMessageRole;
  message_count: number;
  unread_count: number;
};

export type InstructorComplaint = StudentComplaint & {
  class_id: string;
  student_name: string;
  student_identifier: string | null;
};

export type ComplaintDetail = {
  id: string;
  quiz_id: string;
  quiz_title: string;
  class_id: string;
  class_name: string;
  status: ComplaintStatus;
  created_at: string;
  student_id: string;
  student_name: string;
  student_identifier: string | null;
  messages: ComplaintMessage[];
};

export type ComplaintQuizOption = {
  quiz_id: string;
  quiz_title: string;
  class_id: string;
  class_name: string;
  attempt_id: string | null;
};
