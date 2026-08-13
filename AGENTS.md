# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.

**Package manager is `bun`.** Add deps with `bun install`; CI runs `bun install --frozen-lockfile`, so `bun.lock` must be committed. Pin every `@payloadcms/*` to Payload's exact version — a caret range silently drifts a plugin off the core.

## Landmines — known, non-negotiable

Each of these cost a day or more to find on a previous build. They are not preferences.

- **Never enable `cacheComponents` in `next.config.ts`.** Next 16's Cache Components renders modals through React `<Activity>`, which breaks Payload admin's portal-based upload/relationship drawers — "Choose from existing" opens, then fails to mount **silently** (no console error, the server action returns 200). Keeping the DB out of `next build` is the job of `await connection()` in every server data path, NOT of this flag.
- **`serverURL: ""` in `payload.config.ts`.** A non-empty `serverURL` is auto-pushed into `csrf`, and admin login then bounces behind a reverse proxy. The tell when you get it wrong: Bearer auth works, cookie auth fails.
- **The public origin is `SERVER_URL`, read at request time** via `siteUrl()` in `@/lib/site`, behind `await connection()`. Never `NEXT_PUBLIC_*` — that is inlined during `next build`, pinning one image to one domain and forcing a rebuild to change it.
- **Next does not deep-merge metadata — it replaces whole objects.** A page exporting only `title`/`description` inherits the layout's entire `openGraph` (wrong og:url and share card); a page exporting a *partial* `openGraph` silently drops og:image. Always go through `pageMetadata()` in `@/lib/metadata`.
- **`svh`/`dvh`, never `100vh`** for full-height mobile layouts.
- **iOS safe-area cannot be tested in the Simulator** — it reports `env(safe-area-inset-*) = 0` in every state. If a bug needs real hardware, say so and stop; do not iterate blind.
- **Thai text breaks Latin-tuned layout.** Upper vowels and tone marks get clipped by tight `line-height` and by GSAP SplitText, and non-ASCII slugs need explicit route handling. Put real Thai copy in fixtures from day 1 — not lorem ipsum, not English placeholders.
- **GSAP's ticker pauses in a backgrounded tab**, so a full-screen preloader curtain never lifts and every automated screenshot comes back blank. Drop the curtain before probing, and hit-test rather than trusting `event.target` — stretched `<a class="absolute inset-0">` overlays mean an image is rarely the topmost element at its own centre.

## Build order — do not reorder

Cost concentrates in things learned late. This order front-loads them.

