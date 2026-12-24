import * as nodeModule from 'node:module'
import type { ReconcileReport } from './reconcile/funds'

// Gói hyphenate của thư viện PDF chỉ khai điều kiện "import" mà `tsx` nạp bằng require: chỉ đường riêng cho gói này,
// nên các module nghiệp vụ phải nạp sau, bằng import() trong `main`.
type Context = { conditions?: string[] }
type Next = (specifier: string, context: Context) => unknown
type Resolve = (specifier: string, context: Context, nextResolve: Next) => unknown
// `@types/node` của repo chưa khai `registerHooks` (Node 22.15 trở lên).
const { registerHooks } = nodeModule as unknown as { registerHooks: (hooks: { resolve: Resolve }) => void }

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (!specifier.startsWith('@react-pdf/hyphenate')) return nextResolve(specifier, context)
    return nextResolve(specifier, { ...context, conditions: [...(context.conditions ?? []), 'import'] })
  },
})

const USAGE = `Dùng: npm run funds:reconcile -- --actor=<id-quản-trị> [--from=YYYY-MM-DD] [--to=YYYY-MM-DD]

Chỉ đọc. Mặc định từ đầu tháng này đến hôm nay. Thoát mã 2 khi có chênh lệch.`

try {
  process.loadEnvFile('.env.local')
} catch {
  /* không có .env.local: dùng biến môi trường hiện có */
}

const arg = (name: string) =>
  process.argv
    .slice(2)
    .find((a) => a.startsWith(`--${name}=`))
    ?.slice(name.length + 3)

const vnd = (n: number) => n.toLocaleString('vi-VN')

const FUND_LABELS = { contract: 'Giao dịch theo hợp đồng', finance: 'Quỹ kế toán', operating: 'Quỹ tiền mặt' } as const
const SEPARATE_LABELS = {
  walletReuse: 'Ví dùng lại',
  internalTransfers: 'Nạp, rút, chuyển nội bộ',
  inBox: 'Tiền còn ở hộp',
  changeDue: 'Tiền thối chưa trả',
  staffAdvances: 'Nhân viên chi hộ chưa hoàn',
  reversals: 'Giao dịch đã hoàn tác',
} as const

function print(report: ReconcileReport) {
  console.log(`Đối soát ${report.period.from} đến ${report.period.to}\n`)
  for (const [key, f] of Object.entries(report.funds))
    console.log(
      `${FUND_LABELS[key as keyof typeof FUND_LABELS]}: đầu kỳ ${vnd(f.opening)} + vào ${vnd(f.in)} - ra ${vnd(f.out)} = ${vnd(f.closing)}`,
    )
  console.log('')
  for (const [key, list] of Object.entries(report.separate))
    console.log(`${SEPARATE_LABELS[key as keyof typeof SEPARATE_LABELS]}: ${list.rows.length} dòng, ${vnd(list.total)}`)
  console.log(`\nChênh lệch: ${report.mismatches.length}`)
  for (const m of report.mismatches)
    console.log(`- ${m.date} · ${m.source} ${m.document} · ${vnd(m.amount)} · ${m.reason} · xử lý: ${m.handler}`)
}

async function main() {
  const actor = arg('actor')
  if (!actor) throw new Error(USAGE)
  const { db } = await import('../src/db/client')
  const { todayVN } = await import('../src/domain/dates')
  const { loadAccessContext } = await import('../src/modules/platform')
  const { reconcileFunds } = await import('./reconcile/funds')
  const ctx = await loadAccessContext(db, actor)
  if (!ctx) throw new Error('Không tìm thấy tài khoản')
  const today = todayVN()
  const report = await reconcileFunds(db, ctx, {
    from: arg('from') ?? `${today.slice(0, 7)}-01`,
    to: arg('to') ?? today,
  })
  print(report)
  if (report.mismatches.length) process.exitCode = 2
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e)
    process.exitCode = 1
  })
  .finally(() => process.exit())
