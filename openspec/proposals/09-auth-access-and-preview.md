# Proposal: Authentication, Access Control & Preview

## Status
DRAFT

## Context
A CMS has users, permissions, and content that isn't always public. Even at v1, we need: (1) a way for editors to authenticate, (2) field-level access control so some roles can edit some fields but not others, and (3) a way to share draft content with non-editors (clients, stakeholders). This proposal defines the auth model, access control system, and preview link mechanism.

## Goal
An auth system where:
1. **Local dev is zero-config** — no auth required; single dev token
2. **Production is secure** — user accounts, roles, session management
3. **Access control is field-level** — roles define who can read/write each field
4. **Preview links are secure** — expiring, single-document, shareable
5. **The API is protected** — every request authenticated (except published content)

## Non-Goals
- **No OAuth/social login at v1** — email + password (or token). OAuth is a future plugin.
- **No multi-tenancy at v1** — one CMS instance = one organization. Multi-tenant (one instance, many orgs) is future.
- **No SSO/SAML at v1** — enterprise auth is a future concern.
- **No audit logging at v1** — who changed what and when is a future feature.

## Technical Approach

### Authentication Models

The CMS supports two auth modes, configured in `cms.config.ts`:

#### Dev Mode (default)
```ts
// cms.config.ts
export default defineConfig({
  auth: { type: 'dev' },
  // No login. Single shared editor identity.
  // Bridge sends a dev token automatically.
  // Use only for local development.
})
```

**Dev mode behavior:**
- No login page; editor UI loads directly
- All operations attributed to `dev-user`
- Bridge auto-injects a dev token into API requests
- **Cannot be enabled in production** (server refuses `auth: 'dev'` unless `ALLOW_DEV_AUTH=true` env var)

#### Token Mode (simple production)
```ts
// cms.config.ts
export default defineConfig({
  auth: {
    type: 'token',
    tokens: [
      { name: 'Frontend', token: process.env.CMS_TOKEN },  // read-only, for frontend
      { name: 'Editor', token: process.env.EDITOR_TOKEN }, // read-write, for editor
    ],
  },
})
```

**Token mode behavior:**
- Bearer <REDACTED> auth via `Authorization: Bearer <token>`
- Each token has a name + permissions (read, write, publish)
- Frontend uses a read-only token
- Editor uses a read-write token (passed via postMessage from editor iframe)
- No login page; tokens are configured in config/env

#### User Mode (full production)
```ts
// cms.config.ts
export default defineConfig({
  auth: {
    type: 'users',
    secret: process.env.AUTH_SECRET,      // for signing JWTs
    sessionTtl: '7d',
    roles: ['admin', 'editor', 'viewer'],  // configurable
  },
})
```

**User mode behavior:**
- Login page at `/editor/login`
- Email + password (hashed with bcrypt)
- Sessions via signed JWT (httpOnly cookie)
- Roles determine permissions (see Access Control below)
- Users managed via CLI: `npx @cms users add <email> --role editor`

### Roles & Permissions

Permissions are **role-based** with **field-level granularity**:

```ts
interface Role {
  name: string
  permissions: Permission[]
}

type Permission =
  | { action: 'read'; collection: string; fields?: string[] }
  | { action: 'create'; collection: string }
  | { action: 'update'; collection: string; fields?: string[] }
  | { action: 'delete'; collection: string }
  | { action: 'publish'; collection: string }
  | { action: 'manage'; collection: 'users' | 'assets' | 'settings' }
```

**Built-in roles (defaults):**

| Role | Permissions |
|------|-------------|
| **admin** | Everything. Full access to all collections, users, settings. |
| **editor** | Read/write/create/delete documents in all collections. Can publish. Cannot manage users. |
| **viewer** | Read-only access to all documents. Cannot edit. Useful for preview-only access. |

**Field-level access control:**

A role can be restricted to specific fields:

```ts
{
  name: 'content-writer',
  permissions: [
    { action: 'read', collection: 'pages' },
    { action: 'update', collection: 'pages', fields: ['title', 'blocks'] },
    // Can edit title and blocks, but NOT slug or SEO fields
    { action: 'read', collection: 'posts' },
    { action: 'update', collection: 'posts', fields: ['title', 'body'] },
  ],
}
```

**Editor UI behavior with field-level ACL:**
- Fields the user can't read → hidden in the inspector
- Fields the user can read but not edit → rendered as read-only (no input)
- Fields the user can edit → normal editing
- The bridge still annotates all fields visually, but clicking a read-only field shows a "no permission" tooltip

**API enforcement:** The server checks permissions on every request. A PATCH to a field the user can't update → `403 Forbidden` with `{ field, role, required: 'update' }`.

### Access Control on the Schema

Fields can declare access rules directly:

```ts
defineCollection({
  fields: {
    title: defineField.string(),  // everyone can edit
    slug: defineField.slug({
      access: { update: ['admin', 'editor'] }  // only admin/editor can change slug
    }),
    seoTitle: defineField.string({
      access: { read: ['admin', 'editor'], update: ['admin'] }  // admin only for SEO
    }),
  },
})
```

**Schema-level ACL is the source of truth.** Roles are a convenience for grouping, but the field's `access` declaration is what the API enforces.

### Preview Links (Shareable Drafts)

Defined in Proposal 06, but the auth mechanics:

```ts
// Generate a preview token (requires 'read' permission on the document)
POST /api/content/:collection/:id/preview-token
Body: { expiresIn: '24h' | '7d' | '30d' }
Auth: Bearer <editor token>
→ { token: 'prev_xk9d...', url: '?preview=prev_xk9d...', expiresAt: '...' }
```

