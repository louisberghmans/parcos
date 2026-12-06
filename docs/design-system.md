# ParcOS Design System

Concise shared rules for all ParcOS workspaces and modules (`public/styles.css` is the single token source).

## 1. Palette & surfaces
- Preserve the warm garden identity: `--forest-950` (`#102d25`), `--forest-900` (`#173f32`), `--forest-700` (`#2c6751`), `--forest-100` (`#dce9e2`), `--cream` (`#f4f1e8`) page ground, `--paper` (`#fffdf7`) card surface, `--ink` (`#1b2924`) body ink, `--muted` (`#5b6560`), `--line` (`#deddd4`).
- Semantic status pairs (`--status-ok-*`, `--status-warn-*`, `--status-danger-*`, `--status-info-*`) must always accompany an explicit text label or icon — never communicate status by color alone.

## 2. Typography
- `--font-serif` (`Georgia, serif`) is reserved for editorial page titles and major section headings (`h1`, `h2` on Community, Cookbook, and brand mark).
- `--font-sans` (`Inter, system-ui, sans-serif`) is used for body copy, navigation, forms, badges, tables, and operational Coordinator/Administration views.

## 3. Layout & density
- Outer shell spans up to `--shell-max` (`1280px`) on desktop so operational screens (`.agriculture-page`, `.garden-page`, `.operational-page`) use full available width.
- Reading-oriented pages (feed, cookbook detail, agenda, profile, administration) center within `--reading-max` (`860px`) to keep line lengths comfortable.
- Spacing uses `--space-1` (`4px`) through `--space-6` (`32px`); radii use `--radius-sm` (`10px`), `--radius-md` (`14px`), `--radius` (`19px`), and `--radius-pill` (`999px`).

## 4. Shared primitives & accessibility
- Reuse `.ui-page-head`, `.ui-card` / `.panel`, `.ui-badge` (`.ok`/`.warn`/`.danger`/`.info`), `.button` (`.primary`/`.secondary`/`.ghost`), `.filter-row`, `.form-error`, `.empty-state`.
- Interactive targets (buttons, pills, topbar actions, checkboxes, inputs) maintain at least `--touch-min` (`44px`) height for outdoor one-handed phone use.
- Keyboard focus uses `:focus-visible` with `--focus-ring` (`3px solid rgba(44, 103, 81, .45)`); respect `prefers-reduced-motion: reduce`.
- Icons use inline stroke-based SVG (`.icon`, `18×18`, `stroke-width: 1.9`, `aria-hidden="true"`) with no external icon font or CDN dependency.
- Every view must render explicit loading, empty, error, and denied states in FR, Belgian NL, and EN.
