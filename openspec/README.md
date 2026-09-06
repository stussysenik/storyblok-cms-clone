# OpenSpec — Visual Editing CMS

Specifications and proposals for our essentialist, visual-first CMS.

## Read This First
1. [`AGENTS.md`](./AGENTS.md) — how OpenSpec works in this project
2. Proposals below (read in order — each builds on the prior)

## Proposals

| # | Proposal | Covers | Status |
|---|----------|--------|--------|
| 01 | [Core System](./proposals/01-cms-visual-editing-system.md) | Architecture, 5 primitives, bridge, schema engine, server, phased delivery | DRAFT |
| 02 | [DevX & Tooling](./proposals/02-developer-experience-and-tooling.md) | CLI, init, codegen, config, local dev, mental model | DRAFT |
| 03 | [Content Modeling](./proposals/03-content-modeling-complete.md) | 18 field types, references, i18n, conditional fields, blockText | DRAFT |
| 04 | [Media & Assets](./proposals/04-media-and-asset-pipeline.md) | Upload, storage adapters, sharp transforms, focal point, responsive | DRAFT |
| 05 | [Block Composition](./proposals/05-block-composition-and-page-building.md) | Blocks, visual reordering, nesting, reusable blocks, templates | DRAFT |
| 06 | [Publishing Workflow](./proposals/06-publishing-workflow-and-versions.md) | Draft/publish lifecycle, versions, scheduling, rollback, preview tokens | DRAFT |
| 07 | [Query API](./proposals/07-query-api-and-fetching.md) | REST query params, filtering, projection, expansion, hooks, client SDK | DRAFT |
| 08 | [Wire Protocol](./proposals/08-visual-editing-wire-protocol.md) | postMessage spec, optimistic updates, undo/redo, overlays, WebSocket | DRAFT |
| 09 | [Auth & Access](./proposals/09-auth-access-and-preview.md) | Dev/token/user auth, roles, field-level ACL, preview links | DRAFT |
| 10 | [Extensibility](./proposals/10-extensibility.md) | Custom fields, validation, lifecycle hooks, editor components, routes | DRAFT |

## The 3 Primitives (mental model)
1. **Schema** — describes content shape. Code-first, generates types + validation + editor.
2. **API** — serves content. Draft/published lifecycle. REST + WebSocket.
3. **Bridge** — connects editor to live page. Vanilla TS, DOM annotation, postMessage sync.

Everything else is composition.

## Principles
- Schema is code. Editing is in context. The frontend is yours.
- Vanilla TS core → works with any framework.
- DevX-first: one command to start, types flow end-to-end, zero-config bridge.
- Minimalist essentialism: small core, clean extension seams.
