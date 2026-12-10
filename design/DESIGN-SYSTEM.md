# Design System — <project>

**Fill this in before building a single component.** Every value here becomes an
`@theme` token in `src/app/(frontend)/globals.css`; nothing in the codebase may use
an arbitrary Tailwind value (`text-[0.9375rem]`, `leading-[1.48]`) that isn't
represented here first.

Why it comes first: chasing spacing and type sizes after the fact is the single
biggest source of churn in a build — the same component gets nudged five or six
times because no one wrote the number down.

This file is **tracked in git**. The raw Figma cache under `design/figma/` is not
(it is large and regenerable) — keep the document and the cache separate so the
document survives.

---

## Foundation — fluid scaling

How sizes interpolate between the smallest and largest viewport (e.g. `clamp()`
between a mobile and a desktop bound, or a fixed set of breakpoint steps). State
the rule once here; every token below follows it.

- Min viewport:
- Max viewport:
- Rule:

## Colors (`@theme` → `bg-*`, `text-*`, `border-*`)

| Token | Value | Used for |
| ----- | ----- | -------- |
|       |       |          |

## Typography

| Token | Size / line-height / weight | Used for |
| ----- | --------------------------- | -------- |
|       |                             |          |

**Thai text:** every size that can carry Thai copy needs headroom for upper vowels
and tone marks — a Latin-tuned `line-height` clips them. Check ก่/ก้/กื at every
heading size before signing off on the scale.

## Spacing & layout

| Token | Value | Used for |
| ----- | ----- | -------- |
|       |       |          |

## Radius

| Token | Value | Used for |
| ----- | ----- | -------- |
|       |       |          |

## Motion

Durations and easings live in `src/lib/motion.ts`, not in components. Record the
intent here (what "fast" and "slow" mean for this brand) and the file implements it.

## Designer inconsistencies reconciled

The designer's file will contain values that are almost-but-not-quite equal
(15px vs 16px, two nearly identical greys). List each one and the single value the
code uses, so the next person doesn't "fix" it back.

| In the design | In code | Why |
| ------------- | ------- | --- |
|               |         |     |

## Components

Which design-system component maps to which primitive in `src/components/`. Any
row without a primitive is a component that still has to be built — and any UI not
on this list should be questioned before it is written.

| Design name | Code | Notes |
| ----------- | ---- | ----- |
|             |      |       |
