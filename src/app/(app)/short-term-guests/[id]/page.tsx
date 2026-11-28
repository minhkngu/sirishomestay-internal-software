import { notFound } from 'next/navigation'
import { db } from '@/db/client'
import { assertCan } from '@/domain/access'
import { NotFoundError } from '@/domain/errors'
import { listRooms } from '@/modules/facilities'
import { getAccessContext } from '@/modules/platform'
import { getShortTermStayDetail } from '@/modules/short-term'
import { StayDetail } from '@/modules/short-term/ui'

export default async function ShortTermStayDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const ctx = await getAccessContext()
  try {
    assertCan(ctx, 'short_term_guests')
    const detail = await getShortTermStayDetail(db, ctx, id)
    const rooms = await listRooms(db, ctx, detail.stay.facilityId)
    return (
      <StayDetail
        detail={detail}
        facilityRooms={rooms.filter((r) => r.isActive).map((r) => ({ id: r.id, code: r.code }))}
      />
    )
  } catch (e) {
    if (e instanceof NotFoundError) notFound()
    throw e
  }
}
