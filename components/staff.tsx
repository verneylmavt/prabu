"use client";

import { cloneElement, useEffect, useId, useRef, useState, type FormEvent, type ReactElement, type ReactNode } from "react";
import {
  ArrowLeft, BellRing, CalendarDays, ChevronRight, ClipboardList,
  MapPin, Phone, Plus, Stethoscope, UsersRound,
} from "lucide-react";
import type {
  Appointment, AppointmentStatus, Assessment, CareCase, Person, Question,
  Screening, ScreeningStatus, TreatmentStatus, Village, Workspace,
} from "../lib/server/contracts";
import { DoseCalendar } from "./resident";
import { formatAppointmentNotes, readAppointmentNotes } from "../lib/appointment-notes";
import "./staff.css";

type StaffTab = "overview" | "screenings" | "patients" | "contacts";
type ListTab = Exclude<StaffTab, "overview">;
type Submit = (action: string, fields?: Record<string, unknown>) => Promise<Workspace>;
type RecordTarget = { tab: ListTab; id: number };
type Tone = "blue" | "green" | "warn" | "danger";
type StatusLabel = { label: string; tone?: Tone };
type Filter = { query: string; status: string; period: string };

const SCREENING_STATUS: Record<ScreeningStatus, StatusLabel> = {
  unexamined: { label: "Belum diperiksa", tone: "warn" },
  pending: { label: "Menunggu hasil", tone: "blue" },
  negative: { label: "Negatif", tone: "green" },
  positive: { label: "Positif", tone: "danger" },
};

const TREATMENT_STATUS: Record<TreatmentStatus, StatusLabel> = {
  pending: { label: "Belum mulai", tone: "blue" },
  active: { label: "Dalam pengobatan", tone: "blue" },
  completed: { label: "Tuntas", tone: "green" },
  restart: { label: "Mulai ulang", tone: "warn" },
};

const ASSESSMENT_STATUS: Record<Assessment, StatusLabel> = {
  pending: { label: "Menunggu pemeriksaan", tone: "warn" },
  negative: { label: "Negatif", tone: "green" },
  positive: { label: "Positif", tone: "danger" },
};

const APPOINTMENT_STATUS: Record<AppointmentStatus, StatusLabel> = {
  scheduled: { label: "Terjadwal", tone: "blue" },
  attended: { label: "Hadir", tone: "green" },
  missed: { label: "Tidak hadir", tone: "warn" },
  cancelled: { label: "Dibatalkan" },
};

const VISIT_OUTCOMES: Record<Exclude<AppointmentStatus, "scheduled">, StatusLabel> = {
  attended: APPOINTMENT_STATUS.attended,
  missed: APPOINTMENT_STATUS.missed,
  cancelled: APPOINTMENT_STATUS.cancelled,
};

const LIST_TABS = {
  screenings: { title: "Skrining mandiri", icon: ClipboardList, description: "Tinjau kiriman skrining warga dan hasil pemeriksaannya." },
  patients: { title: "Pasien TB", icon: Stethoscope, description: "Pantau pengobatan, catatan minum obat, dan jadwal kontrol." },
  contacts: { title: "Kontak erat", icon: UsersRound, description: "Pantau pemeriksaan dan pengobatan pencegahan kontak erat." },
};

const FOLLOWUP_STATUS: StatusLabel = { label: "Perlu verifikasi", tone: "warn" };
const DEFAULT_FILTER = { query: "", status: "", period: "" };
const DATE_FORMATTER = new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeZone: "Asia/Jakarta" });
const DAY_FORMATTER = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit" });
const MONTH_FORMATTER = new Intl.DateTimeFormat("id-ID", { month: "short", timeZone: "UTC" });

function formatDate(value: string | null) {
  if (!value) return "Belum ditentukan";
  const date = new Date(value.length === 10 ? value + "T12:00:00Z" : value);
  return Number.isNaN(date.getTime()) ? value : DATE_FORMATTER.format(date);
}

function calendarDay(value: string) {
  if (value.length === 10) return value;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const parts = DAY_FORMATTER.formatToParts(date);
  return ["year", "month", "day"].map((part) => parts.find((item) => item.type === part)?.value).join("-");
}

function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0] ?? "").join("").toUpperCase() || "—";
}

function formValue(form: FormData, name: string) {
  return String(form.get(name) ?? "").trim();
}

function needsAssessmentFollowup(record: CareCase) {
  return record.kind === "contact" && record.assessment === "positive" && !record.convertedCaseId;
}

function datesForDoseReview(record: CareCase) {
  return record.convertedCaseId || needsAssessmentFollowup(record) ? [] : record.overdueDates;
}

function statusForCase(record: CareCase): StatusLabel {
  if (datesForDoseReview(record).length > 0) return FOLLOWUP_STATUS;
  if (record.convertedCaseId) return { label: "Terdaftar sebagai pasien", tone: "green" };
  if (needsAssessmentFollowup(record)) return ASSESSMENT_STATUS.positive;
  if (record.kind === "contact" && record.status === "pending" && !record.hasCode) {
    return ASSESSMENT_STATUS[record.assessment];
  }
  return TREATMENT_STATUS[record.status];
}

function Status({ value }: { value: StatusLabel }) {
  return <span className="staff-status" data-tone={value.tone}>{value.label}</span>;
}

function Empty({ title, message }: { title: string; message: string }) {
  return (
    <div className="staff-empty">
      <ClipboardList size={19} className="staff-scope-copy" aria-hidden="true" />
      <strong>{title}</strong>
      <p>{message}</p>
    </div>
  );
}

