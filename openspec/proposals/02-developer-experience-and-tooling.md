# Proposal: Developer Experience & Tooling

## Status
DRAFT

## Context
A CMS is only as good as its integration story. The competitive landscape shows that developer experience is the #1 adoption driver: Storyblok wins on "drop a script tag and it works," Sanity wins on "define your schema in code and customize everything," Payload wins on "it's just a Node server I control." This proposal defines the DevX layer that makes our CMS the fastest to set up, the most pleasant to develop with, and the easiest to reason about.

## Goal
A developer experience where:
1. **`npx @cms/init`** — one command scaffolds a working CMS + example frontend
2. **Instant local dev** — SQLite, no external services, hot reload on schema changes
3. **TypeScript end-to-end** — schema types flow into the frontend; editing a field is type-checked
4. **Zero-config bridge** — import, call `createBridge()`, visual editing works
5. **Clear mental model** — a new developer understands the full system in <5 minutes

## Non-Goals
- **No GUI schema builder** — schemas are code. Always.
- **No hosted dashboard at v1** — self-hosted only; CLI + local UI
- **No visual page builder for content editors at v1** — developers compose blocks in code; editors edit block *content* in context (Phase 3 adds visual block composition)
- **No plugin ecosystem at v1** — core is small and complete; extensibility comes after the core is right

## Technical Approach

### 1. CLI (`@cms/cli`)
The entry point for all developer interaction.

```bash
# Scaffold a new CMS project
npx @cms/init my-cms
# Creates:
#   my-cms/
#   ├── cms.config.ts      # schema + server config
#   ├── schema/            # content models
#   │   ├── pages.ts
#   │   └── posts.ts
#   ├── storage/           # local media (gitignored)
#   └── package.json       # @cms/server, @cms/bridge

# Start local dev server
npx @cms dev
# → starts API on :3001
# → watches schema/, hot-reloads on change
# → serves editor UI at /editor
# → prints preview URL

# Generate types from schema
npx @cms codegen
# → outputs schema/types.ts (typed Document types for frontend)

# Validate schema (CI)
npx @cms validate
# → exit 0 if schema is valid, exit 1 with errors

# Seed content
npx @cms seed ./seed.ts
# → runs a script that creates documents via API
```

### 2. Configuration (`cms.config.ts`)
Single config file ties schema + server together.

```ts
// cms.config.ts
import { defineConfig } from '@cms/schema'
import { pages } from './schema/pages'
import { posts } from './schema/posts'

export default defineConfig({
  collections: { pages, posts },
  database: {
    type: 'sqlite',           // default: zero-config
    url: './storage/cms.db',  // default location
  },
  storage: {
    type: 'local',            // default: filesystem
    dir: './storage/media',
    publicUrl: '/media',
  },
  editor: {
    url: '/editor',           // where the editor UI mounts
  },
  // Production override via env:
  // database.type = 'postgres'
  // database.url = process.env.DATABASE_URL
})
```

### 3. Type-Safe Schema → Frontend Pipeline
The killer DevX feature: **schema types flow into your frontend automatically.**

```ts
// schema/pages.ts — the single source of truth
import { defineCollection, defineField, blocks } from '@cms/schema'

export const pages = defineCollection({
  fields: {
    title: defineField.string({ required: true }),
    slug: defineField.slug({ from: 'title' }),
    blocks: defineField.array({
      of: blocks.union([
        blocks.define('hero', { headline: defineField.string() }),
        blocks.define('text', { body: defineField.blockText() }),
      ]),
    }),
  },
})
```

```ts
// After `npx @cms codegen`, types are generated:
// schema/types.ts (auto-generated, gitignored)
export interface PagesDoc {
  id: string
  title: string
  slug: string
  blocks: Array<
    | { _type: 'hero'; headline: string }
    | { _type: 'text'; body: BlockText }
  >
}
```

```tsx
// frontend — fully typed
import type { PagesDoc } from '../cms/schema/types'

function Page({ doc }: { doc: PagesDoc }) {
  // doc.title is string ✓
  // doc.blocks[0]._type is 'hero' | 'text' ✓
  // TypeScript errors if you access a non-existent field
}
```

**Codegen trigger:** runs on `npx @cms dev` (watch mode), on `npx @cms build`, and via `npx @cms codegen` (one-shot).

### 4. Zero-Config Bridge Setup
The bridge should require the absolute minimum code to work.

```tsx
// In your app's root (e.g., App.tsx, +layout.svelte, app.vue)
import { createBridge } from '@cms/bridge'

// One call. That's it.
createBridge({
  apiUrl: process.env.CMS_URL || 'http://localhost:3001',
  onUpdate: (doc) => {
    // Re-render with new data.
    // In React: setState, in Svelte: store update, etc.
  },
})

// The bridge auto-detects:
// - Whether it's in edit mode (URL param ?edit=1, or cookie, or postMessage from editor)
// - Which document is being edited (from URL resolver or data-cms-doc on <body>)
// - When the DOM changes (MutationObserver → auto refresh after client nav)
```

### 5. URL Resolution
The editor needs to know which document corresponds to which URL. This is the Sanity Presentation "resolver" pattern.

