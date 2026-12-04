"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import {
  ArrowRight,
  Bell,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  KeyRound,
  Pill,
  UsersRound,
} from "lucide-react";
import type {
  Appointment,
  CareCase,
  Reminder,
  Screening,
  Workspace,
} from "../lib/server/contracts";
import "./resident.css";

export type ResidentSection = "overview" | "screening" | "treatment" | "contacts";

type SubmitAction = (action: string, fields?: Record<string, unknown>) => Promise<Workspace>;

interface ResidentProps {
  active: ResidentSection;
  workspace: Workspace;
  submitAction: SubmitAction;
  navigate: (active: ResidentSection) => void;
}

const screeningLabels: Record<Screening["status"], string> = {
  unexamined: "Belum diperiksa",
  pending: "Menunggu hasil",
  negative: "Hasil negatif",
  positive: "Hasil positif",
};

const treatmentLabels: Record<CareCase["status"], string> = {
  pending: "Menunggu aktivasi",
  active: "Sedang berjalan",
  completed: "Tuntas",
  restart: "Mulai ulang",
};

const appointmentLabels: Record<Appointment["status"], string> = {
  scheduled: "Terjadwal",
  attended: "Sudah hadir",
  missed: "Tidak hadir",
  cancelled: "Dibatalkan",
};

const weekdays = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"];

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
  return error instanceof Error ? error.message : "Terjadi kendala. Silakan coba lagi.";
}

