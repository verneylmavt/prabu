"use client";

import { ArrowLeft, ChevronDown } from "lucide-react";
import Link from "next/link";
import type { InputHTMLAttributes, ReactNode } from "react";

type AccessControl = HTMLInputElement | HTMLSelectElement;
export type FieldErrors = Record<string, string>;

export function fieldMessage(control: AccessControl): string {
  const { name, value, validity } = control;
  if (validity.badInput) return "Masukkan angka.";
  const password = name === "password" || name === "confirmPassword";
  if (control.required && !(password ? value : value.trim())) {
    return "Wajib diisi.";
  }
  if (name === "nik" && validity.patternMismatch) return "NIK harus 16 digit.";
  if (name === "phone" && !/^\+?\d{8,16}$/.test(value.replace(/[\s().-]/g, ""))) return "Nomor HP harus 8–16 digit.";
  if (name === "email" && (validity.typeMismatch || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))) return "Email tidak valid.";
  if (name === "dateOfBirth" && validity.rangeOverflow) return "Pilih hari ini atau sebelumnya.";
  if (name === "dateOfBirth" && validity.rangeUnderflow) return "Masukkan tanggal lahir yang valid.";
  if (control instanceof HTMLInputElement) {
    if (password && value.length < control.minLength) return `Minimal ${control.minLength} karakter.`;
    if (validity.rangeUnderflow || validity.rangeOverflow) return `Masukkan angka ${control.min}–${control.max}.`;
  }
  if (name === "confirmPassword" && value !== new FormData(control.form ?? undefined).get("password")) return "Kata sandi harus sama.";
  if (validity.stepMismatch) return "Maksimal satu angka di belakang koma.";
  return validity.valid ? "" : "Periksa isian ini.";
}

export function validateAccessForm(form: HTMLFormElement | HTMLFieldSetElement) {
  const errors: FieldErrors = {};
  let firstInvalid: AccessControl | undefined;
  for (const control of form.elements) {
    if (!(control instanceof HTMLInputElement || control instanceof HTMLSelectElement)) continue;
    const message = fieldMessage(control);
    if (message) {
      errors[control.name] = message;
      firstInvalid ??= control;
    }
  }
  return { errors, firstInvalid };
}

export function AccountBackLink({ href, label }: { href: string; label: string }) {
  return (
    <Link className="account-back" href={href} aria-label={label} title={label}>
      <ArrowLeft size={19} aria-hidden="true" />
    </Link>
  );
}

type AccessFieldProps = InputHTMLAttributes<HTMLInputElement> & {
  name: string;
  label: string;
  error?: string;
  trailing?: ReactNode;
};

export function AccessField({ name, label, error, children, trailing, ...input }: AccessFieldProps) {
  const id = `access-${name}`;
  const attributes = { id, name, "aria-invalid": error ? true : undefined, "aria-describedby": error ? `${id}-error` : undefined };
  const control = <input {...input} {...attributes} />;
  return (
    <div className="field access-field" data-field={name}>
      <label htmlFor={id}>{label}</label>
      {children
        ? <div className="account-select-control">
            <select {...attributes} required={input.required} defaultValue="">{children}</select>
            <ChevronDown size={18} aria-hidden="true" />
          </div>
        : trailing ? <div className="account-password-control">{control}{trailing}</div> : control}
      {error && <span className="access-field-error" id={`${id}-error`}>{error}</span>}
    </div>
  );
}
