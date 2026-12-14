"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Circle,
  CircleCheck,
  ClipboardCheck,
  ClipboardList,
  Clock3,
  FilePenLine,
  KeyRound,
  ListChecks,
  MapPin,
  Minus,
  PencilLine,
  Pill,
  Plus,
  Send,
  Video,
  X,
} from "lucide-react";
import type {
  Appointment,
  CareCase,
  CourseHistory,
  MedicationVideo,
  PatientDiagnosis,
  Reminder,
  Screening,
  SideEffectReport,
  Workspace,
} from "../lib/server/contracts";
import { readAppointmentNotes } from "../lib/appointment-notes";
import { Education } from "./education";
import type { ScreeningDraft } from "../lib/screening-draft";
import { localDay, offsetDays } from "../lib/server/calendar";
import { appointmentReminderKey, formatVisitDate, formatVisitTime } from "../lib/visit-time";
import { LungMascot } from "./illustrations";
import "./resident.css";
import "./screening.css";

export type ResidentSection = "overview" | "screening" | "treatment" | "contacts" | "education";

type SubmitAction = (action: string, fields?: Record<string, unknown>) => Promise<Workspace>;
type RefreshWorkspace = () => Promise<Workspace>;

type CalendarTarget = { kind: CareCase["kind"]; caseId: number; courseId: number | null; date: string };

interface ResidentProps {
  active: ResidentSection;
  screeningDraft?: ScreeningDraft;
  onScreeningSent?: () => void;
  workspace: Workspace;
  submitAction: SubmitAction;
  refreshWorkspace: RefreshWorkspace;
  navigate: (active: ResidentSection) => void;
}

const screeningLabels: Record<Screening["status"], string> = {
  unexamined: "Terduga TB",
  pending: "Menunggu hasil",
  negative: "Negatif",
  positive: "Positif · Belum diklasifikasikan",
  positive_so: "Positif TB-SO",
  positive_ro: "Positif TB-RO",
};

const treatmentLabels: Record<CareCase["status"], string> = {
  pending: "Menunggu dosis pertama",
  active: "On treatment",
  completed: "Tuntas",
  restart: "Mengulang",
  lost_to_follow_up: "Loss to follow up",
};

const diagnosisLabels: Record<PatientDiagnosis, string> = {
  clinical: "Terdiagnosis klinis",
  tb_so: "TB-SO",
  tb_ro: "TB-RO",
};

const assessmentLabels: Record<CareCase["assessment"], string> = {
  pending: "Menunggu pemeriksaan",
  negative: "Hasil negatif",
  positive: "Hasil positif",
};

const reportLabels: Record<SideEffectReport["status"], string> = {
  pending: "Menunggu tindak lanjut",
  reviewed: "Ditinjau",
  resolved: "Selesai ditindaklanjuti",
};

const appointmentLabels: Record<Appointment["status"], string> = {
  scheduled: "Terjadwal",
  attended: "Sudah hadir",
  missed: "Tidak hadir",
  cancelled: "Dibatalkan",
};

const weekdays = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"];
const screeningIntroduction = "Jawab pertanyaan tentang gejala Anda.";
function calendarDate(value: string) {
  return new Date(value.slice(0, 10) + "T00:00:00Z");
}

function formatDate(value: string, extended = false) {
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: "UTC",
    ...(extended ? { weekday: "long" } : {}),
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(calendarDate(value));
}

function formatSubmitted(value: string) {
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date(value));
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Terjadi kendala. Coba lagi.";
}

function needsClinicFollowup(care: CareCase) {
  return care.kind === "contact" && care.assessment === "positive" && !care.converted;
}

function treatmentTone(status: CareCase["status"]) {
  if (status === "restart" || status === "lost_to_follow_up") return "attn";
  return status === "active" || status === "completed" ? "good" : "";
}

function treatmentStatus(care: CareCase, history?: CourseHistory) {
  if (history) return history.status === "active" ? "Ditutup" : treatmentLabels[history.status];
  if (care.converted) return "Ditutup";
  if (care.status === "pending" && !care.activated) return care.hasCode ? "Menunggu aktivasi" : "Belum dimulai";
  return treatmentLabels[care.status];
}

function Status({ children, tone = "" }: { children: ReactNode; tone?: string }) {
  return <span className={"resident-status " + tone}>{children}</span>;
}

function Feedback({ message, error = false }: { message: string; error?: boolean }) {
  if (!message) return null;
  return <p role={error ? "alert" : "status"} className={"resident-feedback" + (error ? " error" : "")}>{message}</p>;
}

function ScreeningHistory({ screenings }: { screenings: Screening[] }) {
  const history = [...screenings].sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
  return (
    <section className="resident-panel resident-history" aria-labelledby="screening-history">
      <h2 id="screening-history">Riwayat skrining</h2>
      <ul className="resident-list">
        {history.map((entry) => (
          <li className="resident-history-item" key={entry.id}>
            <div className="resident-section-head">
              <h3><CalendarDays size={18} aria-hidden="true" /><time dateTime={entry.submittedAt}>{formatSubmitted(entry.submittedAt)}</time></h3>
              <Status tone={entry.status === "negative" ? "good" : entry.status.startsWith("positive") ? "attn" : ""}>
                {screeningLabels[entry.status]}
              </Status>
            </div>
            {entry.status === "unexamined" && <p>Menunggu pemeriksaan atau tes.</p>}
            <details className="resident-disclosure">
              <summary>Lihat jawaban <ChevronDown size={16} aria-hidden="true" /></summary>
              <dl className="resident-screening-answers">
                {entry.questions.map(({ id, text }) => (
                  <div key={id}>
                    <dt>{text}</dt>
                    <dd>
                      {typeof entry.answers[id] === "boolean" ? entry.answers[id] ? "Ya" : "Tidak" : "Tidak tercatat"}
                      {entry.answers[id] && entry.details[id]?.trim() && <p>{entry.details[id]}</p>}
                    </dd>
                  </div>
                ))}
              </dl>
            </details>
          </li>
        ))}
      </ul>
    </section>
  );
}

interface ScreeningFormProps {
  introduction?: string;
  visible?: boolean;
  onBack?: () => void;
  onStart?: () => void;
  workspace: Pick<Workspace, "questions">;
  submitAction?: SubmitAction;
  guestContinue?: (draft: ScreeningDraft) => void;
  draftAnswers?: ScreeningDraft;
  onSent?: () => void;
}

