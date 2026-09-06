# Proposal: Content Modeling — Complete Field System

## Status
DRAFT

## Context
Proposal 01 defined the schema engine at a surface level (string, number, image, array, blocks). A real product needs a complete, composable field type system that handles references between documents, localization, conditional logic, and the nuanced types that content teams actually use. This proposal defines every field type and composition primitive the CMS supports, so the schema engine, validation, codegen, and editor UI all have a single complete contract.

## Goal
A field system that covers **every content modeling need** without special cases:
- All scalar types with validation
- Rich composite types (image with metadata, link with target, etc.)
- References (single + polymorphic) with integrity guarantees
- Localization as a first-class field property, not an afterthought
- Conditional/dynamic fields (show field B when field A = x)
- Dynamic zones (typed unions — the block system)

## Non-Goals
- **No arbitrary JSON/any field** — every field is typed. If you need free-form data, that's a design smell we don't paper over.
- **No runtime schema modification** — schemas are defined at boot. Hot reload re-validates, but you can't add fields dynamically from the editor.
- **No GraphQL schema generation at v1** — REST only. GraphQL is a future adapter.

## Technical Approach

### Field Type Taxonomy

```
Scalar Fields
├── string          — text, single-line
├── text            — text, multi-line (no rich formatting, use blockText for that)
├── number          — integer or float
├── boolean         — true/false
├── date            — ISO 8601 date
├── datetime        — ISO 8601 datetime
├── email           — validated email string
├── url             — validated URL string
└── slug            — URL-safe identifier, auto-generated from another field

Complex Fields
├── image           — file + alt text + focal point + crops
├── file            — file + title (any asset type)
├── link            — reference | URL | email + target + rel
├── geopoint        — lat + lng
└── blockText       — structured rich content (see Block Composition spec)

Composite Fields
├── object          — inline grouping of fields (address: { street, city, ... })
├── array           — ordered list of a single field type
├── reference       — link to another document (single or many)
└── blocks          — typed union (dynamic zone) — see Block Composition spec
```

### Field Definition API

Every field shares a common config shape, then adds its own:

```ts
// Common config every field accepts
interface BaseFieldConfig {
  name: string              // human label
  required?: boolean
  description?: string      // help text in editor
  defaultValue?: unknown
  localized?: boolean       // field has per-locale values
  conditional?: {           // show/hide based on sibling
    field: string           // path to sibling field
    operator: 'eq' | 'ne' | 'in' | 'gt' | 'lt'
    value: unknown
  }
  validation?: ValidationRule[]  // custom validation (see below)
  access?: {                // who can edit (see Auth spec)
    create?: string[]
    read?: string[]
    update?: string[]
  }
}
```

### Validation Rules

Composable, reusable, serializable:

```ts
// Built-in validators
defineField.string({
  required: true,
  validation: [
    { type: 'min', value: 3 },
    { type: 'max', value: 100 },
    { type: 'regex', value: '^[a-z0-9-]+$' },
    { type: 'unique', value: true },  // within collection
  ]
})

// Custom validator (serializable to JSON for server-side execution)
defineField.string({
  validation: [
    { type: 'fn', name: 'isAvailable', message: 'Slug is taken' }
    // Server looks up 'isAvailable' in a registered validation registry
  ]
})
```

**Built-in rule types:** `min`, `max`, `regex`, `email`, `url`, `unique`, `fn`, `itemsMin`, `itemsMax`.

### References

References link documents with type safety and integrity:

```ts
// Single reference — must be a specific collection
defineField.reference({
  to: 'posts',              // target collection
  onDelete: 'nullify' | 'cascade' | 'restrict'
})

// Polymorphic reference — can point to multiple collections
defineField.reference({
  to: ['posts', 'pages'],
  onDelete: 'nullify'
})

// Many references
defineField.array({
  of: defineField.reference({ to: 'posts' })
})
```

**Reference integrity:**
- `nullify` — set to null when target deleted (default)
- `cascade` — delete this document when target deleted
- `restrict` — block deletion if referenced

