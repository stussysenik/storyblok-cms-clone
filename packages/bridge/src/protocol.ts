// ─── Wire Protocol Types ─────────────────────────────────────────────────────
// From Proposal 08. The postMessage protocol between bridge and editor.

/** Message envelope — every message follows this shape */
export interface ProtocolMessage {
  protocol: 'cms'
  version: '1'
  id: string
  type: MessageType
  timestamp: number
  payload: unknown
}

/** Page → Editor messages */
export type PageToEditorType =
  | ':hover'       // pointer entered a field
  | ':click'       // field selected for editing
  | ':blur'        // field deselected
  | ':navigate'    // URL changed (client-side nav)
  | ':ready'       // bridge initialized, DOM scanned
  | ':docchange'   // document data changed (optimistic apply)
  | ':error'       // something went wrong

/** Editor → Page messages */
export type EditorToPageType =
  | ':hello'       // handshake init
  | ':hello-ok'    // handshake response
  | ':subscribe'   // subscribe to document
  | ':snapshot'    // full document + field metadata
  | ':select'      // select a field (from document tree)
  | ':update'      // apply a field value change
  | ':insert'      // insert a new block
  | ':remove'      // remove a block
  | ':move'        // reorder a block
  | ':preview'     // request draft preview
  | ':publish'     // publish the document
  | ':undo'        // undo last change
  | ':redo'        // redo last change
  | ':docchange'   // document update confirmation/revert

export type MessageType = PageToEditorType | EditorToPageType

// ─── Message Payloads ────────────────────────────────────────────────────────

export interface HelloPayload {
  editorUrl?: string
  supportedVersions: string[]
}

export interface HelloOkPayload {
  pageUrl: string
  documentId: string | null
  fieldCount: number
}

export interface SubscribePayload {
  documentId: string
}

export interface SnapshotPayload {
  document: Record<string, unknown>
  fields: FieldMeta[]
}

export interface FieldMeta {
  path: string
  type: string
  rect: DOMRect
  blockKey?: string
  blockType?: string
}

export interface SelectPayload {
  fieldPath: string
}

export interface UpdatePayload {
  fieldPath: string
  value: unknown
  messageId: string
}

export interface InsertPayload {
  afterKey: string | null
  blockType: string
  initial?: Record<string, unknown>
}

export interface RemovePayload {
  blockKey: string
}

export interface MovePayload {
  blockKey: string
  toIndex: number
}

export interface DocChangePayload {
  fieldPath?: string
  value?: unknown
  document?: Record<string, unknown>
  status: 'pending' | 'confirmed' | 'reverted'
  version?: number
  error?: string
}

export interface ErrorPayload {
  kind: 'field_not_found' | 'type_mismatch' | 'validation_failed' | 'conflict' | 'network' | 'permission'
  message: string
  fieldPath?: string
  expected?: string
  received?: string
  localValue?: unknown
  serverValue?: unknown
}
