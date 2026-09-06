// ─── Scheduler ────────────────────────────────────────────────────────────────
// Background worker for scheduled publishes/unpublishes. From Proposal 06.

import type { ContentService } from './content-service.js'

export class Scheduler {
  private interval: ReturnType<typeof setInterval> | null = null
  private contentService: ContentService
  private intervalMs: number

  constructor(contentService: ContentService, intervalMs = 30_000) {
    this.contentService = contentService
    this.intervalMs = intervalMs
  }

  start(): void {
    if (this.interval) return
    this.interval = setInterval(() => this.tick(), this.intervalMs)
    console.log(`  ✓ Scheduler running (every ${this.intervalMs / 1000}s)`)
  }

  stop(): void {
    if (this.interval) {
      clearInterval(this.interval)
      this.interval = null
    }
  }

  private async tick(): Promise<void> {
    try {
      const dueDocs = await this.contentService.getDueSchedules()

      for (const doc of dueDocs) {
        if (doc.next_publish_at && new Date(doc.next_publish_at) <= new Date()) {
          await this.contentService.publish(doc.collection, doc.id)
          console.log(`  ✓ Scheduled publish: ${doc.collection}/${doc.id}`)
        }
        if (doc.next_unpublish_at && new Date(doc.next_unpublish_at) <= new Date()) {
          await this.contentService.unpublish(doc.collection, doc.id)
          console.log(`  ✓ Scheduled unpublish: ${doc.collection}/${doc.id}`)
        }
      }
    } catch (error: any) {
      console.error('  ✗ Scheduler error:', error.message)
    }
  }
}