1. **Content truth.** Collect the real content before designing any schema. Schema designed from imagined content churns; schema designed from a real corpus does not. The import script written here stays the seed pipeline forever.
2. **Design tokens.** Fill in `design/DESIGN-SYSTEM.md` and land the `@theme` tokens *before the first component*. Get numbers from the designer, not "look at the Figma". Nothing gets built until a heading size has a name.
3. **Walking skeleton, deployed.** One page, one collection, on a real box via `deploy/`. Deploying early forces the proxy, runtime-URL and secret decisions before app code depends on a wrong answer.
4. **Primitives** (already in `src/components/` — extend, don't replace), each with a story.
5. **Schema + migration baseline.** Let `push` churn the local DB while the shape settles; cut the first migration only when it is stable.
6. **Pages, one at a time, each verified in a browser before the next** — including its 404/error state and its metadata. Those are part of the page, not a cleanup phase.

## Reuse first, then write

The #1 failure mode is recreating UI that already exists. Before any UI work, in order:

1. `ls src/components` and `ls src/components/<feature>/` for the area you're touching.
2. Read the nearest existing page under `src/app/(frontend)/` — copy its composition pattern.
3. `rg ComponentName` to confirm props before reusing.

If you catch yourself writing `<button>` with an arrow span, an `<input className="border…">`, or a chip `<span>` — stop, the primitive exists.

### Component layout

- `src/components/*.tsx` — shared primitives, each with a `.stories.tsx` sibling:
  - **Button** — every CTA/link. Has `variant` (`external` | `internal` | `primary`), `size`, `arrow` (`right|left|up|down|diagonal`), `showArrow`.
  - **Input / Textarea / Select / Dropdown / DropdownField** — forms. Use over raw elements.
  - **Tag** — chips/filter pills. Optional `href` makes it a link.
  - **Appear** — reveal-on-scroll wrapper.
  - **TextReveal** — GSAP SplitText text reveal. Wrap pure text only — it rewrites the DOM and breaks interactive children.
  - **ScrollElement** — anchor target for in-page nav.
  - **CookieBanner** — GDPR/PDPA banner.
  - Also: Breadcrumb, CoverMedia, HoverUnderline, PageTitle, TextLink.
- `src/components/icons/` — `Arrow{Right,Left,Up,Down,Diagonal}`, `Caret`, `CarouselNav`. Never inline SVG arrows.
- `src/components/admin/` — Payload admin scaffolding (CMS Manual view + nav link).
- `src/components/providers/` — `LenisProvider` (smooth scroll).

Adding a component: feature-scoped → `src/components/<feature>/`. Reusable primitive → `src/components/` root + a `.stories.tsx`.

### House rules

- **Named exports** (`export function X`) for components — default exports only for Next.js pages/layouts and Storybook stories.
- **Server components by default.** Add `"use client"` only for state, effects, or browser APIs. Pages under `src/app/(frontend)/` are async server components that call `getPayload({ config })` directly.
- **`cn()` from `@/lib/cn`** for any conditional className — never template-string concat or ternary-inline.
- **`@/` alias** for all internal imports.
- **No Tailwind magic numbers** (`text-[0.9375rem]`, `leading-[1.48]`). Use scale utilities or `@theme` tokens in `src/app/(frontend)/globals.css` — and add the token to `design/DESIGN-SYSTEM.md` when you add it. A "just this one arbitrary value" is how a type system dies.
- **Motion** through `@/lib/motion` (`MOTION`, `SEQUENCE_STEP`), never a hand-rolled duration in a component. Tune the whole site's feel from one file.
- **Ordering**: collections ordered by hand use Payload's native `orderable: true` (drag-and-drop, fractional `_order`); sort those queries by `'_order'`. Never add a `displayOrder` number field.
- **`dayjs`** from `@/lib/dayjs` (preconfigured). **Types** from `@/payload-types`. **Site identity + origin** from `@/lib/site`.

### Figma → code workflow

Figma is the design source of truth. Translate, don't invent.

1. `get_design_context` (or `get_screenshot` + `get_variable_defs`) for the frame you're implementing.
2. Map each Figma component to an existing primitive in `src/components/`:
   - Figma "Button/Primary" → `<Button variant="primary" />`
   - Figma "Tag" → `<Tag>` (add `href` to make it a link)
   - Figma "Input" → `<Input>` / `<Textarea>` / `<Select>`
3. Gap? Decide: extend an existing primitive (props/`className`), or create new in `src/components/<feature>/`.
4. Use Figma variables only through `@theme` tokens in `globals.css` — never hardcode hex/px/font names.
5. Before a full page/screen: prefer `/figma-generate-design` to discover components and assemble incrementally.

**Tokens sync**: source of truth is Figma variables (color, spacing, type). Run the `/sync-figma-tokens` skill — `scripts/sync-figma-tokens.ts` is still a stub, so the skill's manual fallback is the real path. Record every reconciled value in `design/DESIGN-SYSTEM.md`, including the near-duplicates you collapsed, so the next person doesn't "fix" them back.

## Database & schema changes (Postgres + Payload)

Full decision tables, per-case recipes and the prod-rehearsal script: **`docs/migrations-playbook.md`**. Local dev uses Drizzle `push`; treat the local DB as a sandbox. The non-negotiables:

- **Editing a Payload config is a schema change.** Run `npm run payload -- generate:types` and re-typecheck, or `@/payload-types` is stale.
- **Never run `migrate` against the dev DB** — push and migrations don't mix on the same local DB.
- **A migration is a ship checkpoint, not a per-save step.** Let `push` churn while iterating; run `migrate:create` once, when the feature is about to merge.
- **The migration ships in the same PR as the schema change.** Before opening it: if `git diff --name-only main -- src/collections src/globals src/blocks` lists anything, the branch must also add a `src/migrations/` file.
- **A committed/deployed migration is immutable** — never edit one, add a new one. Deleting and regenerating the baseline is legal only for migrations that have never shipped.
- **You never hold prod credentials.** Any `DATABASE_URI` on a dev machine is local; prod migrations run only at container boot via `prodMigrations`. Every script under `scripts/` that calls `getPayload` calls `assertLocalDb()` first — keep it, never set `ALLOW_REMOTE_DB`.
- **`migrate:create` does not preserve data on a destructive change** — it emits DROP/CREATE only. Hand-edit to backfill (create new → copy → drop old, inside the one transaction Payload wraps each migration in; pass `req` to every `payload.update`). Note that updating a doc re-validates the **whole** doc, so a `filterOptions` rule on an unrelated field can throw mid-migration.
- **`npm run build` blocks an unacknowledged destructive migration** (`check:migrations`). Add `// reviewed-destructive: <why>` only once the data is genuinely handled — never to silence the gate.

## Release & deploy

`deploy/README.md` is the authority. Branching: `develop` → `uat` (push = auto-deploy to the UAT box) → `main`; production ships by pushing a `prd-X.Y.Z` branch. CI builds to GHCR; the VPS runs Docker Compose + Caddy and applies `prodMigrations` at boot; `ops` on the box does backup / redeploy / rollback.

- `SITE_DOMAIN` in the box's `.env` is the single source of truth — it drives Caddy's cert and `SERVER_URL`, so sitemap/robots/canonical follow it. The image itself is domain-agnostic; changing domain is an env change, not a rebuild.
- Take a pre-deploy snapshot before every production release, and rehearse `ops rollback` before you need it.
- A DB restore without the matching media tar gives you broken images — restore both.

## Verify before you say it works

- Typecheck is not verification. `npm run typecheck`, then run it and look at it — mobile and desktop, with Thai copy.
- New primitive → add a `.stories.tsx`; guardrail logic in `scripts/` → add a test under `scripts/__tests__/`. `npm run test` (unit) and `npm run test:storybook` must stay green.
- If the environment can't reproduce the bug, **say so and stop**. Don't ship three speculative fixes and a revert.
- Report honestly: if a step was skipped or a test failed, say which.

## Definition of done

1. Runs in the real app, checked in a browser, mobile + desktop, with Thai copy.
2. Its own metadata via `pageMetadata()`, and its 404/error state exists.
3. Schema touched → types regenerated, migration in the same PR.
4. Client-visible CMS change → `docs/cms-manual/` updated **and** `src/lib/manual.ts` (titles/groups/order live in code, separate from the markdown, and desync silently) — then open `/admin/manual` and look at it.
5. Nothing left silently non-functional. A form that validates and shows "Thank you" but sends nothing is **not done** — wire the destination or don't ship the form.

## Code shape

Short, direct, production-grade. The goal is code a teammate can read once and understand.

- Three similar lines beat a premature abstraction. Don't extract until there are three real uses.
- No defensive code for states that can't happen; validate only at boundaries (page params, server actions, external APIs).
- No dead options, "future-proof" props, fallback branches for missing data the schema guarantees.
- Early returns over nested `if`/ternary. Flat over clever.
- Names carry the WHAT — no comments unless the WHY is non-obvious (a constraint, a workaround). Don't reference the task or PR.
- Don't wrap a primitive in a near-identical wrapper — extend via props/`className` instead.

---

**Keep this file under ~150 lines.** When a section outgrows a screen it moves to `docs/<topic>.md` and leaves three lines plus a link. A long AGENTS.md gets skimmed, and a skimmed rule is an unenforced rule. When a new landmine costs someone a day, it goes in §Landmines the same day — that is the only reason this file is worth anything.
