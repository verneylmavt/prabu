export type Role = "resident" | "kader" | "staff";
export type ScreeningStatus = "unexamined" | "pending" | "negative" | "positive" | "positive_so" | "positive_ro";
export type TreatmentStatus = "pending" | "active" | "completed" | "restart" | "lost_to_follow_up";
export type PatientDiagnosis = "clinical" | "tb_so" | "tb_ro";
export type AgeGroup = "child" | "adult" | "senior";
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
  dateOfBirth: string | null;
}

export interface Question {
  id: string;
  text: string;
}

export interface Screening {
  id: number;
  person: Person;
  status: ScreeningStatus;
  ageGroup: AgeGroup | null;
  answers: Record<string, boolean>;
  details: Record<string, string>;
  questions: Question[];
  questionnaireVersion: 1 | 2 | 3;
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
  outcome?: "verified_taken" | "confirmed_missed";
}

export interface MedicationVideo {
  id: string;
  date: string;
  status: "uploaded";
  canPlay: boolean;
}

export interface SideEffectReport {
  id: number;
  onsetDate: string | null;
  symptoms: string | null;
  status: "pending" | "reviewed" | "resolved";
  notes: string;
  submittedAt: string;
}

export interface CourseHistory {
  id: number;
  startDate: string | null;
  endDate: string | null;
  firstDoseDate: string | null;
  closedAt: string;
  treatmentNotes: string;
  status: TreatmentStatus;
  doses: Dose[];
  appointments: Appointment[];
  videos: MedicationVideo[];
  missedDates: string[];
}

export interface CareCase {
  id: number;
  person: Person;
  kind: "patient" | "contact";
  status: TreatmentStatus;
  diagnosis: PatientDiagnosis | null;
  ageGroup: AgeGroup | null;
  dateOfBirth?: string | null;
  health?: { hiv: boolean | null; diabetes: boolean | null };
  assessment: Assessment;
  notes: string;
  sourceCaseId: number | null;
  convertedCaseId: number | null;
  converted: boolean;
  linked: boolean;
  courseId: number | null;
  firstDoseDate: string | null;
  readyToComplete: boolean;
  allowedBackfillDates: string[];
  missedDates: string[];
  courseHistory: CourseHistory[];
  videos: MedicationVideo[];
  sideEffects: SideEffectReport[];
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
  courseId: number | null;
  scheduleVersion: number;
  scheduleChangedAt: string | null;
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
  recoveryEnabled: boolean;
  videoEnabled: boolean;
}
