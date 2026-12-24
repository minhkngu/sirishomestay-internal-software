import { db } from '@/db/client'
import { approvalViews } from '@/domain/approvals'
import { can, canView } from '@/domain/access'
import { payApprovedAdvanceAction } from '@/modules/approvals/actions'
import { listEmployeeOptions } from '@/modules/hr'
import { listPayableAdvances } from '@/modules/hr-payroll'
import { PayableAdvances } from '@/modules/hr-payroll/ui'
import { listApprovalFeed, listRequests } from '@/modules/payments'
import { PaymentList } from '@/modules/payments/ui'
import { getAccessContext } from '@/modules/platform'

export default async function PaymentsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const ctx = await getAccessContext()
  const { status } = await searchParams
  const tab = status === 'paid' ? 'paid' : 'approved'
  const [rows, advances, paidAdvances, feed, employees] = await Promise.all([
    listRequests(db, ctx),
    listPayableAdvances(db, ctx),
    tab === 'paid' ? listPayableAdvances(db, ctx, 'paid') : [],
    listApprovalFeed(db, ctx),
    can(ctx, 'hr_payroll') ? listEmployeeOptions(db, ctx, 'hr_payroll') : undefined,
  ])
  // Đếm đúng như trang Duyệt đang chia, để bấm sang thấy đúng số phiếu đó.
  const views = approvalViews(feed)
  const toApprove = new Set(views.todo.map((i) => i.id))
  const others = [...views.sent, ...views.watching].filter((i) => !toApprove.has(i.id))
  const unapproved = [
    { label: 'phiếu bị từ chối, cần sửa', count: views.rejected.length, href: '/approvals?tab=rejected&kind=payment' },
    { label: 'phiếu chờ bạn duyệt', count: views.todo.length, href: '/approvals?tab=todo&kind=payment' },
    {
      label: 'phiếu đang chờ duyệt',
      count: others.length,
      href: `/approvals?tab=${others.some((i) => i.mine) ? 'sent' : 'watching'}&kind=payment`,
    },
  ].filter((u) => u.count > 0)
  return (
    <PaymentList
      rows={rows}
      tab={tab}
      advancesPaidCount={paidAdvances.length}
      unapproved={unapproved}
      direct={can(ctx, 'payments_direct')}
      advancesDue={{ count: advances.length, total: advances.reduce((sum, a) => sum + a.amount, 0) }}
      advances={
        <PayableAdvances
          key={tab}
          status={tab === 'paid' ? 'paid' : 'pending'}
          rows={tab === 'paid' ? paidAdvances : advances}
          employees={employees}
          payAction={payApprovedAdvanceAction}
          sheetHref={canView(ctx, 'hr_payroll') ? '/hr/advances' : undefined}
        />
      }
    />
  )
}
