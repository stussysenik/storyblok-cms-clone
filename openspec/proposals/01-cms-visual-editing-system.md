# Proposal: Visual Editing CMS — Core System

## Status
DRAFT

## Context
Content teams (developers + designers) need to edit content **in context** — on the actual rendered page, not in an abstract form. Existing CMS products (Storyblok, Sanity, Payload, Strapi) each solve part of this but couple you to their infra, pricing, schema format, or framework. We build our own because we own the primitives: schema is data, editing is DOM annotation + messaging, the frontend is always yours.

This proposal defines the **minimalist essentialist** CMS that captures the best visual-editing features of the competitive landscape while remaining framework-agnostic, developer-first, and content-focused.

## Goal
A CMS where:
1. **Schema is code** — typed, versioned, owned by the team. No GUI schema builders.
2. **Editing is in-context** — click any element on the live page, edit it there.
3. **Framework-agnostic** — works with React, Vue, Svelte, Astro, Lit, server-rendered HTML. If it produces a DOM, it works.
4. **DevX-first** — TypeScript end-to-end, one helper to annotate, instant local dev, zero-config where possible.
5. **Content-focused** — pages, blocks, media, localization. No app-framework ambitions.

## Non-Goals
- **No GUI schema builder** — schemas are code-first (defineSchema). Visual schema editors are a different product.
- **No hosted SaaS** — this is self-hosted infra. Managed hosting is a future concern.
- **No WYSIWYG rich-text engine at v1** — we use structured blocks (Portable-Text-style), not a free canvas. Rich text is a block type, not the model.
- **No real-time collaboration at v1** — single-editor-per-document is fine initially. Presence/cursors come later.
- **No migration tooling from other CMSs at v1** — greenfield-first.

## Technical Approach

### Architecture Overview

```
┌─────────────────────────────────────────────────────────────┐
│  USER'S APPLICATION (any framework)                          │
│                                                              │
│  ┌──────────────────────────────────────────────────────┐   │
│  │  Rendered DOM                                         │   │
│  │  <h1 data-cms-field="page_abc.title">Hello</h1>      │   │
│  │  <img data-cms-field="page_abc.hero" src="...">      │   │
│  └──────────────────────────────────────────────────────┘   │
│         ▲                        │                           │
│         │  postMessage           │  fetch / PATCH            │
│         ▼                        ▼                           │
│  ┌───────────────┐       ┌───────────────┐                  │
│  │  @cms/bridge   │       │  @cms/react   │  (thin adapter)  │
│  │  (vanilla TS)  │       │  (or vue/svelte)                │
│  │  DOM overlay   │       └───────────────┘                  │
│  │  field sync    │                                          │
│  └───────────────┘                                          │
└─────────────────────────────────────────────────────────────┘
          │                    │
          │ postMessage        │ HTTP + WebSocket
          ▼                    ▼
┌─────────────────────────────────────────────────────────────┐
│  CMS SERVER                                                  │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐       │
│  │  Schema      │  │  Content API │  │  Editor UI   │       │
│  │  Engine      │  │  REST+WS     │  │  (iframe)    │       │
│  └──────────────┘  └──────────────┘  └──────────────┘       │
│                                                              │
│  ┌──────────────────────────────────────────────────┐       │
│  │  Storage: Postgres (or SQLite for local dev)      │       │
│  └──────────────────────────────────────────────────┘       │
└─────────────────────────────────────────────────────────────┘
```

### The 5 Primitives

#### 1. Schema Engine (`@cms/schema`)
Content models defined as typed, serializable objects. Single source of truth for both API validation and editor UI generation.

```ts
import { defineSchema, defineCollection, defineField, blocks } from '@cms/schema'

const schema = defineSchema({
  collections: {
    pages: defineCollection({
      fields: {
        title: defineField.string({ required: true }),
        slug: defineField.slug({ from: 'title' }),
        hero: defineField.image({ crops: [{ name: 'og', ratio: '16:9' }] }),
        blocks: defineField.array({
          of: blocks.union([
            blocks.define('hero', {
              headline: defineField.string(),
              background: defineField.image(),
            }),
            blocks.define('gallery', {
              images: defineField.array({ of: defineField.image() }),
            }),
            blocks.define('text', {
              body: defineField.blockText(),  // structured, not HTML
            }),
          ]),
        }),
      },
    }),
    posts: defineCollection({ /* ... */ }),
  },
})
```

