import { randomInt } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { expect, test, type APIRequestContext } from "@playwright/test";

const firstEmail = "recovery-one@example.test";
const secondEmail = "recovery-two@example.test";
const oldPassword = "Kata-sandi-lama-2026!";
const newPassword = "Kata-sandi-baru-2026!";

function inboxCode(email: string): string {
  const inboxes = JSON.parse(process.env.TB_TEST_INBOXES ?? "{}") as Record<string, string>;
  const code = inboxes[email];
  if (!code) throw new Error("Missing synthetic test inbox configuration.");
  return code;
}

async function register(request: APIRequestContext, email: string) {
  const number = String(randomInt(100_000_000)).padStart(8, "0");
  const response = await request.post("/api/workspace", { data: {
    action: "register", email, password: oldPassword, name: "Warga Uji Pemulihan",
    nik: "00000000" + number, phone: "08000" + number, gender: "Perempuan",
    address: "Alamat sintetis", villageId: "kesamben-wetan", dateOfBirth: "1988-01-01",
    weight: 54, height: 160,
  } });
  expect(response.status()).toBe(200);
}

async function requestReset(request: APIRequestContext, email: string) {
  const response = await request.post("/api/password-reset", { data: { action: "request", email } });
  expect(response.status()).toBe(202);
  expect(response.headers()["cache-control"]).toBe("private, no-store");
  expect(await response.json()).toEqual({ ok: true });
}

async function readInbox(request: APIRequestContext, email: string) {
  const response = await request.post("/api/test-inbox", { data: { email, code: inboxCode(email) } });
  expect(response.status()).toBe(200);
  expect(response.headers()["cache-control"]).toBe("private, no-store");
  const body: { messages: Array<{ resetUrl: string; expiresAt: string }> } = await response.json();
  return body.messages;
}

function tokenFromLink(resetUrl: string) {
  const url = new URL(resetUrl, "http://localhost");
  expect(url.pathname).toBe("/masuk");
  expect(url.search).toBe("?reset=1");
  const token = new URLSearchParams(url.hash.slice(1)).get("token");
  expect(token?.length).toBe(43);
  return token;
}

function expirePendingReset(email: string) {
  const filename = process.env.TB_E2E_DB_PATH;
  if (!filename) throw new Error("Missing isolated test database path.");
  const db = new DatabaseSync(filename);
  try {
    db.exec("PRAGMA busy_timeout = 5000;");
    const result = db.prepare(`
      UPDATE password_resets SET expires_at = ? WHERE user_id = (SELECT id FROM users WHERE email = ?)
    `).run(Date.now() - 1, email);
    expect(result.changes).toBe(1);
  } finally {
    db.close();
  }
}

test("assigned inboxes isolate reset links and a reset expires or succeeds once", async ({ playwright, baseURL, request }) => {
  const first = await playwright.request.newContext({ baseURL });
  const second = await playwright.request.newContext({ baseURL });
  try {
    await register(first, firstEmail);
    await register(second, secondEmail);
    await requestReset(request, firstEmail);
    await requestReset(request, secondEmail);
    const wrongInbox = await request.post("/api/test-inbox", { data: { email: secondEmail, code: inboxCode(firstEmail) } });
    expect(wrongInbox.status()).toBe(401);

    const firstMessages = await readInbox(request, firstEmail);
    const secondMessages = await readInbox(request, secondEmail);
    expect(firstMessages).toHaveLength(1);
    expect(secondMessages).toHaveLength(1);
    const firstToken = tokenFromLink(firstMessages[0].resetUrl);
    const secondToken = tokenFromLink(secondMessages[0].resetUrl);
    expect(firstToken === secondToken).toBe(false);
    expect(Date.parse(firstMessages[0].expiresAt)).toBeGreaterThan(Date.now());
    expect(Date.parse(firstMessages[0].expiresAt)).toBeLessThanOrEqual(Date.now() + 15 * 60_000);
    await requestReset(request, firstEmail);
    expect(await readInbox(request, firstEmail)).toEqual(firstMessages);

    expirePendingReset(secondEmail);
    const expired = await request.post("/api/password-reset", { data: { action: "reset", token: secondToken, password: newPassword } });
    expect(expired.status()).toBe(400);
    expect(await readInbox(request, secondEmail)).toHaveLength(0);

    const reset = () => request.post("/api/password-reset", {
      data: { action: "reset", token: firstToken, password: newPassword },
    });
    const attempts = await Promise.all([reset(), reset()]);
    expect(attempts.map((response) => response.status()).sort()).toEqual([200, 400]);
    expect(await readInbox(request, firstEmail)).toHaveLength(0);
    const workspace = await first.get("/api/workspace");
    expect((await workspace.json()).data.user).toBeNull();
    const oldLogin = await first.post("/api/workspace", { data: { action: "login", email: firstEmail, password: oldPassword } });
    expect(oldLogin.status()).toBe(401);
    const newLogin = await first.post("/api/workspace", { data: { action: "login", email: firstEmail, password: newPassword } });
    expect(newLogin.status()).toBe(200);
    expect((await newLogin.json()).data.user.email).toBe(firstEmail);
  } finally {
    await Promise.all([first.dispose(), second.dispose()]);
  }
});

test("requesting recovery for an unknown or precreated account has the same response", async ({ request }) => {
  await requestReset(request, "unassigned-recovery@example.test");
  for (const email of ["warga@example.test", "kader@example.test", "petugas@example.test"]) {
    await requestReset(request, email);
    expect(await readInbox(request, email)).toHaveLength(0);
  }
});

test("the test inbox rejects cross-site requests and limits repeated guesses", async ({ request }) => {
  const data = { email: firstEmail, code: inboxCode(secondEmail) };
  const crossSite = await request.post("/api/test-inbox", { data, headers: { Origin: "https://example.test" } });
  expect(crossSite.status()).toBe(403);

  const statuses = new Set<number>();
  for (let attempt = 0; attempt < 16; attempt++) {
    const response = await request.post("/api/test-inbox", { data });
    statuses.add(response.status());
    if (response.status() === 429) break;
  }
  expect([...statuses]).toEqual([401, 429]);
});
