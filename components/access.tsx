"use client";

import { ArrowLeft, ArrowRight, Eye, EyeOff, ShieldCheck, UserRound, UsersRound } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent, type InputHTMLAttributes, type ReactNode } from "react";
import { ScreeningForm } from "@/components/resident";
import { attachScreeningDraft, setScreeningDraft } from "@/lib/screening-draft";
import type { Role, Workspace } from "@/lib/server/contracts";
import { loadWorkspace, residentDestination } from "@/lib/workspace-client";
import "./access-education.css";

const demoRoles = [
  { role: "resident", label: "Warga", icon: UserRound },
  { role: "kader", label: "Kader", icon: UsersRound },
  { role: "staff", label: "Petugas", icon: ShieldCheck },
] as const;

type AccessControl = HTMLInputElement | HTMLSelectElement;
type FieldErrors = Record<string, string>;

function fieldMessage(control: AccessControl): string {
  const { name, value, validity } = control;
  if (validity.badInput) return "Masukkan angka yang valid.";
  if (control.required && !(name === "password" ? value : value.trim())) {
    return control instanceof HTMLSelectElement ? "Pilih salah satu opsi." : "Kolom ini wajib diisi.";
  }
  if (name === "nik" && validity.patternMismatch) return "Masukkan 16 angka sesuai NIK.";
  if (name === "phone" && !/^\+?\d{8,16}$/.test(value.replace(/[\s().-]/g, ""))) return "Masukkan nomor HP berisi 8 sampai 16 angka.";
  if (name === "email" && (validity.typeMismatch || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))) return "Masukkan alamat email yang valid.";
  if (validity.tooShort) return "Gunakan minimal 8 karakter.";
  if ((validity.rangeUnderflow || validity.rangeOverflow) && control instanceof HTMLInputElement) {
    return `Masukkan angka antara ${control.min} dan ${control.max}.`;
  }
  if (validity.stepMismatch) return "Gunakan paling banyak satu angka di belakang koma.";
  return validity.valid ? "" : "Periksa kembali isian ini.";
}

type AccessFieldProps = InputHTMLAttributes<HTMLInputElement> & {
  name: string;
  label: string;
  error?: string;
  trailing?: ReactNode;
};

function AccessField({ name, label, error, children, trailing, ...input }: AccessFieldProps) {
  const id = `access-${name}`;
  const attributes = { id, name, "aria-invalid": error ? true : undefined, "aria-describedby": error ? `${id}-error` : undefined };
  const control = <input {...input} {...attributes} />;
  return (
    <div className="field access-field">
      <label htmlFor={id}>{label}</label>
      {children
        ? <select {...attributes} required={input.required} defaultValue="">{children}</select>
        : trailing ? <div className="account-password-control">{control}{trailing}</div> : control}
      {error && <span className="access-field-error" id={`${id}-error`}>{error}</span>}
    </div>
  );
}

