import { evaluatePlanningReadiness } from "./scaling.mjs";
import { validateRecipeRecord } from "./validator.mjs";
import { canMemberViewRecipe, transitionRecipeWorkflow } from "./workflow.mjs";

export const recipesMigration = {
  version: 9,
  name: "recipe_catalogue",
  up(db) {
    db.exec(`
      create table if not exists recipes (
        id integer primary key,
        recipe_key text not null unique,
        origin text not null,
        upstream_id text,
        source_url text,
        archive_url text,
        source_locale text not null default 'fr',
        author_credit text,
        collection text not null default 'community',
        workflow_status text not null default 'draft',
        current_revision_id integer,
        owner_member_id integer references members(id) on delete set null,
        public_credit text,
        local_edits_protected integer not null default 0,
        last_review_reason text,
        reviewed_by integer references members(id) on delete set null,
        reviewed_at text,
        derived_from_json text,
        takedown_json text,
        created_at text not null,
        updated_at text not null
      );
      create index if not exists recipes_status_collection_idx on recipes(workflow_status, collection);
      create index if not exists recipes_owner_idx on recipes(owner_member_id);

      create table if not exists recipe_revisions (
        id integer primary key,
        recipe_id integer not null references recipes(id) on delete cascade,
        revision text not null,
        parent_revision text,
        base_servings real,
        prep_minutes integer,
        cook_minutes integer,
        rest_minutes integer,
        seasons_json text not null default '[]',
        category text,
        tags_json text not null default '[]',
        dietary_json text not null default '[]',
        rights_json text not null,
        locales_json text not null,
        food_safety_note_json text,
        cooked_verification text not null default 'unverified',
        planning_ready integer not null default 0,
        planning_blockers_json text not null default '[]',
        created_by integer references members(id) on delete set null,
        created_at text not null,
        unique (recipe_id, revision)
      );
      create index if not exists recipe_revisions_recipe_idx on recipe_revisions(recipe_id);

      create table if not exists recipe_ingredients (
        id integer primary key,
        recipe_revision_id integer not null references recipe_revisions(id) on delete cascade,
        sort_order integer not null,
        ingredient_key text not null,
        original_text text not null,
        quantity real,
        quantity_max real,
        unit text,
        edible_part text,
        role text not null,
        required integer not null default 1,
        group_name text,
        preparation_note text,
        substitutions_json text not null default '[]',
        crop_mapping_json text
      );
      create index if not exists recipe_ingredients_rev_idx on recipe_ingredients(recipe_revision_id);
      create index if not exists recipe_ingredients_key_idx on recipe_ingredients(ingredient_key);

      create table if not exists recipe_crop_crosswalk (
        ingredient_key text primary key,
        names_json text not null default '{}',
        crop_keys_json text not null default '[]',
        edible_part text,
        mapping_status text not null default 'unresolved',
        unit_conversions_json text not null default '{}',
        note text,
        reviewed_by integer references members(id) on delete set null,
        reviewed_at text,
        updated_at text not null
      );

      create table if not exists recipe_media (
        id integer primary key,
        recipe_id integer not null references recipes(id) on delete cascade,
        media_key text not null,
        type text not null default 'image',
        local_asset text,
        source text not null default 'community',
        source_url text,
        rights_json text not null,
        alt_json text not null default '{}',
        review_status text not null default 'pending_review',
        uploaded_by integer references members(id) on delete set null,
        created_at text not null,
        unique (recipe_id, media_key)
      );
      create index if not exists recipe_media_recipe_idx on recipe_media(recipe_id);

      create table if not exists recipe_review_events (
        id integer primary key,
        recipe_id integer not null references recipes(id) on delete cascade,
        recipe_revision_id integer references recipe_revisions(id) on delete set null,
        from_status text not null,
        to_status text not null,
        actor_member_id integer references members(id) on delete set null,
        actor_role text not null,
        reason text,
        promoted_to_curated integer not null default 0,
        created_at text not null
      );
      create index if not exists recipe_review_events_recipe_idx on recipe_review_events(recipe_id);

      create table if not exists recipe_cooked_logs (
        id integer primary key,
        recipe_id integer not null references recipes(id) on delete cascade,
        recipe_revision_id integer not null references recipe_revisions(id) on delete cascade,
        member_id integer not null references members(id) on delete cascade,
        note text,
        created_at text not null
      );
      create index if not exists recipe_cooked_logs_recipe_idx on recipe_cooked_logs(recipe_id, recipe_revision_id);
    `);
  },
};

