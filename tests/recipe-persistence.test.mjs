import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { createApp } from "../server.mjs";
import {
  applyRecipeReviewTransition,
  getRecipeByKey,
  listCrosswalkEntries,
  listRecipeRevisions,
  listRecipes,
  recordRecipeCooked,
  saveRecipeRevision,
  upsertCrosswalkEntry,
} from "../src/domain/recipes/repository.mjs";

const BUNDLE = JSON.parse(readFileSync(resolve("catalogues/recipes/fixtures/synthetic-cookbook.v1.bundle.json"), "utf8"));
const CROSSWALK = JSON.parse(readFileSync(resolve("catalogues/recipes/crosswalk/crop-crosswalk.v1.json"), "utf8")).entries;

test("Migration 9 applies on fresh DB, survives restart, and upgrades cleanly from schema v8 without losing data", async (t) => {
  const dataDir = mkdtempSync(join(tmpdir(), "parcos-g09-mig-"));
  t.after(() => rmSync(dataDir, { recursive: true, force: true }));

  // 1. Fresh install creates schema v9
  const firstApp = createApp({ dataDir, adminUsername: "admin", adminPassword: "g09-password-1", seedDemoData: false });
  firstApp.close();

  const dbPath = join(dataDir, "parcos.db");
  const dbCheck = new DatabaseSync(dbPath);
  const v9 = dbCheck.prepare("select version, name from schema_migrations where version = 9").get();
  assert.deepEqual({ ...v9 }, { version: 9, name: "recipe_catalogue" });

  // Simulate upgrading from a v8 database by dropping v9 tables & migration row while keeping members intact
  const memberCountBefore = dbCheck.prepare("select count(*) as cnt from members").get().cnt;
  dbCheck.exec(`
    drop table recipe_cooked_logs;
    drop table recipe_review_events;
    drop table recipe_media;
    drop table recipe_crop_crosswalk;
    drop table recipe_ingredients;
    drop table recipe_revisions;
    drop table recipes;
    delete from schema_migrations where version = 9;
  `);
  assert.equal(dbCheck.prepare("select max(version) as v from schema_migrations").get().v, 8);
  dbCheck.close();

  // 2. Restart upgrades v8 -> v9 and retains prior members
  const secondApp = createApp({ dataDir, adminUsername: "admin", adminPassword: "g09-password-1", seedDemoData: false });
  secondApp.close();

  const dbAfter = new DatabaseSync(dbPath);
  assert.equal(dbAfter.prepare("select max(version) as v from schema_migrations").get().v, 9);
  assert.equal(dbAfter.prepare("select count(*) as cnt from members").get().cnt, memberCountBefore);
  dbAfter.close();
});

