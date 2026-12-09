import { randomInt, randomUUID } from "node:crypto";
import { expect, test, type APIRequestContext } from "@playwright/test";
import type { Workspace } from "../lib/server/contracts";
import { localHour } from "../lib/server/calendar";

async function act(request: APIRequestContext, action: string, fields: Record<string, unknown> = {}) {
  const response = await request.post("/api/workspace", { data: { action, ...fields } });
  const body = await response.json() as { data?: Workspace; error?: string };
  expect(response.ok(), action + ": " + (body.error ?? "")).toBeTruthy();
  if (!body.data) throw new Error("Missing workspace for " + action);
  return body.data;
}

function testPerson() {
  const suffix = String(randomInt(100_000_000)).padStart(8, "0");
  return {
    name: "Warga Tahap Perawatan",
    nik: "00000000" + suffix,
    phone: "08000" + suffix,
    gender: "Laki-laki",
    dateOfBirth: "1990-05-21",
    address: "Dusun Pengujian",
    villageId: "kesamben-wetan",
    email: "tahap-" + randomUUID() + "@example.test",
    password: "Pengujian-PRABU!",
  };
}

test("a medication-code correction preserves enrollment and a positive contact pauses prevention", async ({ playwright, baseURL }) => {
  const staff = await playwright.request.newContext({ baseURL });
  const resident = await playwright.request.newContext({ baseURL });
  try {
    const staffStart = await act(staff, "demo", { role: "staff" });
    const source = staffStart.cases.find((record) => record.kind === "patient" && record.person.villageId === "kesamben-wetan");
    if (!source) throw new Error("Missing demo source case");
    const person = testPerson();
    const registered = await act(resident, "register", person);
    const setup = await act(staff, "create-contact", { ...person, sourceCaseId: source.id });
    const contact = setup.cases.find((record) => record.person.nik === person.nik);
    if (!contact) throw new Error("Missing new contact");
    const code = String(randomInt(11_000_000_000, 19_000_000_000));
    const replacement = String(randomInt(21_000_000_000, 29_000_000_000));
    await act(staff, "link-contact", { caseId: contact.id });
    const treatment = { caseId: contact.id, startDate: registered.today };
    await act(staff, "configure-treatment", { ...treatment, code });
    const claimed = await act(resident, "activate-treatment", { code, kind: "contact" });
    expect(claimed.cases.find((record) => record.id === contact.id)?.activated).toBe(true);
    await act(resident, "log-dose", { caseId: contact.id, date: registered.today, taken: true });

    const corrected = await act(staff, "configure-treatment", { ...treatment, code: replacement });
    const correctedCourse = corrected.cases.find((record) => record.id === contact.id);
    expect(correctedCourse?.activated).toBe(true);
    expect(correctedCourse?.doses).toEqual([{ date: registered.today, taken: true }]);
    const cleared = await act(resident, "log-dose", { caseId: contact.id, date: registered.today, taken: false });
    expect(cleared.reminders.some((reminder) => reminder.caseId === contact.id && reminder.kind === "dose")).toBe(localHour() >= 8);

    await act(staff, "update-contact", { caseId: contact.id, assessment: "positive" });
    const pausedResponse = await resident.get("/api/workspace");
    const paused = (await pausedResponse.json() as { data: Workspace }).data;
    expect(paused.cases.find((record) => record.id === contact.id)?.assessment).toBe("positive");
    expect(paused.reminders.some((reminder) => reminder.caseId === contact.id && reminder.kind === "dose")).toBe(false);
    const editAfterResult = await resident.post("/api/workspace", {
      data: { action: "log-dose", caseId: contact.id, date: registered.today, taken: true },
    });
    expect(editAfterResult.status()).toBe(409);
  } finally {
    await Promise.all([staff.dispose(), resident.dispose()]);
  }
});
