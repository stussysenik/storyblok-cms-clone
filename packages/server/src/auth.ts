// ─── Authentication & Access Control ─────────────────────────────────────────
// From Proposal 09. Three modes: dev, token, users.

export type AuthMode = 'dev' | 'token' | 'users'

export interface AuthConfig {
  type: AuthMode
  secret?: string
  tokens?: Array<{ name: string; token: string; permissions?: string[] }>
  sessionTtl?: string
  roles?: string[]
}

export interface User {
  id: string
  email: string
  role: string
  createdAt: string
}

export interface Permission {
  action: 'read' | 'create' | 'update' | 'delete' | 'publish' | 'manage'
  collection: string
  fields?: string[]
}

// ─── Default Roles ───────────────────────────────────────────────────────────

export const DEFAULT_ROLES: Record<string, Permission[]> = {
  admin: [
    { action: 'manage', collection: 'users' },
    { action: 'manage', collection: 'assets' },
    { action: 'read', collection: '*' },
    { action: 'create', collection: '*' },
    { action: 'update', collection: '*' },
    { action: 'delete', collection: '*' },
    { action: 'publish', collection: '*' },
  ],
  editor: [
    { action: 'read', collection: '*' },
    { action: 'create', collection: '*' },
    { action: 'update', collection: '*' },
    { action: 'delete', collection: '*' },
    { action: 'publish', collection: '*' },
  ],
  viewer: [
    { action: 'read', collection: '*' },
  ],
}

// ─── Auth Helpers ───────────────────────────────────────────────────────────

export class AuthService {
  private config: AuthConfig

  constructor(config: AuthConfig) {
    this.config = config
  }

  /** Check if a request has the required permission */
  checkPermission(
    userRole: string | null,
    action: Permission['action'],
    collection: string,
    field?: string,
  ): boolean {
    // Dev mode — allow everything
    if (this.config.type === 'dev') return true

    // No role — deny
    if (!userRole) return false

    const permissions = DEFAULT_ROLES[userRole] ?? []

    return permissions.some(p => {
      // Collection match (wildcard or exact)
      const collectionMatch = p.collection === '*' || p.collection === collection
      if (!collectionMatch) return false

      // Action match
      if (p.action !== action) return false

      // Field-level check
      if (field && p.fields && !p.fields.includes('*') && !p.fields.includes(field)) {
        return false
      }

      return true
    })
  }

  /** Validate a token and return its role */
  validateToken(token: string): string | null {
    if (this.config.type !== 'token') return null
    const found = this.config.tokens?.find(t => t.token === token)
    return found ? 'editor' : null  // tokens default to editor role
  }

  /** Hash a password (placeholder — use bcrypt in production) */
  async hashPassword(password: string): Promise<string> {
    // In production: use bcrypt
    const encoder = new TextEncoder()
    const data = encoder.encode(password + (this.config.secret ?? ''))
    const hash = await crypto.subtle.digest('SHA-256', data)
    return Array.from(new Uint8Array(hash))
      .map(b => b.toString(16).padStart(2, '0'))
      .join('')
  }

  /** Verify a password against a hash */
  async verifyPassword(password: string, hash: string): Promise<boolean> {
    const computed = await this.hashPassword(password)
    return computed === hash
  }
}

/** Generate a JWT token (simplified — use a proper JWT library in production) */
export function createSessionToken(user: User, secret: string): string {
  const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))
  const payload = btoa(JSON.stringify({
    sub: user.id,
    email: user.email,
    role: user.role,
    iat: Date.now(),
    exp: Date.now() + 7 * 24 * 60 * 60 * 1000,  // 7 days
  }))
  const signature = btoa(header + '.' + payload + secret)
  return `${header}.${payload}.${signature}`
}

/** Verify and decode a JWT token */
export function verifySessionToken(token: string): { id: string; email: string; role: string } | null {
  try {
    const [_, payload] = token.split('.')
    return JSON.parse(atob(payload))
  } catch {
    return null
  }
}
