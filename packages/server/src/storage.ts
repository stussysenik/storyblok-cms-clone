// ─── Storage Adapters ────────────────────────────────────────────────────────
// From Proposal 04. Pluggable storage: local filesystem or S3-compatible.

import { mkdir, writeFile, readFile, unlink, stat } from 'node:fs/promises'
import { join, dirname } from 'node:path'

export interface StorageAdapter {
  put(key: string, data: Buffer, mimeType: string): Promise<string>
  get(key: string): Promise<Buffer>
  delete(key: string): Promise<void>
  exists(key: string): Promise<boolean>
  getUrl(key: string): string
}

/**
 * Local filesystem storage — zero-config for development.
 */
export class LocalStorageAdapter implements StorageAdapter {
  constructor(
    private baseDir: string,
    private publicUrl: string,
  ) {}

  async put(key: string, data: Buffer, _mimeType: string): Promise<string> {
    const path = join(this.baseDir, key)
    await mkdir(dirname(path), { recursive: true })
    await writeFile(path, data)
    return this.getUrl(key)
  }

  async get(key: string): Promise<Buffer> {
    return readFile(join(this.baseDir, key))
  }

  async delete(key: string): Promise<void> {
    await unlink(join(this.baseDir, key))
  }

  async exists(key: string): Promise<boolean> {
    try {
      await stat(join(this.baseDir, key))
      return true
    } catch {
      return false
    }
  }

  getUrl(key: string): string {
    return `${this.publicUrl}/${key}`
  }
}

/**
 * S3-compatible storage adapter (AWS S3, R2, MinIO).
 */
export class S3StorageAdapter implements StorageAdapter {
  constructor(
    private config: {
      bucket: string
      region: string
      endpoint?: string
      accessKeyId?: string
      secretAccessKey?: string
      publicUrl: string
    },
  ) {}

  async put(key: string, data: Buffer, mimeType: string): Promise<string> {
    const url = this.buildUrl(key)
    const response = await fetch(url, {
      method: 'PUT',
      headers: {
        'Content-Type': mimeType,
        ...(this.config.accessKeyId ? {
          'Authorization': this.authHeader('PUT', key, mimeType),
        } : {}),
      },
      body: data as any,
    })
    if (!response.ok) throw new Error(`S3 PUT failed: ${response.status}`)
    return this.getUrl(key)
  }

  async get(key: string): Promise<Buffer> {
    const response = await fetch(this.buildUrl(key))
    if (!response.ok) throw new Error(`S3 GET failed: ${response.status}`)
    return Buffer.from(await response.arrayBuffer())
  }

  async delete(key: string): Promise<void> {
    await fetch(this.buildUrl(key), { method: 'DELETE' })
  }

  async exists(key: string): Promise<boolean> {
    const response = await fetch(this.buildUrl(key), { method: 'HEAD' })
    return response.ok
  }

  getUrl(key: string): string {
    return `${this.config.publicUrl}/${key}`
  }

  private buildUrl(key: string): string {
    if (this.config.endpoint) {
      return `${this.config.endpoint}/${this.config.bucket}/${key}`
    }
    return `https://${this.config.bucket}.s3.${this.config.region}.amazonaws.com/${key}`
  }

  private authHeader(method: string, key: string, mimeType: string): string {
    // Simplified — production would use AWS Signature V4
    return `AWS ${this.config.accessKeyId}:placeholder`
  }
}

export function createLocalStorage(dir: string, publicUrl: string): StorageAdapter {
  return new LocalStorageAdapter(dir, publicUrl)
}

export function createS3Storage(config: S3StorageAdapter['config']): StorageAdapter {
  return new S3StorageAdapter(config)
}