export function Access({ destination, mode, draft }: { destination: string | null; mode: string | null; draft: string | null }) {
  const router = useRouter();
  const registering = mode === "daftar";
  const startScreening = destination === "screening" && !registering && mode !== "login";
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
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
        router.replace(data.user.role === "resident" ? residentDestination(destination) : "/ruang");
      } else {
        setWorkspace(data);
      }
    }).catch((cause: Error) => {
      if (current) setInitialError(cause.message);
    });
    return () => { current = false; };
  }, [destination, router]);

  function switchModeUrl() {
    const next = new URLSearchParams();
    if (!registering) next.set("mode", "daftar");
    else if (destination === "screening") next.set("mode", "login");
    if (destination) next.set("tujuan", destination);
    if (draft) next.set("draft", draft);
    const query = next.toString();
    return query ? `/masuk?${query}` : "/masuk";
  }

  async function authenticate(action: "login" | "register" | "demo", fields: Record<string, unknown>) {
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
    const invalid: FieldErrors = {};
    let firstInvalid: AccessControl | undefined;
    for (const control of event.currentTarget.elements) {
      if (!(control instanceof HTMLInputElement || control instanceof HTMLSelectElement)) continue;
      const message = fieldMessage(control);
      if (message) {
        invalid[control.name] = message;
        firstInvalid ??= control;
      }
    }
    setFieldErrors(invalid);
    if (firstInvalid) {
      setError("");
      firstInvalid.focus();
      return;
    }
    void authenticate(registering ? "register" : "login", Object.fromEntries(new FormData(event.currentTarget)));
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
      <button type="button" className="button button-secondary" onClick={() => window.location.reload()}>Muat ulang</button>
    </div>
  );

  if (startScreening) {
    const signInUrl = "/masuk?mode=login&tujuan=screening";
    return (
      <section className="account-sheet guest-screening" aria-labelledby="guest-screening-title">
        <header className="account-intro">
          <Link className="account-back" href="/"><ArrowLeft size={16} aria-hidden="true" /> Beranda</Link>
          <h1 id="guest-screening-title">Skrining mandiri</h1>
          <p>Jawab pertanyaan tentang gejala Anda. Setelah itu, masuk atau daftar untuk mengirim jawaban ke Puskesmas.</p>
        </header>
        {retry || (workspace
          ? <ScreeningForm workspace={workspace} guestContinue={(answers) => {
              const draftId = setScreeningDraft(answers);
              router.push(`${signInUrl}&draft=${encodeURIComponent(draftId)}`);
            }} />
          : <p role="status">Memuat pertanyaanâ€¦</p>)}
      </section>
    );
  }

  return (
    <section className="account-sheet" aria-labelledby="access-title">
      <header className="account-intro">
        <Link className="account-back" href="/"><ArrowLeft size={16} aria-hidden="true" /> Beranda</Link>
        <h1 id="access-title">{registering ? "Daftar akun warga" : "Masuk ke Teman TB"}</h1>
        <p>{registering ? "Isi data diri agar petugas dapat menindaklanjuti skrining Anda." : "Gunakan email dan kata sandi akun Anda."}</p>
      </header>
      <div className="account-body">
        {retry}
        <form className="account-form" noValidate onSubmit={submit} onChange={recheck}>
          {registering && (
            <fieldset className="account-fields">
              <legend>Data warga</legend>
              <AccessField name="name" label="Nama lengkap" error={fieldErrors.name} autoComplete="name" required maxLength={100} />
              <AccessField name="nik" label="NIK" error={fieldErrors.nik} inputMode="numeric" pattern="[0-9]{16}" maxLength={16} required placeholder="16 digit" />
              <AccessField name="phone" label="Nomor HP" error={fieldErrors.phone} type="tel" autoComplete="tel" required maxLength={24} />
              <AccessField name="gender" label="Jenis kelamin" error={fieldErrors.gender} required>
                <option value="" disabled>Pilih jenis kelamin</option><option>Laki-laki</option><option>Perempuan</option><option>Tidak disebutkan</option>
              </AccessField>
              <AccessField name="villageId" label="Desa" error={fieldErrors.villageId} required>
                <option value="" disabled>Pilih desa</option>
                {workspace?.villages.map((village) => <option key={village.id} value={village.id}>{village.name}</option>)}
              </AccessField>
              <AccessField name="address" label="Alamat" error={fieldErrors.address} autoComplete="street-address" required maxLength={240} />
              <AccessField name="weight" label="Berat badan (kg)" error={fieldErrors.weight} type="number" min="1" max="450" step="0.1" placeholder="Opsional" />
              <AccessField name="height" label="Tinggi badan (cm)" error={fieldErrors.height} type="number" min="30" max="260" step="0.1" placeholder="Opsional" />
            </fieldset>
          )}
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
          {error && <p className="form-message error" role="alert">{error}</p>}
          <button type="submit" className="button button-primary account-submit" disabled={pending !== null || (registering && !workspace)}>
            {pending === "login" || pending === "register" ? "Memprosesâ€¦" : registering ? "Daftar akun" : "Masuk"}
            <ArrowRight size={18} aria-hidden="true" />
          </button>
        </form>
        <p className="account-switch">
          {registering ? "Sudah punya akun?" : "Belum punya akun warga?"}{" "}
          <Link href={switchModeUrl()}>
            {registering ? "Masuk" : "Daftar akun"}
          </Link>
        </p>
        {!registering && workspace?.demoEnabled && (
          <section className="account-demos" aria-labelledby="demo-title">
            <h2 id="demo-title">Coba dengan data contoh</h2>
            <div className="account-demos-list">
              {demoRoles.map(({ role, label, icon: Icon }) => (
                <button type="button" key={role} className="button button-secondary" disabled={pending !== null} onClick={() => enterDemo(role)}>
                  <Icon size={17} aria-hidden="true" /> {pending === role ? "Memuatâ€¦" : label}
                </button>
              ))}
            </div>
          </section>
        )}
      </div>
    </section>
  );
}
