# Visual Editing CMS

A minimalist, essentialist, visual-first CMS. Schema is code. Editing is in context. The frontend is yours.

Built from [OpenSpec proposals](./openspec/proposals/) — 10 specs covering every aspect of a production visual editing CMS.

## Quick Start

```bash
# Install dependencies
pnpm install

# Build all packages
pnpm build

# Run the example
cd apps/example
pnpm seed    # populate sample data
pnpm dev     # start server on :3001
```

## Architecture: 3 Primitives

```
┌─────────────────────────────────────────────┐
│  SCHEMA  →  describes content shape         │
│             TS code, generates types +       │
│             validation + editor UI           │
├─────────────────────────────────────────────┤
│  API     →  serves content                  │
│             REST + WebSocket, draft/publish  │
│             lifecycle, media transforms      │
├─────────────────────────────────────────────┤
│  BRIDGE  →  connects editor to live page    │
│             vanilla TS, DOM annotation,      │
│             postMessage sync, optimistic     │
└─────────────────────────────────────────────┘
```

## Packages

| Package | Covers | Description |
|---------|--------|-------------|
| `@cms/schema` | Proposals 01, 03, 05, 10 | 18 field types, validation, codegen, blocks |
| `@cms/server` | Proposals 01, 04, 06, 07, 09 | REST + WebSocket server, publishing, media, auth |
| `@cms/bridge` | Proposals 01, 08 | Vanilla TS visual editing, postMessage protocol |
| `@cms/react` | Proposals 01, 07 | React adapter, `field()`, hooks |
| `@cms/svelte` | Proposal 01 | Svelte adapter, `field()` |
| `@cms/client` | Proposal 07 | Framework-agnostic SDK |
| `@cms/editor` | Proposals 01, 10 | Editor UI (field inspector, document tree, publish) |
| `@cms/image` | Proposal 04 | Responsive image helpers, srcset |
| `@cms/cli` | Proposal 02 | `init`, `dev`, `codegen`, `validate`, `seed` |
| `@cms/example` | All | Demonstration app |

## API Endpoints

```
# Content CRUD
GET    /api/content/:collection/:id           → document
GET    /api/content/:collection/:id?draft=1   → draft version
GET    /api/content/:collection/:id?edit=1    → draft (editor mode)
GET    /api/content/:collection/:id?preview=token → draft with token
PATCH  /api/content/:collection/:id           → update draft
POST   /api/content/:collection               → create document
DELETE /api/content/:collection/:id           → delete document

# Publishing
POST   /api/content/:collection/:id/publish   → publish draft
POST   /api/content/:collection/:id/unpublish → unpublish
DELETE /api/content/:collection/:id/draft     → discard draft
POST   /api/content/:collection/:id/rollback  → rollback to version

# Versions & Scheduling
GET    /api/content/:collection/:id/versions  → version history
POST   /api/content/:collection/:id/schedule  → schedule publish/unpublish
DELETE /api/content/:collection/:id/schedule  → cancel schedule

# Preview
POST   /api/content/:collection/:id/preview-token → generate shareable link

# Querying
GET /api/content/:collection?filter__field=value    → filter
GET /api/content/:collection?sort=field:asc         → sort
GET /api/content/:collection?page=2&pageSize=10     → paginate
GET /api/content/:collection?expand=author          → expand references
GET /api/content/:collection?locale=fr              → localization

# Media
POST   /api/assets                                 → upload
GET    /media/:key?w=800&fm=webp                   → transformed image

# URL Resolution
GET    /api/resolve?url=/about                     → { collection, id }
```

## Field Types (18 total)

```
Scalar:     string, text, number, boolean, date, datetime, email, url, slug
Complex:    image (with hotspot + crops), file, link, geopoint, blockText
Composite:  object, array, reference, blocks (dynamic zone)
```

## Example Schema

```ts
import { defineSchema, defineCollection, defineField, blocks } from '@cms/schema'

const pages = defineCollection({
  name: 'pages',
  fields: {
    title: defineField.string({ required: true }),
    slug: defineField.slug({ from: 'title' }),
    hero: defineField.image({ hotspot: true, altRequired: true }),
    blocks: defineField.blocks({
      of: [
        blocks.define('hero', {
          headline: defineField.string({ required: true }),
          background: defineField.image(),
        }),
        blocks.define('text', {
          body: defineField.blockText(),
        }),
        blocks.define('gallery', {
          images: defineField.array({ of: defineField.image() }),
        }),
      ],
    }),
  },
})
```

## Frontend Usage

```tsx
// React
import { field, useDocument } from '@cms/react'

function Page({ slug }) {
  const { data: doc } = useDocument('pages', slug, { expand: 'hero.asset' })
  if (!doc) return null

  return (
    <div data-cms-doc={doc.id}>
      <h1 {...field(doc, 'title')}>{doc.title}</h1>
      {doc.blocks?.map(block => (
        <div {...blockProps(doc.id, block)} key={block._key}>
          {/* render block */}
        </div>
      ))}
    </div>
  )
}
```

```svelte
<!-- Svelte -->
<script>
  import { field } from '@cms/svelte'
</script>

<h1 {...$field(doc, 'title')}>{doc.title}</h1>
```

## Wire Protocol

The bridge communicates with the editor via `postMessage`:

```
Handshake:  :hello → :hello-ok → :subscribe → :snapshot
Editing:    :update → :docchange (pending → confirmed/reverted)
Blocks:     :insert, :remove, :move
Overlay:    :hover, :click, :select, :navigate
```

## Decision Log Highlights

| Decision | Rationale |
|----------|-----------|
| Vanilla TS bridge | Works with any frontend — the Storyblok/Sanity proof |
| Schema as code | DevX-first; GUI builders are a different product |
| `postMessage` transport | Cross-origin safe, no library needed |
| Optimistic updates | Feels instant; rollback on error |
| Per-document undo | Simpler; matches editor expectations |
| `data-*` annotation | Platform-native, framework-agnostic |
| Structured blockText | Portable, queryable, safe (not HTML) |
| Field-level i18n | Granularity — some fields translate, some don't |
| On-the-fly image transforms | Infinite variants via URL params + sharp |

## License

MIT
