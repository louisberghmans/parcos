# Changelog

## 1.6.0 - 2026-12-06

### Recipe catalogue pipeline and portable contract
- Added the portable `parcos-recipe-bundle-v1` JSON Schema, strict validator, and deterministic SHA-256 bundle serialization under `catalogues/recipes/` and `src/domain/recipes/`.
- Implemented independent per-recipe and per-image rights verification (`CC0`, `PDM`, `CC-BY`, `CC-BY-SA` cleared; `UNKNOWN` quarantined as link-only without copied prose/images; `NC`/`ND`/restricted excluded) and generated rights manifests.
- Added the repeatable, idempotent Cuisine Libre JSON/CSV import adapter and operator CLI (`tools/recipes/cli.mjs`) with dry-run reporting, deduplication, adjustable Belgian-garden shortlist scoring, and local-edit/prior-revision preservation.
- Added deterministic portion scaling (`g`↔`kg`, `ml`↔`l`), pantry exclusion from garden demand, and explicit planning-readiness blockers for missing quantities, conversions, or crop mappings.
- Added provider-neutral French / Belgian Dutch / English translation export and import with a Belgian culinary glossary, stale-revision protection, step-count validation, and numeric-drift rejection.
- Added a contribution and review workflow state machine (`draft`, `submitted`, `changes_requested`, `approved`, `rejected`, `withdrawn`, `archived`) with object-level draft privacy, author self-approval protection, moderation takedown preserving historical snapshots, and zero-PII opt-in public export.

### Agricultural contract alignment and modular cookbook UI
- Aligned recipe crop mapping and typical local availability evaluation (`src/domain/recipes/agriculture-adapter.mjs`) with `docs/agriculture-recipe-contract.md` (`GET /api/agriculture/catalogue`, 1–80 character opaque `crop.id`, `edibleParts` checks, archived-link review flags, and `quantityUnits`).
- Added modular cookbook Browse, Detail, Contribution, and Coordinator Review UI components (`public/app/recipes/`) styled with ParcOS design tokens in FR, Belgian NL and EN, plus a local-only synthetic preview harness (`tools/recipes/preview-server.mjs`).
- Added editorial documentation (`docs/recipes/README.md`), integration contract (`docs/recipes/integration-contract.md`), and implementation status (`docs/recipe-implementation-status.md`).

### Validation
- Passed 32 automated tests on Node 24.22.3, including all 19 existing 1.5.0 baseline/agricultural tests and 13 new recipe catalogue, M2 adapter, workflow, and UI tests.
- Validated mobile (`320px`, `375px`) and desktop (`1280px`) layouts in French, Belgian Dutch and English against synthetic fixtures with zero console errors and zero horizontal overflow.

### Upgrade and rollback
- No database schema migrations are added in 1.6.0 (migrations 1–8 remain unchanged from 1.5.0).
- Retain a pre-upgrade backup per standard ParcOS operational practice; rollback to 1.5.0 requires switching back to the `1.5.0` container image.

### Remaining work
- Acquire an authorized Cuisine Libre export (live site returned HTTP 404 on 2026-11-27) and curate toward the target ~200 rights-cleared recipes.
- Implement Slice C application integration (Migration 9+, authenticated `/api/recipes/*` routes with CSRF and EXIF-stripped private media upload, `public/app.js` workspace mounting, `localizedEntities` registration, `backup.mjs`/`restore.mjs` media validation, and `public/sw.js` shell update).

## 1.5.0 - 2026-11-28

### Agricultural catalogue
- Added multilingual botanical species, crop and variety catalogues, searchable in French, Dutch and English.
- Introduced versioned cultivation profiles with structured agronomic parameters, source provenance and review status.
- Added CSV and JSON catalogue import/export with validation and duplicate detection.
- Added seed supplier catalogue staging, matching, review and publication workflows.

### Garden and spatial management
- Added physical bed measurements, soil characteristics, sun exposure and infrastructure properties.
- Introduced versioned garden geometry while preserving existing bed identities and historical records.
- Added interactive garden maps with keyboard-accessible navigation and list alternatives.
- Introduced nursery, greenhouse, bench and tray resource management.

### Cultivation and harvest
- Added cultivation batches with seed-to-harvest traceability.
- Supported direct sowing, nursery cultivation, partial transfers and transplanting into multiple beds.
- Introduced spatial subdivisions, succession planting and reviewed intercropping combinations.
- Added structured harvest quantities and units while preserving historical free-text harvest records.
- Added cultivation occupancy reporting without double-counting shared growing space.

