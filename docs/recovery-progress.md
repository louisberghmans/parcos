# ParcOS recovery progress
Branch: `fix/g01-server-version` (worktree `C:\Users\Louis\Documents\ParcOS-recovery`) | Baseline: `origin/main` (`0f99a51`, `package.json` `1.5.0`) | Last verified HEAD: `838f80e` (G02)

| Gate | Status | Evidence / files / test | Next action |
| --- | --- | --- | --- |
| G01 | PASS | `server.mjs` (`GET /api/admin/system-info`, generic `/health` preserved), `public/app.js` (`renderSystemInfoPanel` in `renderManagement()`), `tests/system-info.test.mjs`, Edge 1440×900 FR/NL/EN. | Complete. |
| G02 | PASS | `Dockerfile` & `.github/workflows/release.yml` (`PARCOS_COMMIT`, `PARCOS_BUILD_TIME` ARGs/ENVs/OCI labels), `server.mjs` (provenance, `schemaVersion`, `uptimeSeconds`, `index.html` `parcos-build` meta, `sw.js` build-coordinated `CACHE`), `public/app.js` (backend/frontend build, stale-client detection, FR/NL/EN), `README.md` (pinned Compose image docs), `tests/system-info.test.mjs` (2/2 pass), Edge 1440×900 fixture build check (`1.5.0+a1b2c3d4e5f6`, `v8`, synced, 0 errors). Container build validation deferred to G23 (WSL2 disabled locally). | Execute G03 on explicit owner instruction. |

## Owner decisions (only explicit changes to defaults)
- None yet.

## Active blocker / resume point
- Stopped at Gate G02 per contract. Container image build validation deferred to G23 (Docker/WSL2 unavailable on local Windows host). `origin/feature/recipe-catalogue` (`3ae4548`) still holds the unmerged 5-file `1.6.0` bump while `origin/main` (`0f99a51`) remains `1.5.0`.