function VillagePicker({
  canManage, selected, villages, onChange,
}: {
  canManage: boolean; selected: string; villages: Village[]; onChange: (id: string) => void;
}) {
  if (!canManage) {
    const name = villages[0]?.name;
    return name ? <span className="staff-scope-copy"><MapPin size={17} aria-hidden="true" />{name}</span> : null;
  }
  return (
    <label className="staff-village">
      <MapPin size={19} aria-hidden="true" />
      <select className="staff-control" aria-label="Filter desa" value={selected} onChange={(event) => onChange(event.target.value)}>
        <option value="">Semua desa</option>
        {villages.map((village) => <option key={village.id} value={village.id}>{village.name}</option>)}
      </select>
    </label>
  );
}

type Row = RecordTarget & { name: string; description: string; status: StatusLabel };

function Rows({ rows, onOpen }: { rows: Row[]; onOpen: (target: RecordTarget) => void }) {
  return (
    <ul className="staff-list">
      {rows.map((row) => (
        <li key={row.tab + "-" + row.id}>
          <button className="staff-row" type="button" onClick={() => onOpen(row)}>
            <span className="staff-avatar" aria-hidden="true">{initials(row.name)}</span>
            <span className="staff-row-copy">
              <strong>{row.name}</strong>
              <small>{row.description}</small>
            </span>
            <span className="staff-row-status"><Status value={row.status} /></span>
            <ChevronRight size={17} className="staff-row-arrow" aria-hidden="true" />
          </button>
        </li>
      ))}
    </ul>
  );
}

function ScreeningWeek({ screenings, today }: { screenings: Screening[]; today: string }) {
  const week = Array.from({ length: 7 }, (_, index) => {
    const day = new Date(today + "T12:00:00Z");
    day.setUTCDate(day.getUTCDate() - 6 + index);
    const date = day.toISOString().slice(0, 10);
    return { date, label: day.toLocaleDateString("id-ID", { weekday: "short", timeZone: "UTC" }), count: 0 };
  });
  const daysByDate = new Map(week.map((day) => [day.date, day]));
  for (const screening of screenings) {
    const day = daysByDate.get(calendarDay(screening.submittedAt));
    if (day) day.count++;
  }
  const peak = Math.max(1, ...week.map((day) => day.count));
  return (
    <figure className="staff-week">
      <figcaption><h2>Skrining masuk</h2><span>7 hari terakhir</span></figcaption>
      <ol className="staff-chart">
        {week.map(({ date, label, count }) => (
          <li key={date} aria-label={formatDate(date) + ", " + count + " skrining"}>
            <span className="staff-bar-area" aria-hidden="true">
              <span className="staff-bar" data-today={date === today} style={{ height: (count / peak) * 100 + "%" }} />
            </span>
            <span className="staff-bar-value" aria-hidden="true">{count}</span>
            <small aria-hidden="true">{label}</small>
          </li>
        ))}
      </ol>
    </figure>
  );
}

