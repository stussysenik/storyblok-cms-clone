# Proposal: Extensibility — Custom Fields, Validation & Lifecycle Hooks

## Status
DRAFT

## Context
No CMS can anticipate every need. The best ones (Sanity's custom input components, Payload's custom field types, Storyblok's apps/marketplace) provide escape hatches for developers to extend the system. This proposal defines the extensibility surface: custom field types, custom validation, lifecycle hooks (beforeSave, afterPublish), and custom editor components. The goal is a core that's small and complete, with clean seams for anything beyond it.

## Goal
An extensibility system where:
1. **Custom field types plug in** — a developer can add a `color-picker` or `map` field without touching core
2. **Custom validation is first-class** — beyond built-in rules, run your own logic
3. **Lifecycle hooks let you react** — do something before save, after publish, on delete
4. **Custom editor components slot in** — replace the default text input with a rich one
5. **Extensions are co-located** — they live in the project, not in a separate plugin registry

## Non-Goals
- **No plugin marketplace at v1** — extensions are project-local, not installable packages. A marketplace is a future platform play.
- **No third-party extension sandboxing** — extensions run in the same process as the CMS. No isolation. Trust your code.
- **No runtime extension loading at v1** — extensions are registered at boot (in config). Hot-reloading extensions is future.

## Technical Approach

### Custom Field Types

A custom field type is a **serializable definition** that plugs into the schema system:

```ts
// extensions/color-field.ts
import { defineFieldType } from '@cms/schema'

export const colorField = defineFieldType({
  name: 'color',
  // Validation: is the value a valid color?
  validate: (value: unknown) => {
    if (typeof value !== 'string') return 'Must be a string'
    if (!/^#[0-9a-f]{6}$/i.test(value)) return 'Must be a hex color (#rrggbb)'
    return true  // valid
  },
  // Default value when a new document is created
  defaultValue: '#000000',
  // Sanitize/normalize on save
  sanitize: (value: string) => value.toLowerCase(),
})
```

**Register custom fields in config:**

```ts
// cms.config.ts
import { colorField } from './extensions/color-field'

export default defineConfig({
  collections: { ... },
  fields: { color: colorField },
})
```

**Use in schema:**

```ts
// Now available as defineField.color()
defineCollection({
  fields: {
    brandColor: defineField.color({ name: 'Brand Color' }),
  },
})
```

**Custom field editor component:**

The field type declares which editor component renders it:

```ts
export const colorField = defineFieldType({
  name: 'color',
  validate: ...,
  // Editor component (React — the editor is React-based)
  components: {
    Input: ColorPickerInput,        // the field input in the inspector
    Preview: ColorSwatch,           // inline preview (optional)
  },
})
```

**Editor component contract:**

```ts
// The custom input receives these props:
interface CustomFieldInputProps<T> {
  value: T
  onChange: (value: T) => void
  field: FieldDefinition           // the field's schema config
  document: DocumentData           // the parent document
  disabled: boolean                // read-only (ACL)
  error: string | null             // validation error
}

// ColorPickerInput example:
function ColorPickerInput({ value, onChange, disabled }: ColorFieldInputProps) {
  return (
    <input
      type="color"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      disabled={disabled}
    />
  )
}
```

### Custom Validation

Beyond built-in rules (`min`, `max`, `regex`), custom validation functions run on save:

```ts
// extensions/validation.ts
import { defineValidation } from '@cms/schema'

export const isAvailable = defineValidation({
  name: 'isAvailable',
  // Run on the server (serialized to the validation registry)
  run: async (value: string, context: ValidationContext) => {
    const existing = await context.db.query(
      'SELECT id FROM pages WHERE slug = ? AND id != ?',
      [value, context.documentId]
    )
    return existing ? 'Slug is already taken' : true
  },
})
```

**Validation context provides:**
```ts
interface ValidationContext {
  documentId: string
  collection: string
  db: DatabaseAdapter           // query the database
  req: Request                  // the HTTP request (for auth info)
}
```

**Register in config:**
```ts
export default defineConfig({
  collections: { ... },
  validations: { isAvailable },
})
```

**Use in schema:**
```ts
defineField.slug({
  from: 'title',
  validation: [
    { type: 'fn', name: 'isAvailable', message: 'Slug is taken' },
  ],
})
```

**Validation timing:**
- **On blur** (in editor): runs synchronously for built-in rules, async for custom (with debounce)
- **On save**: runs all validation (sync + async). Blocks save if any fail.
- **On publish**: runs all validation. Blocks publish if any fail.

### Lifecycle Hooks

Hooks let you run logic at key moments in the document lifecycle:

```ts
import { defineHook } from '@cms/server'

// Before a document is saved (create or update)
const slugFormatter = defineHook({
  event: 'beforeSave',
  handler: async (ctx: HookContext) => {
    const { document, collection } = ctx
    if (collection === 'pages' && document.title && !document.slug) {
      document.slug = slugify(document.title)  // mutate in place
    }
    return document  // return modified document
  },
})

// After a document is published
const clearCacheOnPublish = defineHook({
  event: 'afterPublish',
  handler: async (ctx: HookContext) => {
    const { document, collection } = ctx
    await fetch(`https://yoursite.com/api/revalidate?path=/${document.slug}`)
  },
})

