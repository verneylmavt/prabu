"use client";

import { ArrowLeft, ArrowRight, ChevronRight, ClipboardList, Eye, EyeOff, IdCard, Info, KeyRound, MapPin, Pill, ShieldCheck, UserRound, UsersRound, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { AccessField, AccountBackLink, fieldMessage, type FieldErrors, validateAccessForm } from "@/components/access-fields";
import { accessHref, isResidentService } from "@/lib/access-route";
import { LungMascot, VillageScene } from "@/components/illustrations";
import { ScreeningForm } from "@/components/resident";
import { attachScreeningDraft, getGuestScreeningDraft, setScreeningDraft } from "@/lib/screening-draft";
import type { Role, Workspace } from "@/lib/server/contracts";
import { loadWorkspace, residentDestination } from "@/lib/workspace-client";
import "./access-education.css";

const accessRoles = [
  { role: "resident", label: "Warga", icon: UserRound },
  { role: "kader", label: "Kader Desa", icon: UsersRound },
  { role: "staff", label: "Petugas PKM", icon: ShieldCheck },
] as const;

const demoNotice = "Ini versi demo. Gunakan data fiktif.";
const serviceError = "Layanan belum dapat diakses. Coba lagi.";

const registrationSteps = [
  { title: "Data diri", icon: IdCard, fields: ["name", "nik", "gender", "dateOfBirth", "weight", "height"] },
  { title: "Kontak dan alamat", icon: MapPin, fields: ["phone", "villageId", "address"] },
  { title: "Akun", icon: KeyRound, fields: ["email", "password"] },
] satisfies { title: string; icon: LucideIcon; fields: string[] }[];

const registrationErrors = [
  ["Nama lengkap", "name"],
  ["NIK", "nik"],
  ["Jenis kelamin", "gender"],
  ["Tanggal lahir", "dateOfBirth"],
  ["Berat badan", "weight"],
  ["Tinggi badan", "height"],
  ["Nomor telepon", "phone"],
  ["Desa", "villageId"],
  ["Pilih desa", "villageId"],
  ["Alamat", "address"],
  ["Email", "email"],
  ["Masukkan alamat email", "email"],
  ["Kata sandi", "password"],
];

function RegistrationStep({ index, active, children }: { index: number; active: number; children: ReactNode }) {
  const { title, icon: Icon } = registrationSteps[index];
  return (
    <fieldset id={`registration-fields-${index}`} className="account-step" hidden={active !== index} aria-labelledby={`registration-title-${index}`}>
      <div className="account-step-heading">
        <span className="account-role-icon"><Icon size={19} aria-hidden="true" /></span>
        <h2 id={`registration-title-${index}`} tabIndex={-1} aria-describedby={`registration-count-${index}`}>{title}</h2>
        <span className="account-step-count" id={`registration-count-${index}`}>{index + 1} dari {registrationSteps.length}</span>
      </div>
      <div className="account-progress" aria-hidden="true">
        {registrationSteps.map(({ title }, segment) => <span key={title} data-complete={segment <= index} />)}
      </div>
      <div className="account-fields">{children}</div>
    </fieldset>
  );
}

function AccessHero({ destination, roleLabel }: { destination: string | null; roleLabel?: string }) {
  const service = destination === "treatment" ? { label: "Obat", icon: Pill }
    : destination === "contacts" ? { label: "Kontak erat", icon: UsersRound }
    : destination === "screening" ? { label: "Skrining mandiri", icon: ClipboardList }
    : null;
  const Icon = service?.icon;
  return (
    <header className="account-hero">
      <VillageScene className="account-scenery" />
      <LungMascot className="account-mascot" />
      <div className="account-hero-copy">
        {service && Icon && <p className="account-service"><Icon size={16} aria-hidden="true" />{service.label}</p>}
        <h1 id="access-title">{roleLabel ? <>Masuk sebagai <br />{roleLabel}</> : <>Masuk ke <br />PRABU TB</>}</h1>
      </div>
    </header>
  );
}

type AccessProps = {
  destination: string | null;
  mode: string | null;
  draft: string | null;
  role: Role;
  canRecover: boolean;
  demoAvailable: boolean;
};

export function Access({ destination, mode, draft, role, canRecover, demoAvailable }: AccessProps) {
  const router = useRouter();
  const registering = mode === "daftar";
  const signingIn = mode === "login";
  const startScreening = destination === "screening" && mode === null;
  const { label: roleLabel, icon: RoleIcon } = accessRoles.find((entry) => entry.role === role) ?? accessRoles[0];
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [workspaceRetry, setWorkspaceRetry] = useState(0);
  const [initialError, setInitialError] = useState("");
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [pending, setPending] = useState<string | null>(null);
  const authenticating = useRef(false);
  const [showPassword, setShowPassword] = useState(false);
  const [registrationStep, setRegistrationStep] = useState(0);
  const [nextFocus, setNextFocus] = useState<{ id: string } | null>(null);
  const finalStep = registrationStep === registrationSteps.length - 1;

  useEffect(() => {
    let current = true;
    loadWorkspace().then((data) => {
      if (!current) return;
      if (data.user) {
        if (destination === "screening" && data.user.role === "resident") attachScreeningDraft(draft, data.user.id);
        router.replace(data.user.role === "resident" ? residentDestination(destination) : "/ruang");
      } else {
        setWorkspace(data);
      }
    }).catch((cause: unknown) => {
      if (current) setInitialError(cause instanceof Error && !(cause instanceof TypeError) ? cause.message : serviceError);
    });
    return () => { current = false; };
  }, [destination, draft, router, workspaceRetry]);

  useEffect(() => {
    if (nextFocus) document.getElementById(nextFocus.id)?.focus();
  }, [nextFocus]);

  function showStep(index: number, focusId = `registration-title-${index}`) {
    setRegistrationStep(index);
    setNextFocus({ id: focusId });
  }

  async function authenticate(action: "login" | "register" | "demo", fields: Record<string, unknown>) {
    if (authenticating.current) return;
    authenticating.current = true;
    setError("");
    setPending(action === "demo" ? String(fields.role) : action);
    try {
      const data = await loadWorkspace(action, fields);
      if (!data.user) throw new Error("Sesi belum aktif. Coba lagi.");
      if (destination === "screening" && data.user.role === "resident") attachScreeningDraft(draft, data.user.id);
      router.replace(data.user.role === "resident" ? residentDestination(destination) : "/ruang");
    } catch (cause) {
      const message = cause instanceof Error && !(cause instanceof TypeError) ? cause.message : serviceError;
      // The server deliberately doesn't distinguish an email conflict from an NIK conflict.
      const duplicate = action === "register" && message.startsWith("Email atau NIK");
      const field = action === "register" && !duplicate ? registrationErrors.find(([prefix]) => message.startsWith(prefix))?.[1] : undefined;
      if (field) {
        const index = registrationSteps.findIndex(({ fields }) => fields.includes(field));
        setFieldErrors((previous) => ({ ...previous, [field]: message }));
        showStep(index, `access-${field}`);
      } else {
        setError(duplicate ? message + " Periksa email di langkah Akun atau NIK di langkah Data diri." : message);
      }
      authenticating.current = false;
      setPending(null);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (authenticating.current || (registering && !workspace)) return;
    const form = event.currentTarget;
    const currentStep = form.elements.namedItem(`registration-fields-${registrationStep}`);
    const { errors, firstInvalid } = validateAccessForm(
      registering && !finalStep && currentStep instanceof HTMLFieldSetElement ? currentStep : form,
    );
    setFieldErrors(errors);
    setError("");
    if (firstInvalid) {
      if (registering && finalStep) {
        showStep(registrationSteps.findIndex(({ fields }) => fields.includes(firstInvalid.name)), firstInvalid.id);
      } else {
        setNextFocus({ id: firstInvalid.id });
      }
      return;
    }
    if (registering && !finalStep) {
      showStep(registrationStep + 1);
      return;
    }
    void authenticate(registering ? "register" : "login", {
      ...Object.fromEntries(new FormData(form)), role,
    });
  }

  function recheck(event: FormEvent<HTMLFormElement>) {
    const control = event.target;
    if (!(control instanceof HTMLInputElement || control instanceof HTMLSelectElement)) return;
    if (Object.hasOwn(fieldErrors, control.name)) {
      const message = fieldMessage(control);
      setFieldErrors((previous) => ({ ...previous, [control.name]: message }));
    }
    if (error) setError("");
  }

  function enterDemo(role: Role) {
    void authenticate("demo", { role });
  }

  const retry = initialError && (
    <div className="account-retry">
      <p className="form-message error" role="alert">{initialError}</p>
      <button type="button" className="button button-secondary" onClick={() => {
        setInitialError("");
        setWorkspaceRetry((attempt) => attempt + 1);
      }}>Muat ulang</button>
    </div>
  );

  if (startScreening) {
    return (
      <section className="account-sheet guest-screening" aria-labelledby="guest-screening-title">
        <header className="account-intro">
          <div className="account-heading">
            <AccountBackLink href="/" label="Kembali ke Beranda" />
            <h1 id="guest-screening-title">Skrining mandiri</h1>
          </div>
          {demoAvailable && <p>{demoNotice}</p>}
        </header>
        {retry || (workspace
          ? <ScreeningForm workspace={workspace} draftAnswers={getGuestScreeningDraft()}
            introduction="Masuk atau daftar untuk mengirim jawaban ke Puskesmas." guestContinue={(answers) => {
              router.push(accessHref("login", destination, setScreeningDraft(answers)));
            }} />
          : <p role="status">Memuat pertanyaan…</p>)}
      </section>
    );
  }

  if (!registering && !signingIn) {
    return (
      <section className="account-sheet account-illustrated" aria-labelledby="access-title">
        <AccessHero destination={destination} />
        <div className="account-body">
          <h2 className="account-roles-title" id="access-roles-title">Pilih peran</h2>
          <div className="account-roles" aria-labelledby="access-roles-title" role="group">
            {accessRoles.map(({ role: option, label, icon: Icon }) => {
              const content = (
                <>
                  <span className="account-role-icon"><Icon size={21} aria-hidden="true" /></span>
                  <span>{label}</span>
                  <ChevronRight size={18} className="account-role-arrow" aria-hidden="true" />
                </>
              );
              return demoAvailable && option !== "resident" ? (
                <button type="button" key={option} className="button button-secondary account-role" data-role={option} disabled={pending !== null} onClick={() => enterDemo(option)} aria-busy={pending === option}>
                  {content}
                </button>
              ) : (
                <Link key={option} className="button button-secondary account-role" data-role={option} href={accessHref("login", destination, draft, option)}>
                  {content}
                </Link>
              );
            })}
          </div>
          {retry}
          {error && <p className="form-message error" role="alert">{error}</p>}
          {demoAvailable && <p className="account-notice"><Info size={16} aria-hidden="true" />{demoNotice}</p>}
        </div>
      </section>
    );
  }

  const signIn = accessHref("login", destination, draft);
  const credentials = (
    <>
      <AccessField name="email" label="Email" error={fieldErrors.email} type="email" autoComplete="username" required maxLength={254} />
      <AccessField name="password" label="Kata sandi" error={fieldErrors.password} type={showPassword ? "text" : "password"}
        autoComplete={registering ? "new-password" : "current-password"} minLength={registering ? 8 : undefined}
        maxLength={120} required placeholder={registering ? "Minimal 8 karakter" : undefined}
        trailing={
          <button type="button" className="icon-button" aria-label={showPassword ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
            title={showPassword ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"} onClick={() => setShowPassword(!showPassword)}>
            {showPassword ? <EyeOff size={19} aria-hidden="true" /> : <Eye size={19} aria-hidden="true" />}
          </button>
        }
      />
    </>
  );
  const formError = error && <p className="form-message error" role="alert">{error}</p>;

  if (registering) {
    return (
      <section className="account-sheet account-registration" aria-labelledby="access-title">
        <header className="account-intro">
          <div className="account-heading">
            <AccountBackLink href={signIn} label="Kembali ke halaman masuk" />
            <h1 id="access-title">Daftar akun warga</h1>
          </div>
          {demoAvailable
            ? <p className="account-notice"><Info size={16} aria-hidden="true" />{demoNotice}</p>
            : <p>Petugas menggunakan data diri Anda untuk menindaklanjuti skrining.</p>}
        </header>
        {retry}
        <form className="account-form" method="post" noValidate onSubmit={submit} onChange={recheck} aria-busy={pending === "register"}>
          <RegistrationStep index={0} active={registrationStep}>
            <AccessField name="name" label="Nama lengkap" error={fieldErrors.name} autoComplete="name" required maxLength={100} />
            <AccessField name="nik" label="NIK" error={fieldErrors.nik} inputMode="numeric" pattern="[0-9]{16}" maxLength={16} required placeholder="16 digit" />
            <AccessField name="gender" label="Jenis kelamin" error={fieldErrors.gender} required>
              <option value="" disabled>Pilih</option><option>Laki-laki</option><option>Perempuan</option><option>Tidak disebutkan</option>
            </AccessField>
            <AccessField name="dateOfBirth" label="Tanggal lahir" error={fieldErrors.dateOfBirth} type="date" autoComplete="bday" min="0001-01-01" max={workspace?.today} required />
            <AccessField name="weight" label="Berat badan (kg)" error={fieldErrors.weight} type="number" min="1" max="450" step="0.1" placeholder="Opsional" />
            <AccessField name="height" label="Tinggi badan (cm)" error={fieldErrors.height} type="number" min="30" max="260" step="0.1" placeholder="Opsional" />
          </RegistrationStep>
          <RegistrationStep index={1} active={registrationStep}>
            <AccessField name="phone" label="Nomor HP" error={fieldErrors.phone} type="tel" autoComplete="tel" required maxLength={24} />
            <AccessField name="villageId" label="Desa" error={fieldErrors.villageId} required>
              <option value="" disabled>Pilih desa</option>
              {workspace?.villages.map((village) => <option key={village.id} value={village.id}>{village.name}</option>)}
            </AccessField>
            <AccessField name="address" label="Alamat" error={fieldErrors.address} autoComplete="street-address" required maxLength={240} />
          </RegistrationStep>
          <RegistrationStep index={2} active={registrationStep}>{credentials}</RegistrationStep>
          {formError}
          <div className="account-step-actions">
            {registrationStep > 0 && (
              <button type="button" className="button button-secondary" disabled={pending !== null} onClick={() => {
                setError("");
                showStep(registrationStep - 1);
              }}><ArrowLeft size={18} aria-hidden="true" /> Kembali</button>
            )}
            <button type="submit" className="button button-primary account-submit" disabled={pending !== null || !workspace}>
              {pending === "register" ? "Memproses…" : finalStep ? "Daftar akun" : "Lanjut"}
              <ArrowRight size={18} aria-hidden="true" />
            </button>
          </div>
        </form>
        <p className="account-switch">Sudah punya akun? <Link href={signIn}>Masuk</Link></p>
      </section>
    );
  }

  const backToScreening = destination === "screening";
  return (
    <section className="account-sheet account-illustrated" aria-labelledby="access-title">
      <AccessHero destination={destination} roleLabel={roleLabel} />
      <div className="account-body">
        <div className="account-role-row">
          <span><RoleIcon size={18} aria-hidden="true" />{roleLabel}</span>
          <Link className="account-link" href={accessHref(isResidentService(destination) ? "pilih" : null, destination, null)}>
            {backToScreening ? "Kembali ke skrining mandiri" : "Ganti peran"}
          </Link>
        </div>
        {retry}
        <form className="account-form" method="post" noValidate onSubmit={submit} onChange={recheck} aria-busy={pending === "login"}>
          {credentials}
          {role === "resident" && canRecover && (
            <Link className="account-link" href={accessHref("lupa", destination, draft)}>Lupa kata sandi</Link>
          )}
          {formError}
          <button type="submit" className="button button-primary account-submit" disabled={pending !== null}>
            {pending === "login" ? "Memproses…" : "Masuk"}
            <ArrowRight size={18} aria-hidden="true" />
          </button>
        </form>
        {role === "resident" && <p className="account-switch">
          Belum punya akun? <Link href={accessHref("daftar", destination, draft)}>Daftar akun warga</Link>
        </p>}
        {role === "resident" && demoAvailable && (
          <div className="account-demos">
            <button type="button" className="button button-secondary" disabled={pending !== null} onClick={() => enterDemo(role)}>
              <UserRound size={18} aria-hidden="true" /> {pending === role ? "Memuat…" : "Coba dengan akun contoh"}
            </button>
          </div>
        )}
        {demoAvailable && <p className="account-notice"><Info size={16} aria-hidden="true" />{demoNotice}</p>}
      </div>
    </section>
  );
}