function needsClinicFollowup(care: CareCase) {
  return care.kind === "contact" && care.assessment === "positive" && !care.convertedCaseId;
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
    <section className="resident-panel">
      <h2>Riwayat skrining</h2>
      {history.length === 0 ? (
        <p>Belum ada skrining yang dikirim.</p>
      ) : (
        <ul className="resident-list">
          {history.map((entry) => (
            <li className="resident-row" key={entry.id}>
              <div>
                <h3>Skrining mandiri</h3>
                <p>{formatSubmitted(entry.submittedAt)}</p>
              </div>
              <Status tone={entry.status === "negative" ? "good" : entry.status === "positive" ? "attn" : ""}>
                {screeningLabels[entry.status]}
              </Status>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function ScreeningForm({ workspace, submitAction }: { workspace: Workspace; submitAction: SubmitAction }) {
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<Record<string, boolean>>({});
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState(false);
  const [sent, setSent] = useState(false);
  const { questions } = workspace;
  const question = questions[step];
  const canSend = consent && questions.every(({ id }) => typeof answers[id] === "boolean");

  async function advance(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (question) {
      if (typeof answers[question.id] === "boolean") setStep(step + 1);
      return;
    }
    if (!canSend || busy) return;
    setBusy(true);
    setError(false);
    setMessage("");
    try {
      await submitAction("submit-screening", { answers, consent: true });
      setSent(true);
    } catch (caught) {
      setError(true);
      setMessage(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  function reset() {
    setStep(0);
    setAnswers({});
    setConsent(false);
    setSent(false);
  }

  if (questions.length === 0) return <section className="resident-panel"><p>Formulir skrining belum tersedia.</p></section>;

  if (sent) {
    return (
      <section className="resident-panel" aria-labelledby="resident-screening-sent">
        <span className="resident-icon resident-icon-green"><Check size={22} aria-hidden="true" /></span>
        <h2 id="resident-screening-sent">Skrining berhasil dikirim</h2>
        <p role="status">Petugas Puskesmas akan meninjau jawaban Anda. Lihat statusnya di riwayat skrining.</p>
        <button type="button" className="button button-secondary resident-self-start" onClick={reset}>Isi skrining baru</button>
      </section>
    );
  }

  return (
    <form className="resident-panel resident-form" onSubmit={advance}>
      <div className="resident-progress">
        <span className="resident-caption" aria-live="polite">
          {question ? "Pertanyaan " + (step + 1) + " dari " + questions.length : "Persetujuan pengiriman"}
        </span>
        <progress value={step + 1} max={questions.length + 1} aria-label="Kemajuan skrining" />
      </div>
      {question ? (
        <fieldset key={question.id} className="resident-question">
          <legend>{question.text}</legend>
          {[true, false].map((answer) => (
            <label className="resident-answer" key={String(answer)}>
              <input
                type="radio"
                name={question.id}
                value={String(answer)}
                checked={answers[question.id] === answer}
                onChange={() => setAnswers((previous) => ({ ...previous, [question.id]: answer }))}
              />
              <span>{answer ? "Ya" : "Tidak"}</span>
            </label>
          ))}
        </fieldset>
      ) : (
        <div className="resident-stack">
          <h2>Kirim jawaban Anda</h2>
          <p>Petugas menggunakan jawaban ini untuk menindaklanjuti skrining. Diagnosis TB ditetapkan melalui pemeriksaan oleh tenaga kesehatan.</p>
          <label className="resident-consent">
            <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} />
            <span>Saya setuju jawaban dan data kontak saya dapat dilihat oleh petugas Puskesmas dan kader desa saya untuk menindaklanjuti skrining.</span>
          </label>
        </div>
      )}
      <Feedback message={message} error={error} />
      <div className="resident-actions">
        {step > 0 ? (
          <button type="button" className="button button-secondary" disabled={busy} onClick={() => setStep(step - 1)}>
            Kembali
          </button>
        ) : <span />}
        <button
          type="submit"
          className="button button-primary"
          disabled={busy || (question ? typeof answers[question.id] !== "boolean" : !canSend)}
        >
          {busy ? "Mengirim…" : question ? "Lanjut" : "Kirim skrining"}
          <ArrowRight size={17} aria-hidden="true" />
        </button>
      </div>
    </form>
  );
}

function ReminderList({ reminders, submitAction }: { reminders: Reminder[]; submitAction: SubmitAction }) {
  const [working, setWorking] = useState("");
  const [message, setMessage] = useState("");
  const unread = reminders.filter((reminder) => !reminder.read).length;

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

  return (
    <section className="resident-panel" aria-labelledby="resident-reminders">
      <div className="resident-section-head">
        <h2 id="resident-reminders">Pengingat</h2>
        {unread > 0 && <Status>{unread} belum dibaca</Status>}
      </div>
      {reminders.length === 0 ? <p>Belum ada pengingat untuk akun Anda.</p> : (
        <ul className="resident-list resident-notice-list">
          {reminders.map((reminder) => (
            <li className="resident-row" key={reminder.id}>
              <span className={"resident-icon" + (reminder.kind === "overdue" ? " resident-icon-warm" : "")}>
                <Bell size={19} aria-hidden="true" />
              </span>
              <div>
                <h3>{reminder.title}</h3>
                <p>{reminder.message}</p>
              </div>
              {!reminder.read && (
                <button
                  type="button"
                  className="resident-button-text"
                  disabled={Boolean(working)}
                  onClick={() => void markRead(reminder.id)}
                  aria-label={"Tandai dibaca: " + reminder.title}
                >
                  {working === reminder.id ? "Menyimpan…" : "Tandai dibaca"}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <Feedback message={message} error />
    </section>
  );
}

const services = [
  { id: "screening", title: "Skrining mandiri", detail: "Isi dan lihat hasil tinjauan", Icon: ClipboardList, color: "" },
  { id: "treatment", title: "Pantau obat TB", detail: "Catat obat dan lihat jadwal", Icon: Pill, color: " resident-icon-green" },
  { id: "contacts", title: "Kontak erat", detail: "Pantau terapi pencegahan", Icon: UsersRound, color: " resident-icon-warm" },
] as const;

function Overview({ workspace, navigate, submitAction }: Pick<ResidentProps, "workspace" | "navigate" | "submitAction">) {
  const name = workspace.user?.name.trim().split(/\s+/)[0];
  const currentCases = new Set(workspace.cases.filter((care) => !care.convertedCaseId).map(({ id }) => id));
  const appointment = workspace.appointments
    .filter((entry) => currentCases.has(entry.caseId) && entry.status === "scheduled" && entry.date >= workspace.today)
    .sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time))[0];

  return (
    <div className="resident-overview">
      <section className="resident-welcome">
        <h1>{name ? "Halo, " + name : "Beranda warga"}</h1>
        <p>Isi skrining, catat obat, dan cek jadwal kontrol Anda.</p>
        <button type="button" className="button button-primary" onClick={() => navigate("screening")}>
          Mulai skrining <ArrowRight size={17} aria-hidden="true" />
        </button>
      </section>
      <div className="resident-services" aria-label="Layanan warga">
        {services.map(({ id, title, detail, Icon, color }) => (
          <button className="resident-service" key={id} type="button" onClick={() => navigate(id)}>
            <span className={"resident-icon" + color}><Icon size={20} aria-hidden="true" /></span>
            <span className="resident-service-copy"><strong>{title}</strong><small>{detail}</small></span>
            <ChevronRight size={16} aria-hidden="true" />
          </button>
        ))}
      </div>
      <div className="resident-grid">
        <ReminderList reminders={workspace.reminders} submitAction={submitAction} />
        <section className="resident-panel">
          <h2>Kontrol berikutnya</h2>
          {appointment ? <AppointmentRow appointment={appointment} /> : <p>Belum ada kontrol yang dijadwalkan.</p>}
        </section>
      </div>
    </div>
  );
}

function AppointmentRow({ appointment }: { appointment: Appointment }) {
  return (
    <div className="resident-row resident-appointment">
      <span className="resident-icon"><CalendarDays size={19} aria-hidden="true" /></span>
      <div>
        <h3>{formatDate(appointment.date, true)}</h3>
        {appointment.time && <p>Pukul {appointment.time.slice(0, 5).replace(":", ".")} WIB</p>}
        {appointment.notes && <p>{appointment.notes}</p>}
      </div>
      {appointment.status !== "scheduled" && (
        <Status tone={appointment.status === "attended" ? "good" : "attn"}>
          {appointmentLabels[appointment.status]}
        </Status>
      )}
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
        <p>Masukkan nomor obat dari petugas Puskesmas untuk membuka kalender dan jadwal kontrol.</p>
      </div>
      <form className="resident-code-form" onSubmit={activate}>
        <label className="resident-control">
          Nomor obat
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
      <p>Belum menerima nomor obat? Hubungi petugas Puskesmas yang menangani Anda.</p>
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

export function DoseCalendar({ care, today, submitAction }: { care: CareCase; today: string; submitAction?: SubmitAction }) {
  const openingDate = care.completedDate && care.completedDate < today ? care.completedDate : today;
  const [month, setMonth] = useState(openingDate.slice(0, 7));
  const [selected, setSelected] = useState(openingDate);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState(false);
  const { leading, days } = daysForMonth(month);
  const recorded = new Set(care.doses.filter((dose) => dose.taken).map((dose) => dose.date));
  const overdue = new Set(care.overdueDates);
  const dateAllowed = (date: string) => date <= today &&
    (!care.startDate || date >= care.startDate) &&
    (!care.endDate || date <= care.endDate) &&
    (!care.completedDate || date <= care.completedDate);
  const canEditSelected = Boolean(submitAction) && dateAllowed(selected) && !care.convertedCaseId && !needsClinicFollowup(care) &&
    (care.status === "active" || care.status === "restart");
  const canReadSelected = dateAllowed(selected) || recorded.has(selected);
  const monthMatches = selected.startsWith(month);

  function selectDate(date: string) {
    setSelected(date);
    setMessage("");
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
      await submitAction("log-dose", { caseId: care.id, date: selected, taken });
      setMessage(taken ? "Catatan minum obat disimpan." : "Catatan minum obat dibatalkan.");
    } catch (caught) {
      setError(true);
      setMessage(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="resident-panel" aria-label="Kalender minum obat">
      <div className="resident-calendar-head">
        <button type="button" className="resident-icon-button" aria-label="Bulan sebelumnya" disabled={busy} onClick={() => moveMonth(-1)}>
          <ChevronLeft size={19} aria-hidden="true" />
        </button>
        <h2 aria-live="polite">{monthName(month)}</h2>
        <button type="button" className="resident-icon-button" aria-label="Bulan berikutnya" disabled={busy} onClick={() => moveMonth(1)}>
          <ChevronRight size={19} aria-hidden="true" />
        </button>
      </div>
      <div className="resident-calendar">
        {weekdays.map((weekday) => <span className="resident-weekday" key={weekday} aria-hidden="true">{weekday}</span>)}
        {Array.from({ length: leading }, (_, index) => <span key={"gap-" + index} aria-hidden="true" />)}
        {Array.from({ length: days }, (_, index) => {
          const date = month + "-" + String(index + 1).padStart(2, "0");
          const isToday = date === today;
          const isTaken = recorded.has(date);
          const isOverdue = overdue.has(date);
          const isSelected = selected === date;
          const marker = isTaken ? ", sudah diminum" : isOverdue ? ", belum tercatat" : "";
          const classes = ["resident-day", isToday ? "current" : "", isTaken ? "taken" : isOverdue ? "pending" : ""].filter(Boolean);
          return (
            <button
              type="button"
              className={classes.join(" ")}
              key={date}
              disabled={busy || (!dateAllowed(date) && !isTaken)}
              aria-label={formatDate(date, true) + marker + (isSelected ? ", tanggal dipilih" : "")}
              data-selected={isSelected}
              aria-current={isToday ? "date" : undefined}
              onClick={() => selectDate(date)}
            >
              <span>{index + 1}</span>
              {isTaken && <Check size={13} aria-hidden="true" />}
            </button>
          );
        })}
      </div>
      <div className="resident-legend resident-caption">
        <span><i className="resident-legend-square current" />Hari ini</span>
        <span><i className="resident-legend-square taken" />Sudah diminum</span>
        <span><i className="resident-legend-square pending" />Belum tercatat</span>
      </div>
      <div className="resident-calendar-action">
        {monthMatches && canReadSelected ? (
          <>
            <h3>{formatDate(selected, true)}</h3>
            <p>{recorded.has(selected) ? "Sudah ditandai diminum." : "Belum ada catatan minum obat."}</p>
            {canEditSelected && (
              <button
                type="button"
                className={"button " + (recorded.has(selected) ? "button-secondary" : "button-primary")}
                disabled={busy}
                onClick={() => void save(!recorded.has(selected))}
              >
                {busy ? "Menyimpan…" : recorded.has(selected) ? "Batalkan tanda" : "Tandai sudah minum"}
              </button>
            )}
          </>
        ) : <p>Pilih tanggal untuk melihat catatan minum obat.</p>}
        <Feedback message={message} error={error} />
      </div>
    </section>
  );
}

function ActiveCare({
  care,
  today,
  appointments,
  submitAction,
}: {
  care: CareCase;
  today: string;
  appointments: Appointment[];
  submitAction: SubmitAction;
}) {
  const nextAppointments = appointments.filter((entry) => entry.caseId === care.id)
    .sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));
  const finishDate = care.completedDate ?? care.endDate;
  const followup = needsClinicFollowup(care);
  const statusLabel = care.convertedCaseId ? "Terdaftar sebagai pasien" : followup ? "Perlu tindak lanjut" : treatmentLabels[care.status];
  let tone = "";
  if (care.status === "active" || care.status === "completed") tone = "good";
  if (followup || care.status === "restart" || care.overdueDates.length > 0) tone = "attn";

  return (
    <div className="resident-grid">
      <DoseCalendar care={care} today={today} submitAction={submitAction} />
      <div className="resident-stack">
        <section className="resident-panel">
          <div className="resident-section-head">
            <h2>Status pemantauan</h2>
            <Status tone={tone}>{statusLabel}</Status>
          </div>
          {followup && <ContactFollowup />}
          {!followup && care.overdueDates.length > 0 && (
            <p className="resident-alert">
              Ada {care.overdueDates.length} hari yang belum tercatat. Periksa kalender atau hubungi petugas Puskesmas untuk tindak lanjut.
            </p>
          )}
          <dl className="resident-care-dates">
            <div><dt>Mulai</dt><dd>{care.startDate ? formatDate(care.startDate) : "Belum ditetapkan"}</dd></div>
            <div><dt>{care.completedDate ? "Tuntas" : "Perkiraan selesai"}</dt><dd>{finishDate ? formatDate(finishDate) : "Belum ditetapkan"}</dd></div>
          </dl>
          {care.treatmentNotes && <p>{care.treatmentNotes}</p>}
        </section>
        <section className="resident-panel">
          <h2>Jadwal kontrol</h2>
          {nextAppointments.length > 0 ? (
            <ul className="resident-list resident-appointments">
              {nextAppointments.map((entry) => <li key={entry.id}><AppointmentRow appointment={entry} /></li>)}
            </ul>
          ) : <p>Belum ada kontrol yang dijadwalkan.</p>}
        </section>
      </div>
    </div>
  );
}

function ContactFollowup() {
  return <p className="resident-alert">Hubungi petugas Puskesmas untuk menindaklanjuti hasil pemeriksaan dan mendapatkan arahan mengenai pengobatan.</p>;
}

function Treatment({
  kind,
  workspace,
  submitAction,
}: {
  kind: CareCase["kind"];
  workspace: Workspace;
  submitAction: SubmitAction;
}) {
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [activationMessage, setActivationMessage] = useState("");
  const [claimOpen, setClaimOpen] = useState(false);
  const cases = workspace.cases.filter((care) => care.kind === kind);
  const activated = cases.filter((care) => care.activated).sort((a, b) => {
    const statusOrder = (care: CareCase) => (care.convertedCaseId || care.status === "completed" ? 1 : 0);
    return statusOrder(a) - statusOrder(b) || b.createdAt.localeCompare(a.createdAt);
  });
  const selected = activated.find((care) => care.id === selectedId) ?? activated[0];
  const unactivatedFollowup = cases.some((care) => !care.activated && needsClinicFollowup(care));

  async function activateCourse(code: string) {
    const previousIds = new Set(activated.map((care) => care.id));
    const next = await submitAction("activate-treatment", { code, kind });
    const linked = next.cases.find((care) => care.kind === kind && care.activated && !previousIds.has(care.id));
    if (!linked) throw new Error("Nomor obat ini sudah aktif.");
    setSelectedId(linked.id);
    setClaimOpen(false);
    setActivationMessage("Pemantauan berhasil diaktifkan.");
  }

  return (
    <div className="resident-stack">
      <div className="resident-heading">
        <h1>{kind === "patient" ? "Pemantauan obat TB" : "Kontak erat TB"}</h1>
        <p>{kind === "patient"
          ? "Catat minum obat dan lihat jadwal kontrol Anda."
          : "Pantau terapi pencegahan TB (TPT) dan jadwal kontrol Anda."}</p>
      </div>
      <Feedback message={activationMessage} />
      {unactivatedFollowup && <ContactFollowup />}
      {selected || unactivatedFollowup ? (
        <div className="resident-activation-tools">
          <button
            className="resident-button-text"
            type="button"
            aria-expanded={claimOpen}
            aria-controls="resident-activation-panel"
            onClick={() => {
              setClaimOpen(!claimOpen);
              setActivationMessage("");
            }}
          >
            <KeyRound size={17} aria-hidden="true" />
            {claimOpen ? "Tutup formulir nomor obat" : "Aktifkan nomor obat lain"}
          </button>
          <div id="resident-activation-panel" hidden={!claimOpen}>
            {claimOpen && <Activation onActivate={activateCourse} />}
          </div>
        </div>
      ) : <Activation onActivate={activateCourse} />}
      {activated.length > 1 && selected && (
        <label className="resident-control resident-course-picker">
          Periode pengobatan
          <select value={selected.id} onChange={(event) => setSelectedId(Number(event.target.value))}>
            {activated.map((care) => (
              <option key={care.id} value={care.id}>
                {care.startDate ? formatDate(care.startDate) : "Periode " + care.id} ({treatmentLabels[care.status]})
              </option>
            ))}
          </select>
        </label>
      )}
      {selected && <ActiveCare key={selected.id} care={selected} today={workspace.today} appointments={workspace.appointments} submitAction={submitAction} />}
    </div>
  );
}

export function ResidentWorkspace({ active, workspace, submitAction, navigate }: ResidentProps) {
  return (
    <div className="resident">
      {active === "overview" && <Overview workspace={workspace} navigate={navigate} submitAction={submitAction} />}
      {active === "screening" && (
        <>
          <div className="resident-heading">
            <h1>Skrining mandiri</h1>
            <p>Jawab pertanyaan gejala agar petugas Puskesmas dapat meninjau kondisi Anda.</p>
          </div>
          <div className="resident-grid">
            <ScreeningForm workspace={workspace} submitAction={submitAction} />
            <ScreeningHistory screenings={workspace.screenings} />
          </div>
        </>
      )}
      {active === "treatment" && <Treatment key="patient" kind="patient" workspace={workspace} submitAction={submitAction} />}
      {active === "contacts" && <Treatment key="contact" kind="contact" workspace={workspace} submitAction={submitAction} />}
    </div>
  );
}