function Overview({
  screenings, cases, appointments, today, villageName, navigate, onOpen,
}: {
  screenings: Screening[];
  cases: CareCase[];
  appointments: Appointment[];
  today: string;
  villageName: (id: string) => string;
  navigate?: (tab: StaffTab) => void;
  onOpen: (target: RecordTarget) => void;
}) {
  const patientCount = cases.filter((record) => record.kind === "patient").length;
  const counts = [screenings.length, patientCount, cases.length - patientCount];
  const caseById = new Map(cases.map((record) => [record.id, record]));
  const nextVisits = appointments.flatMap((visit) => {
    const record = caseById.get(visit.caseId);
    return record && !record.convertedCaseId && visit.status === "scheduled" && visit.date >= today ? [{ visit, record }] : [];
  }).sort((a, b) => a.visit.date.localeCompare(b.visit.date) || a.visit.time.localeCompare(b.visit.time)).slice(0, 3);
  const overdue = cases.filter((record) => datesForDoseReview(record).length > 0);
  const contactsForAssessment = cases.filter(needsAssessmentFollowup);
  const newScreenings = screenings.filter((record) => record.status === "unexamined" || record.status === "pending");
  const rows: Row[] = [
    ...overdue.map((record): Row => ({
      tab: record.kind === "patient" ? "patients" : "contacts",
      id: record.id,
      name: record.person.name,
      description: record.overdueDates.length + " tanggal perlu diperiksa, " + villageName(record.person.villageId),
      status: FOLLOWUP_STATUS,
    })),
    ...contactsForAssessment.map((record): Row => ({
      tab: "contacts",
      id: record.id,
      name: record.person.name,
      description: "Kontak erat, " + villageName(record.person.villageId),
      status: ASSESSMENT_STATUS.positive,
    })),
    ...newScreenings.map((record): Row => ({
      tab: "screenings",
      id: record.id,
      name: record.person.name,
      description: "Skrining " + formatDate(record.submittedAt) + ", " + villageName(record.person.villageId),
      status: SCREENING_STATUS[record.status],
    })),
  ];

  return (
    <div className="staff-overview-grid">
      <div className="staff-overview-main">
        <section className="staff-queue" aria-labelledby="staff-tasks-title">
          <div className="staff-section-heading">
            <h2 id="staff-tasks-title">Perlu ditindaklanjuti</h2>
            <span className="staff-queue-total">{rows.length} data</span>
          </div>
          {rows.length
            ? <Rows rows={rows} onOpen={onOpen} />
            : <p className="staff-hint">Tidak ada tindak lanjut.</p>}
        </section>
        <div className="staff-stat-grid" role="group" aria-label="Ringkasan data">
          {(["screenings", "patients", "contacts"] as const).map((tab, index) => {
            const { title, icon: Icon } = LIST_TABS[tab];
            const content = (
              <>
                <span className="staff-icon-tile"><Icon size={18} aria-hidden="true" /></span>
                <strong>{counts[index]}</strong>
                <span className="staff-stat-label">{title}</span>
              </>
            );
            return navigate
              ? <button className="staff-stat" type="button" key={tab} onClick={() => navigate(tab)}>{content}</button>
              : <div className="staff-stat" key={tab}>{content}</div>;
          })}
        </div>
      </div>
      <aside className="staff-desk-side" aria-label="Aktivitas dan jadwal">
        <ScreeningWeek screenings={screenings} today={today} />
        <section className="staff-upcoming">
          <h2>Kontrol terdekat</h2>
          {nextVisits.length ? <ul>
            {nextVisits.map(({ visit, record }) => (
              <li key={visit.id}>
                <button type="button" onClick={() => onOpen({ tab: record.kind === "patient" ? "patients" : "contacts", id: record.id })}>
                  <time className="staff-visit-tile" dateTime={visit.date} aria-label={formatDate(visit.date)}>
                    <b>{Number(visit.date.slice(-2))}</b>{MONTH_FORMATTER.format(new Date(visit.date + "T12:00:00Z"))}
                  </time>
                  <span><strong>{record.person.name}</strong><small>{visit.time} WIB{readAppointmentNotes(visit.notes).rescheduled && ", dijadwalkan ulang"}</small></span>
                  <ChevronRight size={16} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul> : <p>Belum ada jadwal kontrol.</p>}
        </section>
      </aside>
    </div>
  );
}

function RecordList({
  tab, screenings, cases, today, villageName, onOpen,
}: {
  tab: ListTab; screenings: Screening[]; cases: CareCase[]; today: string;
  villageName: (id: string) => string; onOpen: (target: RecordTarget) => void;
}) {
  const [filter, setFilter] = useState<Filter>(DEFAULT_FILTER);
  const statuses: Record<string, StatusLabel> = tab === "screenings" ? SCREENING_STATUS : {
    ...TREATMENT_STATUS,
    followup: FOLLOWUP_STATUS,
    ...(tab === "contacts" ? {
      assessmentPending: ASSESSMENT_STATUS.pending,
      assessmentNegative: ASSESSMENT_STATUS.negative,
      assessmentPositive: ASSESSMENT_STATUS.positive,
    } : {}),
  };
  const query = filter.query.trim().toLocaleLowerCase("id-ID");
  const matches = (person: Person, date: string) => {
    const matchesQuery = [person.name, person.nik, person.phone, villageName(person.villageId)]
      .some((value) => value.toLocaleLowerCase("id-ID").includes(query));
    return matchesQuery && (!filter.period || calendarDay(date) === today);
  };

  const rows = tab === "screenings"
    ? screenings.filter((record) => matches(record.person, record.submittedAt) && (!filter.status || record.status === filter.status))
      .map((record): Row => ({
        tab,
        id: record.id,
        name: record.person.name,
        description: villageName(record.person.villageId) + " · " + formatDate(record.submittedAt),
        status: SCREENING_STATUS[record.status],
      }))
    : cases.filter((record) => {
      if (record.kind !== (tab === "patients" ? "patient" : "contact") || !matches(record.person, record.createdAt)) return false;
      if (filter.status === "followup") return datesForDoseReview(record).length > 0;
      if (filter.status.startsWith("assessment")) {
        return filter.status === "assessment" + record.assessment[0].toUpperCase() + record.assessment.slice(1);
      }
      return !filter.status || record.status === filter.status;
    }).map((record): Row => ({
      tab,
      id: record.id,
      name: record.person.name,
      description: villageName(record.person.villageId) + " · " + formatDate(record.createdAt),
      status: statusForCase(record),
    }));

  return (
    <>
      <div className="staff-filters">
        <label className="staff-filter-search">
          <span>Cari data</span>
          <input className="staff-control" type="search" placeholder="Nama, NIK, atau telepon" value={filter.query}
            onChange={(event) => setFilter({ ...filter, query: event.target.value })} />
        </label>
        <label className="staff-filter-group">
          <span>Status</span>
          <select className="staff-control" value={filter.status} onChange={(event) => setFilter({ ...filter, status: event.target.value })}>
            <option value="">Semua status</option>
            {Object.entries(statuses).map(([key, value]) => <option key={key} value={key}>{value.label}</option>)}
          </select>
        </label>
        <label className="staff-filter-group">
          <span>Periode</span>
          <select className="staff-control" value={filter.period} onChange={(event) => setFilter({ ...filter, period: event.target.value })}>
            <option value="">Semua tanggal</option>
            <option value="today">{tab === "screenings" ? "Dikirim hari ini" : "Terdaftar hari ini"}</option>
          </select>
        </label>
      </div>
      {rows.length
        ? <Rows rows={rows} onOpen={onOpen} />
        : <Empty title="Tidak ada data yang sesuai" message="Coba ubah pencarian, status, periode, atau pilihan desa." />}
    </>
  );
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return <section className="staff-panel"><h2>{title}</h2>{children}</section>;
}

function Field({ label, children }: { label: string; children: ReactElement<{ id?: string }> }) {
  const id = useId();
  return <div className="staff-field"><label htmlFor={id}>{label}</label>{cloneElement(children, { id })}</div>;
}

function StatusSelect({
  label, name, value, options,
}: { label: string; name: string; value: string; options: Record<string, StatusLabel> }) {
  return (
    <Field label={label}>
      <select name={name} defaultValue={value} required>
        {value === "" && <option value="" disabled>Pilih status</option>}
        {Object.entries(options).map(([key, option]) => <option value={key} key={key}>{option.label}</option>)}
      </select>
    </Field>
  );
}

function StaffForm({
  children, label, success, variant = "secondary", onSave,
}: {
  children?: ReactNode; label: string; success?: string; variant?: "primary" | "secondary";
  onSave: (data: FormData, form: HTMLFormElement) => Promise<unknown>;
}) {
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error: boolean } | null>(null);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const form = event.currentTarget;
    setSaving(true);
    setNotice(null);
    try {
      await onSave(new FormData(form), form);
      if (success) setNotice({ text: success, error: false });
    } catch (error) {
      setNotice({ text: error instanceof Error ? error.message : "Perubahan belum tersimpan. Coba lagi.", error: true });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="staff-form" onSubmit={save} aria-busy={saving}>
      {children}
      <button type="submit" className={"button button-" + variant} disabled={saving}>{saving ? "Menyimpan…" : label}</button>
      {notice && <p className="staff-notice" role={notice.error ? "alert" : "status"}>{notice.text}</p>}
    </form>
  );
}

function PersonFacts({ person, village }: { person: Person; village: string }) {
  const facts = [
    ["NIK", person.nik], ["Jenis kelamin", person.gender], ["Alamat", person.address],
    ["Desa", village], ["Nomor telepon", person.phone], ["Email", person.email],
  ];
  return (
    <Panel title="Biodata">
      <dl className="staff-facts staff-person-facts">
        {facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || "—"}</dd></div>)}
      </dl>
    </Panel>
  );
}

