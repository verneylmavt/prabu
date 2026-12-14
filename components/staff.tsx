"use client";

import { cloneElement, useCallback, useContext, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type FormEvent, type ReactElement, type ReactNode, type RefObject } from "react";
import {
  ArrowLeft, BellRing, CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight, ClipboardList, IdCard, Maximize2,
  MapPin, Phone, Plus, Search, SlidersHorizontal, Stethoscope, UsersRound, X, type LucideIcon,
} from "lucide-react";
import { formatVisitTime } from "@/lib/visit-time";
import type {
  AgeGroup, Appointment, AppointmentStatus, Assessment, CareCase, CourseHistory, MedicationVideo, PatientDiagnosis, Person,
  Screening, ScreeningStatus, TreatmentStatus, Village, Workspace,
} from "../lib/server/contracts";
import { DoseCalendar } from "./resident";
import { formatAppointmentNotes, readAppointmentNotes } from "../lib/appointment-notes";
import { offsetDays } from "../lib/server/calendar";
import { formSnapshot, StaffForms, useStaffNavigation, type NavigationGuard } from "./staff-navigation";
import "./staff.css";

type StaffTab = "overview" | "screenings" | "patients" | "contacts";
type ListTab = Exclude<StaffTab, "overview">;
type Submit = (action: string, fields?: Record<string, unknown>) => Promise<Workspace>;
type RecordTarget = { tab: ListTab; id: number };
type ReviewView = "detail" | "shared" | "split" | "expanded";
type OpenRecord = (target: RecordTarget, savedForm?: HTMLFormElement) => void;
type Tone = "blue" | "green" | "warn" | "danger";
type StatusLabel = { label: string; tone?: Tone };
type DateBasis = "created" | "firstDose" | "active";
type Filter = {
  query: string; status: string; diagnosis: string; age: string; hiv: string; diabetes: string;
  basis: DateBasis; from: string; to: string;
};

function sameRecord(a: RecordTarget, b?: RecordTarget | null) {
  return a.tab === b?.tab && a.id === b.id;
}

const SCREENING_RESULTS = {
  unexamined: { label: "Terduga TB", tone: "warn" },
  pending: { label: "Menunggu hasil", tone: "blue" },
  negative: { label: "Negatif", tone: "green" },
  positive_so: { label: "Positif TB-SO", tone: "danger" },
  positive_ro: { label: "Positif TB-RO", tone: "danger" },
} satisfies Record<Exclude<ScreeningStatus, "positive">, StatusLabel>;

const SCREENING_STATUS: Record<ScreeningStatus, StatusLabel> = {
  ...SCREENING_RESULTS,
  positive: { label: "Positif", tone: "danger" },
};

const UNCLASSIFIED: StatusLabel = { label: "Belum diklasifikasikan" };

const PATIENT_DIAGNOSIS: Record<PatientDiagnosis, StatusLabel> = {
  clinical: { label: "Terdiagnosis klinis", tone: "blue" },
  tb_so: { label: "TB-SO", tone: "blue" },
  tb_ro: { label: "TB-RO", tone: "warn" },
};

const AGE_LABEL: Record<AgeGroup | "unknown", StatusLabel> = {
  child: { label: "Usia 0–14 tahun" },
  adult: { label: "Dewasa" },
  senior: { label: "Lansia" },
  unknown: { label: "Belum diketahui" },
};

const HEALTH_LABEL = {
  yes: { label: "Ya" }, no: { label: "Tidak" }, unknown: { label: "Belum diketahui" },
};

