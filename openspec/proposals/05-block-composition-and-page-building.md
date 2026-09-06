# Proposal: Block Composition & Page Building

## Status
DRAFT

## Context
The block model is what makes a CMS feel like a **page builder** rather than a form. Storyblok's visual page builder, Sanity's Portable Text, and the block-based approach across the industry all converge on one insight: **pages are trees of typed, editable components**. This proposal defines the block composition system — how blocks are defined, rendered, edited in context, reordered, nested, and reused. This is the heart of the visual editing experience.

## Goal
A block system where:
1. **Blocks are typed components** — each block is a schema + a render function
2. **Pages are block trees** — a page document has a `blocks` field that's an ordered array
3. **Editing is in-context** — click a block on the page, edit its fields right there
4. **Reordering is visual** — drag blocks on the page, not in a list
5. **Blocks nest** — a block can contain other blocks (sections with columns)
6. **Blocks are reusable** — define once, reference across pages

## Non-Goals
- **No free-form layout at v1** — no absolute positioning, no CSS grid editor. Blocks flow in a column. Layout blocks (columns, tabs, accordion) provide structure.
- **No visual CSS editing** — no "change this color" or "adjust padding" in the editor. Styling is code. Content is content.
- **No AI-generated blocks at v1** — blocks are developer-defined. AI-assisted content is future.

## Technical Approach

### Block Definition

A block is a **named, typed component** defined in the schema:

```ts
// schema/blocks.ts
import { blocks } from '@cms/schema'

export const heroBlock = blocks.define('hero', {
  headline: defineField.string({ required: true }),
  subheadline: defineField.text(),
  background: defineField.image({ hotspot: true }),
  cta: defineField.link(),
})

export const galleryBlock = blocks.define('gallery', {
  title: defineField.string(),
  images: defineField.array({ of: defineField.image() }),
  layout: defineField.string({
    options: ['grid', 'masonry', 'carousel'],
  }),
})

export const textBlock = blocks.define('text', {
  body: defineField.blockText(),
})
```

**Block identity:** Each block instance in a document gets a `_type` (the block name) and a `_key` (unique within the array). Together they form a stable identity: `{ _type: 'hero', _key: 'a1b2c3' }`.

### Block Rendering

The developer maps block types to render functions. This is the **only coupling** between the CMS and the frontend:

```tsx
// blocks/render.tsx (frontend code)
import type { Block } from './types'

const blockComponents = {
  hero: ({ fields }) => (
    <section className="hero">
      <h1 {...field(fields, 'headline')}>{fields.headline}</h1>
      {fields.background && <img {...field(fields, 'background')} />}
    </section>
  ),
  gallery: ({ fields }) => <Gallery {...fields} />,
  text: ({ fields) => <article {...field(fields, 'body')} />,
} as const

// Render a page's blocks:
function RenderBlocks({ blocks }) {
  return blocks.map((block) => {
    const Component = blockComponents[block._type]
    return <Component key={block._key} fields={block} />
  })
}
```

**The bridge annotates** each rendered block with `data-cms-block="{_type}:{_key}"` and each field within it with `data-cms-field="{path}"`. This is how the bridge knows what's editable.

### Block Editing Flow

```
1. User hovers a block on the page
   → Bridge draws outline + block name badge (top-left)
   → Bridge shows drag handle (left edge)

2. User clicks inside a block
   → Bridge identifies the nearest data-cms-field
   → Sends { docId, fieldPath, fieldType, value } to editor via postMessage
   → Editor opens field inspector with the correct widget

3. User edits a field
   → Editor PATCHes the document via API
   → WebSocket broadcasts change
   → Bridge receives update → calls onUpdate → app re-renders
   → Block updates in place (no page reload)

4. User clicks a block's "add block" button (+)
   → Bridge shows insert position indicator
   → Editor shows block type picker
   → User selects type → new block inserted at position
   → Document updated → bridge re-renders
```

### Visual Reordering

Drag-and-drop reordering happens **on the page**, not in a list:

```
1. User grabs a block's drag handle
   → Bridge shows a "lifted" visual (opacity + shadow)
   → Other blocks show drop indicators between them

2. User drags over another position
   → Bridge highlights the drop target (line between blocks)

3. User drops
   → Bridge computes new order
   → PATCHes the blocks array with reordered items
   → Document updated → bridge re-renders in new order
```

**Implementation:** Use native HTML5 drag-and-drop (no library needed for v1). The bridge manages drag state and computes the new array order on drop.

**Touch support:** Native drag-and-drop doesn't work on touch. v1 supports mouse/trackpad. Touch reordering via long-press + drag is a future enhancement.

### Nested Blocks

Blocks can contain other blocks. This enables sections, columns, accordions:

```ts
export const sectionBlock = blocks.define('section', {
  children: defineField.blocks({
    of: ['hero', 'gallery', 'text', 'columns'],  // can nest recursively
  }),
})

export const columnsBlock = blocks.define('columns', {
  columns: defineField.array({
    of: defineField.object({
      fields: {
        width: defineField.number(),  // percentage
        content: defineField.blocks({ of: ['text', 'image', 'hero'] }),
      },
    }),
  }),
})
```

**Nesting rules:**
- A block type can reference itself (recursive) — but the editor enforces a max depth (default: 3) to prevent infinite recursion
- The bridge renders nested blocks with **indented outlines** (visual hierarchy)
- Dragging respects nesting — you can drag a block into/out of a container

