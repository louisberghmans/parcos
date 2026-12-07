export const WORKSPACES = Object.freeze(["community", "contributor", "coordinator", "administration"]);

const ROLE_LEVEL = Object.freeze({ member: 1, coordinator: 2, admin: 3 });

export function hasRole(role, minRole = "member") {
  return (ROLE_LEVEL[role] || 0) >= (ROLE_LEVEL[minRole] || 1);
}

export function availableWorkspaces(role) {
  return WORKSPACES.slice(0, role === "admin" ? 4 : role === "coordinator" ? 3 : 2);
}

export function defaultHashForWorkspace(workspace, role = "member") {
  const allowed = availableWorkspaces(role);
  const safeWorkspace = allowed.includes(workspace) ? workspace : "community";
  return {
    community: "#/feed",
    contributor: "#/today",
    coordinator: "#/coordinator",
    administration: "#/admin",
  }[safeWorkspace];
}

export function legacyPageToHash(page, role = "member") {
  if (page === "today") return "#/feed";
  if (page === "contributor-today") return "#/today";
  if (page === "agenda") return "#/agenda";
  if (page === "garden") return "#/garden";
  if (page === "profile") return "#/profile";
  if (page === "management") return role === "admin" ? "#/admin" : "#/coordinator/members";
  if (page === "recipes") return "#/recipes";
  return "#/feed";
}

