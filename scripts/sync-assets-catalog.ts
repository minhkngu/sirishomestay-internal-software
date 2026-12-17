import { eq } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import * as schema from '../src/db'
import type { DB } from '../src/db/client'
import { syncAssetsToCatalog } from '../src/modules/assets/server/models/service'

try {
  process.loadEnvFile('.env.local')
} catch {
  /* dùng biến môi trường hiện có */
}

/** Đồng bộ toàn bộ tài sản và vật tư hiện có chưa gắn Danh mục vào `asset_models`; chạy lại an toàn. */
async function main() {
  const url = process.env.DATABASE_URL
  if (!url) throw new Error('Thiếu DATABASE_URL')
  const client = postgres(url, { prepare: false, max_pipeline: 1 })
  const db = drizzle(client, { schema }) as unknown as DB
  const [adminUser] = await db.select().from(schema.userProfiles).where(eq(schema.userProfiles.isAdmin, true)).limit(1)
  const admin = {
    userId: adminUser?.id ?? crypto.randomUUID(),
    email: adminUser?.email ?? 'script@siris.local',
    fullName: adminUser?.fullName ?? 'Script đồng bộ danh mục',
    permissions: new Set(['assets' as const]),
    facilityIds: new Set<string>(),
    isAdmin: true,
  }
  const res = await syncAssetsToCatalog(db, admin)
  console.log('Kết quả đồng bộ Danh mục:', res)
  await client.end()
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
