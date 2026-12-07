# ParcOS recovery progress
Branch: `fix/g01-server-version` (worktree `C:\Users\Louis\Documents\ParcOS-recovery`) | Baseline: `origin/main` (`0f99a51`, `package.json` `1.5.0`) | Last verified HEAD: `2201d00` (G13)

| Gate | Status | Evidence / files / test | Next action |
| --- | --- | --- | --- |
| G01 | PASS | `server.mjs`, `public/app.js`, `tests/system-info.test.mjs`, Edge 1440×900 FR/NL/EN. | Complete. |
| G02 | PASS | `Dockerfile`, `.github/workflows/release.yml`, `server.mjs`, `public/app.js`, `README.md`, `tests/system-info.test.mjs` (2/2 pass), Edge 1440×900 fixture build check. Container build deferred to G23. | Complete. |
| G03 | PASS | `public/app.js`, `public/styles.css`, `tests/system-info.test.mjs`, Edge 1440×900 3-role journey FR/NL/EN. | Complete. |
| G04 | PASS | `public/styles.css`, `public/app.js`, `docs/design-system.md`, Edge 1440×900 & 375×812. | Complete. |
| G05 | PASS | `public/app/navigation.js`, `public/app.js`, `public/sw.js`, `tests/navigation.test.mjs` (4/4 pass). | Complete. |
| G06 | PASS | `public/app.js`, `public/styles.css`, `tests/navigation.test.mjs`, Edge 1440×900 & 375×812. | Complete. |
| G07 | PASS | `public/app.js`, `tests/task-group.test.mjs`, Edge 1440×900 & 375×812 (2 screenshots). | Complete. |
| G08 | PASS | `public/app/agriculture/agriculture.css`, `public/styles.css`, `tests/agriculture.test.mjs` (6/6 pass). | Complete. |
| G09 | PASS | `src/domain/recipes/repository.mjs` (Migration 9), `server.mjs`, `tests/recipe-persistence.test.mjs` (2/2 pass). | Complete. |
| G10 | PASS | `src/domain/recipes/routes.mjs`, `server.mjs`, `tests/recipe-api.test.mjs` (1/1 pass). | Complete. |
| G11 | PASS | `public/app/recipes/mount.js`, `public/app.js`, `public/index.html`, `public/sw.js` (`v18`), mounted live Cookbook Browse & Detail in Community (`#/recipes`, `#/recipes/:key`), Edge 1440×900 (7 recipes, 4→6 scaling `1,2 kg`, 0 overflow, 0 errors, screenshot). | Complete. |
| G12 | PASS | `public/app/recipes/mount.js`, `src/domain/recipes/routes.mjs`, Edge 375×812 end-to-end member submit → coordinator approve → cookbook publish (screenshot). | Complete. |
| G13 | PASS | `backup.mjs` (validates `recipe_media.local_asset` references on restore), `src/domain/recipes/routes.mjs` (revision-aware `/api/recipes/translations/export` & `/import`), `tests/recipe-persistence.test.mjs` (full backup/restore round-trip preserving recipes, revisions, EN translations & media). Member photo upload intentionally disabled until EXIF-stripper is verified. | Execute G14 (owner-provided real recipes/crops) or G15 (weekly food calendar) on instruction. |

## Owner decisions (only explicit changes to defaults)
- Multi-gate overnight run authorized by owner on 7 Dec 2026 (completed G04–G13 cleanly, stopped before G14 real dataset / G15 food calendar).

## Active blocker / resume point
- Stopped cleanly at G13 with full `npm run check` passing (42/42 tests). Ready for owner review, push/PR decision, or next gate (**G14** real dataset / **G15** personal weekly food calendar). Container build validation deferred to G23 (Docker/WSL2 unavailable locally). `origin/feature/recipe-catalogue` (`3ae4548`) still holds the unmerged 5-file `1.6.0` bump while `origin/main` (`0f99a51`) remains `1.5.0`.
