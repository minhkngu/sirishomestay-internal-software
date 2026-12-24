import { db } from '@/db/client'
import { APPROVAL_KINDS, type ApprovalKind } from '@/domain/approvals'
import { getApprovals } from '@/modules/approvals'
import { APPROVAL_TABS, ApprovalList, type ApprovalTab } from '@/modules/approvals/ui'
import { getAccessContext } from '@/modules/platform'

export default async function ApprovalsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; kind?: string }>
}) {
  const [ctx, { tab, kind }] = await Promise.all([getAccessContext(), searchParams])
  const approvals = await getApprovals(db, ctx)
  return (
    <ApprovalList
      approvals={approvals}
      tab={APPROVAL_TABS.includes(tab as ApprovalTab) ? (tab as ApprovalTab) : 'todo'}
      kind={APPROVAL_KINDS.includes(kind as ApprovalKind) ? (kind as ApprovalKind) : 'all'}
    />
  )
}
