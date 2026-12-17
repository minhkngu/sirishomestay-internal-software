import '@/modules/registrations'
import { it, expect } from 'vitest'
import { eq } from 'drizzle-orm'
import postgres from 'postgres'
import { drizzle } from 'drizzle-orm/postgres-js'
import { migrate } from 'drizzle-orm/postgres-js/migrator'
import * as schema from '@/db'
import type { DB } from '@/db/client'
import type { AccessContext } from '@/domain/access'
import { deleteFile } from '@/modules/platform/server/files/service'
import { MemoryStorage } from '@/modules/platform/server/storage/memory'

it.skipIf(!process.env.TEST_POSTGRES_URL)(
  'hai yêu cầu xóa đồng thời chỉ ghi một nhật ký',
  async () => {
    const client = postgres(process.env.TEST_POSTGRES_URL!, { max: 4, prepare: false })
    const native = drizzle(client, { schema })
    const db = native as unknown as DB
    const suffix = crypto.randomUUID().slice(0, 8)
    const ctx: AccessContext = {
      userId: crypto.randomUUID(),
      email: 'test@example.test',
      fullName: 'Test',
      permissions: new Set(),
      facilityIds: new Set(),
      isAdmin: true,
    }
    class PausedStorage extends MemoryStorage {
      arrived = 0
      release!: () => void
      ready = new Promise<void>((resolve) => {
        this.release = resolve
      })
      override async delete(key: string) {
        if (!key.endsWith('_thumb')) {
          this.arrived++
          if (this.arrived === 2) this.release()
          await this.ready
        }
        await super.delete(key)
      }
    }
    const storage = new PausedStorage()
    try {
      await migrate(native, { migrationsFolder: './drizzle' })
      const [facility] = await db
        .insert(schema.facilities)
        .values({ code: `DEL-${suffix}`, name: 'Test' })
        .returning()
      const [incident] = await db
        .insert(schema.incidents)
        .values({ facilityId: facility.id, title: 'Test', reportedBy: ctx.userId })
        .returning()
      const [file] = await db
        .insert(schema.files)
        .values({
          storageKey: `test/${suffix}`,
          thumbKey: `test/${suffix}_thumb`,
          ownerType: 'incident_photo',
          ownerId: incident.id,
          facilityId: facility.id,
          contentType: 'image/png',
          confirmedAt: new Date(),
        })
        .returning()
      await storage.write(file.storageKey, new Uint8Array([1]))
      await storage.write(file.thumbKey!, new Uint8Array([2]))
      const outcomes = await Promise.allSettled([
        deleteFile(db, ctx, storage, file.id),
        deleteFile(db, ctx, storage, file.id),
      ])
      expect(outcomes.filter((outcome) => outcome.status === 'fulfilled')).toHaveLength(2)
      expect(await db.select().from(schema.files).where(eq(schema.files.id, file.id))).toHaveLength(0)
      const logs = await db.select().from(schema.auditLogs).where(eq(schema.auditLogs.entityId, file.id))
      expect(logs.filter((entry) => entry.action === 'delete')).toHaveLength(1)
      await expect(storage.read(file.storageKey)).rejects.toThrow()
      await expect(storage.read(file.thumbKey!)).rejects.toThrow()
    } finally {
      await client.end()
    }
  },
  30000,
)