export function ScreeningForm({ workspace, submitAction, guestContinue, draftAnswers, onSent, introduction, visible = true, onBack, onStart }: ScreeningFormProps) {
  const { questions } = workspace;
  const [step, setStep] = useState(() => {
    if (!draftAnswers) return 0;
    const incomplete = questions.findIndex(({ id }) => typeof draftAnswers.answers[id] !== "boolean");
    return incomplete < 0 ? questions.length : incomplete;
  });
  const [answers, setAnswers] = useState<Record<string, boolean>>(() => draftAnswers?.answers ?? {});
  const [details, setDetails] = useState<Record<string, string>>(() => draftAnswers?.details ?? {});
  const [consent, setConsent] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [edit, setEdit] = useState<{ index: number; answer: boolean; note: string }>();
  const [reviewUpdated, setReviewUpdated] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [showRequired, setShowRequired] = useState(false);
  const submitted = useRef(false);
  const activeHeading = useRef<HTMLElement | null>(null);
  const reviewButton = useRef<HTMLButtonElement>(null);
  const reviewList = useRef<HTMLOListElement>(null);
  const reviewPosition = useRef({ index: 0, top: 0 });
  const nextFocus = useRef<"heading" | "review-button" | "review-row" | null>(null);
  const editingIndex = edit?.index;
  const question = questions[editingIndex ?? step];
  const answer = edit?.answer ?? (question && answers[question.id]);
  const note = edit?.note ?? (question && details[question.id]) ?? "";
  const showReview = reviewing && !edit;

  useEffect(() => {
    if (nextFocus.current === "heading") {
      activeHeading.current?.focus();
    } else if (nextFocus.current === "review-button") {
      reviewButton.current?.focus();
    } else if (nextFocus.current === "review-row" && reviewList.current) {
      const { index, top } = reviewPosition.current;
      reviewList.current.scrollTop = top;
      reviewList.current.children[index]?.querySelector("button")?.focus({ preventScroll: true });
    }
    nextFocus.current = null;
  }, [step, showReview, editingIndex]);

  function currentDraft(): ScreeningDraft {
    const currentAnswers: ScreeningDraft["answers"] = {};
    const currentDetails: ScreeningDraft["details"] = {};
    for (const { id } of questions) {
      if (typeof answers[id] === "boolean") currentAnswers[id] = answers[id];
      const detail = details[id]?.trim();
      if (answers[id] && detail) currentDetails[id] = detail;
    }
    return { answers: currentAnswers, details: currentDetails };
  }

  function saveAnswer(id: string, value: boolean, detail: string) {
    setAnswers((previous) => ({ ...previous, [id]: value }));
    setDetails((previous) => ({ ...previous, [id]: value ? detail : "" }));
    setConsent(false);
  }

  function finishEdit() {
    nextFocus.current = "review-row";
    setEdit(undefined);
  }

  async function advance(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (showReview) return;
    if (edit && question) {
      const nextNote = edit.answer ? edit.note.trim() : "";
      if (edit.answer !== answers[question.id] || nextNote !== (details[question.id]?.trim() ?? "")) {
        saveAnswer(question.id, edit.answer, nextNote);
        setReviewUpdated(true);
        setMessage("");
      }
      finishEdit();
      return;
    }
    if (question) {
      if (typeof answer !== "boolean") {
        setShowRequired(true);
        return;
      }
      setShowRequired(false);
      nextFocus.current = "heading";
      setStep(step + 1);
      return;
    }
    if (guestContinue) {
      guestContinue(currentDraft());
      return;
    }
    if (!consent) {
      setShowRequired(true);
      return;
    }
    if (submitted.current || !submitAction) return;
    submitted.current = true;
    setBusy(true);
    setMessage("");
    try {
      await submitAction("submit-screening", { ...currentDraft(), consent: true });
      onSent?.();
    } catch (caught) {
      submitted.current = false;
      setMessage(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  function back() {
    setShowRequired(false);
    setMessage("");
    if (!step) {
      onBack?.();
      return;
    }
    nextFocus.current = "heading";
    setStep(step - 1);
  }

  // Keep answers in this tab's memory while the resident checks another view.
  if (!visible) return null;
  if (questions.length === 0) return <section className="resident-panel"><p>Formulir skrining belum tersedia.</p></section>;

  const stepLabel = "Pertanyaan " + ((editingIndex ?? step) + 1) + " dari " + questions.length;
  const questionCount = questions.length + " pertanyaan";
  const StepIcon = edit ? FilePenLine : ClipboardCheck;

  return (
    <form className="resident-screening-form" onSubmit={advance}>
      {guestContinue && question && (
        <p className="account-switch guest-signin">
          <button type="button" onClick={() => guestContinue(currentDraft())}>Masuk</button>
        </p>
      )}
      {!reviewing && step === 0 && introduction && <p className="resident-screening-intro">{introduction}</p>}
      <div className="screening-header">
        <span className="screening-header-icon">
          {showReview ? <ListChecks size={20} aria-hidden="true" /> : <StepIcon size={20} aria-hidden="true" />}
        </span>
        {showReview
          ? <h2 tabIndex={-1} ref={(element) => { activeHeading.current = element; }}>Periksa jawaban</h2>
          : <span>{question ? stepLabel : guestContinue ? "Jawaban selesai" : "Persetujuan pengiriman"}</span>}
        {question && !edit && <progress value={step + 1} max={questions.length} aria-label="Kemajuan skrining" />}
      </div>
      {showReview ? (
        <>
          {reviewUpdated && (
            <p className="screening-review-updated" role="status"><CircleCheck size={17} aria-hidden="true" /> Draf diperbarui. Belum dikirim.</p>
          )}
          <ol className="screening-review-list" ref={reviewList} tabIndex={0} role="list" aria-label={questionCount}>
            {questions.map(({ id, text }, index) => (
              <li key={id}>
                <button type="button" className="screening-review-row" onClick={() => {
                  reviewPosition.current = { index, top: reviewList.current?.scrollTop ?? 0 };
                  nextFocus.current = "heading";
                  setReviewUpdated(false);
                  setEdit({ index, answer: answers[id], note: details[id] ?? "" });
                }}>
                  <span className="screening-review-meta">
                    <strong>Pertanyaan {index + 1}</strong>
                    <span className="screening-answer-tag">{answers[id] ? "Ya" : "Tidak"}</span>
                    <span className="screening-review-edit"><PencilLine size={15} aria-hidden="true" /> Ubah</span>
                  </span>
                  <span>{text}</span>
                  {answers[id] && details[id]?.trim() && <small>Keterangan · {details[id].trim()}</small>}
                </button>
              </li>
            ))}
          </ol>
          <div className="screening-review-footer">
            <button type="button" className="button button-primary" onClick={() => {
              nextFocus.current = "review-button";
              setReviewing(false);
            }}>
              Kembali ke persetujuan <ChevronRight size={17} aria-hidden="true" />
            </button>
          </div>
        </>
      ) : (
        <div className="screening-body">
          {question ? (
            <fieldset key={question.id} className="resident-question">
              <legend id={"screening-" + question.id} tabIndex={-1} ref={(element) => { activeHeading.current = element; }}>{question.text}</legend>
              {[true, false].map((value) => (
                <label className="screening-answer" key={String(value)}>
                  <input
                    type="radio"
                    name={question.id}
                    value={String(value)}
                    checked={answer === value}
                    aria-describedby={showRequired ? "screening-required" : undefined}
                    onChange={() => {
                      if (edit) {
                        setEdit({ ...edit, answer: value });
                      } else {
                        onStart?.();
                        saveAnswer(question.id, value, note);
                        setShowRequired(false);
                      }
                    }}
                  />
                  <span>{value ? "Ya" : "Tidak"}</span>
                </label>
              ))}
              {answer && (
                <label className="resident-control screening-note">
                  <span id={"screening-detail-" + question.id}>Keterangan <span>(opsional)</span></span>
                  <textarea
                    name={question.id + "-detail"}
                    value={note}
                    aria-labelledby={"screening-detail-" + question.id + " screening-" + question.id}
                    rows={2}
                    maxLength={1000}
                    onChange={(event) => {
                      const value = event.target.value;
                      if (edit) {
                        setEdit({ ...edit, note: value });
                      } else {
                        setDetails((previous) => ({ ...previous, [question.id]: value }));
                        setConsent(false);
                      }
                    }}
                  />
                </label>
              )}
              {showRequired && <p className="resident-invalid" id="screening-required" role="alert">Pilih Ya atau Tidak.</p>}
            </fieldset>
          ) : (
            <>
              <h2 tabIndex={-1} ref={(element) => { activeHeading.current = element; }}>Kirim jawaban Anda</h2>
              {guestContinue ? (
                <p className="screening-description">Masuk atau daftar untuk melanjutkan. Setelah jawaban dikirim, petugas dapat meninjau skrining dan menghubungi Anda.</p>
              ) : (
                <>
                  <p className="screening-description">Petugas menggunakan jawaban ini untuk menindaklanjuti skrining. Diagnosis TB ditetapkan melalui pemeriksaan oleh tenaga kesehatan.</p>
                  <button
                    type="button"
                    className="screening-review-button"
                    aria-labelledby="screening-review-label"
                    aria-describedby="screening-review-count"
                    ref={reviewButton}
                    disabled={busy}
                    onClick={() => {
                      nextFocus.current = "heading";
                      setShowRequired(false);
                      setReviewUpdated(false);
                      setReviewing(true);
                    }}
                  >
                    <ListChecks size={21} aria-hidden="true" />
                    <span>
                      <span id="screening-review-label">Periksa jawaban</span>
                      <small id="screening-review-count">{questionCount}</small>
                    </span>
                    <ChevronRight size={18} aria-hidden="true" />
                  </button>
                  <label className="screening-consent">
                    <input type="checkbox" checked={consent} disabled={busy} aria-invalid={showRequired || undefined}
                      aria-describedby={showRequired ? "screening-required" : undefined}
                      onChange={(event) => { setConsent(event.target.checked); setShowRequired(false); }} />
                    <span>Saya setuju jawaban dan data kontak saya dapat dilihat oleh petugas Puskesmas dan kader desa saya untuk menindaklanjuti skrining.</span>
                  </label>
                  {showRequired && <p className="resident-invalid" id="screening-required" role="alert">Berikan persetujuan untuk mengirim jawaban.</p>}
                  <Feedback message={message} error />
                </>
              )}
            </>
          )}
          <div className="screening-actions">
            {edit ? (
              <button type="button" className="button button-secondary" onClick={finishEdit}>Batal</button>
            ) : (step > 0 || onBack) && (
              <button type="button" className="button button-secondary screening-back" aria-label={step ? "Kembali" : "Kembali ke riwayat"}
                title={step ? "Kembali" : "Kembali ke riwayat"} disabled={busy} onClick={back}>
                <ArrowLeft size={19} aria-hidden="true" />
              </button>
            )}
            <button type="submit" className="button button-primary" disabled={busy}>
              {edit && <Check size={17} aria-hidden="true" />}
              {edit ? "Terapkan" : busy ? "Mengirim…" : question ? "Lanjut" : guestContinue ? "Masuk untuk mengirim" : "Kirim skrining"}
              {!edit && (question || guestContinue ? <ArrowRight size={17} aria-hidden="true" /> : <Send size={17} aria-hidden="true" />)}
            </button>
          </div>
          {edit && <p className="screening-edit-hint">Perubahan hanya berlaku pada draf.</p>}
        </div>
      )}
    </form>
  );
}

function ReminderList({ reminders, shownVisits, submitAction }: {
  reminders: Reminder[];
  shownVisits: Appointment[];
  submitAction: SubmitAction;
}) {
  const [expanded, setExpanded] = useState(false);
  const [working, setWorking] = useState("");
  const [message, setMessage] = useState("");
  const unread = reminders.filter((reminder) => !reminder.read).length;
  const urgent = reminders.filter(({ kind, id }) => kind === "overdue" || (kind === "appointment" && id.endsWith("-changed")));
  const urgentIds = new Set(urgent.map(({ id }) => id));
  const routine = reminders.filter(({ id }) => !urgentIds.has(id));
  const visitDetails = new Map<string, string>(shownVisits.map((visit) => {
    const key = appointmentReminderKey(visit);
    return [key, key];
  }));
  const detailLinks = new Map<string, string>();
  for (const reminder of [...urgent, ...routine]) {
    if (reminder.kind !== "appointment") continue;
    const key = reminder.id.replace(/-(changed|h1|h3)$/, "");
    const shownAt = visitDetails.get(key);
    if (shownAt) detailLinks.set(reminder.id, shownAt);
    else visitDetails.set(key, reminder.id);
  }

  async function markRead(reminderId: string) {
    setWorking(reminderId);
    setMessage("");
    try {
      await submitAction("read-reminder", { reminderId });
    } catch (caught) {
      setMessage(errorMessage(caught));
    } finally {
      setWorking("");
    }
  }

  function renderReminders(items: Reminder[]) {
    return (
      <ul className="resident-list resident-notice-list">
        {items.map((reminder) => (
          <li className="resident-notice" id={reminder.id} key={reminder.id}>
            <div className="resident-notice-details">
              <h3>{reminder.title}</h3>
              {reminder.kind === "overdue" && <time dateTime={reminder.date}>{formatVisitDate(reminder.date)}</time>}
              {detailLinks.has(reminder.id) ? (
                <a className="resident-notice-link" href={"#" + detailLinks.get(reminder.id)}>Lihat jadwal kontrol</a>
              ) : <p>{reminder.message}</p>}
            </div>
            {!reminder.read && (
              <button
                type="button"
                className="resident-button-text"
                disabled={Boolean(working)}
                onClick={() => void markRead(reminder.id)}
                aria-label={"Tandai dibaca: " + reminder.title + (reminder.kind === "appointment" ? ", " + formatDate(reminder.date, true) : "")}
              >
                {working === reminder.id ? "Menyimpan…" : "Tandai dibaca"}
              </button>
            )}
          </li>
        ))}
      </ul>
    );
  }

  return (
    <section className="resident-panel resident-reminders" aria-labelledby="resident-reminders">
      <div className="resident-reminder-header">
        <h2 id="resident-reminders"><Bell size={21} aria-hidden="true" /> Pengingat</h2>
        {unread > 0 && <Status>{unread} belum dibaca</Status>}
        {routine.length > 0 && (
          <button type="button" className="resident-icon-button" aria-expanded={expanded} aria-controls="resident-reminder-routine"
            aria-label={expanded ? "Sembunyikan pengingat" : "Tampilkan pengingat"}
            title={expanded ? "Sembunyikan pengingat" : "Tampilkan pengingat"}
            onClick={() => setExpanded(!expanded)}>
            <ChevronDown size={19} aria-hidden="true" />
          </button>
        )}
      </div>
      {urgent.length > 0 && renderReminders(urgent)}
      {routine.length > 0 && <div id="resident-reminder-routine" hidden={!expanded}>{renderReminders(routine)}</div>}
      {reminders.length === 0 && <p>Belum ada pengingat.</p>}
      <Feedback message={message} error />
    </section>
  );
}

function currentCourse(care: CareCase) {
  return care.activated && !care.converted && !needsClinicFollowup(care) && care.status !== "completed";
}

function canRecordToday(care: CareCase, today: string) {
  return care.status !== "lost_to_follow_up" && currentCourse(care) && Boolean(care.startDate && today >= care.startDate) &&
    (!care.firstDoseDate || !care.endDate || today <= care.endDate);
}

const earlierDoseLabels = {
  ready: "Siap dicatat",
  pending: "Menunggu verifikasi petugas",
  missed: "Dosis terlewat",
};

type DoseState = keyof typeof earlierDoseLabels | "taken" | "scheduled" | "unknown" | "outside";

const doseLabels: Record<DoseState, string> = {
  ...earlierDoseLabels,
  taken: "Sudah diminum",
  scheduled: "Terjadwal",
  unknown: "Dosis belum tercatat",
  outside: "Di luar periode pengobatan",
};

function isEarlierDoseStatus(state: DoseState): state is keyof typeof earlierDoseLabels {
  return state === "ready" || state === "pending" || state === "missed";
}

function courseDayState(date: string, recorded: Set<string>, missed: Set<string>, unlocked: Set<string>, overdue: Set<string>): DoseState {
  if (recorded.has(date)) return "taken";
  if (missed.has(date)) return "missed";
  if (unlocked.has(date)) return "ready";
  return overdue.has(date) ? "pending" : "unknown";
}

function DoseMark({ state, size = 16 }: { state: DoseState; size?: number }) {
  const Icon = state === "taken" ? Check : state === "ready" ? PencilLine : state === "pending" ? Clock3
    : state === "missed" ? X : state === "outside" ? Minus : null;
  if (Icon) return <Icon size={size} aria-hidden="true" />;
  return state === "scheduled" ? <span className="resident-dose-dot" aria-hidden="true" /> : null;
}

const shortWeekday = new Intl.DateTimeFormat("id-ID", { weekday: "short", timeZone: "UTC" });
const shortDay = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", timeZone: "UTC" });

function weekRange(first: string, last: string) {
  if (first.slice(0, 7) === last.slice(0, 7)) return `${Number(first.slice(8))}–${shortDay.format(calendarDate(last))}`;
  if (first.slice(0, 4) !== last.slice(0, 4)) return `${formatVisitDate(first)}–${formatVisitDate(last)}`;
  return `${shortDay.format(calendarDate(first))}–${shortDay.format(calendarDate(last))}`;
}

function TodayDose({ care, today, therapy, showCourseLabel, submitAction, onOpenCalendar }: {
  care: CareCase;
  today: string;
  therapy: string;
  showCourseLabel: boolean;
  submitAction: SubmitAction;
  onOpenCalendar: (target: CalendarTarget) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const recorded = new Set(care.doses.filter((dose) => dose.taken).map((dose) => dose.date));
  const missed = new Set(care.missedDates);
  const unlocked = new Set(care.allowedBackfillDates);
  const overdue = new Set(care.overdueDates);
  const taken = recorded.has(today);
  const start = care.firstDoseDate ?? care.startDate;
  const weekStart = offsetDays(today, -6);
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = offsetDays(weekStart, index);
    const state = courseDayState(date, recorded, missed, unlocked, overdue);
    if (state !== "unknown") return { date, state };
    if (date === today) return { date, state: "scheduled" as const };
    return { date, state: start && date >= start ? "unknown" as const : "outside" as const };
  });
  const earlierStatuses = days.filter(({ date, state }) => date < today && isEarlierDoseStatus(state));

  function openDate(date: string) {
    onOpenCalendar({ kind: care.kind, caseId: care.id, courseId: care.courseId, date });
  }
  async function logDose() {
    if (busy || taken || !canRecordToday(care, today)) return;
    setBusy(true);
    setError("");
    try {
      await submitAction("log-dose", { caseId: care.id, courseId: care.courseId, date: today, taken: true });
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="resident-today" aria-label={showCourseLabel ? "Obat hari ini · " + therapy : "Obat hari ini"}>
      <div className="resident-today-head">
        <div>
          <h3>Obat hari ini</h3>
          <p>{therapy}</p>
        </div>
        <span className="resident-week-range">{weekRange(weekStart, today)}</span>
      </div>
      <ol className="resident-week" aria-label="7 hari terakhir">
        {days.map(({ date, state }) => (
          <li key={date}>
            <button type="button" className="resident-week-day" data-state={state}
              aria-label={`${formatDate(date, true)} · ${doseLabels[state]}`} aria-current={date === today ? "date" : undefined}
              onClick={() => openDate(date)}>
              <span>{shortWeekday.format(calendarDate(date))}</span>
              <time dateTime={date}>{Number(date.slice(8))}</time>
              <span className="resident-dose-mark"><DoseMark state={state} /></span>
            </button>
          </li>
        ))}
      </ol>
      {taken ? (
        <p className="resident-today-recorded" role="status"><CircleCheck size={19} aria-hidden="true" />Sudah dicatat hari ini</p>
      ) : (
        <button className="button button-primary" type="button" disabled={busy} onClick={() => void logDose()}
          aria-label={showCourseLabel ? (busy ? "Menyimpan… · " : "Catat minum obat · ") + therapy : undefined}>
          <Check size={18} aria-hidden="true" />{busy ? "Menyimpan…" : "Catat minum obat"}
        </button>
      )}
      {earlierStatuses.length > 0 && (
        <ul className="resident-week-statuses" aria-label="Status dosis sebelumnya">
          {earlierStatuses.map(({ date, state }) => (
            <li key={date}>
              <button type="button" data-state={state} onClick={() => openDate(date)}>
                <span className="resident-dose-mark"><DoseMark state={state} /></span>
                <time dateTime={date}>{shortDay.format(calendarDate(date))}</time>
                <span>{doseLabels[state]}</span>
                <ChevronRight size={16} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <Feedback message={error} error />
    </section>
  );
}

function Overview({ workspace, onScreening, onOpenCalendar, submitAction }: Pick<ResidentProps, "workspace" | "submitAction"> & {
  onScreening: () => void;
  onOpenCalendar: (target: CalendarTarget) => void;
}) {
  const name = workspace.user?.name.trim();
  const currentCases = new Set(workspace.cases.filter((care) => !care.converted).map(({ id }) => id));
  const appointments = workspace.appointments
    .filter((entry) => currentCases.has(entry.caseId) && entry.status === "scheduled" && entry.date >= workspace.today)
    .sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));
  const todayVisits = appointments.filter((entry) => entry.date === workspace.today);
  const nextVisit = todayVisits.length === 0 ? appointments[0] : undefined;
  const shownVisits = nextVisit ? [nextVisit] : todayVisits;
  const courses = workspace.cases
    .filter((care) => canRecordToday(care, workspace.today))
    .sort((a, b) => a.id - b.id);
  const latest = [...workspace.screenings].sort((a, b) => b.submittedAt.localeCompare(a.submittedAt))[0];
  const awaiting = latest && (latest.status === "unexamined" || latest.status === "pending");
  const hasActivities = courses.length > 0 || shownVisits.length > 0;
  const firstScreening = !latest && workspace.cases.length === 0;
  const screeningUpdate = awaiting && (
    <section className="resident-screening-update" aria-labelledby="resident-overview-screening">
      <h2 id="resident-overview-screening"><ClipboardList size={20} aria-hidden="true" />Status skrining</h2>
      <strong>{screeningLabels[latest.status]}</strong>
      <p>Dikirim {formatSubmitted(latest.submittedAt)}</p>
      <button type="button" className="button resident-screening-history-link" onClick={onScreening}>
        Lihat riwayat <ChevronRight size={17} aria-hidden="true" />
      </button>
    </section>
  );

  return (
    <div className="resident-overview">
      <header className="resident-welcome">
        <div>
          <h1>Halo, {name || "Warga"}!</h1>
          <time dateTime={workspace.today}>{formatDate(workspace.today, true)}</time>
        </div>
        <LungMascot className="resident-welcome-mascot" />
      </header>
      <div className="resident-home-primary" data-with-primary={firstScreening || courses.length > 0}
        aria-label={nextVisit || !hasActivities ? undefined : "Hari ini"} role={nextVisit || !hasActivities ? undefined : "region"}>
        {(firstScreening || courses.length > 0) && (
          <div className="resident-home-today-cards">
            {firstScreening && (
              <section className="resident-home-intro">
                <span className="resident-icon"><ClipboardList size={23} aria-hidden="true" /></span>
                <h2>Skrining mandiri</h2>
                <p>Periksa gejala TB. Petugas Puskesmas akan meninjau jawaban Anda.</p>
                <button type="button" className="button button-primary" onClick={onScreening}>
                  Mulai skrining <ArrowRight size={18} aria-hidden="true" />
                </button>
              </section>
            )}
            {courses.map((care) => {
              const sameTherapy = courses.filter((entry) => entry.kind === care.kind);
              const name = care.kind === "contact" ? "Terapi pencegahan TB" : "Terapi OAT";
              const therapy = sameTherapy.length > 1 ? name + " · Periode " + (sameTherapy.indexOf(care) + 1) : name;
              return <TodayDose key={care.id + "-" + care.courseId} care={care} today={workspace.today} therapy={therapy}
                showCourseLabel={courses.length > 1} submitAction={submitAction} onOpenCalendar={onOpenCalendar} />;
            })}
          </div>
        )}
        <div className="resident-home-aside">
          {shownVisits.map((entry) => <HomeVisit key={entry.id} appointment={entry} today={workspace.today} />)}
          {screeningUpdate}
          <ReminderList reminders={workspace.reminders} shownVisits={shownVisits} submitAction={submitAction} />
        </div>
      </div>
    </div>
  );
}

function VisitDate({ appointment }: { appointment: Appointment }) {
  return (
    <time className="resident-visit-date" dateTime={appointment.date + (appointment.time ? "T" + appointment.time : "")}>
      {formatVisitDate(appointment.date)}{appointment.time && <> · <span>{formatVisitTime(appointment.time)}</span></>}
    </time>
  );
}

function HomeVisit({ appointment, today }: { appointment: Appointment; today: string }) {
  const { rescheduled, text: note, location } = readAppointmentNotes(appointment.notes);
  const title = appointment.date === today ? "Kontrol hari ini" : "Kontrol berikutnya";
  return (
    <section className="resident-next-visit" id={appointmentReminderKey(appointment)} aria-label={title}>
      <span className="resident-icon"><CalendarDays size={21} aria-hidden="true" /></span>
      <div>
        <h2>{title}</h2>
        <time className="resident-visit-date" dateTime={appointment.date + (appointment.time ? "T" + appointment.time : "")}>
          {appointment.time && <strong>{formatVisitTime(appointment.time)}</strong>}
          <span>{formatVisitDate(appointment.date)}</span>
        </time>
        <p className="resident-visit-location"><MapPin size={15} aria-hidden="true" />{location || "Konfirmasi lokasi dengan Puskesmas."}</p>
        {note && <p className="resident-visit-note">{note}</p>}
        {(rescheduled || appointment.scheduleVersion > 1) && <Status>Dijadwalkan ulang</Status>}
      </div>
    </section>
  );
}

function AppointmentRow({ appointment }: { appointment: Appointment }) {
  const { rescheduled, text: note, location } = readAppointmentNotes(appointment.notes);
  return (
    <div className="resident-appointment">
      <span className="resident-icon resident-icon-green"><CalendarDays size={20} aria-hidden="true" /></span>
      <div>
        <h3><VisitDate appointment={appointment} /></h3>
        <p><MapPin size={15} aria-hidden="true" />{location || "Konfirmasi lokasi dengan Puskesmas."}</p>
        {note && <p className="resident-visit-note">{note}</p>}
        {(rescheduled || appointment.scheduleVersion > 1) && appointment.status === "scheduled" && <Status>Dijadwalkan ulang</Status>}
        {appointment.status !== "scheduled" && <Status tone={appointment.status === "attended" ? "good" : "attn"}>{appointmentLabels[appointment.status]}</Status>}
      </div>
    </div>
  );
}

function Activation({ onActivate }: { onActivate: (code: string) => Promise<void> }) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function activate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!code.trim() || busy) return;
    setBusy(true);
    setMessage("");
    try {
      await onActivate(code.trim());
      setCode("");
    } catch (caught) {
      setMessage(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="resident-panel">
      <span className="resident-icon"><KeyRound size={22} aria-hidden="true" /></span>
      <div className="resident-heading">
        <h2>Aktifkan pemantauan</h2>
        <p>Gunakan nomor obat dari Puskesmas untuk membuka kalender dan jadwal kontrol.</p>
      </div>
      <form className="resident-code-form" onSubmit={activate}>
        <label className="resident-control">
          Nomor Obat
          <input
            name="treatment-code"
            value={code}
            onChange={(event) => setCode(event.target.value)}
            autoComplete="off"
            inputMode="numeric"
            pattern="[0-9]{4,20}"
            maxLength={20}
            spellCheck={false}
            required
          />
        </label>
        <button type="submit" className="button button-primary" disabled={busy || !code.trim()}>
          {busy ? "Memeriksa…" : "Aktifkan"}
        </button>
      </form>
      <Feedback message={message} error />
      <p>Belum punya nomor obat? Hubungi petugas Puskesmas.</p>
    </section>
  );
}

function daysForMonth(month: string) {
  const firstDay = calendarDate(month + "-01");
  const leading = (firstDay.getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(firstDay.getUTCFullYear(), firstDay.getUTCMonth() + 1, 0)).getUTCDate();
  return { leading, days };
}

function offsetMonth(month: string, offset: number) {
  const firstDay = calendarDate(month + "-01");
  firstDay.setUTCMonth(firstDay.getUTCMonth() + offset);
  return firstDay.toISOString().slice(0, 7);
}

function monthName(month: string) {
  return new Intl.DateTimeFormat("id-ID", { month: "long", year: "numeric", timeZone: "UTC" })
    .format(calendarDate(month + "-01"));
}

function DateVideo({ caseId, courseId, date, video, canUpload, refreshWorkspace }: {
  caseId: number;
  courseId: number | null;
  date: string;
  video?: MedicationVideo;
  canUpload: boolean;
  refreshWorkspace?: RefreshWorkspace;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [uploadedId, setUploadedId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const videoId = uploadedId ?? (video?.canPlay ? video.id : null);

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file || busy || !canUpload) return;
    if (file.type !== "video/mp4" || file.size > 2_000_000) {
      setMessage("Pilih video MP4 berukuran maksimal 2 MB.");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const form = new FormData();
      form.set("caseId", String(caseId));
      if (courseId !== null) form.set("courseId", String(courseId));
      form.set("date", date);
      form.set("file", file);
      const response = await fetch("/api/medication-videos", { method: "POST", body: form });
      const result = await response.json().catch(() => ({})) as { video?: { id: string }; error?: string };
      if (!response.ok || !result.video) throw new Error(result.error || "Video gagal diunggah. Silakan coba lagi.");
      setUploadedId(result.video.id);
      await refreshWorkspace?.().catch(() => undefined);
    } catch (caught) {
      setMessage(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  if (!video && !uploadedId && !canUpload) return null;

  return (
    <div className="resident-date-video">
      <h3><Video size={17} aria-hidden="true" />Video minum obat</h3>
      {video || uploadedId ? (
        <>
          <p role={uploadedId ? "status" : undefined}><Status tone="good">Sudah diunggah</Status></p>
          {videoId && (
            <video
              aria-label={"Video minum obat " + formatDate(date)}
              controls
              preload="none"
              src={"/api/medication-videos/" + encodeURIComponent(videoId)}
              onError={() => setMessage("Video gagal diputar. Muat ulang halaman dan coba lagi.")}
            />
          )}
        </>
      ) : (
        <form className="resident-stack" onSubmit={upload}>
          <p>Opsional. Video MP4 maksimal 2 MB.</p>
          <label className="resident-control">
            Pilih video
            <input type="file" accept="video/mp4" disabled={busy} onChange={(event) => {
              setFile(event.target.files?.[0] ?? null);
              setMessage("");
            }} />
          </label>
          <button type="submit" className="button button-secondary resident-self-start" disabled={!file || busy}>
            {busy ? "Mengunggah…" : "Unggah video"}
          </button>
        </form>
      )}
      <Feedback message={message} error />
    </div>
  );
}

export function DoseCalendar({ care, today, history, submitAction, refreshWorkspace, videoEnabled = false, initialDate }: {
  care: CareCase;
  today: string;
  history?: CourseHistory;
  submitAction?: SubmitAction;
  refreshWorkspace?: RefreshWorkspace;
  videoEnabled?: boolean;
  initialDate?: string;
}) {
  const course = history ?? care;
  const lastDay = history?.closedAt ? localDay(new Date(history.closedAt)) : care.completedDate;
  const lastScheduledDay = history || course.firstDoseDate ? course.endDate : null;
  const openingDate = initialDate ?? [today, lastDay, lastScheduledDay].filter((date): date is string => Boolean(date)).sort()[0];
  const [month, setMonth] = useState(openingDate.slice(0, 7));
  const [selected, setSelected] = useState(openingDate);
  const selectedHeading = useRef<HTMLHeadingElement>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState(false);
  const residentView = Boolean(submitAction);
  const { leading, days } = daysForMonth(month);
  const recorded = new Set(course.doses.filter((dose) => dose.taken).map((dose) => dose.date));
  const missed = new Set(course.missedDates);
  const overdue = new Set(history ? [] : care.overdueDates);
  const dosePaused = course.status === "lost_to_follow_up";
  const unlocked = new Set(history || dosePaused ? [] : care.allowedBackfillDates);
  const videoByDate = new Map(course.videos.map((video) => [video.date, video]));
  const firstDay = course.firstDoseDate ?? course.startDate;
  const canRead = (date: string) => recorded.has(date) || missed.has(date) || videoByDate.has(date) || unlocked.has(date) ||
    Boolean(firstDay && date >= firstDay && date <= today && (!lastScheduledDay || date <= lastScheduledDay) && (!lastDay || date <= lastDay));
  const canSelect = (date: string) => canRead(date) || (residentView && date === initialDate);
  const writable = Boolean(submitAction) && !history && !dosePaused && currentCourse(care);
  const taken = recorded.has(selected);
  const canBackfill = (date: string) => writable && !recorded.has(date) && date < today && unlocked.has(date);
  const canEdit = (date: string) => (writable && date === today && canRecordToday(care, today)) || canBackfill(date);
  const canEditSelected = canEdit(selected);
  const canUpload = videoEnabled && Boolean(refreshWorkspace) && !history && care.activated && !care.converted &&
    !needsClinicFollowup(care) && taken && !videoByDate.has(selected) && (!care.endDate || selected <= care.endDate);
  const monthMatches = selected.startsWith(month);
  const selectedState = courseDayState(selected, recorded, missed, unlocked, overdue);
  const shownState = !canRead(selected) ? "outside" : selectedState;
  const hasPending = [...overdue].some((date) => !recorded.has(date) && !missed.has(date) && !unlocked.has(date));

  useEffect(() => {
    if (initialDate) selectedHeading.current?.focus();
  }, [initialDate]);

  function selectDate(date: string, keyboard: boolean) {
    setSelected(date);
    setMessage("");
    // The resident's action sits above the grid. Tab from its heading reaches the dose button.
    if (keyboard && canEdit(date)) requestAnimationFrame(() => selectedHeading.current?.focus());
  }

  function moveMonth(offset: number) {
    setMonth(offsetMonth(month, offset));
    setMessage("");
  }

  async function save(taken: boolean) {
    if (!submitAction || busy || !canEditSelected) return;
    setBusy(true);
    setError(false);
    setMessage("");
    try {
      await submitAction("log-dose", { caseId: care.id, courseId: care.courseId, date: selected, taken });
      setMessage(taken ? "Catatan minum obat disimpan." : "Catatan minum obat dibatalkan.");
    } catch (caught) {
      setError(true);
      setMessage(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  const selectedDay = (
    <div className="resident-calendar-action">
      {monthMatches && canSelect(selected) ? (
        <>
          <h3 ref={selectedHeading} tabIndex={-1} aria-live="polite">{formatDate(selected, true)}</h3>
          <p className="resident-date-summary" data-state={shownState}>
            {residentView && <span className="resident-dose-mark"><DoseMark state={shownState} /></span>}
            {taken ? "Sudah diminum."
              : shownState === "missed" ? "Dosis terlewat. Dikonfirmasi petugas."
              : canBackfill(selected) ? "Dosis terverifikasi. Siap dicatat."
              : residentView && shownState === "outside" ? "Di luar periode pengobatan."
              : writable && shownState === "pending" ? "Menunggu verifikasi petugas."
              : "Dosis belum tercatat."}
          </p>
          {canEditSelected && (
            <button
              type="button"
              className={"button " + (taken ? "button-secondary" : "button-primary")}
              disabled={busy}
              onClick={() => void save(!taken)}
            >
              {!taken && residentView && <Check size={17} aria-hidden="true" />}
              {busy ? "Menyimpan…" : taken ? "Batalkan tanda" : "Tandai sudah minum"}
            </button>
          )}
        </>
      ) : <p>Pilih tanggal untuk melihat catatan dosis.</p>}
      <Feedback message={message} error={error} />
    </div>
  );

  return (
    <section className="resident-panel resident-calendar-sheet" aria-label="Kalender minum obat" data-resident-calendar={residentView}>
      {residentView && <h2>Kalender minum obat</h2>}
      {dosePaused && !history && submitAction && (
        <p className="resident-alert">Pencatatan dosis dijeda oleh petugas. Jadwal kontrol tetap tersedia.</p>
      )}
      {residentView && selectedDay}
      <div className="resident-calendar-head">
        <h2 aria-live="polite">{monthName(month)}</h2>
        <button type="button" className="resident-icon-button" aria-label="Bulan sebelumnya" title="Bulan sebelumnya" disabled={busy} onClick={() => moveMonth(-1)}>
          <ChevronLeft size={19} aria-hidden="true" />
        </button>
        <button type="button" className="resident-icon-button" aria-label="Bulan berikutnya" title="Bulan berikutnya" disabled={busy} onClick={() => moveMonth(1)}>
          <ChevronRight size={19} aria-hidden="true" />
        </button>
      </div>
      <div className="resident-calendar-scroller"><div className="resident-calendar">
        {weekdays.map((weekday) => <span className="resident-weekday" key={weekday} aria-hidden="true">{weekday}</span>)}
        {Array.from({ length: leading }, (_, index) => <span key={"gap-" + index} aria-hidden="true" />)}
        {Array.from({ length: days }, (_, index) => {
          const date = month + "-" + String(index + 1).padStart(2, "0");
          const isToday = date === today;
          const isSelected = selected === date;
          const scheduled = !history && date >= today && canRecordToday(care, date) &&
            (Boolean(care.firstDoseDate) || date === today);
          const status = courseDayState(date, recorded, missed, unlocked, overdue);
          const state = status !== "unknown" ? status : scheduled ? "scheduled" : date <= today && !canRead(date) ? "outside" : "unknown";
          const appearance = state === "missed" && !residentView ? "pending" : state;
          const marker = (state === "unknown" && (!residentView || date > today)) || (state === "outside" && !residentView) ? ""
            : state === "pending" && !residentView ? ", belum tercatat" : ", " + doseLabels[state].toLocaleLowerCase("id-ID");
          return (
            <button
              type="button"
              className={["resident-day", isToday ? "current" : "", appearance].filter(Boolean).join(" ")}
              key={date}
              disabled={busy || !canSelect(date)}
              aria-label={formatDate(date, true) + marker + (isSelected ? ", tanggal dipilih" : "")}
              data-selected={isSelected}
              aria-current={isToday ? "date" : undefined}
              onClick={(event) => selectDate(date, event.detail === 0)}
            >
              <span>{index + 1}</span>
              <span className={residentView ? "resident-day-symbol resident-dose-mark" : "resident-day-symbol"} data-state={state} aria-hidden="true">
                {residentView ? state !== "outside" && <DoseMark state={state} size={14} />
                  : state === "taken" ? <Check size={12} /> : state === "missed" ? <X size={12} /> : state === "ready" ? <Plus size={12} />
                  : state === "pending" ? <Minus size={12} /> : state === "scheduled" ? <Circle size={6} /> : null}
              </span>
            </button>
          );
        })}
      </div>
      </div>
      {!residentView && selectedDay}
      <div className="resident-legend resident-caption">
        <span><i className="resident-legend-square current" />Hari ini</span>
        <span><Circle size={8} aria-hidden="true" />Terjadwal</span>
        <span className="resident-legend-taken"><Check size={14} aria-hidden="true" />Sudah diminum</span>
        {residentView ? hasPending && <span className="resident-legend-attn"><Clock3 size={14} aria-hidden="true" />Menunggu verifikasi petugas</span>
          : <span className="resident-legend-attn"><Minus size={14} aria-hidden="true" />Belum tercatat</span>}
        {unlocked.size > 0 && <span>{residentView ? <PencilLine size={14} aria-hidden="true" /> : <Plus size={14} aria-hidden="true" />}Siap dicatat</span>}
        {missed.size > 0 && <span className="resident-legend-attn"><X size={14} aria-hidden="true" />Dosis terlewat</span>}
      </div>
      {videoEnabled && monthMatches && canRead(selected) && (
        <DateVideo
          key={selected}
          caseId={care.id}
          courseId={history?.id ?? care.courseId}
          date={selected}
          video={videoByDate.get(selected)}
          canUpload={canUpload}
          refreshWorkspace={refreshWorkspace}
        />
      )}
    </section>
  );
}

function SideEffects({ care, today, canReport, submitAction }: {
  care: CareCase;
  today: string;
  canReport: boolean;
  submitAction: SubmitAction;
}) {
  const [symptoms, setSymptoms] = useState("");
  const [onsetDate, setOnsetDate] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState(false);

  async function report(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !canReport) return;
    if (!symptoms.trim()) {
      setError(true);
      setMessage("Isi gejala yang Anda alami.");
      return;
    }
    setBusy(true);
    setError(false);
    setMessage("");
    try {
      await submitAction("create-side-effect", { caseId: care.id, courseId: care.courseId, onsetDate, symptoms: symptoms.trim() });
      setSymptoms("");
      setOnsetDate("");
      setMessage("Laporan efek samping dikirim.");
    } catch (caught) {
      setError(true);
      setMessage(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  if (!canReport && care.sideEffects.length === 0) return null;

  return (
    <section className="resident-panel" aria-labelledby="resident-side-effects">
      <h2 id="resident-side-effects">Efek samping</h2>
      {canReport && (
        <details className="resident-disclosure">
          <summary>Laporkan efek samping</summary>
          <form className="resident-stack resident-report-form" onSubmit={report}>
            <label className="resident-control">
              Gejala yang dialami
              <textarea value={symptoms} required rows={3} maxLength={2000}
                onChange={(event) => setSymptoms(event.target.value)} />
            </label>
            <label className="resident-control">
              Tanggal mulai gejala
              <input type="date" required value={onsetDate} min={care.firstDoseDate ?? undefined} max={today}
                onChange={(event) => setOnsetDate(event.target.value)} />
            </label>
            <button type="submit" className="button button-primary resident-self-start" disabled={busy}>
              {busy ? "Mengirim…" : "Kirim laporan"}
            </button>
          </form>
        </details>
      )}
      <Feedback message={message} error={error} />
      {care.sideEffects.length > 0 && (
        <ul className="resident-list">
          {care.sideEffects.map((entry) => (
            <li className="resident-report" key={entry.id}>
              <div><Status tone={entry.status === "resolved" ? "good" : ""}>{reportLabels[entry.status]}</Status></div>
              {entry.onsetDate && <p>Mulai {formatDate(entry.onsetDate)}</p>}
              {entry.symptoms && <p className="resident-report-symptoms">{entry.symptoms}</p>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function ActiveCare({
  care,
  today,
  appointments,
  history,
  submitAction,
  refreshWorkspace,
  videoEnabled,
  initialDate,
}: {
  care: CareCase;
  today: string;
  appointments: Appointment[];
  history?: CourseHistory;
  submitAction: SubmitAction;
  refreshWorkspace: RefreshWorkspace;
  videoEnabled: boolean;
  initialDate?: string;
}) {
  const course = history ?? care;
  const nextAppointments = [...(history?.appointments ?? appointments.filter((entry) => entry.caseId === care.id))]
    .sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));
  const canReport = !history && currentCourse(care) && Boolean(care.firstDoseDate);
  const readOnly = Boolean(history) || care.converted || care.status === "completed";
  const dosePaused = !history && care.status === "lost_to_follow_up";
  const statusLabel = treatmentStatus(care, history);
  const firstDay = course.firstDoseDate ?? course.startDate;
  const finishDate = (!history ? care.completedDate : null) ?? course.endDate;
  const verified = new Set([...care.missedDates, ...care.allowedBackfillDates]);
  const pendingCount = care.overdueDates.filter((date) => !verified.has(date)).length;

  return (
    <div className="resident-grid resident-care-layout">
      <DoseCalendar care={care} today={today} history={history} submitAction={submitAction} refreshWorkspace={refreshWorkspace}
        videoEnabled={videoEnabled} initialDate={initialDate} />
      <div className="resident-stack">
        <section className="resident-panel">
          <div className="resident-section-head">
            <h2>Status pemantauan</h2>
            <Status tone={care.converted || history ? "" : treatmentTone(course.status)}>{statusLabel}</Status>
          </div>
          {(history || care.converted) && <p>Periode ada di riwayat.</p>}
          {!readOnly && !dosePaused && care.readyToComplete && <p className="resident-ready">Semua dosis tercatat. Menunggu konfirmasi petugas.</p>}
          {!readOnly && !dosePaused && pendingCount > 0 && (
            <p className="resident-alert">
              {pendingCount} dosis belum tercatat. Petugas akan memverifikasi dosis sebelumnya. Dosis hari ini tetap bisa dicatat.
            </p>
          )}
          {!readOnly && !dosePaused && care.missedDates.length > 0 && (
            <p className="resident-alert">Dosis terlewat dikonfirmasi petugas. Status Mengulang sampai periode baru dimulai.</p>
          )}
          <dl className="resident-care-dates">
            {!history && care.kind === "patient" && <div><dt>Diagnosis</dt><dd>{care.diagnosis ? diagnosisLabels[care.diagnosis] : "Belum diklasifikasikan"}</dd></div>}
            <div><dt>{course.firstDoseDate ? "Dosis pertama" : "Jadwal mulai"}</dt><dd>{firstDay ? formatDate(firstDay) : "Belum ditetapkan"}</dd></div>
            <div><dt>{!history && care.completedDate ? "Tuntas" : "Dosis terakhir terjadwal"}</dt><dd>{finishDate ? formatDate(finishDate) : "Belum ditetapkan"}</dd></div>
            {history?.closedAt && <div><dt>Periode ditutup</dt><dd>{formatDate(localDay(new Date(history.closedAt)))}</dd></div>}
          </dl>
          {course.treatmentNotes && <p>{course.treatmentNotes}</p>}
        </section>
        <section className="resident-panel">
          <h2>Jadwal kontrol</h2>
          {nextAppointments.length > 0 ? (
            <ul className="resident-list resident-appointments">
              {nextAppointments.map((entry) => <li key={entry.id}><AppointmentRow appointment={entry} /></li>)}
            </ul>
          ) : <p>Belum ada jadwal kontrol.</p>}
        </section>
        <SideEffects care={care} today={today} canReport={canReport} submitAction={submitAction} />
      </div>
    </div>
  );
}

function ContactStatus({ cases }: { cases: CareCase[] }) {
  if (cases.length === 0) return null;

  return (
    <section className="resident-panel" aria-labelledby="resident-contact-status">
      <h2 id="resident-contact-status">Status kontak erat</h2>
      <ul className="resident-list">
        {cases.map((care) => (
          <li key={care.id} className="resident-contact-status">
            {cases.length > 1 && <p>Terdaftar {formatSubmitted(care.createdAt)}</p>}
            <dl className="resident-care-dates">
              <div><dt>Hasil pemeriksaan</dt><dd><Status tone={care.assessment === "negative" ? "good" : care.assessment === "positive" ? "attn" : ""}>{assessmentLabels[care.assessment]}</Status></dd></div>
              <div><dt>Status TPT</dt><dd><Status tone={care.converted ? "" : treatmentTone(care.status)}>{treatmentStatus(care)}</Status></dd></div>
            </dl>
            {needsClinicFollowup(care) && <p className="resident-alert">Perlu tindak lanjut. Hubungi Puskesmas untuk arahan pengobatan.</p>}
            {care.convertedCaseId && <a className="resident-button-text" href="/ruang?tab=treatment">Lihat terapi OAT <ChevronRight size={16} aria-hidden="true" /></a>}
          </li>
        ))}
      </ul>
    </section>
  );
}

// Keep the dashboard selection in this history entry, out of shared URLs.
function openingTarget(workspace: Workspace, kind: CareCase["kind"]): CalendarTarget | null {
  const entry = window.history.state?.prabuDose;
  if (!entry || entry.userId !== workspace.user?.id || entry.kind !== kind) return null;
  const date = entry.date;
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date) || date > workspace.today || date < offsetDays(workspace.today, -6)) return null;
  return workspace.cases.some((care) =>
    care.id === entry.caseId && care.courseId === entry.courseId && care.kind === kind && care.activated,
  ) ? entry : null;
}

function Treatment({
  kind,
  workspace,
  submitAction,
  refreshWorkspace,
}: {
  kind: CareCase["kind"];
  workspace: Workspace;
  submitAction: SubmitAction;
  refreshWorkspace: RefreshWorkspace;
}) {
  const [target] = useState(() => openingTarget(workspace, kind));
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [activationMessage, setActivationMessage] = useState("");
  const [claimOpen, setClaimOpen] = useState(false);
  const cases = workspace.cases.filter((care) => care.kind === kind);
  const activated = cases.filter((care) => care.activated || (care.converted && care.courseId)).sort((a, b) => {
    const statusOrder = (care: CareCase) => (care.converted || care.status === "completed" ? 1 : 0);
    return statusOrder(a) - statusOrder(b) || b.createdAt.localeCompare(a.createdAt);
  });
  const courses = [
    ...activated.map((care) => ({ id: String(care.id), care, history: undefined })),
    ...cases.flatMap((care) => care.courseHistory.map((history) => ({ id: "history-" + history.id, care, history }))),
  ];
  const targeted = target && selectedId === null
    ? courses.find(({ care, history }) => !history && care.id === target.caseId && care.courseId === target.courseId)
    : undefined;
  const selected = courses.find(({ id }) => id === selectedId) ?? targeted ?? courses[0];
  const initialDate = targeted ? target?.date : undefined;
  const awaitingActivation = kind === "patient" && !activated.length ? cases[0] : undefined;
  const unactivatedFollowup = cases.some((care) => !care.activated && needsClinicFollowup(care));

  async function activateCourse(code: string) {
    const previousIds = new Set(activated.map((care) => care.id));
    const next = await submitAction("activate-treatment", { code, kind });
    const linked = next.cases.find((care) => care.kind === kind && care.activated && !previousIds.has(care.id));
    if (!linked) throw new Error("Nomor obat ini sudah aktif.");
    setSelectedId(String(linked.id));
    setClaimOpen(false);
    setActivationMessage("Pemantauan berhasil diaktifkan.");
  }

  return (
    <div className="resident-stack resident-treatment">
      {target && <button type="button" className="resident-button-text resident-back-link" onClick={() => window.history.back()}>
        <ArrowLeft size={18} aria-hidden="true" />Kembali ke Beranda
      </button>}
      <header className="resident-care-title">
        <span className="resident-icon"><Pill size={24} aria-hidden="true" /></span>
        <div className="resident-heading">
          <h1>{kind === "patient" ? "Pemantauan obat TB" : "Kontak erat TB"}</h1>
          <p>{kind === "patient" ? "Terapi OAT" : "Terapi pencegahan TB (TPT) dan jadwal kontrol."}</p>
        </div>
      </header>
      <Feedback message={activationMessage} />
      {kind === "contact" && !target && <ContactStatus cases={cases} />}
      {awaitingActivation && (
        <section className="resident-panel" aria-label="Status pemantauan">
          <div className="resident-section-head"><h2>Terapi OAT</h2><Status tone={treatmentTone(awaitingActivation.status)}>{treatmentStatus(awaitingActivation)}</Status></div>
          <dl className="resident-care-dates">
            <div><dt>Diagnosis</dt><dd>{awaitingActivation.diagnosis ? diagnosisLabels[awaitingActivation.diagnosis] : "Belum diklasifikasikan"}</dd></div>
          </dl>
        </section>
      )}
      {courses.length > 1 && selected && (
        <label className="resident-control resident-course-picker">
          Periode pengobatan
          <select value={selected.id} onChange={(event) => setSelectedId(event.target.value)}>
            {courses.map(({ id, care, history }) => {
              const course = history ?? care;
              const firstDay = course.firstDoseDate ?? course.startDate;
              const label = (history || care.converted ? "Riwayat · " : "") + (firstDay ? formatDate(firstDay) : "Periode " + care.id);
              return <option key={id} value={id}>{label} ({treatmentStatus(care, history)})</option>;
            })}
          </select>
        </label>
      )}
      {selected && (
        <ActiveCare
          key={selected.history ? selected.id : `${selected.id}-${selected.care.courseId}-${initialDate ?? ""}`}
          care={selected.care}
          history={selected.history}
          today={workspace.today}
          appointments={workspace.appointments}
          submitAction={submitAction}
          refreshWorkspace={refreshWorkspace}
          videoEnabled={workspace.videoEnabled}
          initialDate={initialDate}
        />
      )}
      {kind === "contact" && target && <ContactStatus cases={cases} />}
      {selected || unactivatedFollowup ? (
        <div className="resident-activation-tools">
          <button
            className={claimOpen ? "resident-icon-button" : "resident-button-text"}
            type="button"
            aria-expanded={claimOpen}
            aria-controls="resident-activation-panel"
            aria-label={claimOpen ? "Tutup formulir nomor obat" : undefined}
            title={claimOpen ? "Tutup formulir nomor obat" : undefined}
            onClick={() => {
              setClaimOpen(!claimOpen);
              setActivationMessage("");
            }}
          >
            {claimOpen ? <X size={19} aria-hidden="true" /> : <><KeyRound size={17} aria-hidden="true" />Aktifkan nomor obat lain</>}
          </button>
          <div id="resident-activation-panel" hidden={!claimOpen}>
            {claimOpen && <Activation onActivate={activateCourse} />}
          </div>
        </div>
      ) : <Activation onActivate={activateCourse} />}
    </div>
  );
}

export function ResidentWorkspace({ active, workspace, submitAction, refreshWorkspace, navigate, screeningDraft, onScreeningSent }: ResidentProps) {
  const hasHistory = workspace.screenings.length > 0;
  const [view, setView] = useState<"history" | "new" | "draft" | "paused" | "sent">(() => {
    if (screeningDraft && Object.keys(screeningDraft.answers).length) return "draft";
    return hasHistory ? "history" : "new";
  });
  const showingScreening = active === "screening";
  const showForm = view === "new" || view === "draft" || (!hasHistory && view !== "sent");
  const historyView = view === "draft" || view === "paused" ? "paused" : "history";
  const title = useRef<HTMLHeadingElement>(null);

  // Only a draft with answers should take precedence over history on the next visit.
  if (!showingScreening && hasHistory && (view === "new" || view === "sent")) {
    setView("history");
  }

  function openScreening() {
    if (hasHistory) setView(historyView);
    navigate("screening");
  }

  function openCalendar(target: CalendarTarget) {
    const tab = target.kind === "patient" ? "treatment" : "contacts";
    window.history.pushState({ prabuDose: { ...target, userId: workspace.user?.id } }, "", "/ruang?tab=" + tab);
  }

  function changeView(next: typeof view) {
    setView(next);
    title.current?.focus();
    title.current?.scrollIntoView({ block: "start" });
  }

  return (
    <div className={active === "education" ? undefined : "resident"}>
      {active === "education" && <Education embedded />}
      {active === "overview" && <Overview workspace={workspace} onScreening={openScreening} onOpenCalendar={openCalendar} submitAction={submitAction} />}
      <div className="resident-screening-layout" hidden={!showingScreening}>
        {showingScreening && <h1 ref={title} tabIndex={-1}>Skrining mandiri</h1>}
        {(showForm || view === "paused") && (
          <ScreeningForm
            visible={showingScreening && showForm}
            workspace={workspace}
            introduction={screeningIntroduction}
            submitAction={submitAction}
            draftAnswers={screeningDraft}
            onStart={view === "draft" ? undefined : () => setView("draft")}
            onBack={hasHistory ? () => changeView(historyView) : undefined}
            onSent={() => {
              onScreeningSent?.();
              changeView("sent");
            }}
          />
        )}
        {showingScreening && !showForm && (
          <>
            {view === "sent" && (
              <section className="resident-screening-sent" role="status">
                <CircleCheck size={22} aria-hidden="true" />
                <div>
                  <h2>Skrining berhasil dikirim</h2>
                  <p>Petugas Puskesmas akan meninjau jawaban Anda.</p>
                </div>
              </section>
            )}
            {hasHistory && <ScreeningHistory screenings={workspace.screenings} />}
            <button type="button" className="button button-primary screening-start" onClick={() => changeView(view === "paused" ? "draft" : "new")}>
              {view === "paused" ? "Lanjutkan skrining" : "Isi skrining baru"} <ArrowRight size={18} aria-hidden="true" />
            </button>
          </>
        )}
      </div>
      {(active === "treatment" || active === "contacts") && (
        <Treatment key={active} kind={active === "treatment" ? "patient" : "contact"} workspace={workspace} submitAction={submitAction}
          refreshWorkspace={refreshWorkspace} />
      )}
    </div>
  );
}
