export const villages = [
  { id: "bambe", name: "Bambe" },
  { id: "banjaran", name: "Banjaran" },
  { id: "cangkir", name: "Cangkir" },
  { id: "driyorejo", name: "Driyorejo" },
  { id: "gadung", name: "Gadung" },
  { id: "karangandong", name: "Karangandong" },
  { id: "kesamben-wetan", name: "Kesambenwetan" },
  { id: "krikilan", name: "Krikilan" },
  { id: "mojosarirejo", name: "Mojosarirejo" },
  { id: "mulung", name: "Mulung" },
  { id: "petiken", name: "Petiken" },
  { id: "randegansari", name: "Randegansari" },
  { id: "sumput", name: "Sumput" },
  { id: "tanjungan", name: "Tanjungan" },
  { id: "tenaru", name: "Tenaru" },
  { id: "wedoroanom", name: "Wedoroanom" },
];

export const legacyQuestions = [
  { id: "cough", text: "Apakah Anda mengalami batuk yang berlangsung lama?" },
  { id: "fever", text: "Apakah Anda mengalami demam yang berulang atau tidak kunjung reda?" },
  { id: "sweats", text: "Apakah Anda sering berkeringat pada malam hari?" },
  { id: "weight", text: "Apakah berat badan Anda turun tanpa sebab yang jelas?" },
  { id: "chest", text: "Apakah Anda mengalami nyeri dada?" },
  { id: "fatigue", text: "Apakah Anda merasa lemah atau mudah lelah?" },
];

export const questions = [
  { id: "productive-cough", text: "Apakah dalam setahun terakhir Anda mengalami batuk berdahak selama lebih dari tiga minggu?" },
  { id: "hemoptysis", text: "Apakah dalam setahun terakhir Anda mengalami batuk berdarah?" },
  { id: "weight-loss", text: "Apakah dalam setahun terakhir berat badan Anda turun tanpa sebab yang jelas?" },
  { id: "fever-chills-sweats", text: "Apakah dalam setahun terakhir Anda mengalami demam, menggigil, atau berkeringat pada malam hari tanpa sebab yang jelas?" },
  { id: "shortness-of-breath", text: "Apakah dalam setahun terakhir Anda mengalami sesak napas yang menetap?" },
  { id: "fatigue", text: "Apakah dalam setahun terakhir Anda merasa mudah lelah tanpa sebab yang jelas?" },
  { id: "chest-pain", text: "Apakah dalam setahun terakhir Anda mengalami nyeri dada?" },
  { id: "tb-contact", text: "Apakah dalam setahun terakhir Anda pernah kontak dengan seseorang yang menderita TB aktif?" },
  { id: "immune-suppression", text: "Apakah Anda memiliki kondisi kesehatan atau sedang minum obat yang melemahkan sistem kekebalan tubuh?" },
];

const dayInDriyorejo = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Jakarta",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const hourInDriyorejo = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Jakarta",
  hour: "2-digit",
  hourCycle: "h23",
});

export function localDay(now = new Date()): string {
  const parts = dayInDriyorejo.formatToParts(now);
  const year = parts.find((part) => part.type === "year")?.value;
  const month = parts.find((part) => part.type === "month")?.value;
  const day = parts.find((part) => part.type === "day")?.value;
  return `${year}-${month}-${day}`;
}

export function localHour(now = new Date()): number {
  return Number(hourInDriyorejo.format(now));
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
