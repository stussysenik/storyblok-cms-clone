// ─── @cms/bridge — Public API ────────────────────────────────────────────────
// Covers: Proposal 01 (Bridge), Proposal 08 (Wire Protocol)

export { createBridge } from './bridge.js'
export type { BridgeConfig, BridgeInstance, FieldSelection } from './bridge.js'
export type {
  ProtocolMessage, FieldMeta,
  UpdatePayload, InsertPayload, RemovePayload, MovePayload,
  DocChangePayload, ErrorPayload,
} from './protocol.js'