```ts
// cms.config.ts
export default defineConfig({
  collections: { pages },
  resolveUrl: (url: string) => {
    // Map a frontend URL → a document
    // The editor calls this when navigating
    const slug = url.replace('/', '')
    return { collection: 'pages', id: slug === '' ? 'home' : slug }
  },
})
```

```ts
// Bridge side — reverse: document → URL (for preview links)
getDocumentUrl: (doc: { collection: string; id: string }) => {
  return doc.collection === 'pages' ? `/${doc.id}` : `/${doc.collection}/${doc.id}`
}
```

### 6. Local Dev Experience
```
npx @cms dev
```

Expected output:
```
  CMS dev server v0.1.0

  ✓ Schema validated (2 collections, 8 fields)
  ✓ Database ready (sqlite: ./storage/cms.db)
  ✓ Media storage ready (./storage/media)

  API:        http://localhost:3001/api/content
  Editor:     http://localhost:3001/editor
  Types:      watching schema/ for changes...

  Add to your frontend:
    import { createBridge } from '@cms/bridge'
    createBridge({ apiUrl: 'http://localhost:3001' })
```

**Hot reload behavior:**
- Schema change → re-validate → regenerate types → restart API (if valid) or print error (if invalid)
- Content change → WebSocket → bridge → live preview updates without page reload
- Bridge script change → editor iframe refreshes

### 7. Mental Model Documentation
A `MMD` (Minimum Mental Model) document every new developer reads:

```
CMS Mental Model (3 primitives):

1. SCHEMA — describes your content shape. Written in TS, lives in schema/.
   → Generates types, validation, and editor UI. Single source of truth.

2. API — serves content. Documents have draft + published state.
   → Your frontend fetches published. The editor edits drafts. Publishing promotes.

3. BRIDGE — connects the editor to your live page.
   → Add data-cms-field attributes. The bridge handles hover, click, sync.

That's it. Everything else is composition.
```

## API Surface

### CLI Commands
```ts
@cms/init <project>     → scaffold
@cms/dev                → start dev server (watch schema, serve API + editor)
@cms/build              → validate + generate types + bundle
@cms/codegen            → generate types from schema (one-shot)
@cms/validate           → validate schema, exit 0/1
@cms/seed <script>      → run a seed script against the API
@cms/migrate            → (future) apply schema migrations
```

### Config (`cms.config.ts`)
```ts
defineConfig(config: {
  collections: Record<string, Collection>
  database: { type: 'sqlite' | 'postgres'; url: string }
  storage: { type: 'local' | 's3'; dir?: string; bucket?: string; publicUrl: string }
  editor: { url: string }
  resolveUrl?: (url: string) => { collection: string; id: string }
  auth?: { type: 'token'; secret: string } | { type: 'users'; ... }
}) → CmsConfig
```

### Generated Types
```ts
// schema/types.ts — auto-generated, never hand-edited
export interface CollectionTypes {
  pages: PagesDoc
  posts: PostsDoc
}
// Each *Doc matches its defineCollection shape exactly
```

## Acceptance Criteria
- [ ] `npx @cms/init` produces a working project that runs with `npx @cms dev`
- [ ] `npx @cms dev` starts API + editor, watches schema, hot-reloads on change
- [ ] `npx @cms codegen` produces typed Document interfaces from schema
- [ ] Generated types are consumed in frontend with full type safety
- [ ] Schema validation errors are clear and actionable (field path + expected type)
- [ ] Bridge works with zero config beyond `createBridge({ apiUrl })`
- [ ] `?edit=1` URL param enables edit mode on any page
- [ ] Bridge auto-refreshes on client-side navigation (MutationObserver)
- [ ] Local dev requires zero external services (SQLite + local storage)
- [ ] `npx @cms validate` passes in CI for valid schemas, fails with errors for invalid

## Decision Log

| Decision | Rationale | Status |
|----------|-----------|--------|
| `npx @cms/init` as entry point | Industry standard (create-next-app, nuxt init), instant start | APPROVED |
| SQLite default, Postgres for prod | Zero-config dev, production-grade when needed | APPROVED |
| Schema types via codegen, not inference | Simpler, faster, works without TS language service | APPROVED |
| `?edit=1` for edit mode toggle | Explicit, bookmarkable, no auth dependency for local | APPROVED |
| MutationObserver for auto-refresh | Framework-agnostic, catches any DOM change | APPROVED |
| Single `cms.config.ts` | One place to look, not scattered config files | APPROVED |
| Mental model ≤ 3 primitives | If it needs more than 3 concepts, it's too complex | APPROVED |

## Open Questions
- **Codegen: gitignored or committed?** (leaning: gitignored, generated in CI + dev)
- **Schema hot-reload: full restart or incremental?** (leaning: full restart at v1, it's fast enough)
- **How does the bridge know the "current document" on a page?** (leaning: `data-cms-doc` on `<body>` or root element, set by the bridge from URL resolution)
- **Should `@cms/init` scaffold a frontend too?** (leaning: yes, minimal example in React + Svelte to demonstrate)
