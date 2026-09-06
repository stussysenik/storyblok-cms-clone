# Proposal: Visual Editing Wire Protocol

## Status
DRAFT

## Context
The magic of visual editing is the real-time connection between the **editor iframe** and the **live page**. Storyblok calls this the "bridge," Sanity uses "stega" + overlays, Payload uses `postMessage` + a React provider. This proposal defines the exact wire protocol — the messages, sequences, and state machine that make visual editing work. This is the most critical spec to get right: if the protocol is clean, everything else is easy. If it's messy, every feature fights it.

## Goal
A wire protocol where:
1. **The editor and page are fully decoupled** — they only communicate via `postMessage`
2. **Messages are typed and versioned** — no ambiguity, no stringly-typed events
3. **Optimistic updates feel instant** — the page updates before the server confirms
4. **Conflicts are handled gracefully** — rollback on error, warn on stale state
5. **The protocol is debuggable** — every message is loggable, inspectable

## Non-Goals
- **No SharedArrayBuffer / SharedWorker** — `postMessage` is sufficient and cross-origin-safe.
- **No CRDT at v1** — we don't need real-time collaborative editing yet. Optimistic + rollback covers single-editor.
- **No binary protocol** — JSON messages only. Debuggable, human-readable.

## Technical Architecture

### Transport: `postMessage`

The editor runs in an iframe (or popup window). The bridge runs in the parent page. They communicate via the browser's [`postMessage` API](https://developer.mozilla.org/en-US/docs/Web/API/Window/postMessage):

```
┌─────────────────────────────────────────┐
│  PARENT PAGE (the live frontend)         │
│  ┌───────────────────────────────────┐  │
│  │  @cms/bridge (vanilla TS)         │  │
│  │  - scans DOM                      │  │
│  │  - renders overlays               │  │
│  │  - applies optimistic updates     │  │
│  │  - sends/receives postMessage     │  │
│  └───────────────┬───────────────────┘  │
│                  │ postMessage           │
│  ┌───────────────▼───────────────────┐  │
│  │  Editor iframe                    │  │
│  │  - field inspector                │  │
│  │  - media library                  │  │
│  │  - document tree                  │  │
│  │  - publish controls               │  │
│  └───────────────────────────────────┘  │
└─────────────────────────────────────────┘
```

**Why `postMessage`:** Cross-origin safe, supported everywhere, no library, no WebSocket needed for editor↔page (WebSocket is for server↔page draft sync).

### Message Envelope

Every message follows a typed envelope:

```ts
interface ProtocolMessage {
  protocol: 'cms'
  version: '1'
  id: string              // unique message id (uuid)
  type: MessageType       // the message type
  timestamp: number       // Date.now()
  payload: unknown        // type-specific payload
}
```

**Message types** (bidirectional):

```
Page → Editor:
  :hover       — pointer entered a field
  :click       — field selected for editing
  :blur        — field deselected
  :navigate    — URL changed (client-side nav)
  :ready       — bridge initialized, DOM scanned
  :docchange   — document data changed (optimistic apply)
  :error       — something went wrong

Editor → Page:
  :select      — select a field (from document tree)
  :update      — apply a field value change
  :insert      — insert a new block
  :remove      — remove a block
  :move        — reorder a block
  :preview     — request draft preview
  :publish     — publish the document
  :undo        — undo last change
  :redo        — redo last change
```

### Connection Handshake

When the editor loads, it establishes a connection with the bridge:

```
1. Editor sends → { type: ':hello', payload: { editorUrl, supportedVersions: ['1'] } }
2. Bridge responds ← { type: ':hello-ok', payload: { pageUrl, documentId, fieldCount } }
3. Editor sends → { type: ':subscribe', payload: { documentId } }
4. Bridge responds ← { type: ':snapshot', payload: { document: DocumentData, fields: FieldMeta[] } }
```

**`:snapshot`** — the bridge sends the current document and a list of all annotated fields with their paths, types, and bounding rects. The editor uses this to render the document tree and enable click-to-select.

### Field Selection Flow

```
1. User hovers an element on the page
   → Bridge sends { type: ':hover', payload: { fieldPath, rect } }
   → Editor highlights the corresponding field in the inspector

2. User clicks the element
   → Bridge sends { type: ':click', payload: { fieldPath, fieldType, value } }
   → Editor opens the field widget, shows current value

3. User can also click a field in the document tree (editor → page)
   → Editor sends { type: ':select', payload: { fieldPath } }
   → Bridge scrolls to the element + draws selection outline
```

### Editing Flow (Optimistic Updates)

This is the core loop — the one that must feel instant:

