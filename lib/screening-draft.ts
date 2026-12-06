"use client";

type Draft = {
  id: string;
  answers: Record<string, boolean>;
  residentId?: number;
};

// Keep health answers in this tab's memory during the sign-in handoff.
let draft: Draft | undefined;

export function setScreeningDraft(answers: Record<string, boolean>) {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const id = Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
  draft = { id, answers: { ...answers } };
  return id;
}

export function attachScreeningDraft(id: string | null, residentId: number) {
  if (!draft || draft.id !== id || draft.residentId !== undefined) return false;
  draft.residentId = residentId;
  return true;
}

export function getScreeningDraft(residentId: number) {
  return draft?.residentId === residentId ? draft.answers : undefined;
}

export function clearScreeningDraft() {
  draft = undefined;
}
