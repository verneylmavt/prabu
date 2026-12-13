"use client";

export type ScreeningDraft = {
  answers: Record<string, boolean>;
  details: Record<string, string>;
};

type StoredDraft = {
  id: string;
  data: ScreeningDraft;
  residentId?: number;
};

// Keep health answers in this tab's memory during the sign-in handoff.
let draft: StoredDraft | undefined;

export function setScreeningDraft({ answers, details }: ScreeningDraft) {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const id = Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
  draft = { id, data: { answers: { ...answers }, details: { ...details } } };
  return id;
}

export function getGuestScreeningDraft(): ScreeningDraft | undefined {
  return draft?.residentId === undefined ? draft?.data : undefined;
}

export function attachScreeningDraft(id: string | null, residentId: number) {
  if (!draft || draft.id !== id || draft.residentId !== undefined) return false;
  draft.residentId = residentId;
  return true;
}

export function getScreeningDraft(residentId: number): ScreeningDraft | undefined {
  return draft?.residentId === residentId ? draft.data : undefined;
}

export function clearScreeningDraft() {
  draft = undefined;
}
