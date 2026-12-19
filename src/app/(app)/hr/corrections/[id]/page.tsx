import Link from 'next/link'
import { notFound } from 'next/navigation'
import { db } from '@/db/client'
import { NotFoundError } from '@/domain/errors'
import { getCorrection } from '@/modules/hr-attendance'
import { CorrectionInbox } from '@/modules/hr-attendance/ui'
import { getAccessContext } from '@/modules/platform'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Một yêu cầu sửa chấm công: mở từ trang Duyệt và nút "Mở yêu cầu" trong tin Telegram. */
export default async function CorrectionPage({ params }: { params: Promise<{ id: string }> }) {
  const [ctx, { id }] = await Promise.all([getAccessContext(), params])
  if (!UUID.test(id)) notFound()
  const item = await getCorrection(db, ctx, id).catch((error) => {
    if (error instanceof NotFoundError) notFound()
    throw error
  })
  return (
    <div className="max-w-2xl space-y-4">
      <Link href="/approvals" className="text-sm text-muted-foreground underline-offset-2 hover:underline">
        ← Trang Duyệt
      </Link>
      <CorrectionInbox items={[item]} heading="Yêu cầu sửa chấm công" />
    </div>
  )
}