**Token storage:**
```ts
interface PreviewToken {
  token: string           // random 32-byte hex
  documentId: string
  collection: string
  createdBy: string        // user id
  expiresAt: string
  usedCount: number        // for analytics (optional)
}
```

**Token validation on content fetch:**
```
GET /api/content/pages/home?preview=prev_xk9d...
→ Server looks up token
→ Token exists, not expired → returns DRAFT data
→ Token expired/missing → 401 (falls back to published if no auth)
```

**Security properties:**
- Tokens are single-document (can't be reused for other documents)
- Tokens expire (configurable, max 30 days)
- Tokens are cryptographically random (not guessable)
- Tokens can be revoked (DELETE /api/preview-tokens/:token)
- No editor capabilities — read-only access to one document's draft

### API Authentication Summary

| Endpoint | Auth required | Notes |
|----------|---------------|-------|
| `GET /api/content/...` (published) | No | Public content |
| `GET /api/content/...` (draft) | Yes (token/user/preview) | Draft is private |
| `PATCH /api/content/...` | Yes (write permission) | Updates draft |
| `POST /api/content/...` | Yes (create permission) | Creates document |
| `DELETE /api/content/...` | Yes (delete permission) | Removes document |
| `POST /api/content/.../publish` | Yes (publish permission) | Publishes draft |
| `POST /api/assets` | Yes (write permission) | Uploads file |
| `GET /api/assets/:id` | No (public) | Asset metadata |
| `GET /api/media/:key` | No (public) | Transformed image |
| `POST /api/auth/login` | No | Login (user mode) |
| `POST /api/auth/logout` | Yes | Logout |
| `GET /api/auth/me` | Yes | Current user info |

### Bridge Authentication

The bridge needs to authenticate API requests in edit mode:

```ts
// Dev mode: auto-injected
createBridge({ apiUrl: '...' })  // bridge adds Authorization: Bearer <dev-token>

// Token mode: configured
createBridge({ apiUrl: '...', token: '...' })

// User mode: session cookie (automatic via same-origin)
createBridge({ apiUrl: '...' })  // cookie sent automatically
```

**Cross-origin editing:** If the editor is on a different origin than the API (e.g., `editor.cms.com` → `api.cms.com`), the bridge sends the token via `postMessage` to the iframe, which adds it to requests. Cookies don't work cross-origin without CORS + credentials config.

### CORS Configuration

```ts
// cms.config.ts
export default defineConfig({
  server: {
    cors: {
      origins: ['https://yoursite.com'],  // allowed frontend origins
      credentials: true,
    },
  },
})
```

## API Surface

```ts
// Auth configuration
auth: { type: 'dev' } | { type: 'token'; tokens: TokenConfig[] } | { type: 'users'; secret: string; roles: string[] }

// User management (CLI)
@cms/users add <email> --role <role>
@cms/users remove <email>
@cms/users list
@cms/users set-role <email> <role>

// Preview tokens
POST   /api/content/:collection/:id/preview-token
DELETE /api/preview-tokens/:token

// Auth endpoints (user mode)
POST   /api/auth/login          → { email, password } → sets cookie
POST   /api/auth/logout         → clears cookie
GET    /api/auth/me             → current user + role

// Field access control (in schema)
defineField.string({ access?: { read?: string[]; update?: string[]; create?: string[] } })
```

## Acceptance Criteria
- [ ] Dev mode: no auth required, editor works out of the box
- ] Token mode: bearer <REDACTED> grants configured permissions
- [ ] User mode: login/logout works, session persists across reloads
- [ ] Roles enforce collection-level permissions (admin/editor/viewer)
- [ ] Field-level ACL hides/disables fields based on role
- [ ] API returns 403 for unauthorized field/collection access
- [ ] Preview tokens grant read-only draft access to one document
- [ ] Preview tokens expire and stop working
- [ ] Preview tokens are cryptographically random
- [ ] CORS configured correctly for cross-origin editing
- [ ] Bridge authenticates requests in all three auth modes
- [ ] Dev mode cannot be enabled in production without explicit override

## Decision Log

| Decision | Rationale | Status |
|----------|-----------|--------|
| Three auth modes (dev/token/user) | Zero-config dev → simple prod → full prod | APPROVED |
| Dev mode locked out of production | Safety — never expose dev auth in prod | APPROVED |
| Field-level ACL via schema `access` | Declarative, co-located with field definition, enforceable | APPROVED |
| Roles as permission groups | Convenience; schema ACL is the real enforcement | APPROVED |
| Preview tokens (single-doc, expiring, random) | Secure, simple, shareable | APPROVED |
| JWT sessions (httpOnly cookie) | Standard, secure, no token management on client | APPROVED |
| Published content is public | The frontend needs to serve it without auth | APPROVED |
| No OAuth/social at v1 | Email+password (or token) covers it; OAuth is future | APPROVED |

## Open Questions
- **Password reset flow** — email-based at v1, or admin-managed only? (leaning: admin-managed at v1, email reset future)
- **Token rotation** — how are compromised tokens rotated? (leaning: regenerate via CLI/config)
- **Session storage** — in-memory (lost on restart) or DB? (leaning: in-memory at v1, stateless JWT)
- **How does field-level ACL interact with the bridge?** — does the bridge hide non-editable fields from the overlay, or show them as read-only?
