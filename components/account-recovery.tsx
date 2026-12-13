"use client";

import { ArrowLeft, ArrowRight, CircleCheck, Mail } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { AccessField, type FieldErrors, validateAccessForm } from "@/components/access-fields";
import "./access-education.css";

const invalidLink = "Tautan pengaturan ulang tidak valid atau sudah kedaluwarsa.";
const testInboxHref = "/kotak-masuk-uji";

async function send<T>(path: string, fields: Record<string, FormDataEntryValue | null>) {
  const response = await fetch(path, {
    method: "POST",
    cache: "no-store",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(fields),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) throw new Error(result?.error || "Layanan belum dapat diakses. Silakan coba lagi.");
  return result as T;
}

function useRecoveryForm() {
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  function recheck(event: FormEvent<HTMLFormElement>) {
    if (Object.keys(fieldErrors).length) {
      const { errors } = validateAccessForm(event.currentTarget);
      setFieldErrors((previous) => Object.fromEntries(Object.keys(previous).map((name) => [name, errors[name] ?? ""])));
    }
    if (error) setError("");
  }

  async function submit(event: FormEvent<HTMLFormElement>, action: (form: FormData) => Promise<void>) {
    event.preventDefault();
    if (pending) return;
    const { errors, firstInvalid } = validateAccessForm(event.currentTarget);
    setFieldErrors(errors);
    setError("");
    if (firstInvalid) {
      firstInvalid.focus();
      return;
    }

    setPending(true);
    try {
      await action(new FormData(event.currentTarget));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Layanan belum dapat diakses. Silakan coba lagi.");
    } finally {
      setPending(false);
    }
  }

  return { fieldErrors, error, pending, recheck, submit };
}

export function AccountRecovery({ reset, signInHref }: { reset: boolean; signInHref: string }) {
  const { fieldErrors, error, pending, recheck, submit } = useRecoveryForm();
  const [complete, setComplete] = useState(false);
  const [linkState, setLinkState] = useState<"loading" | "valid" | "invalid">("loading");
  const token = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (!reset) return;
    if (token.current === undefined) {
      token.current = new URLSearchParams(window.location.hash.slice(1)).get("token") ?? "";
      if (window.location.hash) {
        window.history.replaceState(window.history.state, "", `${window.location.pathname}${window.location.search}`);
      }
    }
    const timer = window.setTimeout(() => setLinkState(token.current ? "valid" : "invalid"));
    return () => window.clearTimeout(timer);
  }, [reset]);

  async function recover(form: FormData) {
    if (reset) {
      if (!token.current) throw new Error(invalidLink);
      await send("/api/password-reset", { action: "reset", token: token.current, password: form.get("password") });
      token.current = "";
    } else {
      await send("/api/password-reset", { action: "request", email: form.get("email") });
    }
    setComplete(true);
  }

  return (
    <section className="account-sheet" aria-labelledby="recovery-title">
      <header className="account-intro">
        <Link className="account-back" href={signInHref}><ArrowLeft size={16} aria-hidden="true" /> Kembali ke halaman masuk</Link>
        <h1 id="recovery-title">{reset ? "Atur ulang kata sandi" : "Lupa kata sandi"}</h1>
        {!reset && !complete && <p>Masukkan email akun Warga untuk meminta tautan pengaturan ulang kata sandi.</p>}
      </header>
      {complete ? (
        <div className="account-recovery-result">
          <p className="account-recovery-status" role="status">
            {reset ? <CircleCheck size={20} aria-hidden="true" /> : <Mail size={20} aria-hidden="true" />}
            <span>{reset ? "Kata sandi berhasil diperbarui." : "Jika akun uji Anda terdaftar, tautan tersedia di kotak masuk uji yang ditetapkan untuk Anda selama 15 menit."}</span>
          </p>
          {reset
            ? <Link className="button button-primary" href={signInHref}>Masuk sebagai Warga <ArrowRight size={18} aria-hidden="true" /></Link>
            : <Link className="button button-primary" href={testInboxHref} target="_blank" rel="noopener noreferrer">Buka kotak masuk uji (tab baru) <ArrowRight size={18} aria-hidden="true" /></Link>}
        </div>
      ) : reset && linkState === "invalid" ? (
        <div className="account-recovery-result">
          <p className="form-message error" role="alert">{invalidLink}</p>
          <Link className="account-link" href="/masuk?mode=lupa">Minta tautan baru</Link>
        </div>
      ) : (
        <form className="account-form" method="post" noValidate onSubmit={(event) => void submit(event, recover)} onChange={recheck}>
          {reset ? (
            <>
              <AccessField name="password" label="Kata sandi baru" error={fieldErrors.password} type="password" minLength={8} maxLength={120} autoComplete="new-password" required />
              <AccessField name="confirmPassword" label="Ulangi kata sandi baru" error={fieldErrors.confirmPassword} type="password" minLength={8} maxLength={120} autoComplete="new-password" required />
            </>
          ) : <AccessField name="email" label="Email" error={fieldErrors.email} type="email" autoComplete="username" maxLength={254} required />}
          {error && <p className="form-message error" role="alert">{error}</p>}
          {error && reset && <Link className="account-link" href="/masuk?mode=lupa">Minta tautan baru</Link>}
          <button className="button button-primary account-submit" type="submit" disabled={pending || (reset && linkState === "loading")}>
            {pending ? "Memproses…" : reset ? "Simpan kata sandi" : "Kirim tautan"}
            <ArrowRight size={18} aria-hidden="true" />
          </button>
        </form>
      )}
    </section>
  );
}

