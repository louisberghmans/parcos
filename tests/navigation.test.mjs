import assert from "node:assert/strict";
import test from "node:test";
import {
  availableWorkspaces,
  defaultHashForWorkspace,
  legacyPageToHash,
  resolveRoute,
  workspaceNavItems,
} from "../public/app/navigation.js";

test("availableWorkspaces enforces strict role visibility", () => {
  assert.deepEqual(availableWorkspaces("member"), ["community", "contributor"]);
  assert.deepEqual(availableWorkspaces("coordinator"), ["community", "contributor", "coordinator"]);
  assert.deepEqual(availableWorkspaces("admin"), ["community", "contributor", "coordinator", "administration"]);
});

test("resolveRoute resolves core, agricultural, recipe, deep-link, and default routes", () => {
  assert.equal(resolveRoute("", "member", "community").id, "feed");
  assert.equal(resolveRoute("#/", "member", "contributor").id, "today");
  assert.equal(resolveRoute("#/agenda", "member").handler, "agenda");
  assert.equal(resolveRoute("#/garden", "member").handler, "garden");
  assert.equal(resolveRoute("#/profile", "member").handler, "profile");

  // Existing agricultural aliases and deep links preserved
  const crop = resolveRoute("#/crops/curly-kale", "member");
  assert.equal(crop.status, "ok");
  assert.equal(crop.handler, "catalogue");
  assert.equal(crop.params.cropId, "curly-kale");

  const bed = resolveRoute("#/garden-plan/beds/12", "member");
  assert.equal(bed.status, "ok");
  assert.equal(bed.handler, "garden-plan");
  assert.equal(bed.params.bedId, 12);

  const batch = resolveRoute("#/batches/batch-2027-01", "member");
  assert.equal(batch.status, "ok");
  assert.equal(batch.handler, "batches");
  assert.equal(batch.params.id, "batch-2027-01");

  // Recipe routes
  const detail = resolveRoute("#/recipes/synthetic:veloute-courgettes", "member");
  assert.equal(detail.status, "ok");
  assert.equal(detail.handler, "recipe-detail");
  assert.equal(detail.params.recipeKey, "synthetic:veloute-courgettes");

  // Admin sub-section deep links
  const adminBackup = resolveRoute("#/admin/data", "admin");
  assert.equal(adminBackup.status, "ok");
  assert.equal(adminBackup.params.section, "data");
});

test("resolveRoute denies unauthorized roles and flags unknown hashes cleanly", () => {
  assert.equal(resolveRoute("#/admin", "member").status, "denied");
  assert.equal(resolveRoute("#/admin/data", "coordinator").status, "denied");
  assert.equal(resolveRoute("#/coordinator/suppliers", "member").status, "denied");
  assert.equal(resolveRoute("#/coordinator/recipes/review", "member").status, "denied");
  assert.equal(resolveRoute("#/coordinator/recipes/review", "coordinator").status, "ok");
  assert.equal(resolveRoute("#/nonexistent-route", "admin").status, "not_found");
});

test("legacyPageToHash and workspaceNavItems keep navigation role-safe and trilingual", () => {
  assert.equal(legacyPageToHash("management", "admin"), "#/admin");
  assert.equal(legacyPageToHash("management", "coordinator"), "#/coordinator/members");
  assert.equal(defaultHashForWorkspace("administration", "member"), "#/feed");

  assert.deepEqual(workspaceNavItems("administration", "member"), []);
  assert.deepEqual(workspaceNavItems("administration", "coordinator"), []);
  assert.equal(workspaceNavItems("administration", "admin").length, 5);
  for (const item of workspaceNavItems("community", "member")) {
    assert.equal(item.labels.length, 3);
  }
});