function parseJson(value, fallback) {
  if (value === null || value === undefined || value === "") return fallback;
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

function hydrateRecipe(db, recipeRow, revisionRow) {
  if (!recipeRow || !revisionRow) return null;
  const ingredients = db
    .prepare("select * from recipe_ingredients where recipe_revision_id = ? order by sort_order, id")
    .all(revisionRow.id)
    .map((row) => ({
      id: row.id,
      ingredientKey: row.ingredient_key,
      originalText: row.original_text,
      quantity: row.quantity,
      quantityMax: row.quantity_max,
      unit: row.unit,
      ediblePart: row.edible_part,
      role: row.role,
      required: Boolean(row.required),
      group: row.group_name,
      preparationNote: row.preparation_note,
      substitutions: parseJson(row.substitutions_json, []),
      cropMapping: parseJson(row.crop_mapping_json, null),
    }));

  const media = db
    .prepare("select * from recipe_media where recipe_id = ? order by id")
    .all(recipeRow.id)
    .map((row) => ({
      id: row.id,
      mediaKey: row.media_key,
      type: row.type,
      localAsset: row.local_asset,
      source: row.source,
      sourceUrl: row.source_url,
      rights: parseJson(row.rights_json, {}),
      alt: parseJson(row.alt_json, {}),
      reviewStatus: row.review_status,
    }));

  const reviewEvents = db
    .prepare("select * from recipe_review_events where recipe_id = ? order by id")
    .all(recipeRow.id)
    .map((row) => ({
      at: row.created_at,
      fromStatus: row.from_status,
      toStatus: row.to_status,
      actorRole: row.actor_role,
      reason: row.reason,
      promotedToCurated: Boolean(row.promoted_to_curated),
    }));

  const cookedCount =
    db.prepare("select count(*) as cnt from recipe_cooked_logs where recipe_id = ? and recipe_revision_id = ?").get(
      recipeRow.id,
      revisionRow.id,
    )?.cnt ?? 0;

  return {
    id: recipeRow.id,
    revisionId: revisionRow.id,
    recipeKey: recipeRow.recipe_key,
    upstreamId: recipeRow.upstream_id,
    sourceUrl: recipeRow.source_url,
    archiveUrl: recipeRow.archive_url,
    sourceLocale: recipeRow.source_locale,
    revision: revisionRow.revision,
    parentRevision: revisionRow.parent_revision,
    origin: recipeRow.origin,
    authorCredit: recipeRow.author_credit,
    derivedFrom: parseJson(recipeRow.derived_from_json, null),
    contributor:
      recipeRow.owner_member_id || recipeRow.public_credit
        ? {
            ownerMemberId: recipeRow.owner_member_id,
            publicCredit: recipeRow.public_credit,
          }
        : null,
    rights: parseJson(revisionRow.rights_json, {}),
    content: {
      baseServings: revisionRow.base_servings,
      prepMinutes: revisionRow.prep_minutes,
      cookMinutes: revisionRow.cook_minutes,
      restMinutes: revisionRow.rest_minutes,
      seasons: parseJson(revisionRow.seasons_json, []),
      category: revisionRow.category,
      tags: parseJson(revisionRow.tags_json, []),
      dietary: parseJson(revisionRow.dietary_json, []),
      foodSafetyNote: parseJson(revisionRow.food_safety_note_json, null),
      locales: parseJson(revisionRow.locales_json, {}),
    },
    ingredients,
    media,
    editorial: {
      workflowStatus: recipeRow.workflow_status,
      collection: recipeRow.collection,
      cookedVerification: revisionRow.cooked_verification,
      cookedCount,
      planningReady: Boolean(revisionRow.planning_ready),
      planningBlockers: parseJson(revisionRow.planning_blockers_json, []),
      localEditsProtected: Boolean(recipeRow.local_edits_protected),
      lastReviewReason: recipeRow.last_review_reason,
      reviewedBy: recipeRow.reviewed_by,
      reviewedAt: recipeRow.reviewed_at,
      takedown: parseJson(recipeRow.takedown_json, null),
      auditTrail: reviewEvents,
    },
  };
}

/**
 * Persist a validated recipe record and immutable revision atomically.
 * - Re-running with the same (recipeKey, revision) is idempotent (no duplicate or silent overwrite).
 * - Submitting a new revision preserves all prior revisions in recipe_revisions.
 */
export function saveRecipeRevision(
  db,
  recipe,
  { actorMemberId = null, nowIso = new Date().toISOString(), updateCurrent = true } = {},
) {
  const validation = validateRecipeRecord(recipe);
  if (!validation.valid) {
    const first = validation.errors[0];
    const err = new Error(`Invalid recipe "${recipe?.recipeKey ?? ""}": ${first.path} (${first.code}) ${first.message}`);
    err.validationErrors = validation.errors;
    throw err;
  }

  const planning = evaluatePlanningReadiness(recipe);
  const existing = db.prepare("select * from recipes where recipe_key = ?").get(recipe.recipeKey);

  if (existing) {
    const sameRev = db
      .prepare("select * from recipe_revisions where recipe_id = ? and revision = ?")
      .get(existing.id, recipe.revision);
    if (sameRev) {
      return {
        action: "unchanged",
        recipe: hydrateRecipe(db, existing, sameRev),
      };
    }
  }

  db.exec("begin immediate");
  try {
    let recipeId;
    if (!existing) {
      const insertRecipe = db
        .prepare(`insert into recipes (
          recipe_key, origin, upstream_id, source_url, archive_url, source_locale, author_credit,
          collection, workflow_status, owner_member_id, public_credit, local_edits_protected,
          derived_from_json, created_at, updated_at
        ) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(
          recipe.recipeKey,
          recipe.origin,
          recipe.upstreamId ?? null,
          recipe.sourceUrl ?? null,
          recipe.archiveUrl ?? null,
          recipe.sourceLocale,
          recipe.authorCredit ?? null,
          recipe.editorial?.collection ?? "community",
          recipe.editorial?.workflowStatus ?? "draft",
          recipe.contributor?.ownerMemberId ?? actorMemberId ?? null,
          recipe.contributor?.publicCredit ?? recipe.authorCredit ?? null,
          recipe.editorial?.localEditsProtected ? 1 : 0,
          recipe.derivedFrom ? JSON.stringify(recipe.derivedFrom) : null,
          nowIso,
          nowIso,
        );
      recipeId = Number(insertRecipe.lastInsertRowid);
    } else {
      recipeId = existing.id;
    }

    const revInsert = db
      .prepare(`insert into recipe_revisions (
        recipe_id, revision, parent_revision, base_servings, prep_minutes, cook_minutes, rest_minutes,
        seasons_json, category, tags_json, dietary_json, rights_json, locales_json, food_safety_note_json,
        cooked_verification, planning_ready, planning_blockers_json, created_by, created_at
      ) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(
        recipeId,
        recipe.revision,
        recipe.parentRevision ?? null,
        recipe.content?.baseServings ?? null,
        recipe.content?.prepMinutes ?? null,
        recipe.content?.cookMinutes ?? null,
        recipe.content?.restMinutes ?? null,
        JSON.stringify(recipe.content?.seasons ?? []),
        recipe.content?.category ?? null,
        JSON.stringify(recipe.content?.tags ?? []),
        JSON.stringify(recipe.content?.dietary ?? []),
        JSON.stringify(recipe.rights ?? {}),
        JSON.stringify(recipe.content?.locales ?? {}),
        recipe.content?.foodSafetyNote ? JSON.stringify(recipe.content.foodSafetyNote) : null,
        recipe.editorial?.cookedVerification ?? "unverified",
        planning.planningReady ? 1 : 0,
        JSON.stringify(planning.blockers ?? []),
        actorMemberId ?? null,
        nowIso,
      );
    const revisionId = Number(revInsert.lastInsertRowid);

    const insertIng = db.prepare(`insert into recipe_ingredients (
      recipe_revision_id, sort_order, ingredient_key, original_text, quantity, quantity_max,
      unit, edible_part, role, required, group_name, preparation_note, substitutions_json, crop_mapping_json
    ) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);

    (recipe.ingredients || []).forEach((ing, idx) => {
      insertIng.run(
        revisionId,
        idx,
        ing.ingredientKey,
        ing.originalText,
        ing.quantity ?? null,
        ing.quantityMax ?? null,
        ing.unit ?? null,
        ing.ediblePart ?? null,
        ing.role,
        ing.required ? 1 : 0,
        ing.group ?? null,
        ing.preparationNote ?? null,
        JSON.stringify(ing.substitutions ?? []),
        ing.cropMapping ? JSON.stringify(ing.cropMapping) : null,
      );
    });

    const upsertMedia = db.prepare(`insert into recipe_media (
      recipe_id, media_key, type, local_asset, source, source_url, rights_json, alt_json, review_status, uploaded_by, created_at
    ) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    on conflict(recipe_id, media_key) do update set
      local_asset = excluded.local_asset,
      source_url = excluded.source_url,
      rights_json = excluded.rights_json,
      alt_json = excluded.alt_json,
      review_status = excluded.review_status`);

    for (const m of recipe.media || []) {
      upsertMedia.run(
        recipeId,
        m.mediaKey,
        m.type || "image",
        m.localAsset ?? null,
        m.source ?? recipe.origin,
        m.sourceUrl ?? null,
        JSON.stringify(m.rights ?? {}),
        JSON.stringify(m.alt ?? {}),
        m.reviewStatus ?? "pending_review",
        actorMemberId ?? null,
        nowIso,
      );
    }

    if (!existing || (updateCurrent && !existing.local_edits_protected)) {
      db.prepare(`update recipes set
        current_revision_id = ?,
        source_url = coalesce(?, source_url),
        archive_url = coalesce(?, archive_url),
        author_credit = coalesce(?, author_credit),
        updated_at = ?
      where id = ?`).run(
        revisionId,
        recipe.sourceUrl ?? null,
        recipe.archiveUrl ?? null,
        recipe.authorCredit ?? null,
        nowIso,
        recipeId,
      );
    }

    db.exec("commit");

    const freshRecipe = db.prepare("select * from recipes where id = ?").get(recipeId);
    const freshRev = db.prepare("select * from recipe_revisions where id = ?").get(revisionId);
    return {
      action: existing ? "new_revision" : "created",
      recipe: hydrateRecipe(db, freshRecipe, freshRev),
    };
  } catch (error) {
    db.exec("rollback");
    throw error;
  }
}

export function getRecipeByKey(db, recipeKey, { revision = null, actor = null } = {}) {
  const recipeRow = db.prepare("select * from recipes where recipe_key = ?").get(recipeKey);
  if (!recipeRow) return null;
  const revRow = revision
    ? db.prepare("select * from recipe_revisions where recipe_id = ? and revision = ?").get(recipeRow.id, revision)
    : db.prepare("select * from recipe_revisions where id = ?").get(recipeRow.current_revision_id);
  const hydrated = hydrateRecipe(db, recipeRow, revRow);
  if (!hydrated) return null;
  if (actor && !canMemberViewRecipe(hydrated, actor)) {
    return null;
  }
  return hydrated;
}

export function listRecipeRevisions(db, recipeKey) {
  const recipeRow = db.prepare("select id from recipes where recipe_key = ?").get(recipeKey);
  if (!recipeRow) return [];
  return db
    .prepare("select id, revision, parent_revision, planning_ready, created_at from recipe_revisions where recipe_id = ? order by id desc")
    .all(recipeRow.id);
}

export function listRecipes(db, { actor, status = "approved", collection = "all", mineOnly = false } = {}) {
  const rows = db.prepare("select * from recipes order by updated_at desc, id desc").all();
  const results = [];
  for (const row of rows) {
    if (status !== "all" && row.workflow_status !== status) continue;
    if (collection !== "all" && row.collection !== collection) continue;
    if (mineOnly && row.owner_member_id !== actor?.memberId) continue;
    const revRow = db.prepare("select * from recipe_revisions where id = ?").get(row.current_revision_id);
    const hydrated = hydrateRecipe(db, row, revRow);
    if (!hydrated) continue;
    if (actor && !canMemberViewRecipe(hydrated, actor)) continue;
    results.push(hydrated);
  }
  return results;
}

export function applyRecipeReviewTransition(
  db,
  recipeKey,
  { toStatus, actor, reason = "", promoteToCurated = false, nowIso = new Date().toISOString() },
) {
  const current = getRecipeByKey(db, recipeKey);
  if (!current) return { ok: false, error: "not_found", message: "Recipe not found" };
  const outcome = transitionRecipeWorkflow(current, { toStatus, actor, reason, promoteToCurated, nowIso });
  if (!outcome.ok) return outcome;

  db.exec("begin immediate");
  try {
    db.prepare(`update recipes set
      workflow_status = ?,
      collection = ?,
      reviewed_by = ?,
      reviewed_at = ?,
      last_review_reason = ?,
      updated_at = ?
    where id = ?`).run(
      outcome.recipe.editorial.workflowStatus,
      outcome.recipe.editorial.collection,
      outcome.recipe.editorial.reviewedBy ?? null,
      outcome.recipe.editorial.reviewedAt ?? null,
      outcome.recipe.editorial.lastReviewReason ?? null,
      nowIso,
      current.id,
    );
    db.prepare(`insert into recipe_review_events (
      recipe_id, recipe_revision_id, from_status, to_status, actor_member_id, actor_role, reason, promoted_to_curated, created_at
    ) values (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
      current.id,
      current.revisionId,
      outcome.auditEntry.fromStatus,
      outcome.auditEntry.toStatus,
      actor.memberId,
      actor.role,
      outcome.auditEntry.reason,
      outcome.auditEntry.promotedToCurated ? 1 : 0,
      nowIso,
    );
    db.exec("commit");
  } catch (error) {
    db.exec("rollback");
    throw error;
  }

  return { ok: true, recipe: getRecipeByKey(db, recipeKey), auditEntry: outcome.auditEntry };
}

export function recordRecipeCooked(db, { recipeKey, revision = null, memberId, note = "", nowIso = new Date().toISOString() }) {
  const rec = getRecipeByKey(db, recipeKey, { revision });
  if (!rec) return null;
  db.prepare("insert into recipe_cooked_logs (recipe_id, recipe_revision_id, member_id, note, created_at) values (?, ?, ?, ?, ?)").run(
    rec.id,
    rec.revisionId,
    memberId,
    String(note || "").trim().slice(0, 500) || null,
    nowIso,
  );
  return getRecipeByKey(db, recipeKey, { revision: rec.revision });
}

export function upsertCrosswalkEntry(db, entry, { reviewedBy = null, nowIso = new Date().toISOString() } = {}) {
  db.prepare(`insert into recipe_crop_crosswalk (
    ingredient_key, names_json, crop_keys_json, edible_part, mapping_status, unit_conversions_json, note, reviewed_by, reviewed_at, updated_at
  ) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  on conflict(ingredient_key) do update set
    names_json = excluded.names_json,
    crop_keys_json = excluded.crop_keys_json,
    edible_part = excluded.edible_part,
    mapping_status = excluded.mapping_status,
    unit_conversions_json = excluded.unit_conversions_json,
    note = excluded.note,
    reviewed_by = excluded.reviewed_by,
    reviewed_at = excluded.reviewed_at,
    updated_at = excluded.updated_at`).run(
    entry.ingredientKey,
    JSON.stringify(entry.names ?? {}),
    JSON.stringify(entry.cropKeys ?? []),
    entry.ediblePart ?? null,
    entry.mappingStatus ?? "unresolved",
    JSON.stringify(entry.unitConversions ?? {}),
    entry.note ?? null,
    reviewedBy,
    entry.mappingStatus === "reviewed" ? nowIso : null,
    nowIso,
  );
}

export function listCrosswalkEntries(db) {
  return db
    .prepare("select * from recipe_crop_crosswalk order by ingredient_key")
    .all()
    .map((row) => ({
      ingredientKey: row.ingredient_key,
      names: parseJson(row.names_json, {}),
      cropKeys: parseJson(row.crop_keys_json, []),
      ediblePart: row.edible_part,
      mappingStatus: row.mapping_status,
      unitConversions: parseJson(row.unit_conversions_json, {}),
      note: row.note,
    }));
}