function RecordHeading({
  person, description, statuses, onBack,
}: { person: Person; description: string; statuses: StatusLabel[]; onBack: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (heading.current) {
      window.scrollTo({ top: 0 });
      heading.current.focus({ preventScroll: true });
    }
  }, []);
  return (
    <>
      <button type="button" className="staff-back" onClick={onBack}><ArrowLeft size={17} aria-hidden="true" />Kembali ke daftar</button>
      <header className="staff-record-heading">
        <div>
          <h1 ref={heading} tabIndex={-1}>{person.name}</h1>
          <p>{description}</p>
          <div className="staff-record-badges">{statuses.map((status) => <Status key={status.label} value={status} />)}</div>
        </div>
        {person.phone && (
          <a className="button button-secondary" href={"tel:" + person.phone.replace(/[^\d+]/g, "")}>
            <Phone size={17} aria-hidden="true" />Telepon
          </a>
        )}
      </header>
    </>
  );
}

function Archive({
  label, onArchive,
}: { label: string; onArchive: () => Promise<void> }) {
  return (
    <details className="staff-archive">
      <summary>Arsipkan {label}</summary>
      <StaffForm label="Ya, arsipkan" onSave={onArchive}>
        <p className="staff-hint">Data ini akan disembunyikan dari daftar aktif.</p>
      </StaffForm>
    </details>
  );
}

function PatientReference({ id, available, onOpen }: { id: number; available: boolean; onOpen: (target: RecordTarget) => void }) {
  if (!available) return <p className="staff-hint">Rekam pasien telah diarsipkan.</p>;
  return <button className="button button-secondary staff-action" type="button"
    onClick={() => onOpen({ tab: "patients", id })}>Lihat data pasien</button>;
}

function ScreeningDetails({
  record, questions, villageName, linkedPatientAvailable, canManage, submit, onBack, onOpen, onArchive,
}: {
  record: Screening; questions: Question[]; villageName: string; linkedPatientAvailable: boolean; canManage: boolean; submit: Submit;
  onBack: () => void; onOpen: (target: RecordTarget) => void; onArchive: () => void;
}) {
  return (
    <>
      <RecordHeading person={record.person} description={"Skrining dikirim " + formatDate(record.submittedAt)}
        statuses={[SCREENING_STATUS[record.status]]} onBack={onBack} />
      <div className="staff-detail-grid staff-screening-detail-grid">
        <PersonFacts person={record.person} village={villageName} />
        <Panel title="Jawaban skrining">
          <ul className="staff-answers">
            {questions.map((question) => {
              const answer = record.answers[question.id];
              return (
                <li key={question.id}>
                  <span>{question.text}</span>
                  <Status value={{ label: answer === undefined ? "—" : answer ? "Ya" : "Tidak", tone: answer ? "warn" : undefined }} />
                </li>
              );
            })}
          </ul>
        </Panel>
        <Panel title="Hasil pemeriksaan">
          {canManage ? (
            <StaffForm label="Simpan hasil" success="Hasil pemeriksaan tersimpan."
              onSave={(data) => submit("update-screening", {
                screeningId: record.id, status: formValue(data, "status"), notes: formValue(data, "notes"),
              })}>
              <StatusSelect label="Status pemeriksaan" name="status" value={record.status}
                options={record.convertedCaseId ? { positive: SCREENING_STATUS.positive } : SCREENING_STATUS} />
              <Field label="Catatan pemeriksaan"><textarea name="notes" defaultValue={record.notes} maxLength={1000} /></Field>
            </StaffForm>
          ) : <p className="staff-record-notes">{record.notes || "Belum ada catatan dari petugas."}</p>}
          {record.convertedCaseId ? (
            <PatientReference id={record.convertedCaseId} available={linkedPatientAvailable} onOpen={onOpen} />
          ) : canManage && record.status === "positive" && (
            <StaffForm label="Tambahkan sebagai pasien" variant="primary" onSave={async () => {
              const updated = await submit("convert-screening", { screeningId: record.id });
              const caseId = updated.screenings.find((item) => item.id === record.id)?.convertedCaseId;
              if (caseId) onOpen({ tab: "patients", id: caseId });
            }}>
              <p className="staff-hint">Gunakan setelah pemeriksaan Puskesmas mengonfirmasi hasil positif.</p>
            </StaffForm>
          )}
        </Panel>
      </div>
      {canManage && <Archive label="skrining" onArchive={async () => {
        await submit("archive-record", { kind: "screening", id: record.id });
        onArchive();
      }} />}
    </>
  );
}