// After a document is deleted
const cleanupAssets = defineHook({
  event: 'afterDelete',
  handler: async (ctx: HookContext) => {
    const { document } = ctx
    // Remove orphaned assets that were only referenced by this doc
    for (const ref of findAssetRefs(document)) {
      const stillReferenced = await ctx.db.query(
        'SELECT id FROM documents WHERE data @> ?', [{ _ref: ref }]
      )
      if (!stillReferenced) await ctx.storage.delete(ref)
    }
  },
})
```

**Hook events:**

| Event | When | Can mutate? | Can block? |
|-------|------|-------------|------------|
| `beforeSave` | Before any save (create/update) | Yes (return modified doc) | Yes (throw to block) |
| `beforePublish` | Before publishing | Yes | Yes |
| `afterPublish` | After successful publish | No | No (async, fire-and-forget) |
| `beforeDelete` | Before deletion | No | Yes (throw to block) |
| `afterDelete` | After successful deletion | No | No |
| `afterCreate` | After first save of a new doc | No | No |

**Hook context:**
```ts
interface HookContext {
  document: DocumentData
  collection: string
  action: 'create' | 'update' | 'delete' | 'publish'
  user: { id: string; role: string } | null
  db: DatabaseAdapter
  storage: StorageAdapter
  req: Request
}
```

**Hook execution order:** Multiple hooks for the same event run in registration order. If one throws, subsequent hooks for that event are skipped and the action is blocked.

### Custom Editor Components

Replace the default field input with a custom React component:

```ts
// extensions/rich-text-input.tsx
import { defineEditorComponent } from '@cms/editor'

export const tiptapEditor = defineEditorComponent({
  name: 'tiptap-editor',
  // Which field types this component handles
  forTypes: ['blockText'],
  // The component
  component: TiptapInput,
})

function TiptapInput({ value, onChange, field, disabled }: CustomFieldInputProps<BlockText>) {
  const editor = useEditor({
    extensions: [StarterKit],
    content: value,
    onUpdate: ({ editor }) => { onChange(editor.getJSON()) },
  })
  return <EditorContent editor={editor} disabled={disabled} />
}
```

**Register in config:**
```ts
export default defineConfig({
  collections: { ... },
  editor: {
    components: {
      'blockText': tiptapEditor,  // override the default blockText input
    },
  },
})
```

**Editor component slots:**

| Slot | Purpose |
|------|---------|
| `field.Input` | The field input in the inspector (most common override) |
| `field.Preview` | Inline preview of the field value |
| `document.Header` | Custom header above the document editor |
| `document.Sidebar` | Custom panel in the sidebar |
| `toolbar.Action` | Custom action button in the toolbar |

### Custom API Routes

For needs that go beyond the content API:

```ts
// extensions/api.ts
import { defineRoute } from '@cms/server'

