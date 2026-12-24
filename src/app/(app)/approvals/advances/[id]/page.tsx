import Link from 'next/link'
import { PageHeader } from '@/components/list/page-header'
import { AdvanceContent } from './advance-content'

export default async function AdvanceApprovalPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return (
    <div className="max-w-2xl space-y-4">
      <Link
        prefetch={false}
        href="/approvals"
        className="text-sm text-muted-foreground underline-offset-2 hover:underline"
      >
        ← Trang Duyệt
      </Link>
      <PageHeader title="Ứng lương" />
      <AdvanceContent id={id} />
    </div>
  )
}