### Operational workflows
- Introduced reusable cultivation operation templates with dependencies, timing, labour estimates, materials and instructions.
- Integrated agricultural operations with the existing task-management system.
- Added printable cultivation batch and nursery labels with locally generated QR codes.
- Introduced agricultural navigation within the existing application.

### Architecture and integration
- Established the agricultural integration contract for the forthcoming recipe catalogue and seasonal production planning engine.
- Extended existing revision-aware translation infrastructure to agricultural content.
- Added database migrations 5–8, preserving existing members, beds, events, tasks, activities, photographs and harvest history.
- Added a pinned QR-code generation dependency without requiring an external service.

### Validation
- Passed 19 automated tests, including migration, authorization, translation, nursery count conservation, spatial allocation, supplier review and backup/restore coverage.
- Validated mobile and desktop workflows in French, Dutch and English.

### Upgrade and rollback
- A complete pre-upgrade backup is required before deploying this release.
- Rolling back to 1.4.2 requires restoring a compatible pre-upgrade database backup as well as the previous container image.

### Remaining work
- Populate the agricultural catalogue with reviewed crop, variety and supplier data.
- Survey the physical garden and nursery resources.
- Validate printed labels using the intended printer and label stock.
- Integrate the recipe catalogue, weekly food preferences and annual production planning engine.

## 1.4.2 - 2026-11-26

- Updated the Node.js baseline, CI and pinned container to security release
  24.22.3; retained the audited dependency lock (no known npm advisories).
- Blocked Web Push requests to private/reserved addresses, including DNS
  rebinding at connection time, and bounded notification socket timeouts.
- Bounded restore decompression and manifest size before installing data, with
  an explicit expanded-size override for trusted larger backups.
- Added accessible FR/NL/EN paging for assigned, urgent and available tasks,
  so work beyond the first six cards can be reached.
- Reconciled the product brief and proposed roadmap with the 26 November full
  specification. Seasonal demand-driven planning is the next product direction;
  the full planner and workspace redesign are not shipped by this change.

## 1.4.1 - 2026-09-08

- Added a discoverable ParcOS installation action when the browser exposes its
  PWA install prompt, with platform-neutral Home Screen guidance as fallback.
- Added durable per-member unread counts for new feed posts and replies, a Home
  navigation badge, and an explicit mark-as-read control.
- Added preference-first Web Push settings with a privacy-safe, once-daily
  summary at 18:00 local time by default. Members choose the time and feed
  categories before the browser permission prompt is shown.
- Added automatic persistent VAPID identity, per-member notification settings,
  per-device subscriptions, expired-subscription cleanup, and a single-container
  daily dispatcher.
- Improved standalone application metadata and refreshed the offline shell.
- Added ordered migrations 3 and 4 for feed read state and push notifications,
  with authorization, CSRF, scheduling, migration, and backup/restore coverage.

## 1.4.0 - 2026-09-08

- Made the private garden feed the centerpiece of Home, ahead of compact next
  actions and the existing garden and calendar summaries.
- Added member updates, questions, coordinator announcements, optional private
  photos, and one-level discussions with author and coordinator moderation.
- Added ordered migration 2 for feed posts and replies while preserving
  existing data, and included feed photos in complete backup validation.
- Kept the feed and its media authenticated-only, enforced CSRF on every write,
  bounded initial discussions for mobile performance, and added French, Dutch,
  and English controls.

## 1.3.3 - 2026-09-08

- Added administrator controls to promote members to coordinators and demote
  coordinators to members from the member directory.
- Kept role changes server-authorized and CSRF-protected, prevented changes to
  administrator accounts, and applied changed permissions to existing sessions
  on their next request.
- Added French, Dutch, and English role-management controls with a narrow-screen
  layout and refreshed the offline application shell.

## 1.3.2 - 2026-08-21

- Added first-class daily tasks connected to an area, bed, event, or no location,
  with urgent and normal priorities plus open, claimed, done, skipped, and
  archived states.
- Added a mobile Today workflow where members can see urgent, available, and
  assigned work, then claim and complete a task in a few taps.
- Added coordinator task creation with optional details, due dates, priorities,
  and location links while preserving private-area and coordinator-event access
  boundaries.