export const searchRoute = defineRoute({
  method: 'GET',
  path: '/api/search',
  handler: async (req, ctx) => {
    const q = req.query.q as string
    const results = await ctx.db.search(q)  // custom search logic
    return { results }
  },
})
```

**Register in config:**
```ts
export default defineConfig({
  collections: { ... },
  routes: [searchRoute],
})
```

### Extension Bundling

All extensions live in the project and are imported in `cms.config.ts`. There's no separate build step — the CMS server imports them at boot:

```ts
// cms.config.ts — the single registration point
import { colorField } from './extensions/color-field'
import { isAvailable } from './extensions/validation'
import { slugFormatter } from './extensions/hooks'
import { tiptapEditor } from './extensions/rich-text-input'

export default defineConfig({
  collections: { pages, posts },
  fields: { color: colorField },
  validations: { isAvailable },
  hooks: [slugFormatter],
  editor: { components: { blockText: tiptapEditor } },
})
```

**Why no plugin registry at v1:** Project-local extensions are simpler, type-safe, and debuggable. A registry/marketplace is a future platform concern. Start with "it's just code in your project."

## API Surface

```ts
// Custom field type
defineFieldType<T>(config: {
  name: string
  validate: (value: unknown) => true | string
  defaultValue?: T
  sanitize?: (value: T) => T
  components?: { Input: ComponentType; Preview?: ComponentType }
}) → FieldType<T>

// Custom validation
defineValidation(config: {
  name: string
  run: (value: unknown, ctx: ValidationContext) => Promise<true | string>
}) → Validation

// Lifecycle hooks
defineHook(config: {
  event: 'beforeSave' | 'afterPublish' | 'beforeDelete' | ...
  handler: (ctx: HookContext) => Promise<DocumentData | void>
}) → Hook

// Custom editor component
defineEditorComponent(config: {
  name: string
  forTypes: string[]
  component: ComponentType<CustomFieldInputProps>
}) → EditorComponent

// Custom API route
defineRoute(config: {
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE'
  path: string
  handler: (req: Request, ctx: HookContext) => Promise<unknown>
}) → Route
```

## Acceptance Criteria
- [ ] Custom field type (`color`) validates, sanitizes, and stores correctly
- [ ] Custom field renders its custom editor component in the inspector
- [ ] Custom validation (`isAvailable`) runs on blur (async) and on save
- [ ] `beforeSave` hook can modify the document before persistence
- [ ] `afterPublish` hook fires after successful publish
- [ ] `beforeDelete` hook can block deletion
- [ ] Hooks execute in registration order; throwing blocks the action
- [ ] Custom editor component (tiptap) replaces default for `blockText`
- [ ] Custom API route is accessible and receives context
- [ ] All extensions register via `cms.config.ts` (single source of truth)
- [ ] Custom field type generates correct TypeScript types via codegen

## Decision Log

| Decision | Rationale | Status |
|----------|-----------|--------|
| Extensions are project-local | Simple, type-safe, debuggable; no registry needed at v1 | APPROVED |
| Custom fields via `defineFieldType` | Composable with built-in fields; same schema API | APPROVED |
| Validation context provides DB access | Async validation needs data (uniqueness checks) | APPROVED |
| Lifecycle hooks with mutable `beforeSave` | Enables derived fields (slug from title), side effects | APPROVED |
| Custom editor components via React | The editor is React; components slot in naturally | APPROVED |
| `cms.config.ts` is the single registration point | One place to look; no discovery/magic | APPROVED |
| No plugin sandboxing | Extensions are trusted code; same process | APPROVED |
| Hooks can block actions (throw) | Safety: prevent invalid state, enforce invariants | APPROVED |

## Open Questions
- **Custom field codegen** — how does a custom field type tell codegen what TypeScript type to emit? (leaning: `defineFieldType` includes a `typescript: () => string` or `zod: () => ZodType`)
- **Hook error handling** — if `afterPublish` throws, do we care? (leaning: log but don't fail the publish)
- **Editor component bundling** — the editor is a separate bundle; how do custom components get bundled in? (leaning: dynamic import from the project at boot)
