# ParcOS recovery progress
Branch: `fix/g01-server-version` (worktree `C:\Users\Louis\Documents\ParcOS-recovery`) | Baseline: `origin/main` (`0f99a51`, `package.json` `1.5.0`) | Last verified HEAD: `b616d23` (G03)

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
| G12 | PASS | `public/app/recipes/mount.js` + `src/domain/recipes/routes.mjs` wired member contributions (`#/recipes/contribute`) & coordinator review queue (`#/coordinator/recipes/review`), Edge 375×812 end-to-end member submit → coordinator approve → cookbook publish (7→8 recipes, 0 overflow, 0 errors, screenshot). Photo upload deferred to G13. | Execute G13. |

## Owner decisions (only explicit changes to defaults)
- None yet.

## Active blocker / resume point
- Stopped at Gate G03 per contract. Container build validation deferred to G23 (Docker/WSL2 unavailable locally). `origin/feature/recipe-catalogue` (`3ae4548`) still holds the unmerged 5-file `1.6.0` bump while `origin/main` (`0f99a51`) remains `1.5.0`.
