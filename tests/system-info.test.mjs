import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";
import { createApp } from "../server.mjs";

const PACKAGE_VERSION = JSON.parse(readFileSync(resolve("package.json"), "utf8")).version;

async function request(baseUrl, path, options = {}) {
  const response = await fetch(`${baseUrl}${path}`, options);
  const body = await response.json().catch(() => ({}));
  return { response, body };
}

test("admin system-info returns actual package version, denies member/coordinator/anonymous, and keeps /health generic", async (t) => {
  const dataDir = mkdtempSync(join(tmpdir(), "parcos-sysinfo-test-"));
  const app = createApp({
    dataDir,
    adminUsername: "admin",
    adminPassword: "test-admin-password",
    seedDemoData: false,
  });
  await new Promise((resolveListen) => app.server.listen(0, "127.0.0.1", resolveListen));
  const baseUrl = `http://127.0.0.1:${app.server.address().port}`;
  t.after(() => {
    app.close();
    rmSync(dataDir, { recursive: true, force: true });
  });

  // 1. /health remains generic and does not expose server version
  const health = await request(baseUrl, "/health");
  assert.equal(health.response.status, 200);
  assert.deepEqual(health.body, { status: "ok" });

  // 2. Unauthenticated access to admin system-info is denied
  const anon = await request(baseUrl, "/api/admin/system-info");
  assert.equal(anon.response.status, 401);

  // 3. Admin signs in and reads actual package.json version
  const adminLogin = await request(baseUrl, "/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username: "admin", password: "test-admin-password" }),
  });
  assert.equal(adminLogin.response.status, 200);
  const adminCookie = adminLogin.response.headers.get("set-cookie").split(";")[0];
  const adminCsrf = adminLogin.body.csrfToken;

  const adminInfo = await request(baseUrl, "/api/admin/system-info", {
    headers: { cookie: adminCookie },
  });
  assert.equal(adminInfo.response.status, 200);
  assert.equal(adminInfo.body.system.version, PACKAGE_VERSION);
  assert.equal(adminInfo.body.system.commit, null, "local run without PARCOS_COMMIT must honestly report null");
  assert.equal(adminInfo.body.system.builtAt, null, "local run without PARCOS_BUILD_TIME must honestly report null");
  assert.equal(adminInfo.body.system.buildId, PACKAGE_VERSION);
  assert.equal(Number.isInteger(adminInfo.body.system.schemaVersion), true);
  assert.ok(adminInfo.body.system.schemaVersion >= 8);
  assert.equal(Number.isInteger(adminInfo.body.system.uptimeSeconds), true);
  assert.ok(adminInfo.body.system.uptimeSeconds >= 0);

  // Index HTML carries matching parcos-build meta tag and sw.js coordinates CACHE key
  const indexHtml = await fetch(`${baseUrl}/`).then((r) => r.text());
  assert.match(indexHtml, new RegExp(`<meta name="parcos-build" content="${PACKAGE_VERSION.replaceAll(".", "\\.")}"`));
  const swText = await fetch(`${baseUrl}/sw.js`).then((r) => r.text());
  assert.match(swText, new RegExp(`const CACHE = "parcos-shell-v\\d+-${PACKAGE_VERSION.replaceAll(".", "\\.")}";`));

  // Setup park so invitations can be created
  const setup = await request(baseUrl, "/api/setup", {
    method: "POST",
    headers: { cookie: adminCookie, "content-type": "application/json", "x-csrf-token": adminCsrf },
    body: JSON.stringify({ parcName: "Parc Test", areas: [{ name: "Potager", codePrefix: "PT", membersCanAccess: true }] }),
  });
  assert.equal(setup.response.status, 201);

  // 4. Create member via invitation -> denied (403)
  const memberInvite = await request(baseUrl, "/api/invites", {
    method: "POST",
    headers: { cookie: adminCookie, "content-type": "application/json", "x-csrf-token": adminCsrf },
    body: JSON.stringify({ role: "member" }),
  });
  assert.equal(memberInvite.response.status, 201);
  const memberToken = new URL(memberInvite.body.inviteUrl).searchParams.get("invite");

  const memberAccept = await request(baseUrl, "/api/invites/redeem", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ token: memberToken, username: "member1", displayName: "Member One", password: "member-password-1" }),
  });
  assert.equal(memberAccept.response.status, 201);
  const memberCookie = memberAccept.response.headers.get("set-cookie").split(";")[0];

  const memberDenied = await request(baseUrl, "/api/admin/system-info", {
    headers: { cookie: memberCookie },
  });
  assert.equal(memberDenied.response.status, 403);

  // 5. Create coordinator via invitation -> denied (403)
  const coordInvite = await request(baseUrl, "/api/invites", {
    method: "POST",
    headers: { cookie: adminCookie, "content-type": "application/json", "x-csrf-token": adminCsrf },
    body: JSON.stringify({ role: "coordinator" }),
  });
  assert.equal(coordInvite.response.status, 201);
  const coordToken = new URL(coordInvite.body.inviteUrl).searchParams.get("invite");

  const coordAccept = await request(baseUrl, "/api/invites/redeem", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ token: coordToken, username: "coord1", displayName: "Coordinator One", password: "coord-password-1" }),
  });
  assert.equal(coordAccept.response.status, 201);
  const coordCookie = coordAccept.response.headers.get("set-cookie").split(";")[0];

  const coordDenied = await request(baseUrl, "/api/admin/system-info", {
    headers: { cookie: coordCookie },
  });
  assert.equal(coordDenied.response.status, 403);
});