- Introduced transactional, ordered database migrations with recorded schema
  versions and a safe refusal to open databases from unknown newer releases.
- Added migration, task authorization, CSRF, claim/completion, and private-area
  visibility tests, and refreshed the offline application shell cache.

## 1.3.1 - 2026-07-27

- Added an administrator-only, password-reauthenticated complete backup export
  using SQLite's online backup API and a checksummed `parcos-backup-v1` archive.
- Added a defensive offline restore command, Docker Compose restore workflow,
  round-trip recovery tests, and detailed local rebuild documentation.
- Expanded `/health` to check SQLite, persistent storage, and writable uploads
  while keeping responses generic.
- Hardened release publication with version/tag validation, the full check
  suite, a built-container health smoke test, and prerelease-safe image tags.
- Fixed Dutch (`nl`) member locale handling in CSV imports.

## 1.3.0 - 2026-07-26

- Added an administrator-configurable public park page with philosophy text,
  upcoming public events, guest registration, and a dedicated optional image.
- Made the public surface private by default and removed attendee names, creator
  identities, member avatars, and private event imagery from public responses.
- Defaulted new events to members-only drafts and required an explicit Public
  plus Published choice before they appear on the public page.
- Hid bed position fields throughout the bed interface and API.
- Added dedicated bed actions for watering, weeding, clearing, planting,
  mulching, and pruning; weeding and clearing are stored as separate activities.
- Reworked the repository roadmap around daily tasks, event-day operations,
  planting lifecycles, knowledge, assisted coordination, and privacy principles.

## 1.2.0 - 2026-07-15

- Completed French, Dutch, and English interface support so the language badge
  always identifies the active language and navigation stays consistent.
- Added source-language and revision tracking for user-authored areas, beds,
  events, notes, activities, harvests, tutorials, and photo captions.
- Added an administrator workflow to export missing or stale translations as a
  timestamped JSON file, translate it manually with ChatGPT, and safely import
  it without overwriting newer source content.
- Localized member and public API responses, public event pages, and calendar
  exports, with safe fallback to the original source text.
- Added pull-request CI for server syntax, browser JavaScript syntax, and the
  complete automated test suite.

## 1.1.1 - 2026-07-13

- Added administrator-configurable images for welcome and sign-in screens, the
  Today dashboard, and events, with neutral fallbacks and reset controls.
- Stored configured application images in the persistent ParcOS data volume so
  they survive container upgrades.
- Fixed recent activity loading immediately after sign-in, setup, and account
  recovery.

## 1.1.0 - 2026-07-11

- Added a mobile Quick Log for work, observations, problems, harvests, and
  photos, available to every member from the main navigation.
- Added recent garden activity to Today while preserving private-area access
  controls and CSRF protection.
- Moved bed edit and camera controls into compact actions beside the bed title.
- Fixed account-invitation completion so new members return to the app root.
- Replaced Parc Parmentier-specific default imagery, names, and app metadata
  with reusable garden defaults, including French, Dutch, and English examples.
- Fixed automatic bed-code generation when the optional code field is blank.

## 1.0.4 - 2026-07-09

- Fixed embedded YouTube tutorial playback by allowing YouTube frames with a
  strict-origin referrer policy.
- Replaced photo upload pencil/text controls with clearer camera-icon actions.

## 1.0.2 - 2026-07-06

- Added member-visible attendance names on event cards and event details.
- Added public events with non-member registration links.
- Added FR/EN language toggling for member and public event flows.
- Added admin-only CSV import with database structure documentation and a
  starter template.

## 1.0.1 - 2026-06-23

- Generate invitation, recovery, sharing, and calendar links from the actual
  request origin, including the HTTPS host forwarded by a trusted reverse proxy.
- Added authenticated member profile-picture upload and display.
- Validate avatar file signatures, cap stored avatars at 2 MiB, use unpredictable
  filenames, and keep avatar responses private to authenticated members.

## 1.0.0 - 2026-06-22

- Added one-time administrator onboarding for a park and its managed areas.
- Removed automatic demo content from production installations.
- Added authenticated member, invitation, recovery, agenda, area, bed, and
  private photo workflows.
- Hardened member-directory authorization, password changes, upload signature
  validation, proxy handling, browser headers, and container privileges.
- Added multi-architecture GHCR publishing with provenance and an SBOM.
- Released under GPL-3.0-or-later.
