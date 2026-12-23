import { eq } from 'drizzle-orm'
import { db } from '../src/db/client'
import { userProfiles } from '../src/db'
import { backfillShortTermGuests } from '../src/modules/tenants/server/customers/backfill'
import { measureCustomerBaseline } from '../src/modules/tenants/server/customers/baseline'

const USAGE = `Dùng: npm run customers:backfill -- --actor=<id-quản-trị> [--baseline] [--apply] [--facility=<id>]... [--batch-size=200] [--batch-id=<id>] [--max-batches=N]

Mặc định chỉ chạy thử (không ghi gì) và in báo cáo. --baseline in số liệu nền (chỉ đọc) rồi dừng.
Ghi thật cần --apply và biến môi trường ALLOW_CUSTOMER_BACKFILL_WRITE=1; chỉ chạy trên bản sao cô lập khi diễn tập.`

function arg(name: string): string[] {
  return process.argv
    .slice(2)
    .filter((a) => a.startsWith(`--${name}=`))
    .map((a) => a.slice(name.length + 3))
}
const flag = (name: string) => process.argv.slice(2).includes(`--${name}`)

async function main() {
  const [actor] = arg('actor')
  if (!actor || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(actor)) throw new Error(USAGE)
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
  if (flag('baseline')) {
    console.log(JSON.stringify(await measureCustomerBaseline(db), null, 2))
    return
  }
  const apply = flag('apply')
  if (apply && process.env.ALLOW_CUSTOMER_BACKFILL_WRITE !== '1') {
    throw new Error('Ghi thật cần ALLOW_CUSTOMER_BACKFILL_WRITE=1 (chỉ trên bản sao cô lập khi diễn tập)')
  }
  const batchSize = Number(arg('batch-size')[0] ?? 200)
  const maxBatches = arg('max-batches')[0] === undefined ? undefined : Number(arg('max-batches')[0])
  const facilityIds = arg('facility')
  const report = await backfillShortTermGuests(db, ctx, {
    dryRun: !apply,
    batchSize,
    batchId: arg('batch-id')[0],
    maxBatches,
    facilityIds: facilityIds.length ? facilityIds : undefined,
  })
  console.log(JSON.stringify({ mode: apply ? 'apply' : 'dry-run', ...report }, null, 2))
  if (report.errors.length) process.exitCode = 1
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e)
    process.exitCode = 1
  })
  .finally(() => process.exit())
