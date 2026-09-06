// ─── Bridge Core ──────────────────────────────────────────────────────────────
// The vanilla TS visual editing bridge. From Proposals 01 + 08.
// Scans DOM, renders overlays, syncs via postMessage, applies optimistic updates.

import type {
  ProtocolMessage, FieldMeta, UpdatePayload, InsertPayload,
  RemovePayload, MovePayload, DocChangePayload, ErrorPayload,
  SelectPayload, HelloOkPayload, SnapshotPayload,
} from './protocol.js'

export interface BridgeConfig {
  apiUrl: string
  onUpdate: (doc: Record<string, unknown>) => void
  onSelect?: (selection: FieldSelection | null) => void
  onError?: (error: ErrorPayload) => void
  enabled?: boolean
}

export interface FieldSelection {
  docId: string
  fieldPath: string
  fieldType: string
  value: unknown
}

export interface BridgeInstance {
  destroy(): void
  refresh(): void
  enable(): void
  disable(): void
  getDocument(): Record<string, unknown>
  getUndoState(): { canUndo: boolean; canRedo: boolean }
}

export function createBridge(config: BridgeConfig): BridgeInstance {
  let enabled = config.enabled ?? isEditMode()
  let document: Record<string, unknown> = {}
  let selectedField: FieldSelection | null = null
  let hoveredElement: HTMLElement | null = null

  // Undo stack
  const past: Record<string, unknown>[] = []
  let present: Record<string, unknown> = {}
  const future: Record<string, unknown>[] = []
  const MAX_UNDO = 50

  // Pending optimistic updates
  const pendingUpdates = new Map<string, { previousValue: unknown; fieldPath: string }>()

  // WebSocket connection
  let ws: WebSocket | null = null

  // MutationObserver for SPA nav
  let mutationObserver: MutationObserver | null = null

  // Overlays
  let overlayContainer: HTMLDivElement | null = null
  let hoverOutline: HTMLDivElement | null = null
  let selectionOutline: HTMLDivElement | null = null

  // Editor iframe reference
  let editorIframe: HTMLIFrameElement | null = null

  // ─── Initialization ────────────────────────────────────────────────────

  function init() {
    if (!enabled) return

    scanDocument()
    setupOverlays()
    setupMutationObserver()
    connectWebSocket()
    sendMessage({
      type: ':ready',
      payload: { pageUrl: window.location.href, fieldCount: getFieldElements().length },
    })
  }

  /** Check if we're in edit mode (?edit=1 or ?preview=token) */
  function isEditMode(): boolean {
    const params = new URLSearchParams(window.location.search)
    return params.has('edit') || params.has('preview')
  }

  // ─── DOM Scanning ──────────────────────────────────────────────────────

  function getFieldElements(): HTMLElement[] {
    return Array.from(globalThis.document.querySelectorAll('[data-cms-field]')) as HTMLElement[]
  }

  function getBlockElements(): HTMLElement[] {
    return Array.from(globalThis.document.querySelectorAll('[data-cms-block]')) as HTMLElement[]
  }

  function scanDocument(): FieldMeta[] {
    if (!enabled) return []
    const fields: FieldMeta[] = []

    for (const el of getFieldElements()) {
      const fieldPath = el.getAttribute('data-cms-field')!
      const rect = el.getBoundingClientRect()
      const blockKey = el.getAttribute('data-cms-block') ?? undefined

      fields.push({
        path: fieldPath,
        type: el.getAttribute('data-cms-field-type') ?? 'string',
        rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height, top: rect.top, left: rect.left, bottom: rect.bottom, right: rect.right } as DOMRect,
        blockKey,
      })

      // Attach event listeners
      el.addEventListener('mouseenter', () => handleFieldHover(el, fieldPath))
      el.addEventListener('mouseleave', () => handleFieldUnhover(el))
      el.addEventListener('click', (e) => handleFieldClick(e, el, fieldPath))
    }

    return fields
  }

  // ─── Field Interactions ────────────────────────────────────────────────

  function handleFieldHover(el: HTMLElement, fieldPath: string) {
    if (!enabled) return
    hoveredElement = el
    showHoverOutline(el)
    sendMessage({ type: ':hover', payload: { fieldPath, rect: el.getBoundingClientRect() } })
  }

  function handleFieldUnhover(el: HTMLElement) {
    if (!enabled) return
    hoveredElement = null
    hideHoverOutline()
  }

  function handleFieldClick(e: Event, el: HTMLElement, fieldPath: string) {
    if (!enabled) return
    e.preventDefault()
    e.stopPropagation()

    const docId = el.getAttribute('data-cms-doc') ?? ''
    const fieldType = el.getAttribute('data-cms-field-type') ?? 'string'
    const value = getFieldValue(el)

    selectedField = { docId, fieldPath, fieldType, value }
    showSelectionOutline(el)

    sendMessage({ type: ':click', payload: { fieldPath, fieldType, value } })
    config.onSelect?.(selectedField)
  }

  function getFieldValue(el: HTMLElement): unknown {
    if (el instanceof HTMLImageElement) return el.src
    if (el instanceof HTMLAnchorElement) return { text: el.textContent, href: el.href }
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) return el.value
    return el.textContent
  }

  // ─── Overlays ──────────────────────────────────────────────────────────

  function setupOverlays() {
    const doc = globalThis.document
    overlayContainer = doc.createElement('div')
    overlayContainer.setAttribute('data-cms-overlay-container', '')
    overlayContainer.style.cssText = 'position:fixed;top:0;left:0;width:100%;height:100%;pointer-events:none;z-index:99999;'
    doc.body.appendChild(overlayContainer)

    hoverOutline = createOutline('rgba(59, 130, 246, 0.6)', 'dashed')
    selectionOutline = createOutline('rgba(59, 130, 246, 1)', 'solid')
  }

  function createOutline(color: string, style: string): HTMLDivElement {
    const outline = globalThis.document.createElement('div')
    outline.style.cssText = `
      position:absolute;border:2px ${style} ${color};pointer-events:none;
      transition:outline-offset 0.1s;box-shadow:0 0 0 1px rgba(255,255,255,0.5);
    `
    if (overlayContainer) overlayContainer.appendChild(outline)
    return outline
  }

  function showHoverOutline(el: HTMLElement) {
    if (!hoverOutline) return
    const rect = el.getBoundingClientRect()
    const scrollX = window.scrollX
    const scrollY = window.scrollY
    hoverOutline.style.display = 'block'
    hoverOutline.style.top = `${rect.top + scrollY - 2}px`
    hoverOutline.style.left = `${rect.left + scrollX - 2}px`
    hoverOutline.style.width = `${rect.width}px`
    hoverOutline.style.height = `${rect.height}px`

    // Add field name tooltip
    const fieldName = el.getAttribute('data-cms-field') ?? ''
    hoverOutline.setAttribute('data-field-name', fieldName)
  }

  function hideHoverOutline() {
    if (hoverOutline) hoverOutline.style.display = 'none'
  }

  function showSelectionOutline(el: HTMLElement) {
    if (!selectionOutline) return
    const rect = el.getBoundingClientRect()
    const scrollX = window.scrollX
    const scrollY = window.scrollY
    selectionOutline.style.display = 'block'
    selectionOutline.style.top = `${rect.top + scrollY - 2}px`
    selectionOutline.style.left = `${rect.left + scrollX - 2}px`
    selectionOutline.style.width = `${rect.width}px`
    selectionOutline.style.height = `${rect.height}px`

    // Scroll element into view if needed
    el.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }

  // ─── postMessage Communication ─────────────────────────────────────────

  function sendMessage(msg: Partial<ProtocolMessage>) {
    const message: ProtocolMessage = {
      protocol: 'cms',
      version: '1',
      id: crypto.randomUUID(),
      type: msg.type!,
      timestamp: Date.now(),
      payload: msg.payload!,
    }

    // Send to editor iframe if present
    if (editorIframe?.contentWindow) {
      editorIframe.contentWindow.postMessage(message, '*')
    }

    // Also listen to messages from editor
    window.addEventListener('message', handleEditorMessage)
  }

  function handleEditorMessage(event: MessageEvent) {
    const msg = event.data as ProtocolMessage
    if (msg.protocol !== 'cms' || msg.version !== '1') return

    switch (msg.type) {
      case ':hello':
        handleHello(msg.payload as HelloOkPayload)
        break
      case ':select':
        handleSelectFromEditor(msg.payload as SelectPayload)
        break
      case ':update':
        handleEditorUpdate(msg.payload as UpdatePayload)
        break
      case ':insert':
        handleBlockInsert(msg.payload as InsertPayload)
        break
      case ':remove':
        handleBlockRemove(msg.payload as RemovePayload)
        break
      case ':move':
        handleBlockMove(msg.payload as MovePayload)
        break
      case ':undo':
        undo()
        break
      case ':redo':
        redo()
        break
      case ':publish':
        handlePublish()
        break
    }
  }

  function handleHello(payload: HelloOkPayload) {
    sendMessage({ type: ':subscribe', payload: { documentId: payload.documentId ?? '' } })
  }

  // ─── Optimistic Updates ────────────────────────────────────────────────

  function handleEditorUpdate(payload: UpdatePayload) {
    // Save current state for undo
    pushUndo()

    // Optimistically apply the change
    const previousValue = setNestedValue(document, payload.fieldPath, payload.value)
    pendingUpdates.set(payload.messageId, { previousValue, fieldPath: payload.fieldPath })

    // Notify app to re-render
    config.onUpdate(document)

    // Confirm status
    sendMessage({
      type: ':docchange',
      payload: { fieldPath: payload.fieldPath, value: payload.value, status: 'pending' } as DocChangePayload,
    })

    // Persist via API
    persistUpdate(payload.fieldPath, payload.value)
      .then(() => {
        sendMessage({
          type: ':docchange',
          payload: { fieldPath: payload.fieldPath, value: payload.value, status: 'confirmed', version: Date.now() } as DocChangePayload,
        })
        pendingUpdates.delete(payload.messageId)
      })
      .catch((error: Error) => {
        // Revert
        setNestedValue(document, payload.fieldPath, previousValue)
        config.onUpdate(document)

        const errorPayload: ErrorPayload = {
          kind: 'network',
          message: error.message,
          fieldPath: payload.fieldPath,
        }
        sendMessage({ type: ':error', payload: errorPayload })
        config.onError?.(errorPayload)
        pendingUpdates.delete(payload.messageId)
      })
  }

  async function persistUpdate(fieldPath: string, value: unknown): Promise<void> {
    const docId = getDocumentId()
    const collection = getCollection()
    const patch = createNestedObject(fieldPath, value)

    await fetch(`${config.apiUrl}/api/content/${collection}/${docId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    })
  }

  // ─── Block Operations ──────────────────────────────────────────────────

  function handleBlockInsert(payload: InsertPayload) {
    pushUndo()
    const blocks = getBlocks()
    const newBlock = {
      _type: payload.blockType,
      _key: generateKey(),
      ...(payload.initial ?? {}),
    }

    if (payload.afterKey) {
      const idx = blocks.findIndex((b: any) => b._key === payload.afterKey)
      blocks.splice(idx + 1, 0, newBlock)
    } else {
      blocks.push(newBlock)
    }

    config.onUpdate(document)
    persistBlocks(blocks)
  }

  function handleBlockRemove(payload: RemovePayload) {
    pushUndo()
    const blocks = getBlocks()
    const idx = blocks.findIndex((b: any) => b._key === payload.blockKey)
    if (idx >= 0) blocks.splice(idx, 1)
    config.onUpdate(document)
    persistBlocks(blocks)
  }

  function handleBlockMove(payload: MovePayload) {
    pushUndo()
    const blocks = getBlocks()
    const fromIdx = blocks.findIndex((b: any) => b._key === payload.blockKey)
    if (fromIdx < 0) return

    const [moved] = blocks.splice(fromIdx, 1)
    const toIdx = Math.min(payload.toIndex, blocks.length)
    blocks.splice(toIdx, 0, moved)

    config.onUpdate(document)
    persistBlocks(blocks)
  }

  async function persistBlocks(blocks: any[]): Promise<void> {
    const docId = getDocumentId()
    const collection = getCollection()
    await fetch(`${config.apiUrl}/api/content/${collection}/${docId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ blocks }),
    })
  }

  // ─── Undo/Redo ────────────────────────────────────────────────────────

  function pushUndo() {
    past.push(JSON.parse(JSON.stringify(present)))
    if (past.length > MAX_UNDO) past.shift()
    future.length = 0
  }

  function undo() {
    if (past.length === 0) return
    future.push(JSON.parse(JSON.stringify(present)))
    present = past.pop()!
    document = present
    config.onUpdate(document)
  }

  function redo() {
    if (future.length === 0) return
    past.push(JSON.parse(JSON.stringify(present)))
    present = future.pop()!
    document = present
    config.onUpdate(document)
  }

  // ─── Selection from Editor ─────────────────────────────────────────────

  function handleSelectFromEditor(payload: SelectPayload) {
    const el = globalThis.document.querySelector(`[data-cms-field="${payload.fieldPath}"]`) as HTMLElement | null
    if (el) {
      showSelectionOutline(el)
      el.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }
  }

  // ─── WebSocket (Server → Bridge) ───────────────────────────────────────

  function connectWebSocket() {
    try {
      const wsUrl = config.apiUrl.replace(/^http/, 'ws') + '/api/live'
      ws = new WebSocket(wsUrl)

      ws.onmessage = (event) => {
        const msg = JSON.parse(event.data)
        if (msg.type === 'draft.updated') {
          // Only apply if we don't have pending local changes
          if (pendingUpdates.size === 0) {
            document = msg.payload.data
            config.onUpdate(document)
          } else {
            // Conflict detected
            const errorPayload: ErrorPayload = {
              kind: 'conflict',
              message: 'Server update conflicts with local pending changes',
            }
            sendMessage({ type: ':error', payload: errorPayload })
            config.onError?.(errorPayload)
          }
        }
      }

      ws.onclose = () => {
        // Reconnect after delay
        setTimeout(connectWebSocket, 3000)
      }
    } catch {
      // WebSocket not available — polling fallback could go here
    }
  }

  // ─── MutationObserver (SPA Navigation) ─────────────────────────────────

  function setupMutationObserver() {
    mutationObserver = new MutationObserver((mutations) => {
      // Check if DOM changed significantly
      const hasNewFields = mutations.some(m => {
        const nodes: Node[] = []
        for (let i = 0; i < m.addedNodes.length; i++) {
          nodes.push(m.addedNodes[i]!)
        }
        return nodes.some(node =>
          node instanceof HTMLElement && (
            node.hasAttribute('data-cms-field') ||
            node.querySelector('[data-cms-field]') !== null
          )
        )
      })

      if (hasNewFields) {
        refresh()
      }
    })

    mutationObserver.observe(globalThis.document.body, { childList: true, subtree: true })
  }

  // ─── Helpers ───────────────────────────────────────────────────────────

  function getDocumentId(): string {
    return globalThis.document.querySelector('[data-cms-doc]')?.getAttribute('data-cms-doc') ?? ''
  }

  function getCollection(): string {
    return globalThis.document.querySelector('[data-cms-collection]')?.getAttribute('data-cms-collection') ?? ''
  }

  function getBlocks(): any[] {
    return (document as any).blocks ?? []
  }

  function setNestedValue(obj: Record<string, unknown>, path: string, value: unknown): unknown {
    const parts = path.split('.')
    let current: any = obj
    for (let i = 0; i < parts.length - 1; i++) {
      current = current[parts[i]]
    }
    const key = parts[parts.length - 1]
    const previous = current[key]
    current[key] = value
    return previous
  }

  function createNestedObject(path: string, value: unknown): Record<string, unknown> {
    const parts = path.split('.')
    const result: Record<string, unknown> = {}
    let current = result
    for (let i = 0; i < parts.length - 1; i++) {
      current[parts[i]] = {}
      current = current[parts[i]] as Record<string, unknown>
    }
    current[parts[parts.length - 1]] = value
    return result
  }

  function generateKey(): string {
    return Array.from(crypto.getRandomValues(new Uint8Array(4)))
      .map(b => b.toString(16).padStart(2, '0'))
      .join('')
  }

  async function handlePublish(): Promise<void> {
    const docId = getDocumentId()
    const collection = getCollection()
    await fetch(`${config.apiUrl}/api/content/${collection}/${docId}/publish`, { method: 'POST' })
  }

  // ─── Public API ────────────────────────────────────────────────────────

  function refresh() {
    scanDocument()
    sendMessage({
      type: ':navigate',
      payload: { url: window.location.href, documentId: getDocumentId() },
    })
  }

  function destroy() {
    mutationObserver?.disconnect()
    ws?.close()
    overlayContainer?.remove()
    window.removeEventListener('message', handleEditorMessage)
  }

  function enable() {
    enabled = true
    init()
  }

  function disable() {
    enabled = false
    hideHoverOutline()
    if (selectionOutline) selectionOutline.style.display = 'none'
  }

  // ─── Start ─────────────────────────────────────────────────────────────

  init()

  return {
    destroy,
    refresh,
    enable,
    disable,
    getDocument: () => document,
    getUndoState: () => ({ canUndo: past.length > 0, canRedo: future.length > 0 }),
  }
}