```
1. User changes a field value in the editor
   → Editor sends { type: ':update', payload: { fieldPath, value, messageId } }

2. Bridge receives :update:
   a. Apply the change to local state (optimistic)
   b. Re-render the affected DOM (via onUpdate callback → app re-renders)
   c. Send { type: ':docchange', payload: { fieldPath, value, status: 'pending' } }
   d. PATCH /api/content/:collection/:id with the change

3a. API responds success:
   → Bridge sends { type: ':docchange', payload: { fieldPath, value, status: 'confirmed', version } }
   → WebSocket broadcasts to other subscribers (if any)

3b. API responds error:
   → Bridge reverts local state to previous value
   → Bridge sends { type: ':docchange', payload: { fieldPath, value: previousValue, status: 'reverted', error } }
   → Editor shows error message, restores previous value in the widget
```

**Optimistic state machine per field:**

```
          :update received
               │
               ▼
          ┌─────────┐
          │ PENDING  │ ← value applied locally, PATCH in flight
          └────┬────┘
               │
       ┌───────┴───────┐
       ▼               ▼
  ┌─────────┐    ┌──────────┐
  │CONFIRMED│    │ REVERTED  │ ← value rolled back, error shown
  └─────────┘    └──────────┘
```

### Block Operations

```
# Insert a block
Editor → { type: ':insert', payload: { afterKey, blockType, initial } }
Bridge → optimistic: append/render new block DOM → PATCH blocks array
Bridge → { type: ':docchange', payload: { blocks, status: 'pending'|'confirmed'|'reverted' } }

# Remove a block
Editor → { type: ':remove', payload: { blockKey } }
Bridge → optimistic: remove block DOM → PATCH blocks array

# Move a block
Editor → { type: ':move', payload: { blockKey, toIndex } }
Bridge → optimistic: reorder DOM (or re-render) → PATCH blocks array
```

**Block operations are optimistic too.** The bridge applies the change to the DOM immediately, then persists. On revert, the bridge restores the previous order.

### Undo/Redo

The bridge maintains an **undo stack** of document states (not DOM operations):

```ts
interface UndoStack {
  past: DocumentData[]      // previous states
  present: DocumentData     // current state
  future: DocumentData[]    // undone states (for redo)
}
```

**Undo behavior:**
1. User presses undo (or Ctrl+Z in editor)
2. Editor sends `{ type: ':undo' }`
3. Bridge pops `past` → becomes new `present`, old `present` → `future`
4. Bridge sends `{ type: ':docchange', payload: { document, status: 'pending' } }`
5. Bridge PATCHes the full document (or the delta — configurable)

**Undo granularity:** Per-document, not per-field. Each `:update` pushes the previous `present` onto `past`. This is simpler than per-field undo and matches content editor expectations.

**Stack depth:** Configurable (default: 50). Prevents unbounded memory growth.

### WebSocket Integration (Server ↔ Bridge)

The WebSocket connection is separate from the postMessage protocol. It handles **server-pushed changes** (e.g., another editor, scheduled publish):

```
Server → Bridge (WebSocket):
  { type: 'draft.updated', payload: { documentId, collection, data, version } }
  { type: 'document.published', payload: { documentId, version } }
  { type: 'document.unpublished', payload: { documentId } }
  { type: 'conflict', payload: { documentId, serverVersion } }
```

**Draft update flow:**
1. Any client (editor or API) updates a draft
2. Server broadcasts `draft.updated` via WebSocket
3. Bridge receives → compares with local state
4. If local state matches the update source → ignore (we already have it)
5. If local state differs → apply update → call `onUpdate` → page re-renders

**Conflict detection:**
- If the bridge has pending (unconfirmed) changes when a WebSocket update arrives → flag conflict
- Bridge sends `{ type: ':error', payload: { kind: 'conflict', fieldPath, localValue, serverValue } }`
- Editor shows conflict resolution UI: "Your change vs. server change — keep yours / theirs"

### Hover & Selection Overlays

The bridge renders these DOM overlays on the page:

```
Hover outline:
  - Dashed border (brand color) around the hovered element
  - Tooltip with field name + type (top-left corner)
  - Cursor: pointer (editable) or default (not annotated)

Selection outline:
  - Solid border (accent color) around the selected element
  - Field name badge (top-left, persistent)
  - Resize handles (for blocks, if applicable)

Block badge (for blocks):
  - Block type name (e.g., "Hero") on hover
  - Drag handle (left edge) on hover
  - Add block button (+) between blocks

Not-editable indicator:
  - Elements inside an annotated field that aren't themselves annotated
    show no outline (they're part of the parent field)
```

**Overlay implementation:** Pure DOM manipulation by the bridge. No framework. The bridge creates `<div>` elements positioned absolutely over the target elements (using `getBoundingClientRect()`). Overlays reposition on scroll/resize via `IntersectionObserver` + scroll listener.

