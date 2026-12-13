"use client";

import { ChevronDown } from "lucide-react";
import type { InputHTMLAttributes, ReactNode } from "react";

type AccessControl = HTMLInputElement | HTMLSelectElement;
export type FieldErrors = Record<string, string>;

export function fieldMessage(control: AccessControl): string {
  const { name, value, validity } = control;
  if (validity.badInput) return "Masukkan angka yang valid.";
  const password = name === "password" || name === "confirmPassword";
  if (control.required && !(password ? value : value.trim())) {
    return control instanceof HTMLSelectElement ? "Pilih salah satu opsi." : "Kolom ini wajib diisi.";
  }
  if (name === "nik" && validity.patternMismatch) return "Masukkan 16 angka sesuai NIK.";
  if (name === "phone" && !/^\+?\d{8,16}$/.test(value.replace(/[\s().-]/g, ""))) return "Masukkan nomor HP berisi 8 sampai 16 angka.";
  if (name === "email" && (validity.typeMismatch || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))) return "Masukkan alamat email yang valid.";
  if (name === "dateOfBirth" && validity.rangeOverflow) return "Tanggal lahir tidak boleh melewati hari ini.";
  if (control instanceof HTMLInputElement) {
    if (password && value.length < control.minLength) return "Gunakan minimal 8 karakter.";
    if (validity.rangeUnderflow || validity.rangeOverflow) return `Masukkan angka antara ${control.min} dan ${control.max}.`;
  }
  if (name === "confirmPassword" && value !== new FormData(control.form ?? undefined).get("password")) return "Kata sandi harus sama.";
  if (validity.stepMismatch) return "Gunakan paling banyak satu angka di belakang koma.";
  return validity.valid ? "" : "Periksa kembali isian ini.";
}

export function validateAccessForm(form: HTMLFormElement) {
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