const TREATMENT_STATUS: Record<TreatmentStatus, StatusLabel> = {
  pending: { label: "Belum mulai", tone: "blue" },
  active: { label: "On treatment", tone: "blue" },
  completed: { label: "Tuntas", tone: "green" },
  restart: { label: "Mengulang", tone: "warn" },
  lost_to_follow_up: { label: "Loss to follow up", tone: "danger" },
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

const DOSE_OUTCOME = {
  verified_taken: { label: "Sudah diminum", tone: "green" },
  confirmed_missed: { label: "Dosis terlewat", tone: "warn" },
} satisfies Record<"verified_taken" | "confirmed_missed", StatusLabel>;

const REPORT_STATUS = {
  pending: { label: "Menunggu tindak lanjut", tone: "warn" },
  reviewed: { label: "Sudah ditinjau", tone: "blue" },
  resolved: { label: "Selesai ditangani", tone: "green" },
} satisfies Record<"pending" | "reviewed" | "resolved", StatusLabel>;

const SCREENING_STATUS_HINT: Partial<Record<ScreeningStatus, string>> = {
  unexamined: "Skrining diterima. Warga belum diperiksa atau dites.",
  pending: "Tes sudah dilakukan. Hasil masih ditunggu.",
};

const LIST_TABS = {
  screenings: { title: "Skrining mandiri", icon: ClipboardList },
  patients: { title: "Pasien TB", icon: Stethoscope },
  contacts: { title: "Kontak erat", icon: UsersRound },
};

const FOLLOWUP_STATUS: StatusLabel = { label: "Perlu verifikasi", tone: "warn" };
const DEFAULT_FILTER: Filter = { query: "", status: "", diagnosis: "", age: "", hiv: "", diabetes: "", basis: "created", from: "", to: "" };
const FILTER_DIAGNOSES = { ...PATIENT_DIAGNOSIS, unknown: UNCLASSIFIED };
const DATE_BASIS_LABELS: Record<DateBasis, string> = {
  created: "Tanggal pendaftaran", firstDose: "Tanggal dosis pertama", active: "Pengobatan aktif pada periode",
};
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

function healthKey(value?: boolean | null) {
  return value == null ? "unknown" : value ? "yes" : "no";
}

function healthFields(data: FormData) {
  const read = (name: string) => {
    const value = formValue(data, name);
    return value === "yes" ? true : value === "no" ? false : null;
  };
  return { dateOfBirth: formValue(data, "dateOfBirth") || null, hiv: read("hiv"), diabetes: read("diabetes") };
}

function typedDiagnosis(status: ScreeningStatus) {
  return status === "positive_so" ? "tb_so" : status === "positive_ro" ? "tb_ro" : null;
}

function needsAssessmentFollowup(record: CareCase) {
  return record.kind === "contact" && record.assessment === "positive" && !record.converted;
}

function datesForDoseReview(record: CareCase) {
  if (record.converted || needsAssessmentFollowup(record)) return [];
  const reviewed = new Set(record.followups.filter((followup) => followup.outcome).map((followup) => followup.date));
  return record.overdueDates.filter((date) => !reviewed.has(date));
}

function patientStatuses(record: CareCase): StatusLabel[] {
  return [record.diagnosis ? PATIENT_DIAGNOSIS[record.diagnosis] : UNCLASSIFIED,
    TREATMENT_STATUS[record.status], ...(datesForDoseReview(record).length > 0 ? [FOLLOWUP_STATUS] : [])];
}

function contactStatuses(record: CareCase): StatusLabel[] {
  const assessment = ASSESSMENT_STATUS[record.assessment];
  const treatment = TREATMENT_STATUS[record.status];
  return [
    { ...assessment, label: "Pemeriksaan " + (record.assessment === "pending" ? "menunggu" : assessment.label.toLowerCase()) },
    { ...treatment, label: record.converted ? "TPT ditutup" : "TPT " + treatment.label },
    ...(datesForDoseReview(record).length > 0 ? [FOLLOWUP_STATUS] : []),
  ];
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
    const name = villages.find((village) => village.id === selected)?.name;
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

type Row = RecordTarget & { name: string; description: string; statuses: StatusLabel[] };

function Rows({ rows, selected, onOpen }: { rows: Row[]; selected?: RecordTarget | null; onOpen: OpenRecord }) {
  return (
    <ul className="staff-list">
      {rows.map((row) => (
        <li key={row.tab + "-" + row.id}>
          <button className="staff-row" type="button" aria-current={sameRecord(row, selected) ? "true" : undefined} onClick={(event) => {
            event.currentTarget.focus({ preventScroll: true });
            onOpen(row);
          }}>
            <span className="staff-avatar" aria-hidden="true">{initials(row.name)}</span>
            <span className="staff-row-copy">
              <strong>{row.name}</strong>
              <small>{row.description}</small>
            </span>
            <span className="staff-row-status">
              {row.statuses.map((status) => <Status key={status.label} value={status} />)}
            </span>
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

function followupRows(screenings: Screening[], cases: CareCase[], villageName: (id: string) => string): Row[] {
  const overdue = cases.filter((record) => datesForDoseReview(record).length > 0);
  const contactsForAssessment = cases.filter(needsAssessmentFollowup);
  const newScreenings = screenings.filter((record) => record.status === "unexamined" || record.status === "pending");
  return [
    ...overdue.map((record): Row => ({
      tab: record.kind === "patient" ? "patients" : "contacts",
      id: record.id,
      name: record.person.name,
      description: datesForDoseReview(record).length + " tanggal perlu diperiksa, " + villageName(record.person.villageId),
      statuses: record.kind === "patient" ? patientStatuses(record) : contactStatuses(record),
    })),
    ...contactsForAssessment.map((record): Row => ({
      tab: "contacts",
      id: record.id,
      name: record.person.name,
      description: "Kontak erat, " + villageName(record.person.villageId),
      statuses: contactStatuses(record),
    })),
    ...newScreenings.map((record): Row => ({
      tab: "screenings",
      id: record.id,
      name: record.person.name,
      description: "Skrining " + formatDate(record.submittedAt) + ", " + villageName(record.person.villageId),
      statuses: [SCREENING_STATUS[record.status]],
    })),
  ];
}

function Overview({
  screenings, cases, appointments, today, rows, navigate, onOpen, selected,
}: {
  screenings: Screening[];
  cases: CareCase[];
  appointments: Appointment[];
  today: string;
  rows: Row[];
  navigate?: (tab: StaffTab) => void;
  onOpen: OpenRecord;
  selected?: RecordTarget | null;
}) {
  const patientCount = cases.filter((record) => record.kind === "patient").length;
  const counts = [screenings.length, patientCount, cases.length - patientCount];
  const caseById = new Map(cases.map((record) => [record.id, record]));
  const nextVisits = appointments.flatMap((visit) => {
    const record = caseById.get(visit.caseId);
    return record && !record.converted && visit.status === "scheduled" && visit.date >= today ? [{ visit, record }] : [];
  }).sort((a, b) => a.visit.date.localeCompare(b.visit.date) || a.visit.time.localeCompare(b.visit.time)).slice(0, 3);
  return (
    <div className="staff-overview-grid">
      <div className="staff-overview-main">
        <section className="staff-queue" aria-labelledby="staff-tasks-title">
          <div className="staff-section-heading">
            <h2 id="staff-tasks-title">Perlu ditindaklanjuti</h2>
            <span className="staff-queue-total">{rows.length} data</span>
          </div>
          {rows.length
            ? <Rows rows={rows} selected={selected} onOpen={onOpen} />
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
                <button type="button" onClick={(event) => {
                  event.currentTarget.focus({ preventScroll: true });
                  onOpen({ tab: record.kind === "patient" ? "patients" : "contacts", id: record.id });
                }}>
                  <time className="staff-visit-tile" dateTime={visit.date} aria-label={formatDate(visit.date)}>
                    <b>{Number(visit.date.slice(-2))}</b>{MONTH_FORMATTER.format(new Date(visit.date + "T12:00:00Z"))}
                  </time>
                  <span><strong>{record.person.name}</strong><small>{formatVisitTime(visit.time)}{readAppointmentNotes(visit.notes).rescheduled && ", dijadwalkan ulang"}</small></span>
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

function FilterSelect({ label, allLabel, value, options, onChange }: {
  label: string; allLabel: string; value: string; options: Record<string, StatusLabel>; onChange: (value: string) => void;
}) {
  return (
    <label className="staff-filter-group">
      <span>{label}</span>
      <select className="staff-control" value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">{allLabel}</option>
        {Object.entries(options).map(([key, option]) => <option key={key} value={key}>{option.label}</option>)}
      </select>
    </label>
  );
}

function filterStatuses(tab: ListTab): Record<string, StatusLabel> {
  return tab === "screenings" ? { ...SCREENING_RESULTS, positive: UNCLASSIFIED } : {
    ...TREATMENT_STATUS,
    followup: FOLLOWUP_STATUS,
    ...(tab === "contacts" ? {
      assessmentPending: ASSESSMENT_STATUS.pending,
      assessmentNegative: ASSESSMENT_STATUS.negative,
      assessmentPositive: ASSESSMENT_STATUS.positive,
    } : {}),
  };
}

function filteredRows(tab: ListTab, filter: Filter, screenings: Screening[], cases: CareCase[], canManage: boolean,
  allVillages: boolean, villageName: (id: string) => string): Row[] {
  if (filter.from && filter.to && filter.from > filter.to) return [];
  const query = filter.query.trim().toLocaleLowerCase("id-ID");
  const matchesPerson = (person: Person) => [person.name, person.nik, person.phone, villageName(person.villageId)]
    .some((value) => value.toLocaleLowerCase("id-ID").includes(query));
  const matchesRange = (start: string | null, end = start) =>
    (!filter.from && !filter.to) || Boolean(start && end && (!filter.to || start <= filter.to) && (!filter.from || end >= filter.from));
  const matchesCriteria = (age: AgeGroup | null, hiv?: boolean | null, diabetes?: boolean | null) =>
    (!filter.age || (age ?? "unknown") === filter.age) &&
    (!canManage || ((!filter.hiv || healthKey(hiv) === filter.hiv) && (!filter.diabetes || healthKey(diabetes) === filter.diabetes)));
  const rowDescription = (person: Person, date: string, age?: AgeGroup | null) => [
    allVillages && villageName(person.villageId), formatDate(date), age && AGE_LABEL[age].label,
  ].filter(Boolean).join(" · ");
  return tab === "screenings"
    ? screenings.filter((record) => matchesPerson(record.person) && matchesRange(calendarDay(record.submittedAt)) &&
      (!filter.status || record.status === filter.status) && matchesCriteria(record.ageGroup, record.answers.hiv, record.answers.diabetes))
      .map((record): Row => ({
        tab,
        id: record.id,
        name: record.person.name,
        description: rowDescription(record.person, record.submittedAt, record.ageGroup),
        statuses: [SCREENING_STATUS[record.status]],
      }))
    : cases.filter((record) => {
      if (record.kind !== (tab === "patients" ? "patient" : "contact") || !matchesPerson(record.person)) return false;
      if (tab === "patients" && ((!matchesCriteria(record.ageGroup, record.health?.hiv, record.health?.diabetes)) ||
        (filter.diagnosis && (record.diagnosis ?? "unknown") !== filter.diagnosis))) return false;
      if (filter.basis === "created" && !matchesRange(calendarDay(record.createdAt))) return false;
      if (filter.basis === "firstDose" && ![record.firstDoseDate, ...record.courseHistory.map((course) => course.firstDoseDate)]
        .some((date) => matchesRange(date))) return false;
      if (filter.basis === "active" && !matchesRange(record.firstDoseDate, record.completedDate ?? record.endDate) &&
        !record.courseHistory.some((course) => {
          const closed = calendarDay(course.closedAt);
          const lastDay = !course.endDate || (closed && closed < course.endDate) ? closed : course.endDate;
          return matchesRange(course.firstDoseDate, lastDay);
        })) return false;
      if (filter.status === "followup") return datesForDoseReview(record).length > 0;
      if (filter.status.startsWith("assessment")) {
        return filter.status === "assessment" + record.assessment[0].toUpperCase() + record.assessment.slice(1);
      }
      return !filter.status || record.status === filter.status;
    }).map((record): Row => ({
      tab,
      id: record.id,
      name: record.person.name,
      description: rowDescription(record.person, record.createdAt, tab === "patients" ? record.ageGroup : undefined),
      statuses: record.kind === "contact" ? contactStatuses(record) : patientStatuses(record),
    }));
}

function RecordList({ tab, filter, setFilter, rows, scope, addButton, canManage, onOpen, selected }: {
  tab: ListTab; filter: Filter; setFilter: (filter: Filter) => void; rows: Row[]; scope: ReactNode; addButton?: ReactNode;
  canManage: boolean; onOpen: OpenRecord; selected?: RecordTarget | null;
}) {
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filtersId = useId();
  const statuses = filterStatuses(tab);
  const invalidRange = Boolean(filter.from && filter.to && filter.from > filter.to);
  const activeFilters = [
    statuses[filter.status]?.label,
    FILTER_DIAGNOSES[filter.diagnosis as keyof typeof FILTER_DIAGNOSES]?.label,
    AGE_LABEL[filter.age as keyof typeof AGE_LABEL]?.label,
    filter.hiv && `HIV: ${HEALTH_LABEL[filter.hiv as keyof typeof HEALTH_LABEL].label}`,
    filter.diabetes && `Diabetes: ${HEALTH_LABEL[filter.diabetes as keyof typeof HEALTH_LABEL].label}`,
    filter.basis !== "created" && DATE_BASIS_LABELS[filter.basis],
    filter.from && `Dari ${formatDate(filter.from)}`,
    filter.to && `Sampai ${formatDate(filter.to)}`,
  ].filter((label): label is string => Boolean(label));

  return (
    <section className="staff-record-list" aria-label="Daftar rekam">
      <header className="staff-page-heading">
        <h1 tabIndex={-1}>{LIST_TABS[tab].title}</h1>
        <span className="staff-list-count" aria-label={`${rows.length} data`}>{rows.length}</span>
      </header>
      {scope}
      <div className="staff-list-tools">
        <div className="staff-filter-search">
          <Search size={19} aria-hidden="true" />
          <input className="staff-control" type="search" aria-label="Cari data" placeholder="Cari warga"
            title="Cari berdasarkan nama, NIK, nomor telepon, atau desa" value={filter.query}
            onChange={(event) => setFilter({ ...filter, query: event.target.value })} />
        </div>
        <button type="button" className="icon-button staff-icon-button staff-filter-button" aria-label="Filter" title="Filter"
          aria-expanded={filtersOpen} aria-controls={filtersId} onClick={() => setFiltersOpen(!filtersOpen)}>
          <SlidersHorizontal size={20} aria-hidden="true" />
        </button>
      </div>
      {addButton}
      {!filtersOpen && activeFilters.length > 0 && (
        <div className="staff-active-filters" role="group" aria-label="Filter aktif">
          {activeFilters.map((label) => <span key={label}>{label}</span>)}
        </div>
      )}
      <div id={filtersId} className="staff-filter-panel" hidden={!filtersOpen}>
        <div className="staff-filters">
          <FilterSelect label={tab === "screenings" ? "Status pemeriksaan" : tab === "patients" ? "Status pengobatan" : "Status"}
            allLabel={tab === "screenings" ? "Semua hasil" : "Semua status"}
            value={filter.status} options={statuses} onChange={(status) => setFilter({ ...filter, status })} />
          {tab === "patients" && <FilterSelect label="Status pasien" allLabel="Semua diagnosis" value={filter.diagnosis}
            options={FILTER_DIAGNOSES} onChange={(diagnosis) => setFilter({ ...filter, diagnosis })} />}
          {tab !== "contacts" && <FilterSelect label="Kelompok usia" allLabel="Semua usia" value={filter.age}
            options={AGE_LABEL} onChange={(age) => setFilter({ ...filter, age })} />}
          {canManage && tab !== "contacts" && <>
            <FilterSelect label="HIV" allLabel="Semua jawaban" value={filter.hiv} options={HEALTH_LABEL} onChange={(hiv) => setFilter({ ...filter, hiv })} />
            <FilterSelect label="Diabetes" allLabel="Semua jawaban" value={filter.diabetes} options={HEALTH_LABEL} onChange={(diabetes) => setFilter({ ...filter, diabetes })} />
          </>}
          {tab !== "screenings" && (
            <label className="staff-filter-group">
              <span>Dasar periode</span>
              <select className="staff-control" value={filter.basis} onChange={(event) => setFilter({ ...filter, basis: event.target.value as DateBasis })}>
                {Object.entries(DATE_BASIS_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
          )}
          <div className="staff-date-range" role="group" aria-label={tab === "screenings" ? "Periode pengiriman skrining" : "Periode data"}>
            <label className="staff-filter-group">
              <span>Dari tanggal</span>
              <input className="staff-control" type="date" max={filter.to || undefined} value={filter.from}
                onChange={(event) => setFilter({ ...filter, from: event.target.value })} />
            </label>
            <label className="staff-filter-group">
              <span>Sampai tanggal</span>
              <input className="staff-control" type="date" min={filter.from || undefined} value={filter.to}
                onChange={(event) => setFilter({ ...filter, to: event.target.value })} />
            </label>
          </div>
        </div>
      </div>
      {invalidRange ? <p className="staff-notice" role="alert">Tanggal akhir harus sama dengan atau sesudah tanggal awal.</p> : rows.length
        ? <Rows rows={rows} selected={selected} onOpen={onOpen} />
        : <Empty title="Tidak ada hasil" message="Coba ubah pencarian atau filter." />}
    </section>
  );
}

function Panel({ title, icon: Icon, children }: { title: string; icon?: LucideIcon; children: ReactNode }) {
  return <section className="staff-panel"><h2>{Icon && <Icon size={19} aria-hidden="true" />}{title}</h2>{children}</section>;
}

function Field({ label, children }: { label: string; children: ReactElement<{ id?: string }> }) {
  const id = useId();
  return <div className="staff-field"><label htmlFor={id}>{label}</label>{cloneElement(children, { id })}</div>;
}

function StatusSelect({
  label, name, value, options, onChange,
}: { label: string; name: string; value: string; options: Record<string, StatusLabel>; onChange?: (value: string) => void }) {
  return (
    <Field label={label}>
      <select name={name} defaultValue={value} required onChange={(event) => onChange?.(event.target.value)}>
        {value === "" && <option value="" disabled>Pilih status</option>}
        {Object.entries(options).map(([key, option]) => <option value={key} key={key}>{option.label}</option>)}
      </select>
    </Field>
  );
}

function StaffForm({
  children, label, success, variant = "secondary", icon: Icon, resetAfterSave, changesRecordView, onSave, onReset,
}: {
  children?: ReactNode; label: string; success?: string; variant?: "primary" | "secondary";
  icon?: LucideIcon;
  resetAfterSave?: boolean;
  onReset?: () => void;
  changesRecordView?: boolean | ((data: FormData) => boolean);
  onSave: (data: FormData, form: HTMLFormElement) => Promise<unknown>;
}) {
  const scope = useContext(StaffForms);
  const snapshots = scope?.snapshots;
  const entry = useRef<HTMLFormElement>(null);
  const [revision, setRevision] = useState(0);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error: boolean } | null>(null);

  useEffect(() => {
    const form = entry.current;
    if (!form || !snapshots) return;
    snapshots.set(form, formSnapshot(form));
    return () => { snapshots.delete(form); };
  }, [snapshots, revision]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const changesView = typeof changesRecordView === "function" ? changesRecordView(data) : changesRecordView;
    const discarded = changesView && scope ? await scope.confirmRecordChange(form) : [];
    if (!discarded || !form.isConnected) return;
    const finishSave = scope?.startSave();
    if (scope && !finishSave) return;
    setSaving(true);
    setNotice(null);
    try {
      await onSave(data, form);
      // A successful mutation may leave other editors mounted on this record.
      for (const sibling of discarded) {
        if (sibling.isConnected) sibling.reset();
      }
      if (form.isConnected) {
        if (resetAfterSave) form.reset();
        snapshots?.set(form, formSnapshot(form));
      }
      if (success) setNotice({ text: success, error: false });
    } catch (error) {
      setNotice({ text: error instanceof Error ? error.message : "Perubahan belum tersimpan. Coba lagi.", error: true });
    } finally {
      finishSave?.();
      setSaving(false);
    }
  }

  return (
    <form ref={entry} className="staff-form" onSubmit={save} aria-busy={saving} onReset={() => {
      setNotice(null);
      onReset?.();
      setRevision((value) => value + 1);
    }}>
      {children && <fieldset key={revision} className="staff-form-fields" disabled={saving || scope?.writePending}>{children}</fieldset>}
      <button type="submit" className={"button button-" + variant} disabled={saving || scope?.writePending}>
        {!saving && Icon && <Icon size={17} aria-hidden="true" />}{saving ? "Menyimpan…" : label}
      </button>
      {notice && <p className="staff-notice" role={notice.error ? "alert" : "status"}>{notice.text}</p>}
    </form>
  );
}

function PersonFacts({ person, village, ageGroup }: { person: Person; village: string; ageGroup?: AgeGroup | null }) {
  const facts = [
    ["NIK", person.nik], ["Jenis kelamin", person.gender], ["Alamat", person.address],
    ["Desa", village], ["Nomor telepon", person.phone], ["Email", person.email],
  ];
  const age = ageGroup === undefined ? null : AGE_LABEL[ageGroup ?? "unknown"].label;
  if (age) facts.push(["Kelompok usia", age]);
  const summary = [village, age, person.nik && `NIK •••• ${person.nik.slice(-4)}`].filter(Boolean).join(" · ");
  return (
    <details className="staff-biodata">
      <summary>
        <span className="staff-biodata-title"><IdCard size={18} aria-hidden="true" />Biodata</span>
        <ChevronDown size={17} aria-hidden="true" />
        <span className="staff-biodata-summary">{summary}</span>
      </summary>
      <dl className="staff-facts staff-person-facts">
        {facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || "—"}</dd></div>)}
      </dl>
    </details>
  );
}

function RecordHeading({
  person, description, statuses, onExpand, onBack,
}: { person: Person; description: string; statuses: StatusLabel[]; onExpand?: () => void; onBack?: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (heading.current) {
      window.scrollTo({ top: 0 });
      heading.current.focus({ preventScroll: true });
    }
  }, []);
  return (
    <header className="staff-record-heading">
      <span className="staff-avatar staff-record-avatar" aria-hidden="true">{initials(person.name)}</span>
      <div className="staff-record-title">
        <div className="staff-record-name">
          <h1 ref={heading} tabIndex={-1}>{person.name}</h1>
          <div className="staff-record-badges">{statuses.map((status) => <Status key={status.label} value={status} />)}</div>
        </div>
        <p>{description}</p>
      </div>
      <div className="staff-record-actions">
        {person.phone && (
          <a className="icon-button staff-icon-button" aria-label="Telepon" title="Telepon" href={"tel:" + person.phone.replace(/[^\d+]/g, "")}>
            <Phone size={18} aria-hidden="true" />
          </a>
        )}
        {onExpand && <button type="button" className="icon-button staff-icon-button staff-expand" aria-label="Perluas detail" title="Perluas detail" onClick={onExpand}>
          <Maximize2 size={19} aria-hidden="true" />
        </button>}
        {onBack && <button type="button" className="icon-button staff-icon-button staff-close" aria-label="Kembali ke daftar" title="Kembali ke daftar" onClick={onBack}>
          <X size={19} aria-hidden="true" />
        </button>}
      </div>
    </header>
  );
}

function RecordReview({ heading, primary, secondary, screening }: {
  heading: ReactNode; primary: ReactNode; secondary: ReactNode; screening?: boolean;
}) {
  const [tab, setTab] = useState<"record" | "results">("record");
  const recordId = useId();
  const resultsId = useId();
  const tabs = [
    { name: "record", label: screening ? "Jawaban" : "Rekam perawatan", icon: ClipboardList, id: recordId },
    { name: "results", label: screening ? "Hasil pemeriksaan" : "Tindak lanjut", icon: Stethoscope, id: resultsId },
  ] as const;

  return (
    <>
      <div className="staff-review-primary">
        {heading}
        <div className="staff-review-tabs" role="tablist" aria-label={screening ? "Bagian skrining" : "Bagian rekam"}
          onKeyDown={(event) => {
            if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
            event.preventDefault();
            const next = event.key === "Home" || (event.key !== "End" && tab === "results") ? 0 : 1;
            event.currentTarget.querySelectorAll<HTMLButtonElement>("button")[next]?.focus();
            setTab(tabs[next].name);
          }}>
          {tabs.map(({ name, id, label, icon: Icon }) => (
            <button key={name} type="button" role="tab" id={id + "-tab"} aria-controls={id} aria-selected={tab === name}
              tabIndex={tab === name ? 0 : -1} onClick={() => setTab(name)}>
              <Icon size={18} aria-hidden="true" />{label}
            </button>
          ))}
        </div>
        <div className="staff-review-record" id={recordId} role="tabpanel" aria-labelledby={recordId + "-tab"} data-active={tab === "record"}
          onFocus={() => setTab("record")}>
          {primary}
        </div>
      </div>
      <div className="staff-review-results" id={resultsId} role="tabpanel" aria-labelledby={resultsId + "-tab"} data-active={tab === "results"}
        onFocus={() => setTab("results")}>
        {secondary}
      </div>
    </>
  );
}

function Archive({
  label, onArchive,
}: { label: string; onArchive: () => Promise<void> }) {
  return (
    <details className="staff-archive">
      <summary>Arsipkan {label}</summary>
      <StaffForm label="Ya, arsipkan" changesRecordView onSave={onArchive}>
        <p className="staff-hint">Data ini akan disembunyikan dari daftar aktif.</p>
      </StaffForm>
    </details>
  );
}

function DeleteCase({ record, onDelete }: { record: CareCase; onDelete: () => Promise<void> }) {
  const isPatient = record.kind === "patient";
  return (
    <details className="staff-archive staff-delete">
      <summary>Hapus {isPatient ? "pasien" : "kontak erat"}</summary>
      <StaffForm label="Hapus permanen" changesRecordView onSave={onDelete}>
        <p className="staff-record-notes">Rekam perawatan {record.person.name} akan dihapus secara permanen.</p>
        <ul>
          <li>Jadwal kontrol, catatan dosis, tindak lanjut, laporan efek samping, dan video minum obat akan dihapus. Pengingat untuk rekam ini akan berhenti.</li>
          <li>Akun, profil, dan riwayat skrining warga tetap tersimpan.</li>
          {isPatient && <li>Rekam kontak erat terkait tetap tersimpan dan tautan ke pasien sumber akan dilepas.</li>}
        </ul>
        <label className="staff-confirmation">
          <input type="checkbox" required />
          <span>Saya mengonfirmasi penghapusan permanen.</span>
        </label>
      </StaffForm>
    </details>
  );
}

function PatientReference({ id, available, onOpen }: { id: number; available: boolean; onOpen: (target: RecordTarget) => void }) {
  if (!available) return <p className="staff-hint">Rekam pasien telah diarsipkan.</p>;
  return <button className="button button-secondary staff-action" type="button"
    onClick={() => onOpen({ tab: "patients", id })}>Lihat data pasien</button>;
}

function ConfirmDiagnosis({ record, screening, submit }: { record: CareCase; screening?: Screening; submit: Submit }) {
  const diagnosis = screening ? typedDiagnosis(screening.status) : null;
  if (screening ? !diagnosis || record.diagnosis === diagnosis : record.diagnosis !== null) return null;
  return (
    <StaffForm key={diagnosis ?? "unclassified"} label="Konfirmasi diagnosis pasien" onSave={(data) => submit("confirm-patient-diagnosis", {
      caseId: record.id, caseCreatedAt: record.createdAt, diagnosis: diagnosis ?? formValue(data, "diagnosis"), screeningId: screening?.id,
    })}>
      {diagnosis ? <label className="staff-confirmation">
        <input type="checkbox" required />
        <span>Terapkan diagnosis {PATIENT_DIAGNOSIS[diagnosis].label} pada rekam pasien yang terhubung.</span>
      </label> : <StatusSelect label="Diagnosis pasien" name="diagnosis" value="" options={PATIENT_DIAGNOSIS} />}
    </StaffForm>
  );
}

function ScreeningDetails({
  record, villageName, linkedPatient, canManage, submit, onExpand, onBack, onOpen, onArchive,
}: {
  record: Screening; villageName: string; linkedPatient?: CareCase; canManage: boolean; submit: Submit;
  onExpand?: () => void; onBack?: () => void; onOpen: OpenRecord; onArchive: () => void;
}) {
  const [selectedStatus, setSelectedStatus] = useState(record.status);
  const subtype = typedDiagnosis(record.status);
  const enrollmentDiagnosis = subtype ?? (record.status === "unexamined" || record.status === "pending" ? "clinical" : null);
  return (
    <RecordReview screening heading={<RecordHeading person={record.person} description={`${villageName} · Skrining dikirim ${formatDate(record.submittedAt)}`}
      statuses={[SCREENING_STATUS[record.status]]} onExpand={onExpand} onBack={onBack} />}
      primary={<>
        <PersonFacts person={record.person} village={villageName} ageGroup={record.ageGroup} />
        <Panel title="Jawaban skrining" icon={ClipboardList}>
          <ul className="staff-answers">
            {record.questions.filter(({ id }) => canManage || (id !== "hiv" && id !== "diabetes")).map((question) => {
              const answer = record.answers[question.id];
              return (
                <li key={question.id}>
                  <span>{question.text}</span>
                  <Status value={{ label: answer === undefined ? "—" : answer ? "Ya" : "Tidak", tone: answer ? "warn" : undefined }} />
                  {answer && record.details[question.id] && <p className="staff-answer-detail">{record.details[question.id]}</p>}
                </li>
              );
            })}
          </ul>
        </Panel>
      </>}
      secondary={<>
        <Panel title="Hasil pemeriksaan" icon={Stethoscope}>
          {canManage ? (
            <StaffForm label="Simpan hasil" success="Hasil pemeriksaan tersimpan." variant="primary" icon={Check}
              onReset={() => setSelectedStatus(record.status)}
              changesRecordView={(data) => formValue(data, "status") !== record.status}
              onSave={(data) => submit("update-screening", {
                screeningId: record.id, status: formValue(data, "status"), notes: formValue(data, "notes"),
              })}>
              <StatusSelect label="Status pemeriksaan" name="status" value={record.status}
                options={record.status === "positive" ? SCREENING_STATUS : SCREENING_RESULTS}
                onChange={(value) => setSelectedStatus(value as ScreeningStatus)} />
              {SCREENING_STATUS_HINT[selectedStatus] && <p className="staff-hint">{SCREENING_STATUS_HINT[selectedStatus]}</p>}
              <Field label="Keterangan"><textarea name="notes" defaultValue={record.notes} maxLength={1000} /></Field>
            </StaffForm>
          ) : <>
            <div><h3 className="staff-subheading">Status pemeriksaan</h3><Status value={SCREENING_STATUS[record.status]} /></div>
            <div><h3 className="staff-subheading">Keterangan</h3><p className="staff-record-notes">{record.notes || "Belum ada keterangan."}</p></div>
          </>}
          {record.convertedCaseId ? <>
            <PatientReference id={record.convertedCaseId} available={Boolean(linkedPatient)} onOpen={onOpen} />
            {canManage && linkedPatient && <ConfirmDiagnosis record={linkedPatient} screening={record} submit={submit} />}
          </> : canManage && enrollmentDiagnosis && (
            <StaffForm label="Tambah pasien" variant="primary" changesRecordView onSave={async (_, form) => {
              const updated = await submit("convert-screening", { screeningId: record.id, diagnosis: subtype ? undefined : enrollmentDiagnosis });
              const caseId = updated.screenings.find((item) => item.id === record.id)?.convertedCaseId;
              if (caseId) onOpen({ tab: "patients", id: caseId }, form);
            }}>
              {enrollmentDiagnosis === "clinical" ? <label className="staff-confirmation">
                <input type="checkbox" required />
                <span>Diagnosis klinis TB sudah dikonfirmasi oleh petugas.</span>
              </label> : <p className="staff-hint">Pasien akan ditambahkan dengan diagnosis {PATIENT_DIAGNOSIS[enrollmentDiagnosis].label}.</p>}
            </StaffForm>
          )}
        </Panel>
        {canManage && <Archive label="skrining" onArchive={async () => {
          await submit("archive-record", { kind: "screening", id: record.id });
          onArchive();
        }} />}
      </>}
    />
  );
}


function ContactAssessment({
  record, linkedPatientAvailable, canManage, submit, onOpen,
}: { record: CareCase; linkedPatientAvailable: boolean; canManage: boolean; submit: Submit; onOpen: OpenRecord }) {
  return (
    <Panel title="Pemeriksaan kontak erat">
      {canManage && !record.converted ? (
        <StaffForm label="Simpan pemeriksaan" success="Pemeriksaan kontak erat tersimpan."
          changesRecordView={(data) => formValue(data, "assessment") !== record.assessment} onSave={(data) => submit("update-contact", {
          caseId: record.id, assessment: formValue(data, "assessment"), notes: formValue(data, "notes"),
        })}>
          <StatusSelect label="Status pemeriksaan" name="assessment" value={record.assessment} options={ASSESSMENT_STATUS} />
          <Field label="Keterangan"><textarea name="notes" defaultValue={record.notes} maxLength={1000} /></Field>
        </StaffForm>
      ) : <p className="staff-record-notes">{record.notes || "Belum ada keterangan pemeriksaan."}</p>}
      {record.convertedCaseId ? (
        <PatientReference id={record.convertedCaseId} available={linkedPatientAvailable} onOpen={onOpen} />
      ) : canManage && !record.converted && record.assessment === "positive" && (
        <StaffForm label="Tambah pasien" variant="primary" changesRecordView onSave={async (data, form) => {
          const updated = await submit("convert-contact", { caseId: record.id, diagnosis: formValue(data, "diagnosis") });
          const caseId = updated.cases.find((item) => item.id === record.id)?.convertedCaseId;
          if (caseId) onOpen({ tab: "patients", id: caseId }, form);
        }}>
          <StatusSelect label="Diagnosis pasien" name="diagnosis" value="" options={PATIENT_DIAGNOSIS} />
        </StaffForm>
      )}
    </Panel>
  );
}

function ContactLinks({
  record, source, cases, villages, canManage, submit, onOpen,
}: {
  record: CareCase; source?: CareCase; cases: CareCase[]; villages: Village[]; canManage: boolean;
  submit: Submit; onOpen: (target: RecordTarget) => void;
}) {
  const candidates = cases.filter((item) => item.kind === "patient" && item.person.villageId === record.person.villageId &&
    item.person.nik !== record.person.nik);
  const canLinkPatient = canManage && record.linked && cases.some((patient) =>
    patient.id === record.convertedCaseId && patient.kind === "patient" && !patient.linked &&
    patient.person.nik === record.person.nik && patient.person.phone === record.person.phone &&
    patient.person.villageId === record.person.villageId);
  return (
    <Panel title="Kaitan kontak erat">
      <dl className="staff-facts">
        <div><dt>Akun Warga</dt><dd>{record.linked ? "Terhubung" : "Belum terhubung"}</dd></div>
        <div><dt>Pasien sumber</dt><dd>{source?.person.name || "Belum dipilih"}</dd></div>
      </dl>
      {source && <button className="staff-back" type="button" onClick={() => onOpen({ tab: "patients", id: source.id })}>
        Lihat pasien sumber<ChevronRight size={15} aria-hidden="true" />
      </button>}
      {canManage && !record.linked && (
        <>
          <StaffForm label="Tautkan akun Warga" success="Akun Warga sudah terhubung." changesRecordView onSave={() => submit("link-contact", { caseId: record.id })}>
            <p className="staff-hint">NIK, nomor telepon, dan desa harus cocok dengan akun Warga.</p>
          </StaffForm>
          <details>
            <summary className="staff-detail-toggle">Koreksi data untuk penautan</summary>
            <StaffForm key={record.person.nik + "-" + record.person.phone + "-" + record.person.villageId}
              label="Simpan koreksi" onSave={(data) => submit("correct-contact", {
                caseId: record.id, nik: formValue(data, "nik"), phone: formValue(data, "phone"), villageId: formValue(data, "villageId"),
              })}>
              <Field label="NIK kontak"><input name="nik" inputMode="numeric" pattern="[0-9]{16}" maxLength={16} defaultValue={record.person.nik} required /></Field>
              <Field label="Nomor telepon kontak"><input name="phone" type="tel" maxLength={30} defaultValue={record.person.phone} required /></Field>
              <Field label="Desa kontak">
                <select name="villageId" defaultValue={record.person.villageId} required>
                  {villages.map((village) => <option key={village.id} value={village.id}>{village.name}</option>)}
                </select>
              </Field>
            </StaffForm>
          </details>
        </>
      )}
      {canLinkPatient && (
        <StaffForm label="Tautkan rekam pasien" success="Rekam pasien sudah terhubung."
          onSave={() => submit("link-contact", { caseId: record.id })} />
      )}
      {canManage && <details>
        <summary className="staff-detail-toggle">Ubah pasien sumber</summary>
        <StaffForm label="Simpan pasien sumber" success="Kaitan pasien sumber diperbarui." onSave={(data) => submit("link-contact-source", {
          caseId: record.id, sourceCaseId: Number(formValue(data, "sourceCaseId")) || null,
        })}>
          <Field label="Pasien sumber">
            <select key={record.sourceCaseId} name="sourceCaseId" defaultValue={record.sourceCaseId ?? ""}>
              <option value="">Belum dipilih</option>
              {candidates.map((item) => <option key={item.id} value={item.id}>{item.person.name}</option>)}
            </select>
          </Field>
        </StaffForm>
      </details>}
    </Panel>
  );
}

function Treatment({ record, today, canManage, submit }: { record: CareCase; today: string; canManage: boolean; submit: Submit }) {
  const isPatient = record.kind === "patient";
  const label = isPatient ? "Terapi OAT" : "Terapi pencegahan TB (TPT)";
  const duration = isPatient ? 180 : 90;
  const [startDate, setStartDate] = useState(record.startDate ?? "");
  const [restartDate, setRestartDate] = useState("");
  const canEdit = canManage && !record.converted && !needsAssessmentFollowup(record) && record.status !== "completed";
  const paused = record.status === "lost_to_follow_up";
  const hasMissed = record.missedDates.length > 0;
  const needsVerification = datesForDoseReview(record).length > 0;
  const canPause = canEdit && isPatient && Boolean(record.firstDoseDate) && (record.status === "active" || record.status === "restart");
  const canResume = canEdit && paused && !hasMissed && !needsVerification;
  const canRestart = canEdit && (paused || record.status === "restart") && hasMissed;
  const calendarState = record.converted ? "Pemantauan ditutup" : needsAssessmentFollowup(record)
    || paused ? "Pemantauan dijeda" : record.activated ? "Aktif" : "Belum aktif";
  const courseTarget = { caseId: record.id, caseCreatedAt: record.createdAt, courseId: record.courseId };
  const courseFacts = [
    [isPatient ? "Status pengobatan" : "Status TPT", record.converted ? "Ditutup" : TREATMENT_STATUS[record.status].label],
    ["Mulai terjadwal", formatDate(record.startDate)],
    ["Dosis pertama", formatDate(record.firstDoseDate)],
    ["Dosis terakhir terjadwal", formatDate(record.endDate)],
    ["Dosis tercatat", record.doses.filter((dose) => dose.taken).length + " dari " + duration],
    ["Tanggal tuntas", record.completedDate ? formatDate(record.completedDate) : "—"],
    ["Kalender warga", calendarState],
  ];
  return (
    <Panel title={label}>
      <dl className="staff-facts">
        {courseFacts.map(([key, value]) => <div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}
      </dl>
      {record.treatmentNotes && <p className="staff-record-notes">{record.treatmentNotes}</p>}
      {record.readyToComplete && !paused && record.status !== "completed" && (
        <p className="staff-notice" role="status">Seluruh dosis sudah tercatat. Pengobatan siap ditinjau.</p>
      )}
      {paused && <div className="staff-alert">
        <BellRing size={17} aria-hidden="true" />
        <span>{hasMissed ? "Dosis terlewat sudah dikonfirmasi. Atur pengobatan baru."
          : needsVerification ? "Verifikasi tanggal tanpa catatan sebelum melanjutkan pengobatan."
            : "Pengobatan dapat dilanjutkan dengan jadwal yang sama."}</span>
      </div>}
      {canEdit && (
        <>
          {!paused && <details open={!record.hasCode}>
            <summary className="staff-detail-toggle">{record.hasCode ? "Ubah pengaturan pengobatan" : "Atur Nomor Obat dan tanggal mulai"}</summary>
            <StaffForm label="Simpan pengobatan" success="Pengobatan tersimpan."
              changesRecordView={(data) => formValue(data, "code") !== record.code || formValue(data, "startDate") !== record.startDate}
              onReset={() => setStartDate(record.startDate ?? "")} onSave={(data) => submit("configure-treatment", {
              caseId: record.id,
              courseId: record.courseId ?? undefined,
              code: formValue(data, "code"),
              startDate: formValue(data, "startDate"),
              notes: formValue(data, "notes"),
            })}>
              <p className="staff-hint">Warga memasukkan Nomor Obat untuk mengaktifkan kalender.</p>
              <Field label="Nomor Obat">
                <input type="text" name="code" defaultValue={record.code ?? ""} minLength={4} maxLength={20} inputMode="numeric"
                  pattern="[0-9]{4,20}" title="Masukkan 4 sampai 20 angka" autoComplete="off" required />
              </Field>
              <Field label="Tanggal mulai">
                <input type="date" name="startDate" value={startDate} onChange={(event) => setStartDate(event.target.value)}
                  readOnly={Boolean(record.firstDoseDate)} required />
              </Field>
              <p className="staff-hint">Lama pengobatan {duration} hari.{startDate && ` Dosis terakhir terjadwal pada ${formatDate(offsetDays(startDate, duration - 1))}.`}</p>
              <Field label="Catatan pengobatan untuk warga">
                <textarea name="notes" defaultValue={record.treatmentNotes} maxLength={1000} />
              </Field>
            </StaffForm>
          </details>}
          {canPause && <details>
            <summary className="staff-detail-toggle">Loss to follow up</summary>
            <StaffForm label="Tandai Loss to follow up" changesRecordView onSave={() => submit("pause-treatment", courseTarget)}>
              <p className="staff-hint">Pencatatan dosis dan pengingat obat akan dijeda. Pengingat kontrol yang masih terjadwal tetap berjalan.</p>
              <label className="staff-confirmation">
                <input type="checkbox" required />
                <span>Saya sudah meninjau rekam pengobatan ini.</span>
              </label>
            </StaffForm>
          </details>}
          {canResume && <StaffForm label="Lanjutkan pengobatan" variant="primary" changesRecordView
            onSave={() => submit("resume-treatment", courseTarget)} />}
          {canRestart && <details>
            <summary className="staff-detail-toggle">Atur pengobatan ulang</summary>
            <StaffForm label="Mulai pengobatan baru" variant="primary" changesRecordView onReset={() => setRestartDate("")} onSave={(data) => submit("restart-treatment", {
              caseId: record.id, courseId: record.courseId, startDate: formValue(data, "startDate"), notes: formValue(data, "notes"),
            })}>
              <p className="staff-hint">Kalender baru dimulai dari hari pertama. Catatan sebelumnya tersimpan di riwayat pengobatan.</p>
              <Field label="Tanggal mulai pengobatan baru">
                <input type="date" name="startDate" value={restartDate} min={today} onChange={(event) => setRestartDate(event.target.value)} required />
              </Field>
              {restartDate && <p className="staff-hint">Dosis terakhir terjadwal pada {formatDate(offsetDays(restartDate, duration - 1))}.</p>}
              <Field label="Catatan pengobatan baru untuk warga"><textarea name="notes" maxLength={1000} /></Field>
            </StaffForm>
          </details>}
          {!paused && record.readyToComplete && <StaffForm label="Tandai Tuntas" variant="primary" changesRecordView
            onSave={() => submit("update-treatment", { caseId: record.id, courseId: record.courseId, status: "completed" })} />}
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
                <span className="staff-timestamp">Dosis {formatDate(followup.date)}, ditinjau {formatDate(followup.recordedAt)}</span>
                {followup.outcome && <Status value={DOSE_OUTCOME[followup.outcome]} />}
                {record.allowedBackfillDates.includes(followup.date) && <p className="staff-hint">
                  {record.status === "lost_to_follow_up" ? "Warga dapat mencatat dosis ini setelah pengobatan dilanjutkan." : "Warga dapat mengisi catatan untuk tanggal ini."}
                </p>}
                {canManage && followup.notes && <p className="staff-record-notes">{followup.notes}</p>}
              </li>
            ))}
          </ul>
        </div>
      )}
      {overdueDates.length > 0 && (
        canManage ? (
          <StaffForm label="Simpan verifikasi dosis" success="Tindak lanjut tersimpan." resetAfterSave onSave={async (data) => {
            await submit("record-followup", {
              caseId: record.id, courseId: record.courseId, date: formValue(data, "date"),
              notes: formValue(data, "notes"), outcome: formValue(data, "outcome"),
            });
          }}>
            <Field label="Tanggal yang perlu diverifikasi">
              <select name="date" required>
                {overdueDates.map((date) => <option key={date} value={date}>{formatDate(date)}</option>)}
              </select>
            </Field>
            <StatusSelect label="Hasil verifikasi" name="outcome" value="" options={DOSE_OUTCOME} />
            <Field label="Catatan tindak lanjut"><textarea name="notes" maxLength={1000} required /></Field>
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

function AppointmentFields({ appointment, today }: { appointment?: Appointment; today: string }) {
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
        <StatusSelect label="Status kehadiran" name="status" value={appointment.status} options={APPOINTMENT_STATUS} />
      )}
      <Field label="Lokasi kontrol (opsional)"><input name="location" type="text" defaultValue={notes.location} maxLength={160} /></Field>
      <Field label="Catatan kontrol"><textarea name="notes" defaultValue={notes.text} maxLength={1000} /></Field>
    </>
  );
}

function AppointmentList({ appointments, edit }: { appointments: Appointment[]; edit?: (appointment: Appointment) => ReactNode }) {
  const sorted = [...appointments].sort((first, second) => (first.date + first.time).localeCompare(second.date + second.time));
  if (!sorted.length) return <p className="staff-hint">Belum ada jadwal kontrol.</p>;
  return (
    <ul className="staff-appointments">
      {sorted.map((appointment) => {
        const notes = readAppointmentNotes(appointment.notes);
        const status: StatusLabel = notes.rescheduled && appointment.status === "scheduled"
          ? { label: "Dijadwalkan ulang", tone: "warn" }
          : APPOINTMENT_STATUS[appointment.status];
        return (
          <li key={appointment.id}>
            <div className="staff-section-heading">
              <strong className="staff-date-pill"><CalendarDays size={16} aria-hidden="true" />{formatDate(appointment.date)}, {formatVisitTime(appointment.time)}</strong>
              <Status value={status} />
            </div>
            {notes.location && <p className="staff-scope-copy"><MapPin size={16} aria-hidden="true" />{notes.location}</p>}
            {notes.text && <p className="staff-record-notes">{notes.text}</p>}
            {edit?.(appointment)}
          </li>
        );
      })}
    </ul>
  );
}

function Schedule({
  record, appointments, today, canManage, submit,
}: { record: CareCase; appointments: Appointment[]; today: string; canManage: boolean; submit: Submit }) {
  const canEdit = canManage && !record.converted;
  return (
    <Panel title="Jadwal kontrol">
      <AppointmentList appointments={appointments} edit={canEdit ? (appointment) => (
        <details key={appointment.date + appointment.time + appointment.status + appointment.notes}>
          <summary>Ubah jadwal atau kehadiran</summary>
          <StaffForm label="Simpan perubahan" success="Jadwal kontrol diperbarui." onSave={(data) => submit("update-appointment", {
            appointmentId: appointment.id, caseId: record.id, caseCreatedAt: record.createdAt, scheduleVersion: appointment.scheduleVersion,
            date: formValue(data, "date"), time: formValue(data, "time"),
            status: formValue(data, "status"), notes: formatAppointmentNotes(formValue(data, "location"), formValue(data, "notes")),
          })}>
            <AppointmentFields appointment={appointment} today={today} />
          </StaffForm>
        </details>
      ) : undefined} />
      {canEdit && (
        <details>
          <summary className="staff-detail-toggle">Tambah jadwal kontrol</summary>
          <StaffForm label="Simpan jadwal" variant="primary" success="Jadwal kontrol ditambahkan." resetAfterSave onSave={async (data) => {
            await submit("create-appointment", {
              caseId: record.id, courseId: record.courseId ?? undefined, date: formValue(data, "date"), time: formValue(data, "time"),
              notes: formatAppointmentNotes(formValue(data, "location"), formValue(data, "notes")),
            });
          }}>
            <AppointmentFields today={today} />
          </StaffForm>
        </details>
      )}
    </Panel>
  );
}

function MedicationVideos({ doses, videos, canManage }: { doses: CareCase["doses"]; videos: MedicationVideo[]; canManage: boolean }) {
  const uploadsByDate = new Map(videos.map((video) => [video.date, video]));
  const dates = [...new Set([...doses.filter((dose) => dose.taken).map((dose) => dose.date), ...uploadsByDate.keys()])].sort().reverse();
  if (!dates.length) return <p className="staff-hint">Belum ada video minum obat.</p>;
  return (
    <ul className="staff-followups staff-media-list">
      {dates.map((date) => {
        const video = uploadsByDate.get(date);
        return (
          <li key={date}>
            <div className="staff-section-heading">
              <time dateTime={date}>{formatDate(date)}</time>
              <Status value={video ? { label: "Video diunggah", tone: "green" } : { label: "Video belum diunggah" }} />
            </div>
            {canManage && video?.canPlay && (
              <video controls playsInline preload="none" aria-label={"Video minum obat " + formatDate(date)}
                src={"/api/medication-videos/" + encodeURIComponent(video.id)} />
            )}
          </li>
        );
      })}
    </ul>
  );
}

function SideEffects({ record, canManage, submit }: { record: CareCase; canManage: boolean; submit: Submit }) {
  const reports = record.sideEffects;
  return (
    <Panel title="Laporan efek samping">
      {!reports.length && <p className="staff-hint">Belum ada laporan efek samping.</p>}
      {reports.length > 0 && <ul className="staff-followups">
        {reports.map((report) => (
          <li key={report.id}>
            <div className="staff-section-heading">
              {canManage && <time dateTime={report.submittedAt}>Dilaporkan {formatDate(report.submittedAt)}</time>}
              <Status value={REPORT_STATUS[report.status]} />
            </div>
            {canManage && <>
              <dl className="staff-facts">
                <div><dt>Gejala mulai</dt><dd>{formatDate(report.onsetDate)}</dd></div>
              </dl>
              {report.symptoms && <p className="staff-record-notes">{report.symptoms}</p>}
              <details>
                <summary className="staff-detail-toggle">Tindak lanjuti laporan</summary>
                <StaffForm label="Simpan tindak lanjut" success="Tindak lanjut laporan tersimpan." onSave={(data) => submit("review-side-effect", {
                  reportId: report.id, caseId: record.id, caseCreatedAt: record.createdAt, submittedAt: report.submittedAt,
                  status: formValue(data, "status"), notes: formValue(data, "notes"),
                })}>
                  <StatusSelect label="Status laporan" name="status" value={report.status} options={REPORT_STATUS} />
                  <Field label="Catatan internal"><textarea name="notes" defaultValue={report.notes} maxLength={1000} /></Field>
                </StaffForm>
              </details>
            </>}
          </li>
        ))}
      </ul>}
    </Panel>
  );
}

function TreatmentHistory({ courses, canManage, videoEnabled }: { courses: CourseHistory[]; canManage: boolean; videoEnabled: boolean }) {
  return (
    <Panel title="Riwayat pengobatan">
      {courses.map((course) => {
        const datesTaken = course.doses.filter((dose) => dose.taken).map((dose) => dose.date);
        return (
          <details key={course.id} className="staff-course-history">
            <summary className="staff-detail-toggle">{formatDate(course.startDate)} – {formatDate(course.endDate)}</summary>
            <dl className="staff-facts">
              <div><dt>Status saat ditutup</dt><dd><Status value={TREATMENT_STATUS[course.status]} /></dd></div>
              <div><dt>Ditutup pada</dt><dd>{formatDate(course.closedAt)}</dd></div>
              <div><dt>Dosis pertama</dt><dd>{formatDate(course.firstDoseDate)}</dd></div>
              <div><dt>Dosis tercatat</dt><dd>{datesTaken.length}</dd></div>
            </dl>
            {datesTaken.length > 0 && <details>
              <summary className="staff-detail-toggle">Lihat tanggal dosis tercatat</summary>
              <ul className="staff-history-dates">{datesTaken.map((date) => <li key={date}>{formatDate(date)}</li>)}</ul>
            </details>}
            {course.missedDates.length > 0 && <section>
              <h3 className="staff-subheading">Dosis terlewat terkonfirmasi</h3>
              <ul className="staff-history-dates">{course.missedDates.map((date) => <li key={date}>{formatDate(date)}</li>)}</ul>
            </section>}
            <section><h3 className="staff-subheading">Riwayat kontrol</h3><AppointmentList appointments={course.appointments} /></section>
            {videoEnabled && <details>
              <summary className="staff-detail-toggle">Video minum obat</summary>
              <MedicationVideos doses={course.doses} videos={course.videos} canManage={canManage} />
            </details>}
          </details>
        );
      })}
    </Panel>
  );
}

function PatientHealthFields({ record, today }: { record?: CareCase; today: string }) {
  return (
    <div className="staff-form-grid">
      <Field label="Tanggal lahir"><input type="date" name="dateOfBirth" max={today} defaultValue={record?.dateOfBirth ?? ""} /></Field>
      <StatusSelect label="HIV" name="hiv" value={healthKey(record?.health?.hiv)} options={HEALTH_LABEL} />
      <StatusSelect label="Diabetes" name="diabetes" value={healthKey(record?.health?.diabetes)} options={HEALTH_LABEL} />
    </div>
  );
}

function PatientProfile({ record, screenings, today, submit, onOpen }: {
  record: CareCase; screenings: Screening[]; today: string; submit: Submit; onOpen: (target: RecordTarget) => void;
}) {
  const linkedResult = screenings.find((screening) => typedDiagnosis(screening.status));
  return (
    <Panel title="Profil pasien">
      <StaffForm label="Simpan profil pasien" success="Profil pasien tersimpan." onSave={(data) => {
        const values = healthFields(data);
        return submit("update-patient-profile", {
          caseId: record.id, caseCreatedAt: record.createdAt,
          dateOfBirth: values.dateOfBirth === (record.dateOfBirth ?? null) ? undefined : values.dateOfBirth,
          hiv: values.hiv === (record.health?.hiv ?? null) ? undefined : values.hiv,
          diabetes: values.diabetes === (record.health?.diabetes ?? null) ? undefined : values.diabetes,
        });
      }}>
        <PatientHealthFields key={JSON.stringify([record.dateOfBirth, record.health])} record={record} today={today} />
      </StaffForm>
      <ConfirmDiagnosis record={record} screening={linkedResult} submit={submit} />
      {screenings.length > 0 && <details>
        <summary className="staff-detail-toggle">Skrining terkait</summary>
        <ul className="staff-followups">
          {screenings.map((screening) => (
            <li key={screening.id}>
              <button className="staff-back" type="button" onClick={() => onOpen({ tab: "screenings", id: screening.id })}>
                Skrining {formatDate(screening.submittedAt)}<ChevronRight size={15} aria-hidden="true" />
              </button>
              <p className="staff-hint">Jawaban Warga · HIV {HEALTH_LABEL[healthKey(screening.answers.hiv)].label} · Diabetes {HEALTH_LABEL[healthKey(screening.answers.diabetes)].label}</p>
            </li>
          ))}
        </ul>
      </details>}
    </Panel>
  );
}

function CaseDetails({
  record, cases, screenings, appointments, villages, today, villageName, canManage, videoEnabled, submit,
  onExpand, onBack, onOpen, onDelete, onAddContact,
}: {
  record: CareCase; cases: CareCase[]; screenings: Screening[]; appointments: Appointment[]; villages: Village[]; today: string; villageName: string;
  canManage: boolean; videoEnabled: boolean; submit: Submit; onExpand?: () => void; onBack?: () => void; onOpen: OpenRecord;
  onDelete: () => void; onAddContact: () => void;
}) {
  const isPatient = record.kind === "patient";
  const contacts = isPatient ? cases.filter((item) => item.kind === "contact" && item.sourceCaseId === record.id) : [];
  const source = cases.find((item) => item.id === record.sourceCaseId);
  const statuses = isPatient ? patientStatuses(record) : contactStatuses(record);
  return (
    <RecordReview heading={<RecordHeading person={record.person} description={`${villageName} · Terdaftar ${formatDate(record.createdAt)}`}
      statuses={statuses} onExpand={onExpand} onBack={onBack} />}
      primary={<>
        <PersonFacts person={record.person} village={villageName} ageGroup={isPatient ? record.ageGroup : undefined} />
        {isPatient && canManage && <PatientProfile record={record} screenings={screenings} today={today} submit={submit} onOpen={onOpen} />}
        {isPatient ? (
          <Panel title="Kontak erat terkait">
            {contacts.length ? (
              <ul className="staff-answers staff-related-contacts">
                {contacts.map((contact) => (
                  <li key={contact.id}>
                    <button className="staff-back" type="button" onClick={() => onOpen({ tab: "contacts", id: contact.id })}>
                      {contact.person.name}<ChevronRight size={15} aria-hidden="true" />
                    </button>
                    <span className="staff-inline-status">{contactStatuses(contact).map((value) => <Status key={value.label} value={value} />)}</span>
                  </li>
                ))}
              </ul>
            ) : <p className="staff-hint">Belum ada kontak erat.</p>}
            {canManage && <button className="button button-secondary staff-action" type="button" onClick={onAddContact}>
              <Plus size={17} aria-hidden="true" />Tambah kontak erat
            </button>}
          </Panel>
        ) : <ContactLinks record={record} source={source} cases={cases} villages={villages} canManage={canManage} submit={submit} onOpen={onOpen} />}
        {record.startDate && record.endDate && (
          <div className="resident" key={record.courseId}><DoseCalendar care={{ ...record, videos: [] }} today={today} /></div>
        )}
        {record.courseHistory.length > 0 && <TreatmentHistory courses={record.courseHistory} canManage={canManage} videoEnabled={videoEnabled} />}
      </>}
      secondary={<>
        {!isPatient && (
          <ContactAssessment record={record} linkedPatientAvailable={cases.some((item) => item.id === record.convertedCaseId)}
            canManage={canManage} submit={submit} onOpen={onOpen} />
        )}
        <Treatment key={record.id + "-" + record.courseId + "-" + record.code + "-" + record.startDate}
          record={record} today={today} canManage={canManage} submit={submit} />
        <Schedule record={record} appointments={appointments} today={today} canManage={canManage} submit={submit} />
        {(datesForDoseReview(record).length > 0 || record.followups.length > 0) && (
          <Adherence record={record} canManage={canManage} submit={submit} />
        )}
        {videoEnabled && !record.converted && <Panel title="Video minum obat"><MedicationVideos doses={record.doses} videos={record.videos} canManage={canManage} /></Panel>}
        <SideEffects record={record} canManage={canManage} submit={submit} />
        {canManage && <DeleteCase record={record} onDelete={async () => {
          await submit("delete-case", { caseId: record.id, createdAt: record.createdAt });
          onDelete();
        }} />}
      </>}
    />
  );
}

function AddPerson({
  kind, villages, cases, selectedVillage, source, today, submit, onBack, onSaved,
}: {
  kind: CareCase["kind"]; villages: Village[]; cases: CareCase[]; selectedVillage: string; source?: CareCase;
  today: string; submit: Submit; onBack: () => void; onSaved: (created: CareCase) => void;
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
      <button className="icon-button staff-icon-button" type="button" aria-label="Kembali" title="Kembali" onClick={onBack}>
        <ArrowLeft size={18} aria-hidden="true" />
      </button>
      <header className="staff-page-heading">
        <div>
          <h1 tabIndex={-1} ref={heading}>{isContact ? "Tambah kontak erat" : "Tambah pasien"}</h1>
          <p>{isContact ? "Daftarkan warga yang perlu ditindaklanjuti oleh Puskesmas." : "Daftarkan warga dengan diagnosis TB yang sudah dikonfirmasi."}</p>
        </div>
      </header>
      <Panel title={isContact ? "Biodata kontak" : "Biodata pasien"}>
        <StaffForm label={isContact ? "Simpan kontak erat" : "Simpan pasien"} variant="primary" onSave={async (data, form) => {
          const sourceId = source?.id ?? Number(formValue(data, "sourceCaseId"));
          const updated = await submit(isContact ? "create-contact" : "create-patient", {
            name: formValue(data, "name"), nik: formValue(data, "nik"), phone: formValue(data, "phone"),
            address: formValue(data, "address"), gender: formValue(data, "gender"), villageId,
            sourceCaseId: isContact ? sourceId || undefined : undefined,
            confirmed: isContact ? undefined : data.has("confirmed"),
            ...(!isContact && { diagnosis: formValue(data, "diagnosis"), ...healthFields(data) }),
          });
          const created = updated.cases.find((item) => item.kind === kind && !cases.some((previous) => previous.id === item.id)
            && item.person.nik === formValue(data, "nik"));
          if (created && form.isConnected) onSaved(created);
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
          {!isContact && <>
            <StatusSelect label="Diagnosis pasien" name="diagnosis" value="" options={PATIENT_DIAGNOSIS} />
            <PatientHealthFields today={today} />
            <label className="staff-confirmation">
              <input type="checkbox" name="confirmed" required />
              <span>Diagnosis TB pasien sudah dikonfirmasi oleh tenaga kesehatan.</span>
            </label>
          </>}
        </StaffForm>
      </Panel>
    </>
  );
}

type ReturnPosition = { scrollY: number; listScroll: number; trigger: HTMLElement | null };

function reviewColumns() {
  return window.innerWidth >= 1200 ? 3 : window.innerWidth >= 780 ? 2 : 1;
}

function useReviewColumns(detail: RefObject<HTMLElement | null>) {
  const pendingFocus = useRef<HTMLElement | null>(null);
  const subscribe = useCallback((onChange: () => void) => {
    let columns = reviewColumns();
    function onResize() {
      const nextColumns = reviewColumns();
      if (nextColumns === columns) return;
      columns = nextColumns;
      const active = document.activeElement;
      // Capture controls before the new layout can hide or remove them.
      pendingFocus.current = active instanceof HTMLElement && detail.current?.contains(active) &&
        active.matches(".staff-review-tabs button, .staff-record-actions button, .staff-detail-toolbar button") ? active : null;
      onChange();
    }
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [detail]);
  const columns = useSyncExternalStore(subscribe, reviewColumns, () => 1);

  useLayoutEffect(() => {
    const previous = pendingFocus.current;
    pendingFocus.current = null;
    if (!previous || previous.getClientRects().length) return;
    const active = document.activeElement;
    if (active !== previous && active !== document.body) return;

    let replacement: HTMLElement | null | undefined;
    if (previous.matches(".staff-expand, .staff-collapse")) {
      replacement = detail.current?.querySelector(".staff-expand, .staff-collapse, .staff-return");
    } else if (previous.matches(".staff-close, .staff-return")) {
      replacement = detail.current?.querySelector(".staff-close, .staff-collapse, .staff-return");
    }
    const target = replacement ?? detail.current?.querySelector<HTMLElement>(".staff-record-heading h1");
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: "nearest" });
  }, [columns, detail]);

  return columns;
}

function reviewView(columns: number, layout: "list" | "focus" | null, canManage: boolean): ReviewView {
  if (columns === 1) return "detail";
  if (layout === "focus" || (layout === null && columns === 2 && canManage)) return "expanded";
  return columns === 3 ? "split" : "shared";
}

export function StaffWorkspace({
  active, workspace, submitAction, navigate, navigationGuard,
}: {
  active: StaffTab; workspace: Workspace; submitAction: Submit; navigate?: (tab: StaffTab) => void;
  navigationGuard?: RefObject<NavigationGuard | null>;
}) {
  const [villageId, setVillageId] = useState("");
  const [list, setList] = useState<{ tab: StaffTab; filter: Filter; highlight: RecordTarget | null }>({
    tab: active, filter: DEFAULT_FILTER, highlight: null,
  });
  const [originTab, setOriginTab] = useState<StaffTab | null>(null);
  const [selection, setSelection] = useState<RecordTarget | null>(null);
  const [newRecord, setNewRecord] = useState<"patient" | "contact" | number | null>(null);
  const [layout, setLayout] = useState<"list" | "focus" | null>(null);
  const [banner, setBanner] = useState<{ tab: StaffTab; message: string } | null>(null);
  const origin = useRef<HTMLDivElement>(null);
  const detail = useRef<HTMLElement>(null);
  const columns = useReviewColumns(detail);
  const selectedRecord = useRef<RecordTarget | null>(null);
  const returnPosition = useRef<ReturnPosition | null>(null);
  const listScroll = useRef(0);
  const moveLayoutFocus = useRef<"preserve" | "control" | null>(null);

  if (list.tab !== active) setList({ tab: active, filter: DEFAULT_FILTER, highlight: null });

  const clearRecord = useCallback(() => {
    selectedRecord.current = null;
    setOriginTab(null);
    setSelection(null);
    setNewRecord(null);
    setLayout(null);
    setBanner(null);
  }, []);
  const { formScope, enter, leave, reset, guard, confirmation } = useStaffNavigation(clearRecord, workspace.user?.id, navigationGuard);

  const user = workspace.user;
  const canManage = user?.role === "staff";
  const scopedVillage = canManage ? villageId : user?.villageId ?? "";
  const villageName = (id: string) => workspace.villages.find((village) => village.id === id)?.name ?? id;
  const inScope = (record: Screening | CareCase) => !scopedVillage || record.person.villageId === scopedVillage;
  const screenings = workspace.screenings.filter(inScope);
  const cases = workspace.cases.filter(inScope);
  const rows = active === "overview" ? followupRows(screenings, cases, villageName)
    : filteredRows(active, list.filter, screenings, cases, canManage, !scopedVillage, villageName);
  const current = originTab === active ? selection : null;
  const currentIndex = rows.findIndex((row) => sameRecord(row, current));
  const screening = current?.tab === "screenings" ? workspace.screenings.find((item) => item.id === current.id) : undefined;
  const record = current && current.tab !== "screenings"
    ? workspace.cases.find((item) => item.id === current.id && item.kind === (current.tab === "patients" ? "patient" : "contact"))
    : undefined;
  const adding = canManage && originTab === active && newRecord !== null;
  const showingDetail = Boolean(screening || record || adding);
  const view = reviewView(columns, layout, canManage);
  const focused = view === "expanded";
  const besideList = view === "shared" || view === "split";

  function rememberOrigin() {
    if (showingDetail) return;
    listScroll.current = origin.current?.scrollTop ?? 0;
    returnPosition.current = {
      scrollY: window.scrollY,
      listScroll: listScroll.current,
      trigger: document.activeElement instanceof HTMLElement ? document.activeElement : null,
    };
    setOriginTab(active);
    enter();
  }

  function selectRecord(target: RecordTarget) {
    rememberOrigin();
    const next = { tab: target.tab, id: target.id };
    selectedRecord.current = next;
    setSelection(next);
    setList((state) => ({ ...state, highlight: next }));
    setNewRecord(null);
    setBanner(null);
  }

  function open(target: RecordTarget, savedForm?: HTMLFormElement) {
    if (sameRecord(target, selection) && !adding) return;
    if (savedForm) {
      if (selectedRecord.current === selection) selectRecord(target);
    } else {
      guard(() => selectRecord(target));
    }
  }

  function startAdding(kind: "patient" | "contact" | number) {
    guard(() => {
      rememberOrigin();
      setNewRecord(kind);
    });
  }

  function toggleLayout(preserveFocus = false) {
    if (!focused) listScroll.current = origin.current?.scrollTop ?? 0;
    moveLayoutFocus.current = preserveFocus ? "preserve" : "control";
    setLayout(focused ? "list" : "focus");
  }

  function changeVillage(id: string) {
    if (id === villageId) return;
    guard(() => leave(() => {
      setVillageId(id);
      setList({ tab: active, filter: DEFAULT_FILTER, highlight: null });
    }));
  }

  useEffect(() => {
    if (originTab && originTab !== active) reset();
  }, [active, originTab, reset]);

  useEffect(() => {
    if (showingDetail || !returnPosition.current) return;
    const position = returnPosition.current;
    const frame = window.requestAnimationFrame(() => {
      returnPosition.current = null;
      if (origin.current) origin.current.scrollTop = position.listScroll;
      window.scrollTo({ top: position.scrollY });
      const selectedRow = origin.current?.querySelector<HTMLElement>('.staff-row[aria-current="true"]');
      const target = selectedRow ?? (position.trigger?.isConnected ? position.trigger : origin.current?.querySelector("h1"));
      target?.focus({ preventScroll: true });
      if (selectedRow && selectedRow !== position.trigger) selectedRow.scrollIntoView({ block: "nearest" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [showingDetail]);

  useEffect(() => {
    const focus = moveLayoutFocus.current;
    if (!focus) return;
    moveLayoutFocus.current = null;
    if (besideList && origin.current) origin.current.scrollTop = listScroll.current;
    // Escape may have been pressed in a field that stays mounted in both layouts.
    const focused = document.activeElement;
    const target = focus === "preserve" && focused instanceof HTMLElement && detail.current?.contains(focused)
      ? focused
      : detail.current?.querySelector<HTMLButtonElement>(view === "expanded" ? ".staff-collapse" : ".staff-expand");
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: "nearest" });
  }, [layout, besideList, view]);

  useEffect(() => {
    const list = origin.current;
    if (!list || !current || adding || !besideList) return;
    // The full-page list becomes an independent scroll area beside the record.
    const revealSelection = () => {
      if (!list.clientHeight) return;
      const row = list.querySelector<HTMLElement>('.staff-row[aria-current="true"]');
      if (!row) return;
      const bounds = list.getBoundingClientRect();
      const item = row.getBoundingClientRect();
      if (item.top < bounds.top || item.bottom > bounds.bottom) {
        list.scrollTop += item.top - bounds.top - Math.max(0, (list.clientHeight - item.height) / 2);
      }
    };
    revealSelection();
    const observer = new ResizeObserver(revealSelection);
    observer.observe(list);
    return () => observer.disconnect();
  }, [current, adding, besideList]);

  if (!user || user.role === "resident") return null;

  const notice = banner?.tab === active ? <p className="staff-notice" role="status">{banner.message}</p> : null;
  const onRemove = (message: string) => {
    if (selectedRecord.current === selection) leave(() => setBanner({ tab: active, message }));
  };
  const expand = besideList ? () => toggleLayout() : undefined;
  const back = () => guard(() => leave());
  const collapseLabel = active === "overview" ? "Tampilkan antrean" : "Tampilkan daftar";
  const scope = <VillagePicker canManage={canManage} selected={scopedVillage} villages={workspace.villages} onChange={changeVillage} />;
  const highlightedRecord = current ?? list.highlight;
  return (
    <StaffForms.Provider value={canManage ? formScope : null}>
      <div className="staff-workspace" data-view={showingDetail ? (adding ? "editing" : view) : "list"}>
        <div className="staff-origin" ref={origin}>
          {!showingDetail && notice}
          {active === "overview" ? <>
            <header className="staff-page-heading">
              <h1 tabIndex={-1}>{canManage ? "Dasbor Puskesmas" : "Dasbor kader"}</h1>
              {scope}
            </header>
            <Overview screenings={screenings} cases={cases} appointments={workspace.appointments} today={workspace.today}
              rows={rows} navigate={navigate} onOpen={open} selected={highlightedRecord} />
          </> : <RecordList key={active + "-" + villageId} tab={active} filter={list.filter} setFilter={(filter) => setList((state) => ({ ...state, filter }))}
            rows={rows} scope={scope} canManage={canManage} onOpen={open} selected={highlightedRecord}
            addButton={active !== "screenings" && canManage && (
              <button className="button button-primary staff-action staff-origin-add" type="button"
                onClick={(event) => {
                  event.currentTarget.focus({ preventScroll: true });
                  startAdding(active === "patients" ? "patient" : "contact");
                }}>
                <Plus size={17} aria-hidden="true" />{active === "patients" ? "Tambah pasien" : "Tambah kontak erat"}
              </button>
            )} />}
        </div>
        {showingDetail && (
          <section className="staff-detail" data-kind={screening ? "screening" : "care"} ref={detail} aria-label="Detail rekam" onKeyDown={(event) => {
            if (event.key === "Escape" && !event.defaultPrevented && focused && !adding && !formScope.writePending) toggleLayout(true);
          }}>
            {notice}
            {adding ? (
              <AddPerson key={newRecord} kind={newRecord === "patient" ? "patient" : "contact"} villages={workspace.villages}
                cases={workspace.cases} selectedVillage={villageId} source={typeof newRecord === "number" ? record : undefined}
                today={workspace.today} submit={submitAction} onBack={() => guard(() => {
                  if (selection) setNewRecord(null);
                  else leave();
                })}
                onSaved={(created) => {
                  const tab = created.kind === "patient" ? "patients" : "contacts";
                  selectRecord({ tab, id: created.id });
                  setBanner({ tab: active, message: created.kind === "patient" ? "Pasien berhasil ditambahkan." : "Kontak erat berhasil ditambahkan." });
                }} />
            ) : (
              <>
                {!besideList && <div className="staff-detail-toolbar">
                  <button type="button" className={"staff-back " + (focused ? "staff-collapse" : "staff-return")}
                    onClick={focused ? () => toggleLayout() : back}>
                    <ArrowLeft size={19} aria-hidden="true" />{focused ? collapseLabel : "Kembali ke daftar"}
                  </button>
                  {focused && currentIndex >= 0 && <div className="staff-record-steps" aria-label="Navigasi rekam" role="group">
                    <span>{currentIndex + 1} dari {rows.length} data</span>
                    <button className="icon-button staff-icon-button" type="button" aria-label="Sebelumnya" title="Sebelumnya"
                      onClick={() => open(rows[currentIndex - 1])} disabled={currentIndex === 0}>
                      <ChevronLeft size={19} aria-hidden="true" />
                    </button>
                    <button className="button button-secondary" type="button" aria-label="Berikutnya"
                      onClick={() => open(rows[currentIndex + 1])} disabled={currentIndex === rows.length - 1}>
                      Berikutnya<ChevronRight size={19} aria-hidden="true" />
                    </button>
                  </div>}
                </div>}
                {screening && <ScreeningDetails key={"screening-" + screening.id} record={screening}
                  villageName={villageName(screening.person.villageId)} linkedPatient={workspace.cases.find((item) => item.id === screening.convertedCaseId)}
                  canManage={canManage} submit={submitAction} onExpand={expand} onBack={besideList ? back : undefined} onOpen={open}
                  onArchive={() => onRemove("Data telah diarsipkan.")} />}
                {record && <CaseDetails key={`case-${record.id}-${record.createdAt}`} record={record} cases={workspace.cases} villages={workspace.villages} today={workspace.today}
                  screenings={workspace.screenings.filter((item) => item.convertedCaseId === record.id)}
                  appointments={workspace.appointments.filter((appointment) => appointment.caseId === record.id)}
                  villageName={villageName(record.person.villageId)} canManage={canManage} videoEnabled={workspace.videoEnabled} submit={submitAction} onExpand={expand}
                  onBack={besideList ? back : undefined} onOpen={open} onDelete={() => onRemove("Rekam perawatan telah dihapus.")} onAddContact={() => startAdding(record.id)} />}
              </>
            )}
          </section>
        )}
        {confirmation}
      </div>
    </StaffForms.Provider>
  );
}

export default StaffWorkspace;
