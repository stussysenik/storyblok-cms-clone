// ─── @cms/server — Public API ───────────────────────────────────────────────
// Covers: Proposal 01 (Server), Proposal 04 (Media), Proposal 06 (Publishing),
//         Proposal 07 (Query API), Proposal 09 (Auth endpoints)

export { createServer } from './server.js'
export type { ServerConfig, ServerInstance } from './server.js'
export { ContentService } from './content-service.js'
export type { DocumentRecord, VersionRecord, ContentQuery } from './content-service.js'
export { SqliteDatabase } from './database.js'
export type { DatabaseAdapter } from './database.js'
export { LocalStorageAdapter, S3StorageAdapter, createLocalStorage, createS3Storage } from './storage.js'
export type { StorageAdapter } from './storage.js'
export { Scheduler } from './scheduler.js'
export { AuthService, createSessionToken, verifySessionToken } from './auth.js'
export type { AuthConfig, AuthMode, User, Permission } from './auth.js'