**Key decisions:**
- Schemas are **plain objects** — serializable to JSON, diffable, storable in DB
- Field types carry their own validation + editor widget metadata
- Block unions are typed — the editor knows which fields each variant has

#### 2. Content API (`@cms/server`)
REST + WebSocket server. Draft/published lifecycle. Serves any client.

```
GET    /api/content/:collection/:id           → document (published)
GET    /api/content/:collection/:id?draft=true → document (draft)
PATCH  /api/content/:collection/:id           → update fields (partial)
POST   /api/content/:collection               → create document
DELETE /api/content/:collection/:id           → remove document
GET    /api/content/:collection               → list documents (paginated, filterable)
WS    /api/live                                → real-time draft updates
```

**Key decisions:**
- Partial updates (PATCH with `{ "title": "New" }`) — field-level granularity
- Drafts are first-class: every document has `published` + `draft` state
- WebSocket for live sync between editor ↔ bridge (not polling)

#### 3. The Bridge (`@cms/bridge`) — The Crown Jewel
Vanilla TypeScript. A `<script>` tag (or import) that any frontend drops in. This is what makes visual editing work.

```ts
import { createBridge } from '@cms/bridge'

const bridge = createBridge({
  apiUrl: 'http://localhost:3001',
  onUpdate: (doc) => {
    // Re-render your app with updated document data
    // Your framework's reactivity handles the rest
  },
})

// That's it. The bridge handles:
// 1. Scanning DOM for data-cms-field attributes
// 2. Rendering hover outlines on editable elements
// 3. Opening field editor on click
// 4. Syncing changes via postMessage with the editor iframe
```

**Bridge runtime behavior:**
1. **Scan** — walks DOM for `[data-cms-field]` attributes
2. **Annotate** — on hover, draws outline + field name tooltip
3. **Edit** — on click, sends `{ docId, fieldPath }` to editor via `postMessage`
4. **Sync** — editor patches content via API → WebSocket → bridge → `onUpdate` callback → your app re-renders
5. **Optimistic** — bridge applies the change locally before API confirms (rollback on error)

**Why vanilla TS:** The bridge operates on the DOM, not component trees. Frameworks are rendering details. This is the Storyblok/Sanity insight — they work everywhere because they target the platform.

#### 4. Framework Adapters (thin)
Each adapter is ~20 LOC wrapping the bridge for ergonomic use in a specific framework.

```tsx
// @cms/react
import { field } from '@cms/react'

function Page({ doc }) {
  return (
    <h1 {...field(doc, 'title')}>Hello World</h1>
    // Renders: <h1 data-cms-doc="page_abc" data-cms-field="title">Hello World</h1>
  )
}
```

```svelte
<!-- @cms/svelte -->
<script>
  import { field } from '@cms/svelte'
</script>

<h1 {...field(doc, 'title')}>Hello World</h1>
```

The adapter only generates `data-*` attributes. The bridge does everything else.

#### 5. Editor UI
The editing interface — forms, media picker, block editor. Rendered in an iframe that communicates with the page via `postMessage`.

**Editor panels:**
- **Field inspector** — form for the currently-selected field, generated from schema
- **Document tree** — outline of the page's block structure, reorderable
- **Media library** — upload, crop, transform images
- **Publish controls** — save draft, publish, schedule, rollback

## API Surface

### Schema Package (`@cms/schema`)
```ts
defineSchema(config: SchemaConfig) → Schema
defineCollection(config: CollectionConfig) → Collection
defineField.string(config?) → Field<StringField>
defineField.number(config?) → Field<NumberField>
defineField.boolean(config?) → Field<BooleanField>
defineField.image(config?) → Field<ImageField>
defineField.slug(config?) → Field<SlugField>
defineField.array(config) → Field<ArrayField>
defineField.blockText(config?) → Field<BlockTextField>
defineField.reference(config) → Field<ReferenceField>
blocks.union(variants) → BlockUnion
blocks.define(name, fields) → BlockType
```

