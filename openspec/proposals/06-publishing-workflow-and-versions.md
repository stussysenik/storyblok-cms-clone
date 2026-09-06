# Proposal: Publishing Workflow & Versions

## Status
DRAFT

## Context
Content isn't just written — it's reviewed, scheduled, published, and sometimes rolled back. Every production CMS needs a lifecycle beyond "edit a field." This proposal defines the complete publishing workflow: draft/published states, version history, scheduling, rollback, and the editorial states that content teams actually use.

## Goal
A publishing system where:
1. **Drafts are isolated** — editors work freely without affecting the live site
2. **Publishing is atomic** — a draft becomes published in one operation (no partial publishes)
3. **History is automatic** — every publish creates a version; rollback is one click
4. **Scheduling works** — publish/unpublish at a future time
5. **Preview is always available** — share a draft link with anyone (no login required)

## Non-Goals
- **No multi-stage approval workflow at v1** — no "editor → reviewer → publisher" chains. Single editor publishes. Approval workflows are a future plugin.
- **No branching/merging at v1** — no git-like branches. Linear history only.
- **No A/B testing at v1** — that's a different product.

## Technical Approach

### Document Lifecycle

```
  ┌──────────┐     edit      ┌──────────┐
  │  Created  │──────────────▶│  Draft   │
  └──────────┘               └────┬─────┘
                                  │
                          publish │ ▼
                           ┌──────────────┐
                           │  Published   │
                           └──────┬───────┘
                                  │
                     edit (creates new draft)
                           ┌─────┴───────┐
                           │ New Draft   │ (published unchanged)
                           └─────┬───────┘
                                 │
                    publish (replaces published)
                           ┌─────┴───────┐
                           │ Published   │ (old published → archived)
                           └─────────────┘
```

**Key invariant:** There is always **exactly one published version** and **at most one active draft** per document. When you edit a published document, the system creates a draft copy. The published version stays live until you explicitly publish the draft.

### Storage Model

Each document has two data columns in the database:

```ts
interface DocumentRecord {
  id: string                    // stable document id
  collection: string
  published: DocumentData | null    // currently published (null = never published)
  draft: DocumentData | null        // current draft (null = no unsaved changes)
  publishedAt: string | null
  draftUpdatedAt: string | null
  nextPublishAt: string | null      // scheduled publish
  nextUnpublishAt: string | null    // scheduled unpublish
}
```

**Why separate columns, not a versions table for current state:** The "current published" and "current draft" are queried on every page load. They should be a single row lookup, not a query against a history table.

### Versions Table (History)

Every publish creates an immutable version record:

```ts
interface VersionRecord {
  id: string                    // version id
  documentId: string            // → documents.id
  collection: string
  data: DocumentData            // full snapshot at publish time
  publishedAt: string           // when this version went live
  publishedBy: string           // user id
  label?: string                // optional human label ("v2.1 homepage")
}
```

**Versions are append-only.** They're never edited or deleted (except for GDPR-style hard deletes, which are a separate concern).

**Querying history:**
```
GET /api/content/:collection/:id/versions     → all versions (newest first)
GET /api/content/:collection/:id/versions/:vid → specific version
```

### Publishing Operations

#### Publish
```ts
// Promotes draft → published, archives old published as a version
POST /api/content/:collection/:id/publish
// Response: { published: DocumentData, previousVersionId: string }
```

**Atomic transaction:**
1. Read current `published` → write to versions table (as archived version)
2. Copy `draft` → `published`
3. Clear `draft` (or keep it as a new draft for continued editing — configurable)
4. Set `publishedAt` to now

#### Unpublish
```ts
// Removes published version (document reverts to "unpublished" state)
POST /api/content/:collection/:id/unpublish
// Response: { published: null }
```

#### Discard Draft
```ts
// Throws away draft changes, keeps published
DELETE /api/content/:collection/:id/draft
// Response: { draft: null }
```

#### Rollback
```ts
// Promotes a historical version to published (creates a new draft first)
POST /api/content/:collection/:id/rollback
Body: { versionId: string }
// Response: { draft: DocumentData (copied from version) }
```

**Rollback creates a new draft** from the historical version. The editor reviews it, then publishes. This prevents accidental rollbacks.

### Scheduling

```ts
// Schedule a future publish
POST /api/content/:collection/:id/schedule
Body: { publishAt: string (ISO datetime) }
// Sets nextPublishAt; a background worker promotes at that time

// Schedule a future unpublish
POST /api/content/:collection/:id/schedule
Body: { unpublishAt: string (ISO datetime) }

// Cancel a scheduled operation
DELETE /api/content/:collection/:id/schedule
```

**Scheduler implementation:** A lightweight background process (not a full job queue at v1):
- Polls the database every 30 seconds for documents where `nextPublishAt <= now`
- Executes the publish/unpublish
- Logs the operation

This is simple, reliable, and sufficient for content scheduling. If sub-minute precision is needed, the poll interval can be tightened.

### Preview System

