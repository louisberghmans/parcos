import { catalogue as agriculturalCatalogue } from "../agriculture/catalogue.mjs";
import { evaluateRecipeTypicalAvailability } from "./agriculture-adapter.mjs";
import { RECIPE_BUNDLE_SCHEMA_VERSION, SEASONS, SUPPORTED_LOCALES } from "./constants.mjs";
import { computeBundleChecksum } from "./curation.mjs";
import { exportRecipeTranslations, importRecipeTranslations } from "./translation-exchange.mjs";
import {
  applyRecipeReviewTransition,
  getRecipeByKey,
  listCrosswalkEntries,
  listRecipeRevisions,
  listRecipes,
  recordRecipeCooked,
  saveRecipeRevision,
  upsertCrosswalkEntry,
} from "./repository.mjs";
import { evaluateLicense, isSafeHttpUrl, validateRecipeBundle } from "./validator.mjs";
import { canRoleReview, sanitizeForPublicExport } from "./workflow.mjs";

const MAX_IMPORT_RECIPES = 500;

function slugify(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

function parseSimpleIngredientLines(text) {
  const lines = String(text || "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 60);

  return lines.map((line, idx) => {
    const match = /^(\d+(?:[.,]\d+)?)\s*(g|kg|ml|cl|dl|l|piece|pieces|clove|cloves|bunch|bunches|tbsp|tsp|el|kl|c\.\s*à\s*s\.|c\.\s*à\s*c\.)?\s+(.+)$/i.exec(line);
    let quantity = null;
    let unit = null;
    let label = line;
    if (match) {
      quantity = Number(match[1].replace(",", "."));
      const rawUnit = (match[2] || "").toLowerCase().replace(/\s+/g, " ");
      const unitMap = {
        g: "g", kg: "kg", ml: "ml", cl: "cl", dl: "dl", l: "l",
        piece: "piece", pieces: "piece", clove: "clove", cloves: "clove",
        bunch: "bunch", bunches: "bunch", tbsp: "tbsp", tsp: "tsp",
        el: "tbsp", kl: "tsp", "c. à s.": "tbsp", "c. à c.": "tsp",
      };
      unit = rawUnit ? unitMap[rawUnit] || "piece" : "piece";
      label = match[3].trim();
    }
    const keyBase = slugify(label.split(",")[0]).replaceAll("-", "_").slice(0, 48) || `ingredient_${idx + 1}`;
    return {
      ingredientKey: keyBase,
      originalText: line,
      quantity: Number.isFinite(quantity) && quantity > 0 ? quantity : null,
      quantityMax: null,
      unit: Number.isFinite(quantity) && quantity > 0 ? unit : null,
      ediblePart: null,
      role: "garden",
      required: true,
      cropMapping: { status: "unresolved", cropKeys: [] },
    };
  });
}

function enrichRecipe(recipe, agCat) {
  return {
    ...recipe,
    typicalAvailability: evaluateRecipeTypicalAvailability(recipe, agCat),
  };
}

export async function recipesRoute({ db, req, path, url, session, readJson, requireCsrf, json, HttpError, onRevisionSaved }) {
  const actor = {
    memberId: session.member.id,
    role: session.member.role,
    displayLabel: session.member.display_name || session.member.username,
  };

  // GET /api/recipes
  if (req.method === "GET" && path === "/api/recipes") {
    const scope = url.searchParams.get("scope") || "approved";
    const collection = url.searchParams.get("collection") || "all";
    const agCat = agriculturalCatalogue(db);
    const ingredientReferences = listCrosswalkEntries(db);

    if (scope === "review") {
      if (!canRoleReview(actor.role)) {
        throw new HttpError(403, "Accès coordinateur ou administrateur requis.");
      }
      const items = listRecipes(db, { actor, status: "submitted", collection: "all" }).map((r) => enrichRecipe(r, agCat));
      return json(resSafe(), 200, { recipes: items, ingredientReferences });
    }
    if (scope === "mine") {
      const items = listRecipes(db, { actor, status: "all", collection: "all", mineOnly: true }).map((r) => enrichRecipe(r, agCat));
      return json(resSafe(), 200, { recipes: items, ingredientReferences });
    }

    const items = listRecipes(db, { actor, status: "approved", collection }).map((r) => enrichRecipe(r, agCat));
    const pendingReviewCount = canRoleReview(actor.role)
      ? db.prepare("select count(*) as cnt from recipes where workflow_status = 'submitted'").get()?.cnt ?? 0
      : 0;
    return json(resSafe(), 200, { recipes: items, ingredientReferences, pendingReviewCount });
  }

  // GET /api/recipes/translations/export (coordinator/admin only)
  if (req.method === "GET" && path === "/api/recipes/translations/export") {
    if (!canRoleReview(actor.role)) throw new HttpError(403, "Accès coordinateur ou administrateur requis.");
    const approved = listRecipes(db, { actor, status: "approved", collection: "all" });
    const exported = exportRecipeTranslations({ catalogueVersion: "live", recipes: approved });
    return json(resSafe(), 200, exported);
  }

  // POST /api/recipes/translations/import (coordinator/admin only + CSRF)
  if (req.method === "POST" && path === "/api/recipes/translations/import") {
    requireCsrf();
    if (!canRoleReview(actor.role)) throw new HttpError(403, "Accès coordinateur ou administrateur requis.");
    const body = await readJson();
    const approved = listRecipes(db, { actor, status: "approved", collection: "all" });
    let result;
    try {
      result = importRecipeTranslations({ catalogueVersion: "live", recipes: approved }, body, {
        markAsReviewed: Boolean(body?.markAsReviewed),
        provenance: "coordinator_translation_import",
      });
    } catch (err) {
      throw new HttpError(400, err.message);
    }
    const updateRev = db.prepare("update recipe_revisions set locales_json = ?, food_safety_note_json = ? where id = ?");
    for (const updated of result.bundle.recipes) {
      updateRev.run(
        JSON.stringify(updated.content.locales),
        updated.content.foodSafetyNote ? JSON.stringify(updated.content.foodSafetyNote) : null,
        updated.revisionId,
      );
    }
    return json(resSafe(), 200, { summary: result.summary });
  }

  // GET /api/recipes/export-public (admin only)
  if (req.method === "GET" && path === "/api/recipes/export-public") {
    if (actor.role !== "admin") throw new HttpError(403, "Accès administrateur requis.");
    const all = listRecipes(db, { actor, status: "approved", collection: "all" });
    const { exported, excluded } = sanitizeForPublicExport(all);
    const bundle = {
      schemaVersion: RECIPE_BUNDLE_SCHEMA_VERSION,
      catalogueVersion: `export-${new Date().toISOString().slice(0, 10)}`,
      createdAt: new Date().toISOString(),
      checksumSha256: null,
      sourceManifest: {
        softwareLicense: "GPL-3.0-or-later",
        contentLicensingNote: "Only openly licensed and explicitly opted-in recipes are included; all personal/account identifiers are omitted.",
        sources: [],
      },
      ingredientReferences: listCrosswalkEntries(db),
      recipes: exported,
    };
    bundle.checksumSha256 = computeBundleChecksum(bundle);
    return json(resSafe(), 200, { bundle, excludedCount: excluded.length, excluded });
  }

  // POST /api/recipes/import (admin only + CSRF)
  if (req.method === "POST" && path === "/api/recipes/import") {
    requireCsrf();
    if (actor.role !== "admin") throw new HttpError(403, "Accès administrateur requis.");
    const body = await readJson();
    const dryRun = Boolean(body?.dryRun);
    const bundle = body?.bundle;
    if (!bundle || typeof bundle !== "object") {
      throw new HttpError(400, "Un objet bundle v1 valide est requis.");
    }
    if (Array.isArray(bundle.recipes) && bundle.recipes.length > MAX_IMPORT_RECIPES) {
      throw new HttpError(400, `Import limité à ${MAX_IMPORT_RECIPES} recettes par lot.`);
    }

    const validation = validateRecipeBundle(bundle);
    if (!validation.valid) {
      return json(resSafe(), 400, {
        error: "Le bundle de recettes n'est pas valide.",
        validationErrors: validation.errors.slice(0, 25),
      });
    }

    // Reject excluded or review_required licenses even if caller crafted a bundle
    const rightsErrors = [];
    for (const r of bundle.recipes) {
      const lic = evaluateLicense(r.rights?.licenseId);
      if (r.rights?.status !== "link_only" && !lic.autoImportAllowed && r.rights?.status !== "local_only") {
        rightsErrors.push({ recipeKey: r.recipeKey, licenseId: r.rights?.licenseId, reason: lic.reason });
      }
    }
    if (rightsErrors.length > 0) {
      return json(resSafe(), 400, {
        error: "Certaines recettes ont une licence non autorisée pour l'import automatique.",
        rightsErrors,
      });
    }

    const report = { dryRun, total: bundle.recipes.length, created: 0, newRevisions: 0, unchanged: 0, linkOnly: 0 };
    if (dryRun) {
      for (const r of bundle.recipes) {
        if (r.rights?.status === "link_only") report.linkOnly += 1;
        const existing = db.prepare("select id from recipes where recipe_key = ?").get(r.recipeKey);
        if (!existing) {
          report.created += 1;
        } else {
          const sameRev = db.prepare("select id from recipe_revisions where recipe_id = ? and revision = ?").get(existing.id, r.revision);
          if (sameRev) report.unchanged += 1;
          else report.newRevisions += 1;
        }
      }
      return json(resSafe(), 200, { report });
    }

    for (const ref of bundle.ingredientReferences || []) {
      if (ref?.ingredientKey) {
        upsertCrosswalkEntry(db, ref, { reviewedBy: actor.memberId });
      }
    }
    for (const r of bundle.recipes) {
      if (r.rights?.status === "link_only") report.linkOnly += 1;
      const saved = saveRecipeRevision(db, r, { actorMemberId: actor.memberId });
      if (saved.action === "created") report.created += 1;
      else if (saved.action === "new_revision") report.newRevisions += 1;
      else report.unchanged += 1;
      if (saved.action !== "unchanged" && onRevisionSaved) {
        onRevisionSaved(saved.recipe);
      }
    }

    return json(resSafe(), 200, { report });
  }

  // POST /api/recipes/contributions (authenticated member+ + CSRF)
  if (req.method === "POST" && path === "/api/recipes/contributions") {
    requireCsrf();
    const body = await readJson();
    const mode = ["manual", "link_only", "correction"].includes(body?.mode) ? body.mode : "manual";
    const intent = body?.intent === "submit" ? "submitted" : "draft";
    const title = String(body?.title || "").trim();
    if (!title || title.length > 140) {
      throw new HttpError(400, "Le titre est obligatoire (140 caractères maximum).");
    }
    const sourceLocale = SUPPORTED_LOCALES.includes(body?.sourceLocale) ? body.sourceLocale : "fr";
    const sourceUrl = String(body?.sourceUrl || "").trim() || null;
    if (mode === "link_only" && !isSafeHttpUrl(sourceUrl)) {
      throw new HttpError(400, "Une URL HTTP/HTTPS valide est obligatoire pour une suggestion de lien.");
    }
    if (sourceUrl && !isSafeHttpUrl(sourceUrl)) {
      throw new HttpError(400, "L'URL source doit être un lien HTTP ou HTTPS valide.");
    }
    if (!body?.confirmRights) {
      throw new HttpError(400, "Veuillez confirmer les droits de partage avant d'enregistrer.");
    }

    const seasons = Array.isArray(body?.seasons) ? body.seasons.filter((s) => SEASONS.includes(s)) : [];
    const creditName = String(body?.creditName || actor.displayLabel || "Membre").trim().slice(0, 80);
    const optIn = Boolean(body?.publicExportOptIn);
    const nowIso = new Date().toISOString();

    const isLinkOnly = mode === "link_only";
    const baseServings = isLinkOnly ? null : Number(body?.baseServings);
    if (!isLinkOnly && (!Number.isFinite(baseServings) || baseServings <= 0 || baseServings > 40)) {
      throw new HttpError(400, "Le nombre de portions de base doit être compris entre 1 et 40.");
    }

    const ingredients = isLinkOnly ? [] : Array.isArray(body?.ingredients) ? body.ingredients : parseSimpleIngredientLines(body?.ingredientsText);
    const steps = isLinkOnly
      ? []
      : Array.isArray(body?.steps)
        ? body.steps.map((s) => String(s).trim()).filter(Boolean)
        : String(body?.stepsText || "")
            .split(/\r?\n/)
            .map((s) => s.trim())
            .filter(Boolean);
    if (!isLinkOnly && (ingredients.length === 0 || steps.length === 0)) {
      throw new HttpError(400, "Indiquez au moins un ingrédient et une étape de préparation.");
    }

    const slug = slugify(title) || "recette";
    const suffix = Math.random().toString(36).slice(2, 7);
    const recipeKey = `community:${slug}-${suffix}`;

    const record = {
      recipeKey,
      upstreamId: null,
      sourceUrl,
      archiveUrl: null,
      sourceLocale,
      revision: "1.0",
      parentRevision: null,
      origin: "community",
      authorCredit: creditName,
      contributor: {
        ownerMemberId: actor.memberId,
        publicCredit: creditName,
      },
      rights: isLinkOnly
        ? {
            status: "link_only",
            licenseId: "UNKNOWN",
            licenseUrl: null,
            attribution: creditName,
            sourceEvidence: "Member link-only suggestion; rights unverified, no prose fetched or copied",
            publicExportOptIn: { granted: false, licenseId: null, creditName: null },
          }
        : optIn
          ? {
              status: "cleared",
              licenseId: "CC-BY-SA-4.0",
              licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
              attribution: creditName,
              sourceEvidence: "Member original contribution with explicit CC-BY-SA-4.0 public export opt-in",
              publicExportOptIn: { granted: true, licenseId: "CC-BY-SA-4.0", creditName, grantedAt: nowIso },
            }
          : {
              status: "local_only",
              licenseId: "LOCAL-COMMUNITY-ONLY",
              licenseUrl: null,
              attribution: creditName,
              sourceEvidence: "Member contribution shared locally within authenticated ParcOS group only",
              publicExportOptIn: { granted: false, licenseId: null, creditName: null },
            },
      content: {
        baseServings,
        prepMinutes: isLinkOnly || body?.prepMinutes === "" || body?.prepMinutes == null ? null : Math.max(0, Math.min(600, Number(body.prepMinutes) || 0)),
        cookMinutes: isLinkOnly || body?.cookMinutes === "" || body?.cookMinutes == null ? null : Math.max(0, Math.min(600, Number(body.cookMinutes) || 0)),
        restMinutes: 0,
        seasons,
        category: body?.category || "main",
        tags: [],
        dietary: [],
        foodSafetyNote: null,
        locales: {
          [sourceLocale]: {
            title,
            summary: String(body?.summary || "").trim().slice(0, 280),
            steps,
            reviewStatus: "source",
            sourceRevision: "1.0",
          },
        },
      },
      ingredients,
      media: [],
      editorial: {
        workflowStatus: intent,
        collection: "community",
        cookedVerification: "unverified",
      },
    };

    const saved = saveRecipeRevision(db, record, { actorMemberId: actor.memberId, nowIso });
    if (onRevisionSaved) onRevisionSaved(saved.recipe);
    return json(resSafe(), 201, { recipe: saved.recipe });
  }

  // POST /api/recipes/:recipeKey/transition
  const transitionMatch = /^\/api\/recipes\/([^/]+)\/transition$/.exec(path);
  if (req.method === "POST" && transitionMatch) {
    requireCsrf();
    const recipeKey = decodeURIComponent(transitionMatch[1]);
    const body = await readJson();
    const outcome = applyRecipeReviewTransition(db, recipeKey, {
      toStatus: String(body?.toStatus || ""),
      actor,
      reason: String(body?.reason || ""),
      promoteToCurated: Boolean(body?.promoteToCurated),
    });
    if (!outcome.ok) {
      const status = outcome.error === "not_found" ? 404 : outcome.error === "forbidden" ? 403 : 400;
      throw new HttpError(status, outcome.message);
    }
    return json(resSafe(), 200, { recipe: outcome.recipe, auditEntry: outcome.auditEntry });
  }

  // POST /api/recipes/:recipeKey/cooked
  const cookedMatch = /^\/api\/recipes\/([^/]+)\/cooked$/.exec(path);
  if (req.method === "POST" && cookedMatch) {
    requireCsrf();
    const recipeKey = decodeURIComponent(cookedMatch[1]);
    const existing = getRecipeByKey(db, recipeKey, { actor });
    if (!existing || existing.editorial?.workflowStatus !== "approved") {
      throw new HttpError(404, "Recette introuvable.");
    }
    const body = await readJson();
    const updated = recordRecipeCooked(db, {
      recipeKey,
      revision: body?.revision || existing.revision,
      memberId: actor.memberId,
      note: body?.note || "",
    });
    return json(resSafe(), 201, { recipe: updated });
  }

  // GET /api/recipes/:recipeKey
  const detailMatch = /^\/api\/recipes\/([^/]+)$/.exec(path);
  if (req.method === "GET" && detailMatch) {
    const recipeKey = decodeURIComponent(detailMatch[1]);
    const revision = url.searchParams.get("revision") || null;
    const recipe = getRecipeByKey(db, recipeKey, { revision, actor });
    if (!recipe) throw new HttpError(404, "Recette introuvable.");
    const agCat = agriculturalCatalogue(db);
    return json(resSafe(), 200, {
      recipe: enrichRecipe(recipe, agCat),
      revisions: listRecipeRevisions(db, recipeKey),
      ingredientReferences: listCrosswalkEntries(db),
    });
  }

  throw new HttpError(404, "Route de recettes introuvable.");

  function resSafe() {
    return req.res;
  }
}