### Scroll Synchronization

When the editor selects a field from the document tree, the page scrolls to it:

```
Editor → { type: ':select', payload: { fieldPath } }
Bridge  → find element by [data-cms-field="fieldPath"]
        → element.scrollIntoView({ behavior: 'smooth', block: 'center' })
        → draw selection outline
```

When the user clicks a field on the page, the editor scrolls the inspector to the corresponding field:

```
Bridge → { type: ':click', payload: { fieldPath } }
Editor  → find field widget by path
        → scroll inspector panel to it
        → highlight it
```

### Client-Side Navigation (SPA Support)

Single-page apps change content without a full page reload. The bridge detects this:

```
1. MutationObserver fires (DOM changed)
2. Bridge checks: are there data-cms-field attributes in the new DOM?
3. If yes → re-scan, re-annotate, re-render overlays
4. Bridge sends { type: ':navigate', payload: { url, documentId } }
5. Editor updates: URL bar, document tree, field availability
```

**`bridge.refresh()`** — the public API for apps that don't trigger MutationObserver (e.g., manual re-renders). Call it after client-side navigation completes.

### Error Handling

```ts
// Error types
type ProtocolError =
  | { kind: 'field_not_found', fieldPath: string }
  | { kind: 'type_mismatch', fieldPath: string, expected: string, received: string }
  | { kind: 'validation_failed', fieldPath: string, message: string }
  | { kind: 'conflict', fieldPath: string, localValue: unknown, serverValue: unknown }
  | { kind: 'network', message: string }
  | { kind: 'permission', message: string }

// Error message
{ type: ':error', payload: ProtocolError }
```

**Error display:** The bridge shows a non-blocking toast/notification. The editor shows inline field errors. The page never crashes — errors are caught and reported.

## API Surface

```ts
// Bridge public API (for app developers)
createBridge(config: {
  apiUrl: string
  onUpdate: (doc: DocumentData) => void       // re-render your app
  onSelect?: (sel: FieldSelection | void) => void
  onError?: (error: ProtocolError) => void
  enabled?: boolean
}) → BridgeInstance

interface BridgeInstance {
  destroy(): void
  refresh(): void                    // re-scan DOM after SPA nav
  enable(): void
  disable(): void
  getDocument(): DocumentData
  getUndoState(): { canUndo: boolean; canRedo: boolean }
}

// Internal: postMessage protocol (not for app developers)
// All messages follow ProtocolMessage envelope (see above)
```

## Acceptance Criteria
- [ ] Handshake completes: `:hello` → `:hello-ok` → `:subscribe` → `:snapshot`
- [ ] Field hover sends `:hover` with correct rect; editor highlights field
- [ ] Field click sends `:click` with value; editor opens widget
- [ ] Editor `:select` scrolls page to element + draws outline
- [ ] Field update applies optimistically, then confirms (or reverts on error)
- [ ] Revert restores previous value + shows error in editor
- [ ] Block insert/remove/move apply optimistically + persist
- [ ] Undo/redo works per-document (50 levels)
- [ ] WebSocket `draft.updated` applies to bridge → page re-renders
- [ ] Conflict detection flags when local pending + server update collide
- [ ] MutationObserver triggers re-scan after SPA navigation
- [ ] `bridge.refresh()` re-scans and re-annotates
- [ ] Overlays reposition on scroll/resize without jitter
- [ ] Errors are caught, reported, never crash the page
- [ ] Protocol messages are loggable (for debugging)

## Decision Log

| Decision | Rationale | Status |
|----------|-----------|--------|
| `postMessage` as transport | Cross-origin safe, no library, no WebSocket | APPROVED |
| Typed message envelope with version | Extensible, debuggable, no ambiguity | APPROVED |
| Optimistic updates with revert | Feels instant; rollback on error | APPROVED |
| Per-document undo stack (not per-field) | Simpler; matches editor expectations | APPROVED |
| Overlays via absolute-positioned DOM | Framework-agnostic, works on any rendered HTML | APPROVED |
| MutationObserver for SPA nav detection | No framework coupling; catches any DOM change | APPROVED |
| WebSocket separate from postMessage | Editor↔page ≠ server↔page; different concerns | APPROVED |
| Conflict detection (not resolution) at v1 | Warn editors; don't auto-merge | APPROVED |

## Open Questions
- **Overlay positioning** — absolute divs vs. SVG overlay layer? (leaning: absolute divs, simpler)
- **Undo granularity** — per-document is simple but coarse; is per-field worth it later?
- **How does the bridge handle iframes within the page?** (leaning: skip iframes at v1, document the limitation)
- **Should the protocol be serializable to a log file for replay/debugging?** (leaning: yes, valuable for debugging)