test("embedded fixture build provenance coordinates backend, index.html, and sw.js without inventing invalid values", async (t) => {
  const dataDir = mkdtempSync(join(tmpdir(), "parcos-sysinfo-build-"));
  const fixtureCommit = "a1b2c3d4e5f60001112223334445556667778889";
  const fixtureBuiltAt = "2026-12-06T23:00:00Z";
  const expectedBuildId = `${PACKAGE_VERSION}+a1b2c3d4e5f6`;
  const app = createApp({
    dataDir,
    adminUsername: "admin",
    adminPassword: "test-admin-password",
    seedDemoData: false,
    buildCommit: fixtureCommit,
    buildTime: fixtureBuiltAt,
  });
  await new Promise((resolveListen) => app.server.listen(0, "127.0.0.1", resolveListen));
  const baseUrl = `http://127.0.0.1:${app.server.address().port}`;
  t.after(() => {
    app.close();
    rmSync(dataDir, { recursive: true, force: true });
  });

  const login = await request(baseUrl, "/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username: "admin", password: "test-admin-password" }),
  });
  const cookie = login.response.headers.get("set-cookie").split(";")[0];

  const info = await request(baseUrl, "/api/admin/system-info", { headers: { cookie } });
  assert.equal(info.response.status, 200);
  assert.equal(info.body.system.version, PACKAGE_VERSION);
  assert.equal(info.body.system.commit, fixtureCommit);
  assert.equal(info.body.system.builtAt, "2026-12-06T23:00:00.000Z");
  assert.equal(info.body.system.buildId, expectedBuildId);

  const html = await fetch(`${baseUrl}/`).then((r) => r.text());
  assert.ok(html.includes(`<meta name="parcos-build" content="${expectedBuildId}"`));

  const sw = await fetch(`${baseUrl}/sw.js`).then((r) => r.text());
  assert.match(sw, new RegExp(`const CACHE = "parcos-shell-v\\d+-${expectedBuildId.replace(/[.+]/g, "\\$&")}";`));

  // Generic /health remains unchanged even when build metadata is present
  const health = await request(baseUrl, "/health");
  assert.deepEqual(health.body, { status: "ok" });
});
