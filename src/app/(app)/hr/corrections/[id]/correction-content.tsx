import { db } from '@/db/client'
import { EmptyState } from '@/components/list/empty-state'
import { NotFoundError } from '@/domain/errors'
import { getCorrection } from '@/modules/hr-attendance'
import { CorrectionInbox } from '@/modules/hr-attendance/ui'
import { getAccessContext } from '@/modules/platform'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Thân trang một yêu cầu sửa chấm công, dùng chung cho trang đầy đủ và popup ở trang Duyệt. */
export async function CorrectionContent({ id, heading }: { id: string; heading: string }) {
  const ctx = await getAccessContext()
  const item = UUID.test(id)
    ? await getCorrection(db, ctx, id).catch((error) => {
        if (error instanceof NotFoundError) return null
        throw error
      })
    : null
  if (!item) return <EmptyState title="Yêu cầu đã rút hoặc không còn" />
  return <CorrectionInbox items={[item]} heading={heading} />
}
