import { eq } from 'drizzle-orm'
import { db } from '../src/db/client'
import { userProfiles } from '../src/db'
import { retryPendingFileDeletions } from '../src/modules/platform/server/files/service'
import { getStorage } from '../src/modules/platform/server/storage'

async function main() {
  const actor = process.argv[2]
  if (!actor || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(actor))
    throw new Error('Dùng: npm run files:retry-deletions -- <id-quản-trị>')
  const [user] = await db.select().from(userProfiles).where(eq(userProfiles.id, actor))
  if (!user || !user.isAdmin || !user.isActive) throw new Error('Cần ID của quản trị viên đang hoạt động')
  const ctx = {
    userId: user.id,
    email: user.email,
    fullName: user.fullName,
    isAdmin: true,
    permissions: new Set<never>(),
    facilityIds: new Set<string>(),
  }
  let total = 0
  for (;;) {
    const result = await retryPendingFileDeletions(db, ctx, getStorage())
    total += result.examined
    if (result.failures.length) {
      console.error(JSON.stringify({ total, failures: result.failures }))
      process.exitCode = 1
      return
    }
    if (result.examined < 100) break
  }
  console.log(`Đã xử lý ${total} yêu cầu xóa tệp`)
}
main()
  .then(() => process.exit(process.exitCode ?? 0))
  .catch((error) => {
    console.error(error)
    process.exit(1)
  })
