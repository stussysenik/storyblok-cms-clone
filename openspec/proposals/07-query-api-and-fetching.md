# Proposal: Query API & Frontend Data Fetching

## Status
DRAFT

## Context
The frontend needs to fetch content efficiently. Sanity has GROQ (a powerful query language), Storyblok has REST with filters, Payload uses REST/GraphQL. The query layer is what developers interact with on every page — it needs to be simple for common cases and capable for complex ones. This proposal defines how content is queried from the frontend, including filtering, projections, joins, and framework-specific data hooks.

## Goal
A query system where:
1. **Fetching one document is trivial** — `GET /api/content/pages/home`
2. **Filtering is intuitive** — query params, not a new language to learn
3. **Projections are supported** — fetch only the fields you need
4. **References expand on demand** — `?expand=` controls join depth
5. **Framework hooks make it reactive** — `useDocument()`, `useCollection()` with live preview

## Non-Goals
- **No custom query language at v1** — no GROQ/SQL. REST query params cover the common cases. A query language is a future consideration.
- **No GraphQL at v1** — REST only. GraphQL is a future adapter.
- **No real-time subscriptions at v1** — fetch on navigation, WebSocket for live editing only. True real-time (subscribe to changes) is future.

## Technical Approach

### REST Query API

The content API supports filtering, sorting, pagination, projection, and reference expansion via query parameters.

#### Fetch a single document
```
GET /api/content/:collection/:id
→ { id, title, slug, blocks: [...], _meta: { updatedAt, version } }

GET /api/content/:collection/:id?locale=fr
→ localized fields resolved to French

GET /api/content/:collection/:id?expand=hero.asset,author
→ references expanded to full documents

GET /api/content/:collection/:id?fields=title,blocks
→ only title and blocks returned (projection)
```

#### Fetch a collection (list)
```
GET /api/content/:collection
→ { items: [...], total: 42, page: 1, pageSize: 25 }

GET /api/content/:collection?page=2&pageSize=10
→ paginated

GET /api/content/:collection?sort=title:asc
→ sorted by title ascending

GET /api/content/:collection?sort=publishedAt:desc
→ newest first
```

#### Filtering
```
# Equality
GET /api/content/posts?category=tech
→ posts where category === 'tech'

# Multiple values (OR)
GET /api/content/posts?category=tech,design
→ posts where category in ['tech', 'design']

# Comparison
GET /api/content/posts?views__gt=1000
→ posts where views > 1000

# Reference filter
GET /api/content/posts?author.id=user_123
→ posts where author references user_123

# Array contains
GET /api/content/posts?tags__contains=react
→ posts where tags array includes 'react'

# Full-text search (on indexed fields)
GET /api/content/posts?q=typescript
→ posts matching "typescript" in title, body, etc.

# Existence
GET /api/content/posts?hero__exists=true
→ posts where hero field is not null
```

**Filter operators:**

| Operator | Meaning | Example |
|----------|---------|---------|
| (none) | equality | `?status=published` |
| `__ne` | not equal | `?status__ne=draft` |
| `__gt` | greater than | `?views__gt=1000` |
| `__gte` | greater or equal | `?views__gte=1000` |
| `__lt` | less than | `?date__lt=2025-01-01` |
| `__lte` | less or equal | `?date__lte=2025-01-01` |
| `__in` | in list | `?status__in=published,scheduled` |
| `__contains` | array contains | `?tags__contains=react` |
| `__exists` | field exists | `?hero__exists=true` |
| `__matches` | regex (careful) | `?slug__matches=^blog-` |

**Combining filters:** Multiple query params are AND'd together. OR within a field uses comma-separated values.

#### Projection (Field Selection)
```
GET /api/content/posts?fields=id,title,slug
→ only id, title, slug returned

GET /api/content/posts?fields=-blocks
→ all fields EXCEPT blocks (exclude syntax)
```

**Why projection matters:** A page might need the full document, but a list view only needs `title` + `slug`. Projection avoids over-fetching.

#### Reference Expansion
```
# No expansion (default) — references are { _ref: 'id' }
GET /api/content/posts/post_1
→ { title: "...", author: { _ref: "user_123" } }

# Expand one level
GET /api/content/posts/post_1?expand=author
→ { title: "...", author: { id: "user_123", name: "Jane", ... } }

# Expand nested
GET /api/content/posts/post_1?expand=author.avatar
→ author.avatar is also expanded

# Expand multiple
GET /api/content/posts/post_1?expand=author,tags

# Expand all (use sparingly)
GET /api/content/posts/post_1?expand=*
```

**Expansion depth limit:** Default max depth is 3 (configurable). Prevents accidental `expand=*` on deeply nested documents.

#### Localization in Queries
```
# Single locale (merged document)
GET /api/content/pages/home?locale=fr
→ { title: "Accueil", slug: "home" }  (title localized, slug universal)

# All locales (raw structure)
GET /api/content/pages/home?locale=all
→ { title: { en: "Home", fr: "Accueil" }, slug: "home" }

# Fallback locale
GET /api/content/pages/home?locale=de&fallback=en
→ German if available, else English
```

### Response Envelope

All responses include metadata:

```ts
// Single document
{
  "data": { ... },           // the document
  "_meta": {
    "id": "post_1",
    "collection": "posts",
    "locale": "en",
    "status": "published",   // or "draft"
    "updatedAt": "2025-09-06T...",
    "version": 7
  }
}

// Collection
{
  "data": [ ... ],           // documents
  "_meta": {
    "total": 42,
    "page": 1,
    "pageSize": 25,
    "hasNext": true
  }
}
```

### URL-Based Document Resolution

