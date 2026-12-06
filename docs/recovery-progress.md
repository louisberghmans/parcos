# ParcOS recovery progress
Branch: `fix/g01-server-version` (worktree `C:\Users\Louis\Documents\ParcOS-recovery`) | Baseline: `origin/main` (`0f99a51`, `package.json` `1.5.0`) | Last verified HEAD: `b616d23` (G03)

| Gate | Status | Evidence / files / test | Next action |
| --- | --- | --- | --- |
| G01 | PASS | `server.mjs`, `public/app.js`, `tests/system-info.test.mjs`, Edge 1440×900 FR/NL/EN. | Complete. |
| G02 | PASS | `Dockerfile`, `.github/workflows/release.yml`, `server.mjs`, `public/app.js`, `README.md`, `tests/system-info.test.mjs` (2/2 pass), Edge 1440×900 fixture build check. Container build deferred to G23. | Complete. |
| G03 | PASS | `public/app.js`, `public/styles.css` (direct topbar `#admin-entry` for admin only; 5 grouped views: System, Members/access, Configuration with park/areas + public site + branding, Data/backup, Diagnostics; coordinator keeps member invites/areas without admin panels; Profile remains personal), `tests/system-info.test.mjs` (2/2 pass), Edge 1440×900 3-role journey (admin/coordinator/member) across FR/NL/EN, 0 errors, no overflow. | Execute G04 on explicit owner instruction. |

## Owner decisions (only explicit changes to defaults)
- None yet.

## Active blocker / resume point
- Stopped at Gate G03 per contract. Container build validation deferred to G23 (Docker/WSL2 unavailable locally). `origin/feature/recipe-catalogue` (`3ae4548`) still holds the unmerged 5-file `1.6.0` bump while `origin/main` (`0f99a51`) remains `1.5.0`.
