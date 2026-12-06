import { renderRecipeBrowse } from "./recipe-browse.js";
import { renderRecipeContribute } from "./recipe-contribute.js";
import { renderRecipeDetail } from "./recipe-detail.js";
import { tr } from "./recipe-model.js";
import { renderRecipeReviewQueue } from "./recipe-review.js";

/**
 * Mounts the live authenticated cookbook, member contributions, and coordinator review queue
 * directly inside the actual ParcOS application shell using /api/recipes/*.
 */
export function mountRecipes(root, { api, locale = "fr", role = "member", route, navigateToHash, showToast }) {
  if (!root) return;
  const viewState = {
    loading: true,
    error: "",
    recipes: [],
    ingredientRefs: [],
    pendingReviewCount: 0,
    detailRecipe: null,
    mySubmissions: [],
    reviewQueue: [],
    filters: { collection: "all", season: "all", category: "all", produce: "all", search: "" },
    servings: null,
    checkedIngredients: new Set(),
    contributeMode: "manual",
    feedback: "",
    formError: "",
  };

  let active = true;

  function render() {
    if (!active || !root.isConnected) return;
    const handler = route.handler;

    if (handler === "recipe-detail") {
      if (viewState.loading) {
        root.innerHTML = renderRecipeBrowse({ state: "loading", locale });
        return;
      }
      if (viewState.error) {
        root.innerHTML = renderRecipeBrowse({ state: "error", errorMessage: viewState.error, locale });
        return;
      }
      const rec = viewState.detailRecipe;
      const avail = rec?.typicalAvailability?.status === "available"
        ? { summary: tr(locale, `Mois typiques locaux (M2) : ${rec.typicalAvailability.months.join(", ")}.`, `Typische lokale maanden (M2): ${rec.typicalAvailability.months.join(", ")}.`, `Typical local months (M2): ${rec.typicalAvailability.months.join(", ")}.`) }
        : null;
      root.innerHTML = renderRecipeDetail({
        recipe: rec,
        ingredientRefs: viewState.ingredientRefs,
        locale,
        servings: viewState.servings,
        checkedIngredients: viewState.checkedIngredients,
        availability: avail,
        foodCalendarConnected: false,
        cookedCount: rec?.editorial?.cookedCount || 0,
      });
      return;
    }

    if (handler === "recipe-contribute") {
      root.innerHTML = renderRecipeContribute({
        locale,
        mode: viewState.contributeMode,
        mySubmissions: viewState.mySubmissions,
        feedbackMessage: viewState.feedback,
        errorMessage: viewState.formError,
      });
      return;
    }

    if (handler === "recipe-review") {
      if (viewState.loading) {
        root.innerHTML = renderRecipeBrowse({ state: "loading", locale });
        return;
      }
      root.innerHTML = renderRecipeReviewQueue({
        locale,
        actorRole: role,
        queueItems: viewState.reviewQueue,
        approvedRecipes: viewState.recipes,
        feedbackMessage: viewState.feedback,
      });
      return;
    }

    // Default: Cookbook Browse (#/recipes)
    root.innerHTML = renderRecipeBrowse({
      recipes: viewState.recipes,
      ingredientRefs: viewState.ingredientRefs,
      locale,
      state: viewState.loading ? "loading" : viewState.error ? "error" : "ready",
      errorMessage: viewState.error,
      filters: viewState.filters,
      canContribute: true,
      canReview: role === "coordinator" || role === "admin",
      pendingReviewCount: viewState.pendingReviewCount,
    });
  }

  async function loadData() {
    viewState.loading = true;
    viewState.error = "";
    render();
    try {
      if (route.handler === "recipe-detail" && route.params?.recipeKey) {
        const res = await api(`/api/recipes/${encodeURIComponent(route.params.recipeKey)}`);
        viewState.detailRecipe = res.recipe;
        viewState.ingredientRefs = res.ingredientReferences || [];
        viewState.servings = res.recipe?.content?.baseServings || 4;
      } else if (route.handler === "recipe-contribute") {
        const mine = await api("/api/recipes?scope=mine");
        viewState.mySubmissions = mine.recipes || [];
      } else if (route.handler === "recipe-review") {
        const [queueRes, approvedRes] = await Promise.all([
          api("/api/recipes?scope=review"),
          api("/api/recipes"),
        ]);
        viewState.reviewQueue = queueRes.recipes || [];
        viewState.recipes = approvedRes.recipes || [];
        viewState.ingredientRefs = approvedRes.ingredientReferences || [];
      } else {
        const res = await api("/api/recipes");
        viewState.recipes = res.recipes || [];
        viewState.ingredientRefs = res.ingredientReferences || [];
        viewState.pendingReviewCount = res.pendingReviewCount || 0;
      }
    } catch (err) {
      viewState.error = err?.message || "Request failed";
    } finally {
      viewState.loading = false;
      render();
    }
  }

  root.addEventListener("click", async (event) => {
    const btn = event.target.closest("button");
    if (!btn) return;

    if (btn.dataset.recipeNav === "browse") {
      navigateToHash("#/recipes");
      return;
    }
    if (btn.dataset.recipeNav === "contribute") {
      navigateToHash("#/recipes/contribute");
      return;
    }
    if (btn.dataset.recipeNav === "review") {
      navigateToHash("#/coordinator/recipes/review");
      return;
    }
    if (btn.dataset.recipeOpen) {
      navigateToHash(`#/recipes/${btn.dataset.recipeOpen}`);
      return;
    }
    if (btn.dataset.recipeAction === "retry") {
      loadData();
      return;
    }
    if (btn.dataset.recipeFilter === "collection") {
      viewState.filters.collection = btn.dataset.value;
      render();
      return;
    }
    if (btn.dataset.recipeAction === "reset-filters") {
      viewState.filters = { collection: "all", season: "all", category: "all", produce: "all", search: "" };
      render();
      return;
    }
    if (btn.dataset.recipeServingsDelta && viewState.detailRecipe) {
      const cur = viewState.servings ?? viewState.detailRecipe.content?.baseServings ?? 4;
      viewState.servings = Math.max(1, Math.min(40, cur + Number(btn.dataset.recipeServingsDelta)));
      render();
      return;
    }
    if (btn.dataset.recipeAction === "cooked-this") {
      btn.disabled = true;
      try {
        const res = await api(`/api/recipes/${encodeURIComponent(btn.dataset.recipeKey)}/cooked`, {
          method: "POST",
          body: JSON.stringify({ revision: btn.dataset.recipeRevision }),
        });
        viewState.detailRecipe = res.recipe;
        showToast(tr(locale, "Retour enregistré.", "Feedback recorded.", "Feedback opgeslagen."));
        render();
      } catch (err) {
        btn.disabled = false;
        showToast(err.message);
      }
      return;
    }
    if (btn.dataset.recipeAction === "propose-correction" || btn.dataset.recipeAction === "propose-variant") {
      navigateToHash("#/recipes/contribute");
      return;
    }
    if (btn.dataset.contributeMode) {
      viewState.contributeMode = btn.dataset.contributeMode;
      viewState.formError = "";
      render();
      return;
    }
    if (btn.dataset.submissionAction) {
      const toStatus = btn.dataset.submissionAction === "submit" ? "submitted" : "withdrawn";
      btn.disabled = true;
      try {
        await api(`/api/recipes/${encodeURIComponent(btn.dataset.recipeKey)}/transition`, {
          method: "POST",
          body: JSON.stringify({ toStatus }),
        });
        viewState.feedback = toStatus === "submitted"
          ? tr(locale, "Envoyé en relecture.", "Submitted for review.", "Ingediend om na te kijken.")
          : tr(locale, "Proposition retirée.", "Submission withdrawn.", "Voorstel ingetrokken.");
        await loadData();
      } catch (err) {
        btn.disabled = false;
        viewState.formError = err.message;
        render();
      }
      return;
    }
    if (btn.dataset.reviewAction) {
      const key = btn.dataset.recipeKey;
      const reasonInput = root.querySelector(`[data-review-reason-for="${CSS.escape(key)}"]`);
      const reason = reasonInput ? reasonInput.value.trim() : "";
      const actionMap = {
        "approve-community": { toStatus: "approved", promoteToCurated: false },
        "promote-curated": { toStatus: "approved", promoteToCurated: true },
        "request-changes": { toStatus: "changes_requested", promoteToCurated: false },
        reject: { toStatus: "rejected", promoteToCurated: false },
      };
      const spec = actionMap[btn.dataset.reviewAction];
      if (!spec) return;
      btn.disabled = true;
      try {
        await api(`/api/recipes/${encodeURIComponent(key)}/transition`, {
          method: "POST",
          body: JSON.stringify({ ...spec, reason }),
        });
        viewState.feedback = tr(locale, "Décision enregistrée.", "Review decision saved.", "Beoordeling opgeslagen.");
        showToast(viewState.feedback);
        await loadData();
      } catch (err) {
        btn.disabled = false;
        showToast(err.message);
      }
    }
  });

  root.addEventListener("change", (event) => {
    const el = event.target;
    if (el.dataset.recipeCheck) {
      if (el.checked) viewState.checkedIngredients.add(el.dataset.recipeCheck);
      else viewState.checkedIngredients.delete(el.dataset.recipeCheck);
      render();
      return;
    }
    if (el.closest("[data-recipe-filter-form]")) {
      viewState.filters[el.name] = el.value;
      render();
    }
  });

  root.addEventListener("input", (event) => {
    const el = event.target;
    if (el.name === "search" && el.closest("[data-recipe-filter-form]")) {
      viewState.filters.search = el.value;
      render();
      const input = root.querySelector('input[name="search"]');
      if (input) {
        input.focus();
        input.setSelectionRange(input.value.length, input.value.length);
      }
    }
  });

  root.addEventListener("submit", async (event) => {
    const form = event.target.closest("[data-recipe-contribute-form]");
    if (!form) return;
    event.preventDefault();
    const fd = new FormData(form);
    const intent = event.submitter?.dataset?.submitIntent || "draft";
    viewState.formError = "";
    viewState.feedback = "";
    try {
      await api("/api/recipes/contributions", {
        method: "POST",
        body: JSON.stringify({
          mode: String(fd.get("mode") || "manual"),
          intent,
          title: String(fd.get("title") || "").trim(),
          sourceLocale: String(fd.get("sourceLocale") || locale),
          sourceUrl: String(fd.get("sourceUrl") || "").trim(),
          baseServings: fd.get("baseServings") ? Number(fd.get("baseServings")) : null,
          prepMinutes: fd.get("prepMinutes") !== null ? fd.get("prepMinutes") : null,
          cookMinutes: fd.get("cookMinutes") !== null ? fd.get("cookMinutes") : null,
          ingredientsText: String(fd.get("ingredientsText") || ""),
          stepsText: String(fd.get("stepsText") || ""),
          seasons: fd.getAll("seasons"),
          creditName: String(fd.get("creditName") || "").trim(),
          confirmRights: fd.get("confirmRights") === "on",
          publicExportOptIn: fd.get("publicExportOptIn") === "on",
        }),
      });
      viewState.feedback = intent === "submit"
        ? tr(locale, "Proposition envoyée en relecture.", "Proposal submitted for coordinator review.", "Voorstel ingediend voor nakijken.")
        : tr(locale, "Brouillon privé enregistré.", "Private draft saved.", "Privéconcept opgeslagen.");
      showToast(viewState.feedback);
      await loadData();
    } catch (err) {
      viewState.formError = err.message;
      render();
    }
  });

  loadData();
  return () => {
    active = false;
  };
}
