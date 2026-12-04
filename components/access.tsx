"use client";

import { ArrowLeft, ArrowRight, ClipboardCheck, Eye, EyeOff, HeartHandshake, ShieldCheck, UserRound, UsersRound } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import type { Role, Workspace } from "@/lib/server/contracts";
import { loadWorkspace, residentDestination } from "@/lib/workspace-client";

const demoRoles = [
  { role: "resident", label: "Warga", icon: UserRound },
  { role: "kader", label: "Kader", icon: UsersRound },
  { role: "staff", label: "Petugas", icon: ShieldCheck },
] as const;

export function Access() {
  const router = useRouter();
  const params = useSearchParams();
  const destination = params.get("tujuan");
  const registering = params.get("mode") === "daftar";
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [initialError, setInitialError] = useState("");
  const [error, setError] = useState("");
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
    if (destination) next.set("tujuan", destination);
    const query = next.toString();
    return query ? `/masuk?${query}` : "/masuk";
  }

  async function authenticate(action: "login" | "register" | "demo", fields: Record<string, unknown>) {
    setError("");
    setPending(action === "demo" ? String(fields.role) : action);
    try {
      const data = await loadWorkspace(action, fields);
      if (!data.user) throw new Error("Sesi belum aktif. Silakan coba lagi.");
      router.replace(data.user.role === "resident" ? residentDestination(destination) : "/ruang");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Gagal masuk. Silakan coba lagi.");
      setPending(null);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void authenticate(registering ? "register" : "login", Object.fromEntries(new FormData(event.currentTarget)));
  }

  function enterDemo(role: Role) {
    void authenticate("demo", { role });
  }

  return (
    <section className="access-frame" aria-labelledby="access-title">
      <aside className="access-side">
        <span className="access-side-icon"><HeartHandshake size={31} aria-hidden="true" /></span>
        <h2>Ruang layanan Teman TB</h2>
        <p>Kirim skrining, pantau pengobatan, dan lihat jadwal kontrol Anda.</p>
        <div className="access-side-caption"><ClipboardCheck size={19} aria-hidden="true" /> Puskesmas Driyorejo</div>
      </aside>
      <div className="access-card">
        <Link className="back-link" href="/"><ArrowLeft size={17} aria-hidden="true" /> Beranda</Link>
        <h1 id="access-title">{registering ? "Daftar akun warga" : "Masuk ke Teman TB"}</h1>
        <p className="access-description">{registering ? "Isi data diri agar petugas dapat menindaklanjuti skrining Anda." : "Gunakan email dan kata sandi akun Anda."}</p>
        {initialError && (
          <div className="access-retry">
            <p className="form-message error" role="alert">{initialError}</p>
            <button type="button" className="button button-secondary" onClick={() => window.location.reload()}>Muat ulang</button>
          </div>
        )}
        <form className="access-form" key={registering ? "daftar" : "masuk"} onSubmit={submit}>
          {registering && (
            <div className="registration-fields">
              <label className="field">Nama lengkap<input name="name" autoComplete="name" required maxLength={100} /></label>
              <label className="field">NIK<input name="nik" inputMode="numeric" pattern="[0-9]{16}" maxLength={16} required placeholder="16 digit" /></label>
              <label className="field">Nomor HP<input name="phone" type="tel" autoComplete="tel" required maxLength={24} /></label>
              <label className="field">Jenis kelamin<select name="gender" defaultValue="" required>
                <option value="" disabled>Pilih</option><option>Laki-laki</option><option>Perempuan</option><option>Tidak disebutkan</option>
              </select></label>
              <label className="field">Desa<select name="villageId" defaultValue="" required>
                <option value="" disabled>Pilih desa</option>
                {workspace?.villages.map((village) => <option key={village.id} value={village.id}>{village.name}</option>)}
              </select></label>
              <label className="field">Alamat<input name="address" autoComplete="street-address" required maxLength={240} /></label>
              <label className="field">Berat badan (kg)<input name="weight" type="number" min="1" max="450" step="0.1" placeholder="Opsional" /></label>
              <label className="field">Tinggi badan (cm)<input name="height" type="number" min="30" max="260" step="0.1" placeholder="Opsional" /></label>
            </div>
          )}
          <label className="field">Email<input name="email" type="email" autoComplete="username" required maxLength={254} placeholder="nama@contoh.id" /></label>
          <div className="password-field">
            <label className="field" htmlFor="access-password">Kata sandi</label>
            <div className="password-input">
              <input id="access-password" name="password" type={showPassword ? "text" : "password"} autoComplete={registering ? "new-password" : "current-password"} minLength={registering ? 8 : undefined} maxLength={120} required placeholder={registering ? "Minimal 8 karakter" : "Masukkan kata sandi"} />
              <button type="button" className="icon-button" aria-label={showPassword ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"} onClick={() => setShowPassword(!showPassword)}>
                {showPassword ? <EyeOff size={19} aria-hidden="true" /> : <Eye size={19} aria-hidden="true" />}
              </button>
            </div>
          </div>
          {error && <p className="form-message error" role="alert">{error}</p>}
          <button type="submit" className="button button-primary access-submit" disabled={pending !== null || (registering && !workspace)}>
            {pending === "login" || pending === "register" ? "Memproses…" : registering ? "Daftar akun" : "Masuk"}
            <ArrowRight size={18} aria-hidden="true" />
          </button>
        </form>
        <p className="access-switch">
          {registering ? "Sudah punya akun?" : "Belum punya akun warga?"}{" "}
          <Link href={switchModeUrl()} onClick={() => { setError(""); setShowPassword(false); }}>
            {registering ? "Masuk" : "Daftar akun"}
          </Link>
        </p>
        {!registering && workspace?.demoEnabled && (
          <section className="demo-access" aria-labelledby="demo-title">
            <h2 id="demo-title">Coba dengan data contoh</h2>
            <div className="demo-choices">
              {demoRoles.map(({ role, label, icon: Icon }) => (
                <button type="button" key={role} className="button button-secondary" disabled={pending !== null} onClick={() => enterDemo(role)}>
                  <Icon size={17} aria-hidden="true" /> {pending === role ? "Memuat…" : label}
                </button>
              ))}
            </div>
          </section>
        )}
      </div>
    </section>
  );
}
