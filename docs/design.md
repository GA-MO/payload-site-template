# Design

What this product is, who it is for, and how it runs. Payload holds both the data and the site, so this one doc covers both. Replace every _italic hint_ with the project's own content.

Not here: stack and setup ([README](../README.md)), house rules ([AGENTS.md](../AGENTS.md)), the editor manual ([docs/cms-manual](./cms-manual/README.md)).

Update this doc in the same commit as any change to a flow, an entity, or a boundary.

## 1. Overview

_One paragraph: what the site is, for whom, and the problem it solves._

### Goals

_Three to five outcomes the site must deliver, each one checkable._

### Non-goals

_What this project deliberately does not do, so nobody builds it by accident._

## 2. Users & Success

_Each kind of user (site visitor, CMS editor, admin), what they come to do, and the measurable sign that it works for them._

## 3. Architecture

_Only what differs from the template's base in [src/payload.config.ts](../src/payload.config.ts) and the [README stack](../README.md#stack): new services, integrations, caching, hosting. Put the why of each pick in an ADR under `docs/decisions/` and link it here._

## 4. Data Model

_A mermaid ER diagram of the collections and globals, plus one line on what each key entity means in the business. The schema itself lives in [src/collections](../src/collections/) and [src/blocks](../src/blocks/); don't copy fields here._

## 5. API Contract

_Payload generates REST (`/api/<collection-slug>`) and GraphQL (`/api/graphql`) from the collections, so there is no separate spec to write. List only custom endpoints, hooks with side effects, and anything an outside system calls._

## 6. Key Flows

_The few journeys that matter, as numbered steps: a visitor's main path through the site, and an editor publishing content through `/admin`._

## 7. Security & Permissions

_Who can read, create, update, and delete each collection: anonymous visitors, each CMS editor role (for example editor and admin) as access rules on [src/collections/Users.ts](../src/collections/Users.ts), and any API keys. Note what is public on the site and what is draft-only._

## 8. Operations

_Where it is deployed and how ([Dockerfile](../Dockerfile)), the env vars it needs ([.env.example](../.env.example)), how migrations in [src/migrations](../src/migrations/) ship (rules in [AGENTS.md](../AGENTS.md#database--schema-changes-postgres--payload)), where logs and errors go, and what to do when the site is down._

## 9. Risks & Open Questions

_Known risks with their mitigation, and decisions still open, each with an owner._
