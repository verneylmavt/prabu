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
  Minus,
  ClipboardList,
  KeyRound,
  Pill,
  MapPin,
  Plus,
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
import { localDay } from "../lib/server/calendar";
import { appointmentReminderKey, formatVisitDate, formatVisitTime } from "../lib/visit-time";
import "./resident.css";

export type ResidentSection = "overview" | "screening" | "treatment" | "contacts" | "education";

type SubmitAction = (action: string, fields?: Record<string, unknown>) => Promise<Workspace>;
type RefreshWorkspace = () => Promise<Workspace>;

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
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState(false);
  const [showRequired, setShowRequired] = useState(false);
  const activeHeading = useRef<HTMLElement | null>(null);
  const focusNextStep = useRef(false);
  const question = questions[step];

  useEffect(() => {
    if (focusNextStep.current) {
      focusNextStep.current = false;
      activeHeading.current?.focus();
    }
  }, [step]);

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

  async function advance(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (question) {
      if (typeof answers[question.id] !== "boolean") {
        setShowRequired(true);
        return;
      }
      setShowRequired(false);
      focusNextStep.current = true;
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
    if (busy || !submitAction) return;
    setBusy(true);
    setError(false);
    setMessage("");
    try {
      await submitAction("submit-screening", { ...currentDraft(), consent: true });
      onSent?.();
    } catch (caught) {
      setError(true);
      setMessage(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  // Keep answers in this tab's memory while the resident checks another view.
  if (!visible) return null;
  if (questions.length === 0) return <section className="resident-panel"><p>Formulir skrining belum tersedia.</p></section>;

  return (
    <form className="resident-panel resident-form resident-screening-form" onSubmit={advance}>
      {guestContinue && question && (
        <p className="account-switch guest-signin">
          <button type="button" onClick={() => guestContinue(currentDraft())}>Masuk</button>
        </p>
      )}
      {step === 0 && introduction && <p className="resident-screening-intro">{introduction}</p>}
      <div className="resident-progress">
        <span className="resident-caption" aria-live="polite">
          {question ? "Pertanyaan " + (step + 1) + " dari " + questions.length : "Persetujuan pengiriman"}
        </span>
        <progress value={Math.min(step + 1, questions.length)} max={questions.length} aria-label="Kemajuan skrining" />
      </div>
      {question ? (
        <fieldset key={question.id} className="resident-question">
          <legend id={"screening-" + question.id} tabIndex={-1} ref={(element) => { activeHeading.current = element; }}>{question.text}</legend>
          {[true, false].map((answer) => (
            <label className="resident-answer" key={String(answer)}>
              <input
                type="radio"
                name={question.id}
                value={String(answer)}
                checked={answers[question.id] === answer}
                aria-describedby={showRequired && typeof answers[question.id] !== "boolean" ? "screening-required" : undefined}
                onChange={() => {
                  onStart?.();
                  setAnswers((previous) => ({ ...previous, [question.id]: answer }));
                  setShowRequired(false);
                }}
              />
              <span>{answer ? "Ya" : "Tidak"}</span>
            </label>
          ))}
          {answers[question.id] && (
            <label className="resident-control">
              <span id={"screening-detail-" + question.id}>Keterangan <span className="resident-caption">(opsional)</span></span>
              <textarea
                name={question.id + "-detail"}
                value={details[question.id] ?? ""}
                aria-labelledby={"screening-detail-" + question.id + " screening-" + question.id}
                rows={2}
                maxLength={1000}
                onChange={(event) => {
                  const value = event.target.value;
                  setDetails((previous) => ({ ...previous, [question.id]: value }));
                }}
              />
            </label>
          )}
          {showRequired && typeof answers[question.id] !== "boolean" && (
            <p className="resident-invalid" id="screening-required" role="alert">Pilih Ya atau Tidak.</p>
          )}
        </fieldset>
      ) : guestContinue ? (
        <div className="resident-stack">
          <h2 tabIndex={-1} ref={(element) => { activeHeading.current = element; }}>Kirim jawaban Anda</h2>
          <p>Masuk atau daftar untuk melanjutkan. Setelah jawaban dikirim, petugas dapat meninjau skrining dan menghubungi Anda.</p>
        </div>
      ) : (
        <div className="resident-stack">
          <h2 tabIndex={-1} ref={(element) => { activeHeading.current = element; }}>Kirim jawaban Anda</h2>
          <p>Petugas menggunakan jawaban ini untuk menindaklanjuti skrining. Diagnosis TB ditetapkan melalui pemeriksaan oleh tenaga kesehatan.</p>
          <label className="resident-consent">
            <input type="checkbox" checked={consent} aria-invalid={showRequired || undefined}
              aria-describedby={showRequired ? "screening-required" : undefined}
              onChange={(event) => { setConsent(event.target.checked); setShowRequired(false); }} />
            <span>Saya setuju jawaban dan data kontak saya dapat dilihat oleh petugas Puskesmas dan kader desa saya untuk menindaklanjuti skrining.</span>
          </label>
          {showRequired && <p className="resident-invalid" id="screening-required" role="alert">Berikan persetujuan untuk mengirim jawaban.</p>}
        </div>
      )}
      <Feedback message={message} error={error} />
      <div className="resident-actions resident-screening-actions">
        {(step > 0 || onBack) && (
          <button type="button" className="button button-secondary screening-back" aria-label={step ? "Kembali" : "Kembali ke riwayat"}
            title={step ? "Kembali" : "Kembali ke riwayat"} disabled={busy} onClick={() => {
              setShowRequired(false);
              setMessage("");
              if (!step) {
                onBack?.();
                return;
              }
              focusNextStep.current = true;
              setStep(step - 1);
            }}>
            <ArrowLeft size={20} aria-hidden="true" />
          </button>
        )}
        <button
          type="submit"
          className="button button-primary"
          disabled={busy}
        >
          {busy ? "Mengirim…" : question ? "Lanjut" : guestContinue ? "Masuk untuk mengirim" : "Kirim skrining"}
          <ArrowRight size={17} aria-hidden="true" />
        </button>
      </div>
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

function TodayDose({ care, today, therapy, showCourseLabel, submitAction }: {
  care: CareCase;
  today: string;
  therapy: string;
  showCourseLabel: boolean;
  submitAction: SubmitAction;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const taken = care.doses.some((dose) => dose.date === today && dose.taken);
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
    <section className="resident-today" data-taken={taken} aria-label={showCourseLabel ? "Obat hari ini · " + therapy : "Obat hari ini"}>
      <div className="resident-today-head">
        <span className="resident-icon">{taken ? <CircleCheck size={23} aria-hidden="true" /> : <Pill size={28} aria-hidden="true" />}</span>
        <div>
          <h3><span role={taken ? "status" : undefined}>{taken ? "Sudah dicatat hari ini" : "Obat hari ini"}</span></h3>
          <div className="resident-therapy">
            <p>{therapy}</p>
            {!taken && care.status !== "active" && <Status tone={treatmentTone(care.status)}>{treatmentStatus(care)}</Status>}
          </div>
        </div>
      </div>
      {!taken && (
        <button className="button button-primary" type="button" disabled={busy} onClick={() => void logDose()}
          aria-label={showCourseLabel ? (busy ? "Menyimpan… · " : "Catat minum obat · ") + therapy : undefined}>
          <Check size={18} aria-hidden="true" />{busy ? "Menyimpan…" : "Catat minum obat"}
        </button>
      )}
      <Feedback message={error} error />
    </section>
  );
}

function Overview({ workspace, onScreening, submitAction }: Pick<ResidentProps, "workspace" | "submitAction"> & { onScreening: () => void }) {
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
        <div><p>Halo,</p><h1>{name || "Warga"}</h1></div>
        <time dateTime={workspace.today}>{formatDate(workspace.today, true)}</time>
      </header>
      <div className="resident-home-primary" data-with-screening={Boolean(screeningUpdate || firstScreening)}>
        {firstScreening && (
          <section className="resident-home-intro">
            <h2>Skrining mandiri</h2>
            <p>Periksa gejala TB. Petugas Puskesmas akan meninjau jawaban Anda.</p>
            <button type="button" className="resident-button-text" onClick={onScreening}>
              Mulai skrining <ArrowRight size={18} aria-hidden="true" />
            </button>
          </section>
        )}
        {!hasActivities && screeningUpdate}
        <div className="resident-home-today">
          {hasActivities && (
            <section aria-labelledby={nextVisit ? undefined : "resident-home-today"} className="resident-home-activity">
              {!nextVisit && <h2 id="resident-home-today">Hari ini</h2>}
              <div className="resident-home-today-grid" data-paired={courses.length > 0 && shownVisits.length > 0}>
                {courses.length > 0 && (
                  <div className="resident-home-today-cards">
                    {courses.map((care) => {
                      const sameTherapy = courses.filter((entry) => entry.kind === care.kind);
                      const name = care.kind === "contact" ? "Terapi pencegahan TB" : "Terapi OAT";
                      const therapy = sameTherapy.length > 1 ? name + " · Periode " + (sameTherapy.indexOf(care) + 1) : name;
                      return <TodayDose key={care.id + "-" + care.courseId} care={care} today={workspace.today} therapy={therapy}
                        showCourseLabel={courses.length > 1} submitAction={submitAction} />;
                    })}
                  </div>
                )}
                {shownVisits.length > 0 && (
                  <div className="resident-home-today-cards">
                    {shownVisits.map((entry) => <HomeVisit key={entry.id} appointment={entry} today={workspace.today} />)}
                  </div>
                )}
              </div>
            </section>
          )}
          <ReminderList reminders={workspace.reminders} shownVisits={shownVisits} submitAction={submitAction} />
        </div>
        {hasActivities && screeningUpdate}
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
      <span className="resident-icon resident-icon-green"><CalendarDays size={21} aria-hidden="true" /></span>
      <div>
        <h2>{title}</h2>
        <VisitDate appointment={appointment} />
        <p>{location || "Konfirmasi lokasi dengan Puskesmas."}</p>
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

export function DoseCalendar({ care, today, history, submitAction, refreshWorkspace, videoEnabled = false }: {
  care: CareCase;
  today: string;
  history?: CourseHistory;
  submitAction?: SubmitAction;
  refreshWorkspace?: RefreshWorkspace;
  videoEnabled?: boolean;
}) {
  const course = history ?? care;
  const lastDay = history?.closedAt ? localDay(new Date(history.closedAt)) : care.completedDate;
  const lastScheduledDay = history || course.firstDoseDate ? course.endDate : null;
  const openingDate = [today, lastDay, lastScheduledDay].filter((date): date is string => Boolean(date)).sort()[0];
  const [month, setMonth] = useState(openingDate.slice(0, 7));
  const [selected, setSelected] = useState(openingDate);
  const selectedHeading = useRef<HTMLHeadingElement>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState(false);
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
  const writable = Boolean(submitAction) && !history && !dosePaused && currentCourse(care);
  const taken = recorded.has(selected);
  const canBackfill = (date: string) => writable && !recorded.has(date) && date < today && unlocked.has(date);
  const canEdit = (date: string) => (writable && date === today && canRecordToday(care, today)) || canBackfill(date);
  const canEditSelected = canEdit(selected);
  const canUpload = videoEnabled && Boolean(refreshWorkspace) && !history && care.activated && !care.converted &&
    !needsClinicFollowup(care) && taken && !videoByDate.has(selected) && (!care.endDate || selected <= care.endDate);
  const monthMatches = selected.startsWith(month);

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
      {monthMatches && canRead(selected) ? (
        <>
          <h3 ref={selectedHeading} tabIndex={-1} aria-live="polite">{formatDate(selected, true)}</h3>
          <p>{taken ? "Sudah diminum."
            : missed.has(selected) ? "Dosis terlewat. Dikonfirmasi petugas."
            : canBackfill(selected) ? "Dosis terverifikasi. Siap dicatat."
            : writable && overdue.has(selected) ? "Menunggu verifikasi petugas."
            : "Dosis belum tercatat."}</p>
          {canEditSelected && (
            <button
              type="button"
              className={"button " + (taken ? "button-secondary" : "button-primary")}
              disabled={busy}
              onClick={() => void save(!taken)}
            >
              {busy ? "Menyimpan…" : taken ? "Batalkan tanda" : "Tandai sudah minum"}
            </button>
          )}
        </>
      ) : <p>Pilih tanggal untuk melihat catatan dosis.</p>}
      <Feedback message={message} error={error} />
    </div>
  );

  return (
    <section className="resident-panel resident-calendar-sheet" aria-label="Kalender minum obat">
      <div className="resident-calendar-head">
        <h2 aria-live="polite">{monthName(month)}</h2>
        <button type="button" className="resident-icon-button" aria-label="Bulan sebelumnya" title="Bulan sebelumnya" disabled={busy} onClick={() => moveMonth(-1)}>
          <ChevronLeft size={19} aria-hidden="true" />
        </button>
        <button type="button" className="resident-icon-button" aria-label="Bulan berikutnya" title="Bulan berikutnya" disabled={busy} onClick={() => moveMonth(1)}>
          <ChevronRight size={19} aria-hidden="true" />
        </button>
      </div>
      {dosePaused && !history && submitAction && (
        <p className="resident-alert">Pencatatan dosis dijeda oleh petugas. Jadwal kontrol tetap tersedia.</p>
      )}
      {submitAction && selectedDay}
      <div className="resident-calendar-scroller"><div className="resident-calendar">
        {weekdays.map((weekday) => <span className="resident-weekday" key={weekday} aria-hidden="true">{weekday}</span>)}
        {Array.from({ length: leading }, (_, index) => <span key={"gap-" + index} aria-hidden="true" />)}
        {Array.from({ length: days }, (_, index) => {
          const date = month + "-" + String(index + 1).padStart(2, "0");
          const isToday = date === today;
          const isTaken = recorded.has(date);
          const isOverdue = overdue.has(date);
          const isMissed = missed.has(date);
          const isUnlocked = unlocked.has(date);
          const isSelected = selected === date;
          const scheduled = !history && !isTaken && date >= today && canRecordToday(care, date) &&
            (Boolean(care.firstDoseDate) || date === today);
          const marker = isTaken ? ", sudah diminum" : isMissed ? ", dosis terlewat" : isUnlocked ? ", siap dicatat"
            : isOverdue ? ", belum tercatat" : scheduled ? ", terjadwal" : "";
          const state = isTaken ? "taken" : isUnlocked ? "ready" : isMissed || isOverdue ? "pending" : scheduled ? "scheduled" : "";
          return (
            <button
              type="button"
              className={["resident-day", isToday ? "current" : "", state].filter(Boolean).join(" ")}
              key={date}
              disabled={busy || !canRead(date)}
              aria-label={formatDate(date, true) + marker + (isSelected ? ", tanggal dipilih" : "")}
              data-selected={isSelected}
              aria-current={isToday ? "date" : undefined}
              onClick={(event) => selectDate(date, event.detail === 0)}
            >
              <span>{index + 1}</span>
              <span className="resident-day-symbol" aria-hidden="true">
                {isTaken ? <Check size={12} /> : isMissed ? <X size={12} /> : isUnlocked ? <Plus size={12} />
                  : isOverdue ? <Minus size={12} /> : scheduled ? <Circle size={6} /> : null}
              </span>
            </button>
          );
        })}
      </div>
      </div>
      {!submitAction && selectedDay}
      <div className="resident-legend resident-caption">
        <span><i className="resident-legend-square current" />Hari ini</span>
        <span><Circle size={8} aria-hidden="true" />Terjadwal</span>
        <span className="resident-legend-taken"><Check size={14} aria-hidden="true" />Sudah diminum</span>
        <span className="resident-legend-attn"><Minus size={14} aria-hidden="true" />Belum tercatat</span>
        {unlocked.size > 0 && <span><Plus size={14} aria-hidden="true" />Siap dicatat</span>}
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
}: {
  care: CareCase;
  today: string;
  appointments: Appointment[];
  history?: CourseHistory;
  submitAction: SubmitAction;
  refreshWorkspace: RefreshWorkspace;
  videoEnabled: boolean;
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
  const missed = new Set(care.missedDates);
  const pendingCount = care.overdueDates.filter((date) => !missed.has(date)).length;

  return (
    <div className="resident-grid resident-care-layout">
      <DoseCalendar care={care} today={today} history={history} submitAction={submitAction} refreshWorkspace={refreshWorkspace} videoEnabled={videoEnabled} />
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
  const selected = courses.find(({ id }) => id === selectedId) ?? courses[0];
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
    <div className="resident-stack">
      <div className="resident-heading">
        <h1>{kind === "patient" ? "Pemantauan obat TB" : "Kontak erat TB"}</h1>
        {kind === "contact" && <p>Terapi pencegahan TB (TPT) dan jadwal kontrol.</p>}
      </div>
      <Feedback message={activationMessage} />
      {kind === "contact" && <ContactStatus cases={cases} />}
      {awaitingActivation && (
        <section className="resident-panel" aria-label="Status pemantauan">
          <div className="resident-section-head"><h2>Terapi OAT</h2><Status tone={treatmentTone(awaitingActivation.status)}>{treatmentStatus(awaitingActivation)}</Status></div>
          <dl className="resident-care-dates">
            <div><dt>Diagnosis</dt><dd>{awaitingActivation.diagnosis ? diagnosisLabels[awaitingActivation.diagnosis] : "Belum diklasifikasikan"}</dd></div>
          </dl>
        </section>
      )}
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
          key={selected.history ? selected.id : selected.id + "-" + selected.care.courseId}
          care={selected.care}
          history={selected.history}
          today={workspace.today}
          appointments={workspace.appointments}
          submitAction={submitAction}
          refreshWorkspace={refreshWorkspace}
          videoEnabled={workspace.videoEnabled}
        />
      )}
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

  function changeView(next: typeof view) {
    setView(next);
    title.current?.focus();
    title.current?.scrollIntoView({ block: "start" });
  }

  return (
    <div className={active === "education" ? undefined : "resident"}>
      {active === "education" && <Education embedded />}
      {active === "overview" && <Overview workspace={workspace} onScreening={openScreening} submitAction={submitAction} />}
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
      {active === "treatment" && <Treatment key="patient" kind="patient" workspace={workspace} submitAction={submitAction} refreshWorkspace={refreshWorkspace} />}
      {active === "contacts" && <Treatment key="contact" kind="contact" workspace={workspace} submitAction={submitAction} refreshWorkspace={refreshWorkspace} />}
    </div>
  );
}