**Codegen output:** References generate as typed unions:
```ts
// Polymorphic reference generates:
author: { _type: 'reference'; _ref: string; collection: 'users' } | null
```

### Localization (i18n)

Localization is a **field-level property**, not a document wrapper. This is the Sanity insight — some fields are translated, some are universal (e.g., a slug is the same in every language, a title is translated).

```ts
defineCollection({
  fields: {
    title: defineField.string({ localized: true }),    // per-locale
    slug: defineField.slug({ localized: false }),      // universal
    hero: defineField.image({ localized: true }),       // different image per locale
  },
})
```

**Storage model:** Localized fields store `{ "en": "Hello", "fr": "Bonjour" }`. Universal fields store `"Hello"`.

**API query:** `?locale=fr` returns merged document (localized fields resolved to `fr`, universal fields as-is). `?locale=all` returns the raw structure.

**Editor UI:** Locale switcher in the toolbar. When editing a localized field, only the active locale value is shown/edited.

### Conditional Fields

Show/hide a field based on a sibling's value. Purely a **presentation concern** — the value is always stored, just hidden from the editor UI.

```ts
defineField.string({
  name: 'Headline',
})
defineField.image({
  name: 'Background Image',
  conditional: {
    field: 'heroType',      // sibling field path
    operator: 'eq',
    value: 'image',         // only show when heroType === 'image'
  },
})
```

**Frontend impact:** Conditional fields don't affect the data model. The bridge only annotates visible fields. If a field becomes visible due to a condition change, the bridge re-scans.

### Objects (Inline Groups)

Group fields without a separate collection:

```ts
defineField.object({
  name: 'Address',
  fields: {
    street: defineField.string(),
    city: defineField.string(),
    country: defineField.string(),
  },
})
```

Objects nest arbitrarily. Codegen produces nested interfaces. The editor renders them as a collapsible group in the inspector.

### Arrays

Ordered, homogeneous lists. The universal "repeatable" primitive:

```ts
defineField.array({
  name: 'Tags',
  of: defineField.string(),
  validation: [{ type: 'itemsMin', value: 1 }, { type: 'itemsMax', value: 10 }],
})

// Array of complex types
defineField.array({
  name: 'Sections',
  of: defineField.object({
    fields: {
      heading: defineField.string(),
      body: defineField.text(),
    },
  }),
})
```

**Editor UX:** Arrays have add/remove/reorder controls. Reordering is drag-based in the inspector. When the array contains blocks, reordering is visual on-page (see Block Composition spec).

### The `blocks` Field (Dynamic Zones)

The typed union. The heart of page building. Fully specified in Proposal 05, but the field definition:

```ts
defineField.blocks({
  name: 'Content',
  of: [
    blocks.define('hero', {
      headline: defineField.string(),
      background: defineField.image(),
    }),
    blocks.define('gallery', {
      images: defineField.array({ of: defineField.image() }),
    }),
    blocks.define('text', {
      body: defineField.blockText(),
    }),
    blocks.define('feature', {
      // can reference a reusable block instance
      ref: defineField.reference({ to: 'blocks' }),
    }),
  ],
})
```

**Codegen output:**
```ts
content: Array<
  | { _type: 'hero'; _key: 'a1b2'; headline: string; background: Image }
  | { _type: 'gallery'; _key: 'c3d4'; images: Image[] }
  | { _type: 'text'; _key: 'e5f6'; body: BlockText }
  | { _type: 'feature'; _key: 'g7h8'; ref: Reference }
>
```

**`_key`** — every block instance gets a stable unique key (for React keys, DOM identity, drag reordering, and bridge field targeting).

### BlockText (Structured Rich Text)

Not HTML. A structured tree that renders to any output:

```ts
type BlockText = Block[]
type Block = {
  _type: 'block'
  style: 'h1' | 'h2' | 'h3' | 'normal' | 'blockquote'
  children: Span[]
  listItem?: 'bullet' | 'number'
  level?: number
  markDefs?: MarkDef[]
}
type Span = {
  _type: 'span'
  text: string
  marks: ('strong' | 'em' | 'code' | 'underline' | string)[]
    // string = reference to markDefs (e.g., link)
}
type MarkDef = {
  _key: string
  _type: 'link'
  href: string
  target?: string
}
```

