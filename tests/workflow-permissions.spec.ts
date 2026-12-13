import { randomInt, randomUUID } from "node:crypto";
import { expect, test, type APIRequestContext } from "@playwright/test";
import { ageGroupOn } from "../lib/server/calendar";
import type { Workspace } from "../lib/server/contracts";

async function readWorkspace(request: APIRequestContext, action?: string, fields: Record<string, unknown> = {}) {
  const response = action
    ? await request.post("/api/workspace", { data: { action, ...fields } })
    : await request.get("/api/workspace");
  const body = await response.json() as { data?: Workspace; error?: string };
  expect(response.ok(), body.error ?? action).toBe(true);
  if (!body.data) throw new Error("Workspace response is missing");
  return body.data;
}

function syntheticResident(villageId: string) {
  const suffix = String(randomInt(100_000_000)).padStart(8, "0");
  return {
    name: "Warga Uji Akses Skrining",
    nik: "00000000" + suffix,
    phone: "08000" + suffix,
    gender: "Laki-laki",
    dateOfBirth: "1960-01-01",
    address: "Dusun Pengujian",
    villageId,
    email: "skrining-" + randomUUID() + "@example.test",
    password: "Pengujian-PRABU!",
  };
}

test("age groups change at the 15th and 61st birthdays", () => {
  const birthday = "2011-12-13";
  expect(ageGroupOn(birthday, "2026-12-12")).toBe("child");
  expect(ageGroupOn(birthday, "2026-12-13")).toBe("adult");
  expect(ageGroupOn(birthday, "2072-12-12")).toBe("adult");
  expect(ageGroupOn(birthday, "2072-12-13")).toBe("senior");
  expect(ageGroupOn("2026-12-13", "2026-12-13")).toBe("child");
  expect(ageGroupOn("2026-12-14", "2026-12-13")).toBeNull();
  expect(ageGroupOn(null, "2026-12-13")).toBeNull();
});

test("workspace responses protect health answers and scope Kader to their village", async ({ playwright, baseURL }) => {
  const [guest, resident, otherResident, kader, staff] = await Promise.all(
    Array.from({ length: 5 }, () => playwright.request.newContext({ baseURL })),
  );
  try {
    const publicData = await readWorkspace(guest);
    expect(publicData).toMatchObject({ user: null, screenings: [], cases: [] });
    expect(publicData.questions).toHaveLength(16);
    const answers = Object.fromEntries(publicData.questions.map(({ id }) => [id, id === "hiv" || id === "diabetes"]));
    const details = { hiv: "Jawaban HIV sintetis.", diabetes: "Jawaban diabetes sintetis." };
    const withinVillage = syntheticResident("kesamben-wetan");
    await readWorkspace(resident, "register", withinVillage);
    await readWorkspace(otherResident, "register", syntheticResident("bambe"));
    const own = await readWorkspace(resident, "submit-screening", { consent: true, answers, details });
    const outside = await readWorkspace(otherResident, "submit-screening", { consent: true, answers });
    const screeningId = own.screenings[0].id;
    const outsideId = outside.screenings[0].id;
    expect(own.screenings[0]).toMatchObject({ ageGroup: "senior", status: "unexamined", answers, details });

    const staffView = await readWorkspace(staff, "demo", { role: "staff" });
    expect(staffView.screenings.find(({ id }) => id === outsideId)).toBeDefined();
    expect(staffView.screenings.find(({ id }) => id === screeningId)).toMatchObject({ answers, details });
    const result = await readWorkspace(staff, "update-screening", { screeningId, status: "positive_so" });
    expect(result.cases.some(({ person }) => person.nik === withinVillage.nik)).toBe(false);
    await readWorkspace(staff, "convert-screening", { screeningId });
    const repeated = await readWorkspace(staff, "convert-screening", { screeningId });
    const patients = repeated.cases.filter(({ person, kind }) => person.nik === withinVillage.nik && kind === "patient");
    expect(patients).toHaveLength(1);
    expect(patients[0]).toMatchObject({ diagnosis: "tb_so", health: { hiv: null, diabetes: null } });
    const caseId = patients[0].id;

    const updated = await readWorkspace(staff, "update-patient-profile", {
      caseId, dateOfBirth: "2000-01-01", hiv: false,
    });
    expect(updated.cases.find(({ id }) => id === caseId)).toMatchObject({
      ageGroup: "adult", dateOfBirth: "2000-01-01", health: { hiv: false, diabetes: null },
    });
    expect(updated.screenings.find(({ id }) => id === screeningId)).toMatchObject({ ageGroup: "senior", answers, details });

    const kaderView = await readWorkspace(kader, "demo", { role: "kader" });
    expect(kaderView.user?.villageId).toBe("kesamben-wetan");
    expect(kaderView.screenings.some(({ id }) => id === outsideId)).toBe(false);
    const visible = kaderView.screenings.find(({ id }) => id === screeningId);
    expect(visible).toMatchObject({ ageGroup: "senior" });
    expect(visible?.details).toEqual({});
    expect(visible?.answers).not.toHaveProperty("hiv");
    expect(visible?.answers).not.toHaveProperty("diabetes");
    expect([...(visible?.questions ?? []), ...kaderView.questions].map(({ id }) => id)).not.toContain("hiv");
    const kaderPatient = kaderView.cases.find(({ id }) => id === caseId);
    expect(kaderPatient).toMatchObject({ ageGroup: "adult" });
    expect(kaderPatient).not.toHaveProperty("health");
    expect(kaderPatient).not.toHaveProperty("dateOfBirth");
    expect((await readWorkspace(resident)).cases.find(({ id }) => id === caseId)).not.toHaveProperty("health");
    expect((await readWorkspace(guest)).screenings).toEqual([]);
  } finally {
    await Promise.all([guest, resident, otherResident, kader, staff].map((request) => request.dispose()));
  }
});