The editor and bridge need to resolve a URL to a document. This is the inverse of fetching:

```ts
// Server-side resolver (configured in cms.config.ts)
resolveUrl: (url: string) => {
  // /about → { collection: 'pages', id: 'about' }
  // /blog/my-post → { collection: 'posts', id: 'my-post' }
  // / → { collection: 'pages', id: 'home' }
}

// API endpoint for the bridge/editor
GET /api/resolve?url=/about
→ { collection: 'pages', id: 'about' }
```

### Frontend Data Hooks

Framework-specific hooks that wrap the API with reactivity and live preview:

```tsx
// @cms/react
import { useDocument, useCollection } from '@cms/react'

// Fetch a single document (re-fetches on locale change, auto-handles preview)
function Page({ slug }) {
  const { data, loading, error } = useDocument('pages', slug, {
    expand: 'hero.asset',
    locale: currentLocale,
  })
  // data is fully typed (PagesDoc)
  // Automatically switches to draft when ?edit=1 or ?preview=token
}

// Fetch a collection (with filtering)
function BlogList() {
  const { data } = useCollection('posts', {
    filter: { category: 'tech' },
    sort: 'publishedAt:desc',
    pageSize: 10,
    fields: 'id,title,slug,hero',
  })
}
```

**Hook behavior:**
- Fetches on mount, re-fetches when arguments change
- In edit mode (`?edit=1`): subscribes to WebSocket for live updates
- In preview mode (`?preview=token`): fetches draft with token
- In normal mode: fetches published, caches aggressively
- Loading/error states handled

### Client SDK (`@cms/client`)

A thin, framework-agnostic client for non-React frameworks or custom use:

```ts
import { createClient } from '@cms/client'

const cms = createClient({ apiUrl: 'http://localhost:3001' })

// Fetch one
const page = await cms.get('pages', 'home', { expand: 'hero.asset' })

// Fetch many
const posts = await cms.list('posts', {
  filter: { category: 'tech' },
  sort: 'publishedAt:desc',
})

// Subscribe to live updates (for custom integrations)
cms.subscribe('pages', 'home', (doc) => {
  console.log('Updated:', doc)
})
```

### Caching Strategy

| Context | Cache | Invalidation |
|---------|-------|--------------|
| Published content | Aggressive (CDN/browser) | On publish (webhook or version bump) |
| Draft content | None (always fresh) | N/A |
| Editor session | In-memory | On WebSocket update |
| List queries | Short TTL (60s) | On any document change in collection |

**Cache headers:** The API sets `Cache-Control` headers:
- Published: `public, max-age=300, stale-while-revalidate=86400`
- Draft: `private, no-store`
- With `?preview=token`: `private, no-store`

## API Surface

```ts
// REST endpoints
GET /api/content/:collection/:id           → single document
GET /api/content/:collection               → list (filter, sort, paginate)
GET /api/resolve?url=                      → URL → document resolution

// Query parameters
?locale=fr              → locale resolution
?locale=all             → raw localized structure
?expand=author,tags     → reference expansion
?fields=title,slug      → projection
?sort=publishedAt:desc  → sorting
?page=2&pageSize=25     → pagination
?q=searchterm           → full-text search
?field__op=value        → filtering (see operator table)
?preview=token          → draft access with token
?edit=1                 → draft access (editor auth)

// Client SDK
createClient(config) → CmsClient
client.get(collection, id, options) → Document
client.list(collection, options) → Document[]
client.subscribe(collection, id, callback) → Unsubscribe

// React hooks
useDocument(collection, id, options) → { data, loading, error }
useCollection(collection, options) → { data, loading, error }
```

## Acceptance Criteria
- [ ] `GET /api/content/:collection/:id` returns published document
- [ ] `?locale=` resolves localized fields correctly
- [ ] `?expand=` expands references to specified depth (max 3)
- [ ] `?fields=` returns only requested fields
- [ ] Filter operators (`__gt`, `__in`, `__contains`, etc.) work correctly
- [ ] `?sort=` orders results by field and direction
- [ ] `?page=&pageSize=` paginates with correct total
- [ ] `?q=` performs full-text search on indexed fields
- [ ] `GET /api/resolve?url=` resolves URL to document
- [ ] `useDocument` hook fetches, re-fetches on arg change, handles loading/error
- [ ] `useDocument` auto-switches to draft in edit/preview mode
- [ ] `useCollection` hook supports filter/sort/paginate
- [ ] `createClient` works framework-agnostically
- [ ] Cache headers are set correctly for published vs draft
- [ ] WebSocket subscription delivers live updates to subscribed clients

## Decision Log

| Decision | Rationale | Status |
|----------|-----------|--------|
| REST query params, no custom query language | Simpler, familiar, covers 95% of cases | APPROVED |
| `?expand=` for reference joins | Explicit, controllable, prevents over-fetching | APPROVED |
| `?fields=` for projection | Avoid over-fetching in list views | APPROVED |
| Locale resolution at query time | Single endpoint, locale as a parameter | APPROVED |
| Framework hooks + agnostic client | React/Vue/Svelte get idiomatic APIs; custom use gets client | APPROVED |
| Aggressive caching for published | Performance; invalidate on publish | APPROVED |
| No GraphQL at v1 | REST is sufficient; GraphQL is future adapter | APPROVED |

## Open Questions
- **Full-text search implementation** — SQLite FTS5 for dev, Postgres tsvector for prod? Or delegate to Meilisearch/Typesense?
- **Filter composition** — AND only at v1, or support OR groups? (leaning: AND only, comma = OR within field)
- **Webhook support** — should the API fire webhooks on publish for cache invalidation? (leaning: yes, simple plugin system)
