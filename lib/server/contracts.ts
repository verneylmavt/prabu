export type Role = "resident" | "kader" | "staff";
export type ScreeningStatus = "unexamined" | "pending" | "negative" | "positive";
export type TreatmentStatus = "pending" | "active" | "completed" | "restart";
export type Assessment = "pending" | "negative" | "positive";
export type AppointmentStatus = "scheduled" | "attended" | "missed" | "cancelled";

export interface Village {
  id: string;
  name: string;
}

export interface Person {
  name: string;
  nik: string;
  gender: string;
  phone: string;
  address: string;
  villageId: string;
  email: string;
}

export interface User extends Person {
  id: number;
  role: Role;
  weight: number | null;
  height: number | null;
}

export interface Question {
  id: string;
  text: string;
}

export interface Screening {
  id: number;
  person: Person;
  status: ScreeningStatus;
  answers: Record<string, boolean>;
  submittedAt: string;
  notes: string;
  convertedCaseId: number | null;
}

export interface Dose {
  date: string;
  taken: boolean;
}

export interface Followup {
  date: string;
  notes: string;
  recordedAt: string;
}

export interface CareCase {
  id: number;
  person: Person;
  kind: "patient" | "contact";
  status: TreatmentStatus;
  assessment: Assessment;
  notes: string;
  sourceCaseId: number | null;
  convertedCaseId: number | null;
  code: string | null;
  hasCode: boolean;
  startDate: string | null;
  endDate: string | null;
  treatmentNotes: string;
  activated: boolean;
  doses: Dose[];
  overdueDates: string[];
  followups: Followup[];
  createdAt: string;
  completedDate: string | null;
}

export interface Appointment {
  id: number;
  caseId: number;
  date: string;
  time: string;
  notes: string;
  status: AppointmentStatus;
}

export interface Reminder {
  id: string;
  kind: "dose" | "appointment" | "overdue";
  caseId: number;
  date: string;
  title: string;
  message: string;
  read: boolean;
}

export interface Workspace {
  user: User | null;
  villages: Village[];
  questions: Question[];
  today: string;
  screenings: Screening[];
  cases: CareCase[];
  appointments: Appointment[];
  reminders: Reminder[];
  demoEnabled: boolean;
}