test("recipe repository preserves immutable (recipeKey, revision), enforces idempotency, draft privacy, and review audit", (t) => {
  const dataDir = mkdtempSync(join(tmpdir(), "parcos-g09-repo-"));
  const app = createApp({ dataDir, adminUsername: "admin", adminPassword: "g09-password-2", seedDemoData: false });
  const db = new DatabaseSync(join(dataDir, "parcos.db"));
  t.after(() => {
    db.close();
    app.close();
    rmSync(dataDir, { recursive: true, force: true });
  });

  const adminId = db.prepare("select id from members where username = 'admin'").get().id;
  // Insert two extra members for draft privacy tests
  const ts = new Date().toISOString();
  db.prepare("insert into members (username, display_name, password_hash, role, created_at, updated_at) values (?, ?, ?, ?, ?, ?)").run(
    "alice", "Alice", "scrypt$x$y", "member", ts, ts,
  );
  db.prepare("insert into members (username, display_name, password_hash, role, created_at, updated_at) values (?, ?, ?, ?, ?, ?)").run(
    "bob", "Bob", "scrypt$x$y", "member", ts, ts,
  );
  const aliceId = db.prepare("select id from members where username = 'alice'").get().id;
  const bobId = db.prepare("select id from members where username = 'bob'").get().id;

  // Crosswalk round-trip
  upsertCrosswalkEntry(db, CROSSWALK[0], { reviewedBy: adminId });
  assert.equal(listCrosswalkEntries(db).length, 1);
  assert.equal(listCrosswalkEntries(db)[0].ingredientKey, "courgette");

  // Save synthetic recipe rev 1.0 -> idempotent on repeat save
  const soup = structuredClone(BUNDLE.recipes.find((r) => r.recipeKey === "synthetic:veloute-courgettes-potager"));
  const created = saveRecipeRevision(db, soup, { actorMemberId: adminId });
  assert.equal(created.action, "created");
  assert.equal(created.recipe.ingredients.length, soup.ingredients.length);

  const repeat = saveRecipeRevision(db, soup, { actorMemberId: adminId });
  assert.equal(repeat.action, "unchanged");

  // Save rev 2.0 -> preserves rev 1.0 intact for historical meal choices!
  const soupV2 = structuredClone(soup);
  soupV2.revision = "2.0";
  soupV2.parentRevision = "1.0";
  soupV2.content.baseServings = 6;
  const updated = saveRecipeRevision(db, soupV2, { actorMemberId: adminId });
  assert.equal(updated.action, "new_revision");
  assert.equal(listRecipeRevisions(db, soup.recipeKey).length, 2);

  const historicV1 = getRecipeByKey(db, soup.recipeKey, { revision: "1.0" });
  const latestV2 = getRecipeByKey(db, soup.recipeKey);
  assert.equal(historicV1.content.baseServings, 4, "historical rev 1.0 must stay immutable");
  assert.equal(latestV2.content.baseServings, 6);

  // Private draft created by Alice is visible to Alice & Admin, NEVER Bob
  const draft = structuredClone(soup);
  draft.recipeKey = "community:alice-leek-bake";
  draft.origin = "community";
  draft.revision = "1.0";
  draft.contributor = { ownerMemberId: aliceId, publicCredit: "Alice" };
  draft.editorial.workflowStatus = "draft";
  draft.editorial.collection = "community";
  saveRecipeRevision(db, draft, { actorMemberId: aliceId });

  const aliceActor = { memberId: aliceId, role: "member" };
  const bobActor = { memberId: bobId, role: "member" };
  const adminActor = { memberId: adminId, role: "admin" };

  assert.ok(getRecipeByKey(db, draft.recipeKey, { actor: aliceActor }));
  assert.equal(getRecipeByKey(db, draft.recipeKey, { actor: bobActor }), null, "Bob cannot read Alice's draft");
  assert.ok(getRecipeByKey(db, draft.recipeKey, { actor: adminActor }));

  // Alice submits -> cannot self-approve -> admin approves -> Bob can now read it
  assert.equal(applyRecipeReviewTransition(db, draft.recipeKey, { toStatus: "submitted", actor: aliceActor }).ok, true);
  assert.equal(applyRecipeReviewTransition(db, draft.recipeKey, { toStatus: "approved", actor: aliceActor }).ok, false);
  const approved = applyRecipeReviewTransition(db, draft.recipeKey, {
    toStatus: "approved",
    actor: adminActor,
    promoteToCurated: true,
    reason: "Verified",
  });
  assert.equal(approved.ok, true);
  assert.equal(approved.recipe.editorial.collection, "curated");
  assert.equal(approved.recipe.editorial.auditTrail.length, 2);
  assert.ok(getRecipeByKey(db, draft.recipeKey, { actor: bobActor }));
  assert.equal(listRecipes(db, { actor: bobActor, status: "approved" }).length, 2);

  // Cooked log records against specific revision
  const cooked = recordRecipeCooked(db, { recipeKey: soup.recipeKey, revision: "2.0", memberId: bobId, note: "Delicious" });
  assert.equal(cooked.editorial.cookedCount, 1);
});