type InboxMessage = { resetUrl: string; expiresAt: string };

const inboxExpiry = new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short" });

export function TestInbox() {
  const { fieldErrors, error, pending, recheck, submit } = useRecoveryForm();
  const [messages, setMessages] = useState<InboxMessage[] | null>(null);

  async function openInbox(form: FormData) {
    setMessages(null);
    const result = await send<{ messages: InboxMessage[] }>("/api/test-inbox", { email: form.get("email"), code: form.get("code") });
    setMessages(result.messages);
  }

  return (
    <section className="account-sheet" aria-labelledby="test-inbox-title">
      <header className="account-intro">
        <Link className="account-back" href="/masuk?mode=login"><ArrowLeft size={16} aria-hidden="true" /> Kembali ke halaman masuk</Link>
        <h1 id="test-inbox-title">Kotak masuk uji</h1>
        <p>Gunakan email akun uji dan kode tester yang diberikan kepada Anda untuk membuka kotak masuk.</p>
      </header>
      <form className="account-form" method="post" noValidate onSubmit={(event) => void submit(event, openInbox)} onChange={(event) => { recheck(event); setMessages(null); }}>
        <AccessField name="email" label="Email akun uji" error={fieldErrors.email} type="email" autoComplete="off" maxLength={254} disabled={pending} required />
        <AccessField name="code" label="Kode tester" error={fieldErrors.code} type="password" autoComplete="off" maxLength={64} disabled={pending} required />
        {error && <p className="form-message error" role="alert">{error}</p>}
        <button className="button button-primary account-submit" type="submit" disabled={pending}>
          {pending ? "Memuat…" : "Buka kotak masuk"}
          <ArrowRight size={18} aria-hidden="true" />
        </button>
      </form>
      <div className="account-inbox-messages" aria-live="polite">
        {messages && (messages.length === 0
          ? <p>Belum ada tautan pengaturan ulang yang aktif.</p>
          : <ul className="account-inbox-list">
              {messages.map(({ expiresAt, resetUrl }) => (
                <li key={expiresAt}>
                  <Mail size={20} aria-hidden="true" />
                  <div>
                    <p>Berlaku sampai <time dateTime={expiresAt}>{inboxExpiry.format(new Date(expiresAt))} WIB</time>.</p>
                    <a className="account-link" href={resetUrl} rel="noreferrer">Atur ulang kata sandi <ArrowRight size={16} aria-hidden="true" /></a>
                  </div>
                </li>
              ))}
            </ul>)}
      </div>
    </section>
  );
}
