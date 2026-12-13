"use client";

import { ArrowLeft, ArrowRight, Eye, EyeOff, ShieldCheck, UserRound, UsersRound } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { AccessField, fieldMessage, type FieldErrors, validateAccessForm } from "@/components/access-fields";
import { accessHref } from "@/lib/access-route";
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
  const startScreening = destination === "screening" && !registering && mode !== "login";
  const roleLabel = accessRoles.find((entry) => entry.role === role)?.label;
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [workspaceRetry, setWorkspaceRetry] = useState(0);
  const [initialError, setInitialError] = useState("");
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [pending, setPending] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);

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
    }).catch((cause: Error) => {
      if (current) setInitialError(cause.message);
    });
    return () => { current = false; };
  }, [destination, draft, router, workspaceRetry]);

  async function authenticate(action: "login" | "register" | "demo", fields: Record<string, unknown>) {
    if (pending) return;
    setError("");
    setPending(action === "demo" ? String(fields.role) : action);
    try {
      const data = await loadWorkspace(action, fields);
      if (!data.user) throw new Error("Sesi belum aktif. Silakan coba lagi.");
      if (destination === "screening" && data.user.role === "resident") attachScreeningDraft(draft, data.user.id);
      router.replace(data.user.role === "resident" ? residentDestination(destination) : "/ruang");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Gagal masuk. Silakan coba lagi.");
      setPending(null);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const { errors, firstInvalid } = validateAccessForm(event.currentTarget);
    setFieldErrors(errors);
    if (firstInvalid) {
      setError("");
      firstInvalid.focus();
      return;
    }
    void authenticate(registering ? "register" : "login", {
      ...Object.fromEntries(new FormData(event.currentTarget)), role,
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
          <div className="guest-screening-heading">
            <Link className="account-back" href="/"><ArrowLeft size={19} aria-hidden="true" /><span>Beranda</span></Link>
            <h1 id="guest-screening-title">Skrining mandiri</h1>
          </div>
          <p>{demoAvailable
            ? "Ini versi demo. Gunakan data fiktif. Masuk atau daftar untuk mengirim jawaban ke Puskesmas."
            : "Jawab pertanyaan tentang gejala Anda. Setelah itu, masuk atau daftar untuk mengirim jawaban ke Puskesmas."}</p>
        </header>
        {retry || (workspace
          ? <ScreeningForm workspace={workspace} draftAnswers={getGuestScreeningDraft()} guestContinue={(answers) => {
              router.push(accessHref("login", destination, setScreeningDraft(answers)));
            }} />
          : <p role="status">Memuat pertanyaan…</p>)}
      </section>
    );
  }

  if (!registering && !signingIn) {
    return (
      <section className="account-sheet account-entry" aria-labelledby="access-title">
        <header className="account-intro">
          <Link className="account-back" href="/"><ArrowLeft size={16} aria-hidden="true" /> Beranda</Link>
          <h1 id="access-title">Masuk ke PRABU TB</h1>
          <p>{demoAvailable ? "Ini versi demo. Gunakan akun contoh atau isi dengan data fiktif." : "Pilih peran Anda untuk membuka layanan."}</p>
        </header>
        <div className="account-roles" aria-label="Pilihan peran" role="group">
          {accessRoles.map(({ role: option, label, icon: Icon }) => {
            const content = (
              <>
                <span className="account-role-icon"><Icon size={21} aria-hidden="true" /></span>
                <span>{label}</span>
                <ArrowRight size={18} className="account-role-arrow" aria-hidden="true" />
              </>
            );
            return demoAvailable && option !== "resident" ? (
              <button type="button" key={option} className="button button-secondary account-role" data-role={option} disabled={pending !== null} onClick={() => enterDemo(option)} aria-label={label} aria-busy={pending === option}>
                {content}
              </button>
            ) : (
              <Link key={option} className="button button-secondary account-role" data-role={option} href={accessHref("login", destination, null, option)}>
                {content}
              </Link>
            );
          })}
        </div>
        {retry}
        {error && <p className="form-message error" role="alert">{error}</p>}
      </section>
    );
  }

  const back = accessHref(null, destination, null);
  return (
    <section className={registering ? "account-sheet account-registration" : "account-sheet"} aria-labelledby="access-title">
      <header className="account-intro">
        <Link className="account-back" href={back}><ArrowLeft size={16} aria-hidden="true" /> {destination === "screening" ? "Skrining mandiri" : "Pilih peran"}</Link>
        <h1 id="access-title">{registering ? "Daftar akun warga" : `Masuk sebagai ${roleLabel}`}</h1>
        <p>{demoAvailable ? "Ini versi demo. Gunakan data fiktif." : registering ? "Isi data diri agar petugas dapat menindaklanjuti skrining Anda." : "Gunakan email dan kata sandi akun Anda."}</p>
      </header>
      <div className="account-body">
        {retry}
        <form className="account-form" method="post" noValidate onSubmit={submit} onChange={recheck}>
          {registering && (
            <fieldset className="account-fields">
              <legend>Data warga</legend>
              <AccessField name="name" label="Nama lengkap" error={fieldErrors.name} autoComplete="name" required maxLength={100} />
              <AccessField name="nik" label="NIK" error={fieldErrors.nik} inputMode="numeric" pattern="[0-9]{16}" maxLength={16} required placeholder="16 digit" />
              <AccessField name="phone" label="Nomor HP" error={fieldErrors.phone} type="tel" autoComplete="tel" required maxLength={24} />
              <AccessField name="gender" label="Jenis kelamin" error={fieldErrors.gender} required>
                <option value="" disabled>Pilih jenis kelamin</option><option>Laki-laki</option><option>Perempuan</option><option>Tidak disebutkan</option>
              </AccessField>
              <AccessField name="dateOfBirth" label="Tanggal lahir" error={fieldErrors.dateOfBirth} type="date" autoComplete="bday" max={workspace?.today} required />
              <AccessField name="villageId" label="Desa" error={fieldErrors.villageId} required>
                <option value="" disabled>Pilih desa</option>
                {workspace?.villages.map((village) => <option key={village.id} value={village.id}>{village.name}</option>)}
              </AccessField>
              <AccessField name="address" label="Alamat" error={fieldErrors.address} autoComplete="street-address" required maxLength={240} />
              <AccessField name="weight" label="Berat badan (kg)" error={fieldErrors.weight} type="number" min="1" max="450" step="0.1" placeholder="Opsional" />
              <AccessField name="height" label="Tinggi badan (cm)" error={fieldErrors.height} type="number" min="30" max="260" step="0.1" placeholder="Opsional" />
            </fieldset>
          )}
          <div className="account-credentials">
            <AccessField name="email" label="Email" error={fieldErrors.email} type="email" autoComplete="username" required maxLength={254} placeholder="nama@contoh.id" />
            <AccessField name="password" label="Kata sandi" error={fieldErrors.password} type={showPassword ? "text" : "password"}
              autoComplete={registering ? "new-password" : "current-password"} minLength={registering ? 8 : undefined}
              maxLength={120} required placeholder={registering ? "Minimal 8 karakter" : "Masukkan kata sandi"}
              trailing={
                <button type="button" className="icon-button" aria-label={showPassword ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"} onClick={() => setShowPassword(!showPassword)}>
                  {showPassword ? <EyeOff size={19} aria-hidden="true" /> : <Eye size={19} aria-hidden="true" />}
                </button>
              }
            />
          </div>
          {!registering && role === "resident" && canRecover && (
            <Link className="account-link" href={accessHref("lupa", destination, draft)}>Lupa kata sandi</Link>
          )}
          {error && <p className="form-message error" role="alert">{error}</p>}
          <button type="submit" className="button button-primary account-submit" disabled={pending !== null || (registering && !workspace)}>
            {pending === "login" || pending === "register" ? "Memproses…" : registering ? "Daftar akun" : "Masuk"}
            <ArrowRight size={18} aria-hidden="true" />
          </button>
        </form>
        {role === "resident" && <p className="account-switch">
          {registering ? "Sudah punya akun?" : "Belum punya akun warga?"}{" "}
          <Link href={accessHref(registering ? "login" : "daftar", destination, draft)}>
            {registering ? "Masuk" : "Daftar akun"}
          </Link>
        </p>}
        {!registering && role === "resident" && demoAvailable && (
          <div className="account-demos">
            <button type="button" className="button button-secondary" disabled={pending !== null} onClick={() => enterDemo(role)}>
              <UserRound size={18} aria-hidden="true" /> {pending === role ? "Memuat…" : "Coba dengan akun contoh"}
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
