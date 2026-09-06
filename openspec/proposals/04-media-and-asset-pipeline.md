# Proposal: Media & Asset Pipeline

## Status
DRAFT

## Context
Images and files are first-class content in a visual CMS. Every product in the landscape (Storyblok's media library, Sanity's asset pipeline, Payload's uploads) treats media as a core concern — not an afterthought. This proposal defines how assets are uploaded, stored, transformed, referenced, and served. The goal is a pipeline that works zero-config locally and scales to production without changing the API.

## Goal
A media system where:
1. **Upload works anywhere** — local filesystem in dev, S3-compatible in prod, same API
2. **Images are smart** — responsive variants, focal-point cropping, lazy loading hints
3. **Assets are content** — they have metadata (alt text, title, credits), are queryable, and localize
4. **The URL layer is decoupled** — your frontend requests `?w=800&format=webp`, the pipeline delivers

## Non-Goals
- **No built-in image editor at v1** — no filters, drawing, or manual crop UI in the editor. Upload → transform via URL params. External editing tools (Photoshop, Figma) are the image editor.
- **No video transcoding at v1** — video is stored as-is. Transcoding is a future concern (likely delegate to Mux/similar).
- **No digital asset management (DAM) features at v1** — no folders, tags, collections, or AI tagging. Flat library with search by filename/metadata.

## Technical Approach

### Asset Model

Every uploaded file becomes an **asset document** in a built-in `assets` collection:

```ts
interface AssetDoc {
  id: string
  filename: string              // original filename
  mimeType: string
  size: number                  // bytes
  width?: number                // for images/video
  height?: number
  duration?: number             // for video/audio
  title: string                 // human label
  alt: string                   // accessibility
  description?: string
  credit?: string               // attribution
  tags: string[]
  uploadedBy: string            // user id
  uploadedAt: string            // ISO datetime
  storage: {
    original: string            // path/URL to original file
    transforms: Transform[]     // generated variants
  }
  metadata: Record<string, unknown>  // EXIF, IPTC, etc.
}
```

### Storage Adapters

Pluggable storage behind a uniform interface:

```ts
interface StorageAdapter {
  put(key: string, data: Buffer, mimeType: string): Promise<string>  // returns URL
  get(key: string): Promise<Buffer>
  delete(key: string): Promise<void>
  getUrl(key: string): string
  exists(key: string): Promise<boolean>
}
```

**Built-in adapters:**
- `LocalStorageAdapter` — writes to `./storage/media`, serves via `/media/*` route (dev)
- `S3StorageAdapter` — S3-compatible (AWS, R2, MinIO, etc.) for prod
- `CDNCacheAdapter` — decorator that caches transformed images in front of any adapter

```ts
// cms.config.ts
storage: {
  type: 'local',            // dev default
  dir: './storage/media',
  publicUrl: '/media',
}
// Production:
storage: {
  type: 's3',
  bucket: 'my-cms-assets',
  region: 'us-east-1',
  endpoint: 'https://...',   // for R2/MinIO
  publicUrl: 'https://assets.example.com',
}
```

### Upload Flow

```
1. User drops/selects file in editor
2. File sent to POST /api/assets (multipart or base64)
3. Server:
   a. Validates (mime type, size limit)
   b. Generates unique key (uuid + sanitized filename)
   c. Extracts metadata (dimensions, EXIF)
   d. Stores original via StorageAdapter
   e. Creates asset document in DB
   f. Returns AssetDoc
4. Frontend receives AssetDoc → inserts reference into field
```

**Upload limits (configurable):**
- Max file size: 10MB default (images), 50MB (files)
- Allowed MIME types: configurable allowlist
- Per-user upload quota: future concern

### Image Transform Pipeline

On-the-fly image transformation via URL query parameters. No pre-generating variants — transform at request time, cache the result.

```
GET /media/:key?w=800&h=600&fit=crop&fp-x=0.5&fp-y=0.3&fm=webp&q=80
```

**Parameters:**

| Param | Values | Description |
|-------|--------|-------------|
| `w`, `h` | number | Target dimensions |
| `fit` | `clip` (default), `crop`, `fill`, `max`, `min` | Resize behavior |
| `fp-x`, `fp-y` | 0–1 | Focal point (for `fit=crop`) |
| `crop` | `top`, `bottom`, `left`, `right`, `center`, `focal` | Crop gravity |
| `fm` | `webp`, `jpeg`, `png`, `avif` | Output format |
| `q` | 1–100 | Quality |
| `blur` | number | Gaussian blur |
| `sat` | number | Saturation |
| `dpr` | 1–3 | Device pixel ratio |

**Implementation:** Use [`sharp`](https://sharp.pixelplumbing.com/) (Node.js, fast, battle-tested). Transform pipeline:

```
Request → parse params → check cache → sharp pipeline → cache result → respond
```

**Caching:** Transformed images are cached (in-memory LRU for dev, CDN/S3 for prod). Cache key = `hash(originalKey + params)`. Transforms are deterministic — same input + params = same output.

**Focal point awareness:** When an image has a hotspot defined, `fit=crop` without explicit `fp-x`/`fp-y` uses the hotspot automatically. This enables smart cropping that respects the subject.

### Responsive Images Helper

The frontend gets a helper for generating `srcset`:

```ts
import { responsiveImage } from '@cms/image'

// In your component:
const img = responsiveImage(doc.hero, {
  widths: [400, 800, 1200, 1600],
  sizes: '(max-width: 768px) 100vw, 50vw',
  format: 'webp',
})

// Returns:
// {
//   src: '/media/abc123?w=800&fm=webp',
//   srcSet: '/media/abc123?w=400&fm=webp 400w, /media/abc123?w=800&fm=webp 800w, ...',
//   width: 1600,
//   height: 900,
//   aspectRatio: 1.77,
// }
```

### Asset References in Content

Assets are referenced, not embedded. An image field stores `{ asset: { _ref: 'asset_abc' }, alt: '...', hotspot: {...} }`. The API can **expand** references on request:

```
GET /api/content/pages/home?expand=hero.asset
// → hero.asset is the full AssetDoc, not just the reference
```

This keeps documents small and avoids duplication. The frontend chooses when to expand.

### Editor Media Library

The editor's media panel:
- **Grid view** of all assets (thumbnail + filename)
- **Search** by filename, title, alt, tags
- **Upload** via drag-drop or file picker
- **Edit metadata** — title, alt, description, credit, tags
- **Preview** — full-size lightbox with dimensions + metadata
- **Select** — click to insert into the current field

**Drag-drop from desktop** directly onto an image field on the page is also supported (bridge intercepts the drop, uploads, updates the field).

### Built-in Asset Collection

The `assets` collection is auto-created and managed by the system. It has a fixed schema:

```ts
const assetsCollection = defineCollection({
  name: 'assets',
  system: true,               // not user-editable schema
  fields: {
    filename: defineField.string(),
    mimeType: defineField.string(),
    size: defineField.number(),
    width: defineField.number(),
    height: defineField.number(),
    title: defineField.string({ localized: true }),
    alt: defineField.string({ required: true, localized: true }),
    description: defineField.text({ localized: true }),
    credit: defineField.string(),
    tags: defineField.array({ of: defineField.string() }),
    hotspot: defineField.object({
      fields: {
        x: defineField.number(),
        y: defineField.number(),
        height: defineField.number(),
        width: defineField.number(),
      },
    }),
  },
})
```

## API Surface

```ts
// Storage
interface StorageAdapter { put, get, delete, getUrl, exists }
createLocalStorage(config) → StorageAdapter
createS3Storage(config) → StorageAdapter

// Image transforms (server-side sharp pipeline)
transformImage(buffer: Buffer, params: TransformParams) → Buffer

// Frontend helpers
responsiveImage(imageField: Image, options: ResponsiveOptions) → SrcSetResult
imageUrl(imageField: Image, params?: TransformParams) → string

// API endpoints
POST   /api/assets              → upload (multipart)
GET    /api/assets/:id          → asset metadata
PATCH  /api/assets/:id          → update metadata
DELETE /api/assets/:id          → delete asset
GET    /media/:key?w=&h=&fm=   → transformed image (public, cached)
```

## Acceptance Criteria
- [ ] File upload via API + editor UI, stored via LocalStorageAdapter
- [ ] Image transforms via URL params (w, h, fit, fm, q) using sharp
- [ ] Focal point respected when cropping without explicit coordinates
- [ ] Transformed images cached (deterministic cache key)
- [ ] `responsiveImage()` helper generates correct srcset
- [ ] Asset references expandable via `?expand=` query param
- [ ] Editor media library: grid, search, upload, metadata edit
- [ ] Drag-drop upload from desktop onto image field (bridge)
- [ ] S3StorageAdapter works with S3, R2, MinIO
- [ ] Alt text required on image fields (validation)
- [ ] Localized alt text supported per-locale

## Decision Log

| Decision | Rationale | Status |
|----------|-----------|--------|
| Pluggable StorageAdapter | Local dev → S3 prod, same API | APPROVED |
| On-the-fly transforms via sharp | No pre-generation, infinite variants, cache results | APPROVED |
| Focal-point-aware cropping | Smart crops that respect the subject | APPROVED |
| Asset references (not embedded) | Small documents, no duplication, expand on demand | APPROVED |
| Built-in `assets` collection | System-managed, consistent metadata, queryable | APPROVED |
| No image editor at v1 | External tools are better; URL transforms cover 95% | APPROVED |
| Alt text required by default | Accessibility is non-negotiable | APPROVED |

## Open Questions
- **sharp vs. libvips wasm vs. imgproxy** — sharp is simplest for Node; evaluate if we need a dedicated image service
- **Cache storage** — filesystem for dev, S3/Redis for prod? Or always rely on CDN in front of prod?
- **GIF handling** — sharp handles animated GIFs poorly; delegate to dedicated tool?
