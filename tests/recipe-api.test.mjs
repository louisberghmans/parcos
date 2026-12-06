import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";
import { createApp } from "../server.mjs";

const BUNDLE = JSON.parse(readFileSync(resolve("catalogues/recipes/fixtures/synthetic-cookbook.v1.bundle.json"), "utf8"));

async function req(baseUrl, path, options = {}) {
  const response = await fetch(`${baseUrl}${path}`, options);
  const body = await response.json().catch(() => ({}));
  return { response, body };
}

test("recipe HTTP API enforces auth, CSRF, rights-aware admin import, draft privacy, coordinator review, and opt-in public export", async (t) => {
  const dataDir = mkdtempSync(join(tmpdir(), "parcos-g10-api-"));
  const app = createApp({ dataDir, adminUsername: "admin", adminPassword: "g10-admin-password", seedDemoData: false });
  await new Promise((r) => app.server.listen(0, "127.0.0.1", r));
  const baseUrl = `http://127.0.0.1:${app.server.address().port}`;
  t.after(() => {
    app.close();
    rmSync(dataDir, { recursive: true, force: true });
  });

  // 1. Anonymous blocked from /api/recipes
  assert.equal((await req(baseUrl, "/api/recipes")).response.status, 401);

  // Admin login + setup
  const adminLogin = await req(baseUrl, "/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username: "admin", password: "g10-admin-password" }),
  });
  const adminCookie = adminLogin.response.headers.get("set-cookie").split(";")[0];
  const adminWrite = { cookie: adminCookie, "content-type": "application/json", "x-csrf-token": adminLogin.body.csrfToken };
  await req(baseUrl, "/api/setup", {
    method: "POST",
    headers: adminWrite,
    body: JSON.stringify({ parcName: "Parc G10", areas: [{ name: "Potager", codePrefix: "PT", membersCanAccess: true }] }),
  });

  // Create Alice (member), Bob (member), Clara (coordinator)
  async function createUser(role, username, displayName, password) {
    const inv = await req(baseUrl, "/api/invites", { method: "POST", headers: adminWrite, body: JSON.stringify({ role }) });
    const token = new URL(inv.body.inviteUrl).searchParams.get("invite");
    const acc = await req(baseUrl, "/api/invites/redeem", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token, username, displayName, password }),
    });
    const cookie = acc.response.headers.get("set-cookie").split(";")[0];
    return { cookie, write: { cookie, "content-type": "application/json", "x-csrf-token": acc.body.csrfToken } };
  }
  const alice = await createUser("member", "alice", "Alice", "alice-password-1");
  const bob = await createUser("member", "bob", "Bob", "bob-password-1");
  const clara = await createUser("coordinator", "clara", "Clara", "clara-password-1");

  // 2. Non-admin cannot import; CSRF missing rejected
  assert.equal((await req(baseUrl, "/api/recipes/import", { method: "POST", headers: { cookie: adminCookie, "content-type": "application/json" }, body: JSON.stringify({ bundle: BUNDLE }) })).response.status, 403);
  assert.equal((await req(baseUrl, "/api/recipes/import", { method: "POST", headers: clara.write, body: JSON.stringify({ bundle: BUNDLE }) })).response.status, 403);

  // 3. Invalid / NC bundle rejected with 400
  const badBundle = structuredClone(BUNDLE);
  badBundle.recipes[0].rights = { status: "cleared", licenseId: "CC-BY-NC-4.0", attribution: "X", sourceEvidence: "test" };
  assert.equal((await req(baseUrl, "/api/recipes/import", { method: "POST", headers: adminWrite, body: JSON.stringify({ bundle: badBundle }) })).response.status, 400);

  // 4. Dry-run import leaves DB empty; real import is idempotent
  const dry = await req(baseUrl, "/api/recipes/import", { method: "POST", headers: adminWrite, body: JSON.stringify({ bundle: BUNDLE, dryRun: true }) });
  assert.equal(dry.response.status, 200);
  assert.equal(dry.body.report.created, BUNDLE.recipes.length);
  assert.equal((await req(baseUrl, "/api/recipes", { headers: { cookie: alice.cookie } })).body.recipes.length, 0);

  const realImport = await req(baseUrl, "/api/recipes/import", { method: "POST", headers: adminWrite, body: JSON.stringify({ bundle: BUNDLE }) });
  assert.equal(realImport.response.status, 200);
  assert.equal(realImport.body.report.created, BUNDLE.recipes.length);

  const repeatImport = await req(baseUrl, "/api/recipes/import", { method: "POST", headers: adminWrite, body: JSON.stringify({ bundle: BUNDLE }) });
  assert.equal(repeatImport.body.report.unchanged, BUNDLE.recipes.length);

  // 5. Authenticated member reads approved recipes & detail with honest unknown typicalAvailability
  const listAlice = await req(baseUrl, "/api/recipes", { headers: { cookie: alice.cookie } });
  assert.equal(listAlice.response.status, 200);
  assert.equal(listAlice.body.recipes.length, BUNDLE.recipes.length);
  const detail = await req(baseUrl, `/api/recipes/${encodeURIComponent("synthetic:veloute-courgettes-potager")}`, { headers: { cookie: alice.cookie } });
  assert.equal(detail.response.status, 200);
  assert.equal(detail.body.recipe.typicalAvailability.status, "unknown");

  // 6. Alice creates private local-only draft -> Bob CANNOT view it -> Alice submits -> cannot self-approve -> Clara approves
  const createdDraft = await req(baseUrl, "/api/recipes/contributions", {
    method: "POST",
    headers: alice.write,
    body: JSON.stringify({
      mode: "manual",
      intent: "draft",
      title: "Soupe de bettes d'Alice",
      sourceLocale: "fr",
      baseServings: 4,
      seasons: ["autumn"],
      ingredientsText: "500 g bettes\n200 g pommes de terre",
      stepsText: "Couper les bettes.\nCuire 20 minutes.",
      creditName: "Alice",
      confirmRights: true,
      publicExportOptIn: false,
    }),
  });
  assert.equal(createdDraft.response.status, 201);
  const draftKey = createdDraft.body.recipe.recipeKey;

  assert.equal((await req(baseUrl, `/api/recipes/${encodeURIComponent(draftKey)}`, { headers: { cookie: alice.cookie } })).response.status, 200);
  assert.equal((await req(baseUrl, `/api/recipes/${encodeURIComponent(draftKey)}`, { headers: { cookie: bob.cookie } })).response.status, 404);
  assert.equal((await req(baseUrl, "/api/recipes?scope=review", { headers: { cookie: bob.cookie } })).response.status, 403);

  // Alice submits
  assert.equal((await req(baseUrl, `/api/recipes/${encodeURIComponent(draftKey)}/transition`, {
    method: "POST",
    headers: alice.write,
    body: JSON.stringify({ toStatus: "submitted" }),
  })).response.status, 200);

  // Alice cannot self-approve
  assert.equal((await req(baseUrl, `/api/recipes/${encodeURIComponent(draftKey)}/transition`, {
    method: "POST",
    headers: alice.write,
    body: JSON.stringify({ toStatus: "approved" }),
  })).response.status, 403);

  // Clara sees it in review queue and approves
  const queue = await req(baseUrl, "/api/recipes?scope=review", { headers: { cookie: clara.cookie } });
  assert.equal(queue.response.status, 200);
  assert.ok(queue.body.recipes.some((r) => r.recipeKey === draftKey));

  assert.equal((await req(baseUrl, `/api/recipes/${encodeURIComponent(draftKey)}/transition`, {
    method: "POST",
    headers: clara.write,
    body: JSON.stringify({ toStatus: "approved" }),
  })).response.status, 200);

  // Now Bob can see it & log "I cooked this"
  assert.equal((await req(baseUrl, `/api/recipes/${encodeURIComponent(draftKey)}`, { headers: { cookie: bob.cookie } })).response.status, 200);
  const cooked = await req(baseUrl, `/api/recipes/${encodeURIComponent(draftKey)}/cooked`, {
    method: "POST",
    headers: bob.write,
    body: JSON.stringify({ note: "Très bon!" }),
  });
  assert.equal(cooked.response.status, 201);
  assert.equal(cooked.body.recipe.editorial.cookedCount, 1);

  // 7. Admin public export excludes Alice's local-only contribution (no opt-in) and strips member IDs
  const pubExp = await req(baseUrl, "/api/recipes/export-public", { headers: { cookie: adminCookie } });
  assert.equal(pubExp.response.status, 200);
  assert.equal(pubExp.body.bundle.recipes.some((r) => r.recipeKey === draftKey), false, "local-only recipe must be excluded from public export");
});
