const rescheduleLine = "Jadwal kontrol telah diubah.";
const locationPrefix = "Lokasi: ";
const demoLocation = "Puskesmas Driyorejo";

export function readAppointmentNotes(notes: string) {
  const lines = notes.split(/\r?\n/);
  const rescheduled = lines[0] === rescheduleLine;
  if (rescheduled) lines.shift();
  let location = "";
  if (lines[0]?.startsWith(locationPrefix)) {
    location = lines.shift()!.slice(locationPrefix.length).trim();
  } else if (lines[0] === `Kontrol di ${demoLocation}.`) {
    location = demoLocation;
    lines.shift();
  }
  return { rescheduled, location, text: lines.join("\n") };
}

export function formatAppointmentNotes(location: string, text: string, rescheduled = false) {
  return [rescheduled ? rescheduleLine : "", location ? locationPrefix + location : "", text].filter(Boolean).join("\n");
}

export function updatedAppointmentNotes(previous: string, input: string | null, moved: boolean) {
  const stored = readAppointmentNotes(previous);
  const { location, text } = input === null ? stored : readAppointmentNotes(input);
  return formatAppointmentNotes(location, text, moved || stored.rescheduled);
}
