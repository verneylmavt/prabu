export const villages = [
  { id: "kesamben-wetan", name: "Kesamben Wetan" },
  { id: "randegansari", name: "Randegansari" },
  { id: "driyorejo", name: "Driyorejo" },
];

export const questions = [
  { id: "cough", text: "Apakah Anda mengalami batuk yang berlangsung lama?" },
  { id: "fever", text: "Apakah Anda mengalami demam yang berulang atau tidak kunjung reda?" },
  { id: "sweats", text: "Apakah Anda sering berkeringat pada malam hari?" },
  { id: "weight", text: "Apakah berat badan Anda turun tanpa sebab yang jelas?" },
  { id: "chest", text: "Apakah Anda mengalami nyeri dada?" },
  { id: "fatigue", text: "Apakah Anda merasa lemah atau mudah lelah?" },
];

const dayInDriyorejo = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Jakarta",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function localDay(now = new Date()): string {
  const parts = dayInDriyorejo.formatToParts(now);
  const year = parts.find((part) => part.type === "year")?.value;
  const month = parts.find((part) => part.type === "month")?.value;
  const day = parts.find((part) => part.type === "day")?.value;
  return `${year}-${month}-${day}`;
}

export function offsetDays(day: string, offset: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

export function looksLikeDay(day: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const date = new Date(`${day}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === day;
}