Drafts need to be viewable by people who don't have editor access (stakeholders, clients).

#### Preview Tokens

```ts
// Generate a shareable preview link
POST /api/content/:collection/:id/preview-token
Body: { expiresIn: '24h' | '7d' | 'never' }
// Response: { token: string, url: '?preview=token_xyz' }
```

**How it works:**
1. Editor clicks "Share preview" → server generates a random token, stores `{ token, documentId, expiresAt }`
2. Link is `https://yoursite.com/about?preview=token_xyz`
3. When the page loads with `?preview=token`, the frontend:
   - Sends the token to `GET /api/content/:collection/:id?preview=token_xyz`
   - Server validates token → returns the **draft** (not published)
   - Page renders with draft content
4. Token expires → link stops working (or returns published content)

**Security:** Preview tokens are single-document (not global). They expire. They grant read-only access to one document's draft. No editor capabilities.

#### Preview Mode in the Bridge

When `?preview=token` or `?edit=1` is present:
- The bridge loads **draft** data instead of published
- Visual editing is enabled (if `?edit=1`)
- A banner shows "Editing draft" or "Preview mode" with a "Publish" button

### Editorial States Summary

| State | Published | Draft | Editor sees | Frontend sees |
|-------|-----------|-------|-------------|---------------|
| **New** | null | data | "Unpublished — has draft" | 404 or fallback |
| **Draft (no published)** | null | data | "Unpublished" | 404 or fallback |
| **Published** | data | null | "Published — no changes" | published data |
| **Published + draft** | data | data | "Published — has unpublished changes" | published data (unless preview) |
| **Scheduled** | data | data | "Scheduled for {time}" | published data until scheduled time |

### Conflict Detection

When two editors work on the same document (future concern, but the data model should support it):

```ts
// Draft stores the version it was based on
interface DocumentData {
  // ... fields ...
  _baseVersionId: string    // which published version this draft was derived from
}

// On publish: if published.versionId !== draft._baseVersionId → conflict
// Editor sees: "This document was changed by someone else. Review before publishing."
```

At v1, this is **detection only** (warn the editor). Three-way merge is a future feature.

## API Surface

```ts
// Publishing
POST   /api/content/:collection/:id/publish       → publish draft
POST   /api/content/:collection/:id/unpublish     → unpublish
DELETE /api/content/:collection/:id/draft         → discard draft
POST   /api/content/:collection/:id/rollback      → rollback to version (creates draft)

// Versions
GET    /api/content/:collection/:id/versions      → list versions
GET    /api/content/:collection/:id/versions/:vid → get version data

// Scheduling
POST   /api/content/:collection/:id/schedule      → schedule publish/unpublish
DELETE /api/content/:collection/:id/schedule      → cancel schedule

// Preview
POST   /api/content/:collection/:id/preview-token → generate preview link
GET    /api/content/:collection/:id?preview=token → get draft with valid token

// Content (existing, extended)
GET    /api/content/:collection/:id               → published (or draft if ?edit=1)
PATCH  /api/content/:collection/:id               → update draft (never published directly)
```

## Acceptance Criteria
- [ ] Editing a published document creates a draft; published stays live
- [ ] Publish promotes draft → published atomically (transaction)
- [ ] Old published version is archived in versions table on publish
- [ ] Version history is queryable and immutable
- [ ] Rollback creates a new draft from a historical version (not direct publish)
- [ ] Scheduled publish executes at the specified time (within 30s)
- [ ] Scheduled unpublish executes at the specified time
- [ ] Preview tokens grant read-only draft access to non-editors
- [ ] Preview tokens expire correctly
- [ ] Discard draft removes draft, keeps published
- [ ] Unpublish removes published, keeps draft
- [ ] Conflict detection warns when draft base version ≠ current published version
- [ ] All publishing operations are atomic (no partial state)

## Decision Log

| Decision | Rationality | Status |
|----------|-----------|--------|
| Separate `published` + `draft` columns | Single-row lookup for the hot path | APPROVED |
| Versions table (append-only) | Audit trail, rollback, peace of mind | APPROVED |
| Rollback creates draft (not direct publish) | Prevents accidental rollbacks | APPROVED |
| Preview tokens (single-doc, expiring) | Secure, simple, shareable | APPROVED |
| Polling scheduler (30s) | Simple, reliable, no external deps | APPROVED |
| Conflict detection at publish | Warn editors; don't block | APPROVED |
| Atomic transactions for publish | No partial publishes ever | APPROVED |
| No multi-stage approval at v1 | Single editor publishes; future plugin | APPROVED |

## Open Questions
- **Preview token storage** — DB table or in-memory (leaning: DB for persistence across restarts)
- **Scheduled publish precision** — 30s poll is fine for content; is it fine for the user?
- **How does the frontend know to load draft vs published?** — URL param (`?edit=1` or `?preview=token`) → bridge fetches draft
- **Unpublish behavior** — does the frontend show a 404, a fallback, or redirect?