function ContactAssessment({
  record, linkedPatientAvailable, canManage, submit, onOpen,
}: { record: CareCase; linkedPatientAvailable: boolean; canManage: boolean; submit: Submit; onOpen: (target: RecordTarget) => void }) {
  return (
    <Panel title="Pemeriksaan kontak erat">
      {canManage && !record.convertedCaseId ? (
        <StaffForm label="Simpan pemeriksaan" success="Pemeriksaan kontak erat tersimpan." onSave={(data) => submit("update-contact", {
          caseId: record.id, assessment: formValue(data, "assessment"), notes: formValue(data, "notes"),
        })}>
          <StatusSelect label="Status pemeriksaan" name="assessment" value={record.assessment} options={ASSESSMENT_STATUS} />
          <Field label="Catatan pemeriksaan"><textarea name="notes" defaultValue={record.notes} maxLength={1000} /></Field>
        </StaffForm>
      ) : <p className="staff-record-notes">{record.notes || "Belum ada catatan pemeriksaan."}</p>}
      {record.convertedCaseId ? (
        <PatientReference id={record.convertedCaseId} available={linkedPatientAvailable} onOpen={onOpen} />
      ) : canManage && record.assessment === "positive" && (
        <StaffForm label="Tambahkan sebagai pasien" variant="primary" onSave={async () => {
          const updated = await submit("convert-contact", { caseId: record.id });
          const caseId = updated.cases.find((item) => item.id === record.id)?.convertedCaseId;
          if (caseId) onOpen({ tab: "patients", id: caseId });
        }}>
          <p className="staff-hint">Gunakan setelah pemeriksaan Puskesmas mengonfirmasi hasil positif.</p>
        </StaffForm>
      )}
    </Panel>
  );
}

