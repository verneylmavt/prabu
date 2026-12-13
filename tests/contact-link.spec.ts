import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { performAction } from "../lib/server/actions";
import type { User } from "../lib/server/contracts";
import { withDatabase } from "../lib/server/database";
import type { Connection } from "../lib/server/database-driver";
import { workspace } from "../lib/server/workspace";

const person = {
  role: "resident", name: "Warga Uji Tautan", nik: "9000000000000519", gender: "Perempuan", phone: "081200000519",
  address: "Dusun Uji", villageId: "kesamben-wetan", dateOfBirth: "1990-02-01", email: "contact-link@example.test",
  password: "Pengujian-PRABU-2026!",
};

function act(db: Connection, user: User | null, action: string, data: Record<string, unknown> = {}) {
  return performAction(db, user, { action, ...data });
}

async function fixture(run: (db: Connection, staff: User) => Promise<void>) {
  const directory = mkdtempSync(join(tmpdir(), "prabu-contact-link-"));
  const environment = { TB_DB_PATH: join(directory, "test.sqlite"), TURSO_DATABASE_URL: "", TURSO_AUTH_TOKEN: "", VERCEL: "" };
  const previous = Object.entries(environment).map(([key]) => [key, process.env[key]] as const);
  Object.assign(process.env, environment);
  try {
    await withDatabase(async (db) => {
      const { user: staff } = await act(db, null, "demo", { role: "staff" });
      if (!staff) throw new Error("Missing staff fixture");
      await run(db, staff);
    });
  } finally {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    rmSync(directory, { recursive: true, force: true });
  }
}

async function convertedContact(db: Connection, staff: User, identity = person) {
  await act(db, staff, "create-contact", identity);
  const contact = (await workspace(db, staff)).cases.find((record) => record.kind === "contact" && record.person.nik === identity.nik);
  if (!contact) throw new Error("Missing contact fixture");
  await act(db, staff, "update-contact", { caseId: contact.id, assessment: "positive" });
  await act(db, staff, "convert-contact", { caseId: contact.id, diagnosis: "tb_so" });
  const patientId = (await workspace(db, staff)).cases.find((record) => record.id === contact.id)?.convertedCaseId;
  if (!patientId) throw new Error("Missing converted patient fixture");
  return { contactId: contact.id, patientId };
}

async function register(db: Connection) {
  const { user } = await act(db, null, "register", person);
  if (!user) throw new Error("Missing resident fixture");
  return user;
}

test("linking a converted contact also exposes its matching OAT patient to Warga", () => fixture(async (db, staff) => {
  const { contactId, patientId } = await convertedContact(db, staff);
  const resident = await register(db);
  expect((await workspace(db, resident)).cases).toEqual([]);

  await act(db, staff, "link-contact", { caseId: contactId });
  await act(db, staff, "link-contact", { caseId: contactId });

  const { cases } = await workspace(db, resident);
  expect(cases.map(({ id }) => id).sort()).toEqual([contactId, patientId].sort());
  expect(cases.find(({ id }) => id === contactId)).toMatchObject({
    kind: "contact", converted: true, courseHistory: [expect.objectContaining({ closedAt: expect.any(String) })],
  });
  expect(cases.find(({ id }) => id === patientId)).toMatchObject({ kind: "patient", linked: true, courseId: expect.any(Number) });
}));

test("correcting a converted contact links its history without linking a mismatched patient", () => fixture(async (db, staff) => {
  const { contactId, patientId } = await convertedContact(db, staff, { ...person, phone: "081200000520" });
  const resident = await register(db);
  await expect(act(db, staff, "link-contact", { caseId: contactId })).rejects.toMatchObject({ status: 409 });
  await act(db, staff, "correct-contact", { ...person, caseId: contactId });
  await act(db, staff, "link-contact", { caseId: contactId });

  expect((await workspace(db, resident)).cases.map(({ id }) => id)).toEqual([contactId]);
  expect(await db.prepare("SELECT user_id FROM care_cases WHERE id = ?").get(patientId)).toMatchObject({ user_id: null });
}));

test("staff can repair the patient link for a legacy contact already linked to Warga", () => fixture(async (db, staff) => {
  const { contactId, patientId } = await convertedContact(db, staff);
  const resident = await register(db);
  await db.prepare("UPDATE care_cases SET user_id = ?, email = ? WHERE id = ?")
    .run(resident.id, resident.email, contactId);
  expect((await workspace(db, resident)).cases.map(({ id }) => id)).toEqual([contactId]);
  expect(await db.prepare("SELECT user_id FROM care_cases WHERE id = ?").get(patientId)).toMatchObject({ user_id: null });

  await act(db, staff, "link-contact", { caseId: contactId });

  const { cases } = await workspace(db, resident);
  expect(cases.find(({ id }) => id === contactId)).toMatchObject({ kind: "contact", linked: true, converted: true });
  expect(cases.find(({ id }) => id === patientId)).toMatchObject({ kind: "patient", linked: true });
}));

test("linking contact history after patient deletion does not claim a replacement patient", () => fixture(async (db, staff) => {
  const { contactId, patientId } = await convertedContact(db, staff);
  await act(db, staff, "delete-case", { caseId: patientId });
  await act(db, staff, "create-patient", { ...person, confirmed: true, diagnosis: "tb_so" });
  const resident = await register(db);
  await act(db, staff, "link-contact", { caseId: contactId });

  expect((await workspace(db, resident)).cases.map(({ id }) => id)).toEqual([contactId]);
  expect(await db.prepare("SELECT user_id FROM care_cases WHERE kind = 'patient' AND nik = ?").get(person.nik))
    .toMatchObject({ user_id: null });
}));