const ROUTE_TABLE = [
  { id: "feed", pattern: /^#\/feed$/, workspace: "community", minRole: "member", handler: "feed", params: () => ({}) },
  { id: "recipes", pattern: /^#\/recipes$/, workspace: "community", minRole: "member", handler: "recipes", params: () => ({}) },
  { id: "recipe-contribute", pattern: /^#\/recipes\/contribute$/, workspace: "community", minRole: "member", handler: "recipe-contribute", params: () => ({}) },
  {
    id: "recipe-detail",
    pattern: /^#\/recipes\/([a-z0-9]+:[a-z0-9][a-z0-9_-]{1,78})$/,
    workspace: "community",
    minRole: "member",
    handler: "recipe-detail",
    params: (m) => ({ recipeKey: m[1] }),
  },
  { id: "agenda", pattern: /^#\/agenda$/, workspace: "community", minRole: "member", handler: "agenda", params: () => ({}) },
  {
    id: "catalogue",
    pattern: /^#\/crops(?:\/([a-z0-9_-]{1,80}))?$/,
    workspace: "community",
    minRole: "member",
    handler: "catalogue",
    params: (m) => ({ cropId: m[1] ?? null }),
  },
  { id: "occupancy", pattern: /^#\/occupancy$/, workspace: "community", minRole: "member", handler: "occupancy", params: () => ({}) },
  { id: "today", pattern: /^#\/today$/, workspace: "contributor", minRole: "member", handler: "today", params: () => ({}) },
  { id: "garden", pattern: /^#\/garden$/, workspace: "contributor", minRole: "member", handler: "garden", params: () => ({}) },
  {
    id: "garden-plan",
    pattern: /^#\/garden-plan(?:\/(?:beds\/)?(\d+))?$/,
    workspace: "contributor",
    minRole: "member",
    handler: "garden-plan",
    params: (m) => ({ bedId: m[1] ? Number(m[1]) : null }),
  },
  {
    id: "batches",
    pattern: /^#\/batches(?:\/([a-z0-9_-]{1,80}))?$/,
    workspace: "contributor",
    minRole: "member",
    handler: "batches",
    params: (m) => ({ id: m[1] ?? null }),
  },
  { id: "coordinator-overview", pattern: /^#\/coordinator$/, workspace: "coordinator", minRole: "coordinator", handler: "coordinator-overview", params: () => ({}) },
  { id: "catalogue-admin", pattern: /^#\/coordinator\/catalogue$/, workspace: "coordinator", minRole: "coordinator", handler: "catalogue-admin", params: () => ({}) },
  { id: "operations", pattern: /^#\/coordinator\/operations$/, workspace: "coordinator", minRole: "coordinator", handler: "operations", params: () => ({}) },
  { id: "suppliers", pattern: /^#\/coordinator\/suppliers$/, workspace: "coordinator", minRole: "coordinator", handler: "suppliers", params: () => ({}) },
  { id: "recipe-review", pattern: /^#\/coordinator\/recipes\/review$/, workspace: "coordinator", minRole: "coordinator", handler: "recipe-review", params: () => ({}) },
  { id: "coordinator-members", pattern: /^#\/coordinator\/members$/, workspace: "coordinator", minRole: "coordinator", handler: "management", params: () => ({}) },
  {
    id: "admin",
    pattern: /^#\/admin(?:\/(system|members|configuration|data|diagnostics))?$/,
    workspace: "administration",
    minRole: "admin",
    handler: "admin",
    params: (m) => ({ section: m[1] ?? "system" }),
  },
  { id: "profile", pattern: /^#\/profile$/, workspace: null, minRole: "member", handler: "profile", params: () => ({}) },
];

export function resolveRoute(rawHash, role = "member", defaultWorkspace = "community") {
  const cleaned = String(rawHash || "").trim().replace(/\/+$/, "");
  const normalized = cleaned === "" || cleaned === "#" ? defaultHashForWorkspace(defaultWorkspace, role) : cleaned;

  for (const entry of ROUTE_TABLE) {
    const match = entry.pattern.exec(normalized);
    if (!match) continue;
    const params = entry.params(match);
    if (!hasRole(role, entry.minRole)) {
      return {
        status: "denied",
        id: entry.id,
        handler: entry.handler,
        workspace: entry.workspace,
        minRole: entry.minRole,
        params,
        canonicalHash: normalized,
      };
    }
    return {
      status: "ok",
      id: entry.id,
      handler: entry.handler,
      workspace: entry.workspace,
      minRole: entry.minRole,
      params,
      canonicalHash: normalized,
    };
  }

  return {
    status: "not_found",
    id: null,
    handler: "not_found",
    workspace: null,
    minRole: "member",
    params: {},
    canonicalHash: normalized,
  };
}

/**
 * Contextual navigation destinations per workspace, honoring role boundaries.
 */
export function workspaceNavItems(workspace, role = "member") {
  const items = {
    community: [
      { id: "feed", hash: "#/feed", primary: true, labels: ["Fil d’actualité", "Newsfeed", "Nieuwsfeed"] },
      { id: "recipes", hash: "#/recipes", primary: true, labels: ["Recettes", "Recipes", "Recepten"] },
      { id: "agenda", hash: "#/agenda", primary: true, labels: ["Événements", "Events", "Agenda"] },
      { id: "catalogue", hash: "#/crops", primary: false, labels: ["Cultures", "Crops", "Gewassen"] },
      { id: "occupancy", hash: "#/occupancy", primary: false, labels: ["Récoltes et occupation", "Harvests & space", "Oogst en bezetting"] },
    ],
    contributor: [
      { id: "today", hash: "#/today", primary: true, labels: ["Aujourd’hui", "Today", "Vandaag"] },
      { id: "garden", hash: "#/garden", primary: true, labels: ["Planches", "Garden beds", "Bedden"] },
      { id: "garden-plan", hash: "#/garden-plan", primary: true, labels: ["Plan du jardin", "Garden map", "Tuinplan"] },
      { id: "batches", hash: "#/batches", primary: false, labels: ["Lots de culture", "Batches", "Teeltpartijen"] },
    ],
    coordinator: [
      { id: "coordinator-overview", hash: "#/coordinator", primary: true, labels: ["Vue d’ensemble", "Overview", "Overzicht"] },
      { id: "occupancy", hash: "#/occupancy", primary: true, labels: ["Occupation", "Occupancy", "Bezetting"] },
      { id: "operations", hash: "#/coordinator/operations", primary: true, labels: ["Opérations", "Operations", "Handelingen"] },
      { id: "catalogue-admin", hash: "#/coordinator/catalogue", primary: false, labels: ["Catalogue", "Catalogue", "Catalogus"] },
      { id: "batches", hash: "#/batches", primary: false, labels: ["Lots", "Batches", "Partijen"] },
      { id: "suppliers", hash: "#/coordinator/suppliers", primary: false, labels: ["Fournisseurs", "Suppliers", "Leveranciers"] },
      { id: "recipe-review", hash: "#/coordinator/recipes/review", primary: false, labels: ["Relecture recettes", "Recipe review", "Recepten nakijken"] },
      { id: "coordinator-members", hash: "#/coordinator/members", primary: false, labels: ["Comptes membres", "Members", "Ledenaccounts"] },
    ],
    administration: [
      { id: "admin-system", hash: "#/admin/system", primary: true, labels: ["Système", "System", "Systeem"] },
      { id: "admin-members", hash: "#/admin/members", primary: true, labels: ["Membres et accès", "Members & access", "Leden en toegang"] },
      { id: "admin-configuration", hash: "#/admin/configuration", primary: true, labels: ["Configuration", "Configuration", "Configuratie"] },
      { id: "admin-data", hash: "#/admin/data", primary: false, labels: ["Données et sauvegarde", "Data & backup", "Gegevens en back-up"] },
      { id: "admin-diagnostics", hash: "#/admin/diagnostics", primary: false, labels: ["Diagnostics", "Diagnostics", "Diagnostiek"] },
    ],
  };
  const allowed = availableWorkspaces(role);
  if (!allowed.includes(workspace)) return [];
  return items[workspace] || [];
}