**Codegen for nested blocks:**
```ts
// section block's children field:
children: Array<
  | { _type: 'hero'; _key: string; headline: string; ... }
  | { _type: 'columns'; _key: string; columns: Array<{ width: number; content: Array<...> }> }
  // ... etc
>
```

### Reusable Blocks (Shared Instances)

Define a block once, use it across multiple pages. Edit once, updates everywhere:

```ts
// schema/blocks.ts — define reusable blocks as their own collection
export const banners = defineCollection({
  name: 'banners',
  reusable: true,  // marks as a reusable block source
  fields: {
    headline: defineField.string(),
    background: defineField.image(),
    active: defineField.boolean(),
  },
})

// Reference a reusable block in a page
export const pageBlocks = blocks.define('bannerRef', {
  ref: defineField.reference({ to: 'banners' }),
})
```

**Editing a reusable block:**
- Clicking a referenced block in the page opens the **shared instance** in the inspector
- Editing it updates every page that references it
- The bridge shows a "shared" badge on reusable blocks (so editors know it's global)
- Optionally: "detach" to make a local copy (breaks the reference)

### Block Templates

Pre-configured block instances for common patterns:

```ts
// When adding a block, offer templates:
const heroTemplates = [
  {
    name: 'Default Hero',
    block: 'hero',
    initial: { headline: '', subheadline: '', background: null, cta: null },
  },
  {
    name: 'Hero with Background',
    block: 'hero',
    initial: { headline: 'Welcome', subheadline: '', background: null, cta: { type: 'external', url: '#' } },
  },
]
```

Templates are developer-defined (code), not user-created. They speed up content entry for common patterns.

### Block Validation

Block-level validation runs at the block instance level:

```ts
blocks.define('hero', {
  headline: defineField.string({ required: true, validation: [{ type: 'min', value: 3 }] }),
  background: defineField.image({ required: true }),
  // Block-level rule: if background is set, alt text is required
  $validate: (block) => {
    if (block.background && !block.background.alt) {
      return { field: 'background.alt', message: 'Alt text required when background is set' }
    }
  },
})
```

**Validation timing:** On field blur (immediate feedback) + on publish (blocking check).

### Bridge Block Annotations

The bridge adds these attributes to rendered blocks:

```html
<section data-cms-block="hero:a1b2c3" data-cms-doc="page_home">
  <h1 data-cms-field="page_home.blocks[a1b2c3].headline">Welcome</h1>
  <img data-cms-field="page_home.blocks[a1b2c3].background" src="..." />
  <a data-cms-field="page_home.blocks[a1b2c3].cta">Learn more</a>
</section>
```

**Field path format:** `{docId}.blocks[{_key}].{fieldName}` — unambiguous, parseable, stable across reordering (because `_key` is stable).

## API Surface

```ts
// Block definition
blocks.define(name: string, fields: FieldMap) → BlockType
blocks.union(types: BlockType[]) → BlockUnion

// Frontend rendering helper
field(fields: object, path: string) → { 'data-cms-field': string, 'data-cms-doc': string }

// Bridge block operations (internal)
bridge.moveBlock(docId, fromIndex, toIndex) → void
bridge.insertBlock(docId, index, blockType, initial?) → void
bridge.removeBlock(docId, key) → void
bridge.duplicateBlock(docId, key) → void

// Editor API
GET  /api/content/:collection/:id/blocks  → block tree (for document panel)
```

## Acceptance Criteria
- [ ] Blocks defined in schema render correctly via developer-provided render functions
- [ ] Bridge annotates blocks with `data-cms-block` and fields with `data-cms-field`
- [ ] Clicking a block field opens the editor inspector with correct widget
- [ ] Editing a block field updates the page in place (optimistic + WebSocket)
- [ ] Drag-and-drop reordering works on the page (mouse)
- [ ] Reordered blocks persist (PATCH with new array order)
- [ ] Nested blocks render with indented outlines in the bridge
- [ ] Nested block drag respects container boundaries
- [ ] Reusable blocks show "shared" badge; editing updates all references
- [ ] Block templates appear in the "add block" picker
- [ ] Block-level validation runs on blur and on publish
- [ ] Max nesting depth enforced (default 3)

## Decision Log

| Decision | Rationale | Status |
|----------|-----------|--------|
| Blocks = typed components (schema + render fn) | Developer controls rendering; CMS controls editing | APPROVED |
| `_key` per block instance | Stable identity across reordering, for React/DOM/bridge | APPROVED |
| Visual drag-and-drop reordering | The Storyblok insight — editing on the page is the product | APPROVED |
| Native HTML5 drag-and-drop | No library dependency; good enough for v1 | APPROVED |
| Nested blocks with max depth | Enables complex layouts without infinite recursion risk | APPROVED |
| Reusable blocks via reference collection | Edit-once-update-everywhere; the Sanity "references" pattern | APPROVED |
| Block templates (developer-defined) | Speeds up common patterns without a GUI template builder | APPROVED |
| Field path = `docId.blocks[_key].field` | Unambiguous, stable, parseable | APPROVED |
| No free-form layout at v1 | Column flow + layout blocks cover 95% of needs | APPROVED |

## Open Questions
- **Drag-and-drop library** — native HTML5 vs. a lightweight lib (like @dnd-kit)? Native is zero-dep but limited.
- **Block-level undo** — is undo per-field or per-block-operation? (leaning: per-document undo stack)
- **How does the "add block" button render?** — bridge injects it between blocks, or developer places it?