function Treatment({
  record, canManage, submit,
}: { record: CareCase; canManage: boolean; submit: Submit }) {
  const isPatient = record.kind === "patient";
  const label = isPatient ? "Pengobatan TB" : "Pengobatan pencegahan TB";
  const canEdit = canManage && !record.convertedCaseId && !needsAssessmentFollowup(record);
  const calendarState = record.convertedCaseId ? "Pemantauan ditutup" : needsAssessmentFollowup(record)
    ? "Pemantauan dijeda" : record.activated ? "Aktif" : "Belum aktif";
  const courseFacts = [
    ["Mulai pengobatan", formatDate(record.startDate)],
    ["Perkiraan selesai", formatDate(record.endDate)],
    ["Tanggal tuntas", record.completedDate ? formatDate(record.completedDate) : "—"],
    ["Kalender warga", calendarState],
  ];
  return (
    <Panel title={label}>
      <dl className="staff-facts">
        {courseFacts.map(([key, value]) => <div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}
      </dl>
      {record.treatmentNotes && <p className="staff-record-notes">{record.treatmentNotes}</p>}
      {canEdit && (
        <>
          {record.status !== "completed" && <details open={!record.hasCode}>
            <summary className="staff-detail-toggle">{record.hasCode ? "Ubah nomor atau rentang pengobatan" : "Atur nomor dan rentang pengobatan"}</summary>
            <StaffForm label="Simpan pengobatan" success="Pengobatan tersimpan." onSave={(data) => submit("configure-treatment", {
              caseId: record.id,
              code: formValue(data, "code"),
              startDate: formValue(data, "startDate"),
              endDate: formValue(data, "endDate"),
              notes: formValue(data, "notes"),
            })}>
              <p className="staff-hint">Warga memasukkan nomor obat ini untuk mengaktifkan kalender.</p>
              <Field label="Nomor obat">
                <input type="text" name="code" defaultValue={record.code ?? ""} minLength={4} maxLength={20} inputMode="numeric"
                  pattern="[0-9]{4,20}" title="Masukkan 4 sampai 20 angka" autoComplete="off" required />
              </Field>
              <div className="staff-form-grid">
                <Field label="Tanggal mulai"><input type="date" name="startDate" defaultValue={record.startDate ?? ""} required /></Field>
                <Field label="Perkiraan tanggal selesai"><input type="date" name="endDate" defaultValue={record.endDate ?? ""} required /></Field>
              </div>
              <Field label="Catatan pengobatan untuk warga">
                <textarea name="notes" defaultValue={record.treatmentNotes} maxLength={1000} />
              </Field>
            </StaffForm>
          </details>}
          <StaffForm label="Simpan status pengobatan" success="Status pengobatan tersimpan."
            onSave={(data) => submit("update-treatment", { caseId: record.id, status: formValue(data, "status") })}>
            <StatusSelect label="Status pengobatan" name="status" value={record.status} options={TREATMENT_STATUS} />
            <p className="staff-hint">Ubah status berdasarkan keputusan petugas setelah pemeriksaan atau tindak lanjut.</p>
          </StaffForm>
        </>
      )}
    </Panel>
  );
}

function Adherence({
  record, canManage, submit,
}: { record: CareCase; canManage: boolean; submit: Submit }) {
  const overdueDates = datesForDoseReview(record);
  return (
    <Panel title="Tindak lanjut catatan obat">
      {overdueDates.length > 0 && (
        <div className="staff-alert">
          <BellRing size={17} aria-hidden="true" />
          <span>{overdueDates.length} tanggal tanpa catatan. Hubungi warga untuk memeriksa apakah obat diminum.</span>
        </div>
      )}
      {record.followups.length > 0 && (
        <div>
          <h3 className="staff-subheading">Riwayat tindak lanjut</h3>
          <ul className="staff-followups">
            {record.followups.map((followup, index) => (
              <li key={followup.date + "-" + followup.recordedAt + "-" + index}>
                <span className="staff-timestamp">Catatan untuk {formatDate(followup.date)}, dicatat {formatDate(followup.recordedAt)}</span>
                <p className="staff-record-notes">{followup.notes}</p>
              </li>
            ))}
          </ul>
        </div>
      )}
      {overdueDates.length > 0 && (
        canManage ? (
          <StaffForm label="Catat tindak lanjut" success="Tindak lanjut tersimpan." onSave={async (data, form) => {
            await submit("record-followup", { caseId: record.id, date: formValue(data, "date"), notes: formValue(data, "notes") });
            form.reset();
          }}>
            <Field label="Tanggal yang perlu diverifikasi">
              <select name="date" required>
                {overdueDates.map((date) => <option key={date} value={date}>{formatDate(date)}</option>)}
              </select>
            </Field>
            <Field label="Hasil tindak lanjut"><textarea name="notes" maxLength={1000} required /></Field>
          </StaffForm>
        ) : (
          <div>
            <h3 className="staff-subheading">Tanggal yang perlu diverifikasi</h3>
            <p className="staff-hint">{overdueDates.map(formatDate).join(", ")}.</p>
          </div>
        )
      )}
    </Panel>
  );
}

function AppointmentFields({
  appointment, today, allowScheduling = true,
}: { appointment?: Appointment; today: string; allowScheduling?: boolean }) {
  const notes = readAppointmentNotes(appointment?.notes ?? "");
  return (
    <>
      <div className="staff-form-grid">
        <Field label="Tanggal kontrol">
          <input name="date" type="date" min={appointment ? undefined : today} defaultValue={appointment?.date ?? today} required />
        </Field>
        <Field label="Jam kontrol">
          <input name="time" type="time" defaultValue={appointment?.time ?? "09:00"} required />
        </Field>
      </div>
      {appointment && (
        <StatusSelect label="Status kehadiran" name="status"
          value={!allowScheduling && appointment.status === "scheduled" ? "" : appointment.status}
          options={allowScheduling ? APPOINTMENT_STATUS : VISIT_OUTCOMES} />
      )}
      <Field label="Lokasi kontrol (opsional)"><input name="location" type="text" defaultValue={notes.location} maxLength={160} /></Field>
      <Field label="Catatan kontrol"><textarea name="notes" defaultValue={notes.text} maxLength={1000} /></Field>
    </>
  );
}

function Schedule({
  record, appointments, today, canManage, submit,
}: { record: CareCase; appointments: Appointment[]; today: string; canManage: boolean; submit: Submit }) {
  const sorted = [...appointments].sort((first, second) => (first.date + first.time).localeCompare(second.date + second.time));
  return (
    <Panel title="Jadwal kontrol">
      {!sorted.length && <p className="staff-hint">Belum ada jadwal kontrol.</p>}
      {sorted.length > 0 && (
        <ul className="staff-appointments">
          {sorted.map((appointment) => {
            const notes = readAppointmentNotes(appointment.notes);
            const status: StatusLabel = notes.rescheduled && appointment.status === "scheduled"
              ? { label: "Dijadwalkan ulang", tone: "warn" }
              : APPOINTMENT_STATUS[appointment.status];
            return (
              <li key={appointment.id}>
                <div className="staff-section-heading">
                  <strong className="staff-date-pill"><CalendarDays size={16} aria-hidden="true" />{formatDate(appointment.date)}, {appointment.time} WIB</strong>
                  <Status value={status} />
                </div>
                {notes.location && <p className="staff-scope-copy"><MapPin size={16} aria-hidden="true" />{notes.location}</p>}
                {notes.text && <p className="staff-record-notes">{notes.text}</p>}
                {canManage && (
                  <details key={appointment.date + appointment.time + appointment.status + appointment.notes}>
                    <summary>Ubah jadwal atau kehadiran</summary>
                    <StaffForm label="Simpan perubahan" success="Jadwal kontrol diperbarui." onSave={(data) => submit("update-appointment", {
                      appointmentId: appointment.id, date: formValue(data, "date"), time: formValue(data, "time"),
                      status: formValue(data, "status"), notes: formatAppointmentNotes(formValue(data, "location"), formValue(data, "notes")),
                    })}>
                      <AppointmentFields appointment={appointment} today={today} allowScheduling={!record.convertedCaseId} />
                    </StaffForm>
                  </details>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {canManage && !record.convertedCaseId && (
        <details>
          <summary className="staff-detail-toggle">Tambah jadwal kontrol</summary>
          <StaffForm label="Simpan jadwal" variant="primary" success="Jadwal kontrol ditambahkan." onSave={async (data, form) => {
            await submit("create-appointment", {
              caseId: record.id, date: formValue(data, "date"), time: formValue(data, "time"),
              notes: formatAppointmentNotes(formValue(data, "location"), formValue(data, "notes")),
            });
            form.reset();
          }}>
            <AppointmentFields today={today} />
          </StaffForm>
        </details>
      )}
    </Panel>
  );
}

function CaseDetails({
  record, cases, appointments, today, villageName, canManage, submit,
  onBack, onOpen, onArchive, onAddContact,
}: {
  record: CareCase; cases: CareCase[]; appointments: Appointment[]; today: string; villageName: string;
  canManage: boolean; submit: Submit; onBack: () => void; onOpen: (target: RecordTarget) => void;
  onArchive: () => void; onAddContact: () => void;
}) {
  const isPatient = record.kind === "patient";
  const contacts = isPatient ? cases.filter((item) => item.kind === "contact" && item.sourceCaseId === record.id) : [];
  const source = cases.find((item) => item.id === record.sourceCaseId);
  const statuses = [TREATMENT_STATUS[record.status]];
  if (!isPatient) {
    const contactState: StatusLabel = record.convertedCaseId ? { label: "Terdaftar sebagai pasien", tone: "green" }
      : needsAssessmentFollowup(record) ? { label: "Tindak lanjut Puskesmas", tone: "warn" } : TREATMENT_STATUS[record.status];
    statuses.splice(0, 1, ASSESSMENT_STATUS[record.assessment], contactState);
  }
  if (datesForDoseReview(record).length > 0) statuses.push(FOLLOWUP_STATUS);
  return (
    <>
      <RecordHeading person={record.person} description={(isPatient ? "Pasien TB" : "Kontak erat") + " · " + villageName}
        statuses={statuses} onBack={onBack} />
      <div className="staff-detail-grid">
        <PersonFacts person={record.person} village={villageName} />
        {isPatient ? (
          <Panel title="Kontak erat terkait">
            {contacts.length ? (
              <ul className="staff-answers">
                {contacts.map((contact) => (
                  <li key={contact.id}>
                    <button className="staff-back" type="button" onClick={() => onOpen({ tab: "contacts", id: contact.id })}>
                      {contact.person.name}<ChevronRight size={15} aria-hidden="true" />
                    </button>
                    <Status value={statusForCase(contact)} />
                  </li>
                ))}
              </ul>
            ) : <p className="staff-hint">Belum ada kontak erat yang terhubung.</p>}
            {canManage && <button className="button button-secondary staff-action" type="button" onClick={onAddContact}>
              <Plus size={17} aria-hidden="true" />Tambah kontak erat
            </button>}
          </Panel>
        ) : (
          <ContactAssessment record={record} linkedPatientAvailable={cases.some((item) => item.id === record.convertedCaseId)}
            canManage={canManage} submit={submit} onOpen={onOpen} />
        )}
        {source && (
          <Panel title="Pasien terkait">
            <button className="staff-back" type="button" onClick={() => onOpen({ tab: "patients", id: source.id })}>
              {source.person.name}<ChevronRight size={15} aria-hidden="true" />
            </button>
          </Panel>
        )}
        <Treatment key={"treatment-" + record.id + "-" + record.code + "-" + record.status} record={record} canManage={canManage} submit={submit} />
        <Schedule record={record} appointments={appointments} today={today} canManage={canManage} submit={submit} />
        {record.startDate && record.endDate && (
          <div className="resident"><DoseCalendar care={record} today={today} /></div>
        )}
        {(datesForDoseReview(record).length > 0 || record.followups.length > 0) && (
          <Adherence record={record} canManage={canManage} submit={submit} />
        )}
      </div>
      {canManage && <Archive label={isPatient ? "pasien" : "kontak erat"} onArchive={async () => {
        await submit("archive-record", { kind: "case", id: record.id });
        onArchive();
      }} />}
    </>
  );
}

function AddPerson({
  kind, villages, cases, selectedVillage, source, submit, onBack, onSaved,
}: {
  kind: CareCase["kind"]; villages: Village[]; cases: CareCase[]; selectedVillage: string; source?: CareCase;
  submit: Submit; onBack: () => void; onSaved: (created: CareCase) => void;
}) {
  const isContact = kind === "contact";
  const [villageId, setVillageId] = useState(source?.person.villageId || selectedVillage || villages[0]?.id || "");
  const candidates = cases.filter((item) => item.kind === "patient" && item.person.villageId === villageId);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    window.scrollTo({ top: 0 });
    heading.current?.focus({ preventScroll: true });
  }, []);
  return (
    <>
      <button className="staff-back" type="button" onClick={onBack}><ArrowLeft size={17} aria-hidden="true" />Kembali</button>
      <header className="staff-page-heading">
        <div>
          <h1 tabIndex={-1} ref={heading}>{isContact ? "Tambah kontak erat" : "Tambah pasien"}</h1>
          <p>{isContact ? "Daftarkan warga yang perlu ditindaklanjuti oleh Puskesmas." : "Daftarkan warga yang sudah dikonfirmasi positif TB melalui pemeriksaan."}</p>
        </div>
      </header>
      <Panel title={isContact ? "Biodata kontak" : "Biodata pasien"}>
        <StaffForm label={isContact ? "Simpan kontak erat" : "Simpan pasien"} variant="primary" onSave={async (data) => {
          const sourceId = source?.id ?? Number(formValue(data, "sourceCaseId"));
          const updated = await submit(isContact ? "create-contact" : "create-patient", {
            name: formValue(data, "name"), nik: formValue(data, "nik"), phone: formValue(data, "phone"),
            address: formValue(data, "address"), gender: formValue(data, "gender"), villageId,
            sourceCaseId: isContact ? sourceId || undefined : undefined,
            confirmed: isContact ? undefined : data.has("confirmed"),
          });
          const created = updated.cases.find((item) => item.kind === kind && !cases.some((previous) => previous.id === item.id)
            && item.person.nik === formValue(data, "nik"));
          if (created) onSaved(created);
        }}>
          <div className="staff-form-grid">
            <Field label="Nama lengkap"><input name="name" type="text" autoComplete="off" minLength={2} maxLength={100} required /></Field>
            <Field label="NIK"><input name="nik" type="text" inputMode="numeric" pattern="[0-9]{16}" maxLength={16} title="Masukkan 16 digit NIK" required /></Field>
            <Field label="Nomor telepon"><input name="phone" type="tel" autoComplete="off" maxLength={30} required /></Field>
            <Field label="Jenis kelamin">
              <select name="gender" defaultValue="" required>
                <option value="" disabled>Pilih jenis kelamin</option>
                <option value="Laki-laki">Laki-laki</option>
                <option value="Perempuan">Perempuan</option>
                <option value="Tidak disebutkan">Tidak disebutkan</option>
              </select>
            </Field>
            <Field label="Desa">
              <select name="villageId" value={villageId} onChange={(event) => setVillageId(event.target.value)} disabled={Boolean(source)} required>
                {villages.map((village) => <option key={village.id} value={village.id}>{village.name}</option>)}
              </select>
            </Field>
            {isContact && (source ? (
              <Field label="Pasien terkait"><input value={source.person.name} disabled /></Field>
            ) : (
              <Field label="Pasien terkait (opsional)">
                <select key={villageId} name="sourceCaseId" defaultValue=""><option value="">Pilih bila sudah diketahui</option>
                  {candidates.map((item) => <option key={item.id} value={item.id}>{item.person.name}</option>)}
                </select>
              </Field>
            ))}
          </div>
          <Field label="Alamat"><textarea name="address" maxLength={250} required /></Field>
          {!isContact && (
            <label className="staff-confirmation">
              <input type="checkbox" name="confirmed" required />
              <span>Pasien sudah dinyatakan positif TB melalui pemeriksaan layanan kesehatan.</span>
            </label>
          )}
        </StaffForm>
      </Panel>
    </>
  );
}

export function StaffWorkspace({
  active, workspace, submitAction, navigate,
}: { active: StaffTab; workspace: Workspace; submitAction: Submit; navigate?: (tab: StaffTab) => void }) {
  const [villageId, setVillageId] = useState("");
  const [selection, setSelection] = useState<RecordTarget | null>(null);
  const [newRecord, setNewRecord] = useState<"patient" | "contact" | number | null>(null);
  const [banner, setBanner] = useState<{ tab: StaffTab; message: string } | null>(null);

  const user = workspace.user;
  if (!user || user.role === "resident") return null;
  const canManage = user.role === "staff";
  const villageName = (id: string) => workspace.villages.find((village) => village.id === id)?.name ?? id;
  const inScope = (record: Screening | CareCase) => !villageId || record.person.villageId === villageId;
  const screenings = workspace.screenings.filter(inScope);
  const cases = workspace.cases.filter(inScope);
  const current = selection?.tab === active ? selection : null;
  const screening = current?.tab === "screenings" ? screenings.find((item) => item.id === current.id) : undefined;
  const record = current && current.tab !== "screenings"
    ? cases.find((item) => item.id === current.id && item.kind === (current.tab === "patients" ? "patient" : "contact"))
    : undefined;

  function open(target: RecordTarget) {
    setSelection(target);
    setNewRecord(null);
    setBanner(null);
    if (target.tab !== active) navigate?.(target.tab);
  }

  function back() {
    setSelection(null);
    setNewRecord(null);
    setBanner(null);
  }

  const addPatient = newRecord === "patient" && active === "patients";
  const addContact = (newRecord === "contact" && active === "contacts") ||
    (typeof newRecord === "number" && active === "patients" && record?.id === newRecord);

  if (canManage && (addPatient || addContact)) {
    return (
      <div className="staff-workspace">
        <AddPerson key={newRecord} kind={addPatient ? "patient" : "contact"} villages={workspace.villages}
          cases={workspace.cases} selectedVillage={villageId} source={typeof newRecord === "number" ? record : undefined}
          submit={submitAction} onBack={() => setNewRecord(null)}
          onSaved={(created) => {
            if (villageId && villageId !== created.person.villageId) setVillageId(created.person.villageId);
            const tab = created.kind === "patient" ? "patients" : "contacts";
            open({ tab, id: created.id });
            setBanner({ tab, message: created.kind === "patient" ? "Pasien berhasil ditambahkan." : "Kontak erat berhasil ditambahkan." });
          }} />
      </div>
    );
  }

  const notice = banner?.tab === active ? <p className="staff-notice" role="status">{banner.message}</p> : null;
  if (screening || record) {
    const onArchive = () => {
      back();
      setBanner({ tab: active, message: "Data telah diarsipkan." });
    };
    return (
      <div className="staff-workspace">
        {notice}
        {screening && <ScreeningDetails key={"screening-" + screening.id} record={screening} questions={workspace.questions}
          villageName={villageName(screening.person.villageId)} linkedPatientAvailable={workspace.cases.some((item) => item.id === screening.convertedCaseId)}
          canManage={canManage} submit={submitAction} onBack={back}
          onOpen={open} onArchive={onArchive} />}
        {record && <CaseDetails key={"case-" + record.id} record={record} cases={workspace.cases} today={workspace.today}
          appointments={workspace.appointments.filter((appointment) => appointment.caseId === record.id)}
          villageName={villageName(record.person.villageId)} canManage={canManage} submit={submitAction} onBack={back}
          onOpen={open} onArchive={onArchive} onAddContact={() => setNewRecord(record.id)} />}
      </div>
    );
  }

  return (
    <div className="staff-workspace">
      <header className="staff-page-heading">
        <div>
          <h1>{active === "overview" ? (canManage ? "Dasbor Puskesmas" : "Dasbor kader") : LIST_TABS[active].title}</h1>
          {active !== "overview" && <p>{LIST_TABS[active].description}</p>}
        </div>
        <VillagePicker canManage={canManage} selected={villageId} villages={workspace.villages} onChange={(id) => {
          setVillageId(id);
          back();
        }} />
      </header>
      {notice}
      {(active === "contacts" || active === "patients") && canManage && (
        <button className="button button-primary staff-action" type="button"
          onClick={() => setNewRecord(active === "patients" ? "patient" : "contact")}>
          <Plus size={17} aria-hidden="true" />{active === "patients" ? "Tambah pasien" : "Tambah kontak erat"}
        </button>
      )}
      {active === "overview"
        ? <Overview screenings={screenings} cases={cases} appointments={workspace.appointments} today={workspace.today}
          villageName={villageName} navigate={navigate} onOpen={open} />
        : <RecordList key={active + "-" + villageId} tab={active} screenings={screenings} cases={cases}
          today={workspace.today} villageName={villageName} onOpen={open} />}
    </div>
  );
}

export default StaffWorkspace;
