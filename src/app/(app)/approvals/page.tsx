import { notFound } from 'next/navigation'
import { db } from '@/db/client'
import { canView } from '@/domain/access'
import { APPROVAL_KINDS, type ApprovalKind } from '@/domain/approvals'
import { getApprovals } from '@/modules/approvals'
import { ApprovalList, type ApprovalTab } from '@/modules/approvals/ui'
import { getAccessContext } from '@/modules/platform'

export default async function ApprovalsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; kind?: string }>
}) {
  const [ctx, { tab, kind }] = await Promise.all([getAccessContext(), searchParams])
  const allowed = ['payments_approve', 'payments_pay', 'hr_attendance', 'hr_payroll'] as const
  if (!allowed.some((p) => canView(ctx, p))) notFound()
  const approvals = await getApprovals(db, ctx)
  return (
    <ApprovalList
      approvals={approvals}
      tab={(tab === 'history' ? 'history' : 'waiting') satisfies ApprovalTab}
      kind={APPROVAL_KINDS.includes(kind as ApprovalKind) ? (kind as ApprovalKind) : 'all'}
    />
  )
}