**Why structured, not HTML:** Portable across renderers, queryable, transformable, safe. The editor renders it as a structured text field (not a free canvas). The bridge can edit it inline (click a text block → edit in place, character by character) or open it in the inspector for structural editing.

### Image Field (Deep)

Images carry metadata beyond the file:

```ts
defineField.image({
  name: 'Hero',
  crops: [
    { name: 'og', aspectRatio: '16:9' },
    { name: 'thumbnail', width: 400 },
  ],
  hotspot: true,        // focal point for smart cropping
  altRequired: true,
})

// Generated type:
type Image = {
  _type: 'image'
  asset: Reference        // → assets collection
  crop?: { top: number; bottom: number; left: number; right: number }
  hotspot?: { x: number; y: number; height: number; width: number }
  alt: string
}
```

### Link Field

```ts
defineField.link({
  name: 'CTA',
  enableTargetBlank: true,
  enableNoFollow: true,
})

// Generated type:
type Link = {
  _type: 'link'
  type: 'internal' | 'external' | 'email'
  reference?: Reference    // internal
  url?: string             // external
  email?: string
  target?: '_blank' | '_self'
  rel?: string
}
```

## API Surface

```ts
// Field factory functions (all on defineField)
defineField.string(config?)  → StringField
defineField.text(config?)    → TextField
defineField.number(config?)  → NumberField
defineField.boolean(config?) → BooleanField
defineField.date(config?)    → DateField
defineField.datetime(config?) → DateTimeField
defineField.email(config?)   → EmailField
defineField.url(config?)     → UrlField
defineField.slug(config?)    → SlugField
defineField.image(config?)   → ImageField
defineField.file(config?)    → FileField
defineField.link(config?)    → LinkField
defineField.geopoint(config?) → GeopointField
defineField.blockText(config?) → BlockTextField
defineField.object(config?)  → ObjectField
defineField.array(config?)   → ArrayField
defineField.blocks(config?)  → BlocksField
defineField.reference(config?) → ReferenceField
```

## Acceptance Criteria
- [ ] All 18 field types define, validate, and serialize correctly
- [ ] Schema validation catches: missing required, wrong type, regex fail, unique violation
- [ ] Localized fields store per-locale values; API resolves by `?locale=`
- [ ] Conditional fields hide/show in editor based on sibling value
- [ ] References enforce integrity on delete (nullify/cascade/restrict)
- [ ] Codegen produces correct TypeScript interfaces for every field type
- [ ] BlockText serializes to structured JSON, not HTML
- [ ] Image field stores crop + hotspot metadata alongside asset reference
- [ ] Objects nest arbitrarily with correct codegen output
- [ ] Arrays support min/max items validation and editor add/remove/reorder

## Decision Log

| Decision | Rationale | Status |
|----------|-----------|--------|
| 18 field types — complete set | Covers all content needs without JSON escape hatch | APPROVED |
| Localization at field level | Granularity — some fields translate, some don't | APPROVED |
| Conditional = presentation only | Value always stored, just hidden. Simpler mental model. | APPROVED |
| Structured blockText, not HTML | Portable, queryable, safe, transformable | APPROVED |
| `_key` on every block instance | Stable identity for React, DOM, drag, bridge targeting | APPROVED |
| References with integrity options | Real content has relationships; they need guarantees | APPROVED |
| Custom validation via named registry | Serializable, server-executable, not arbitrary code | APPROVED |
| Hotspot + crop on image field | Production image handling needs both | APPROVED |

## Open Questions
- **BlockText inline editing depth at v1** — full inline (character-level) or block-level only?
- **Slug auto-generation** — synchronous (derived) or stored field with debounce?
- **Geopoint editor** — map picker at v1, or lat/lng inputs?