### Bridge Package (`@cms/bridge`)
```ts
createBridge(config: {
  apiUrl: string
  onUpdate: (doc: Document) => void
  onSelect?: (selection: FieldSelection | null) => void
  enabled?: boolean  // toggle editing on/off
}) → BridgeInstance

interface BridgeInstance {
  destroy(): void
  refresh(): void        // re-scan DOM after client-side navigation
  setDocument(doc: void) // hot-swap document
  enable(): void
  disable(): void
}

interface FieldSelection {
  docId: string
  fieldPath: string
  fieldType: string
  value: unknown
}
```

### React Adapter (`@cms/react`)
```ts
field(doc: Document, path: string) → { 'data-cms-doc': string, 'data-cms-field': string }
useBridge(config: BridgeConfig) → BridgeInstance  // convenience hook
```

### Server Package (`@cms/server`)
```ts
createServer(config: {
  schema: Schema
  database: DatabaseConfig
  storage: StorageConfig  // for media
  auth?: AuthConfig
}) → ServerInstance

// ServerInstance has .listen(port), .close()
// Exposes the REST + WS API defined above
```

## Acceptance Criteria
- [ ] Schema defined in TS generates correct validation + editor form
- [ ] `createBridge()` scans DOM, renders hover outlines, enables click-to-edit
- [ ] Clicking an element opens the editor panel with the correct field
- [ ] Editing a field updates the DOM optimistically, then persists via API
- [ ] React adapter (`field()`) produces correct `data-*` attributes
- [ ] Svelte adapter produces correct `data-*` attributes
- [ ] Draft/published lifecycle works: edit draft → preview → publish
- [ ] Works with server-rendered HTML (no JS framework on the page)
- [ ] Bridge survives client-side navigation (refresh() re-scans)
- [ ] Media upload → stored → URL in document → rendered in page
- [ ] Local dev: SQLite + zero-config setup (`npx @cms/dev`)

## Decision Log

| Decision | Rationale | Status |
|----------|-----------|--------|
| Vanilla TS bridge, not framework-coupled | Works with any frontend; the Storyblok/Sanity proof | APPROVED |
| Schema as code, no GUI builder | DevX-first; GUI builders are a different product | APPROVED |
| `data-*` attribute annotation | Platform-native, framework-agnostic, inspectable | APPROVED |
| `postMessage` for editor↔page sync | Decoupled, cross-origin-safe, proven pattern | APPROVED |
| WebSocket for draft sync (not polling) | Real-time, efficient, standard | APPROVED |
| Structured blocks, not free rich-text | Predictable data, editable in context, portable | APPROVED |
| SQLite default, Postgres for prod | Zero-config dev, production-grade when needed | APPROVED |
| Partial PATCH updates | Field-level granularity, minimal payload | APPROVED |
| Optimistic bridge updates | Feels instant, rollback on error | APPROVED |

## Open Questions
- **Auth model at v1** — single shared token? Full user accounts? (leaning: single dev token for local, pluggable auth for prod)
- **Media storage** — local filesystem at v1, S3-compatible later?
- **Schema migrations** — how do schemas evolve across versions? (leaning: versioned schema + codegen, not runtime migration)
- **Monorepo structure** — single repo with packages, or independent repos? (leaning: pnpm monorepo)

---

## Phased Delivery

### Phase 1 — Foundation (this proposal, first implementation target)
- Schema engine (defineSchema, field types, validation)
- Server with REST API + SQLite storage
- Draft/published lifecycle
- Media upload (local storage)

### Phase 2 — Visual Editing
- Bridge (vanilla TS): DOM scan, overlay, click-to-edit, postMessage sync
- Editor UI: field inspector, generated from schema
- React + Svelte adapters
- Optimistic updates + WebSocket sync

### Phase 3 — Page Building
- Block-based page composition
- Drag-to-reorder blocks (in-context)
- Document tree panel
- Nested blocks

### Phase 4 — Collaboration & Polish
- Real-time presence
- Shareable draft links
- Preview deployments
- Postgres production path
- Schema migration tooling
