import { notFound } from 'next/navigation'
import { db } from '@/db/client'
import { assertCan, canDelete } from '@/domain/access'
import { NotFoundError } from '@/domain/errors'
import { listRooms } from '@/modules/facilities'
import { getAccessContext } from '@/modules/platform'
import { getShortTermStayDetail } from '@/modules/short-term'
import { StayDetail } from '@/modules/short-term/ui'

export default async function ShortTermStayDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const ctx = await getAccessContext()
  let detail: Awaited<ReturnType<typeof getShortTermStayDetail>>
  let facilityRooms: { id: string; code: string }[]
  try {
    assertCan(ctx, 'short_term_guests')
    detail = await getShortTermStayDetail(db, ctx, id)
    if (detail.stay.facilityId) {
      const rooms = await listRooms(db, ctx, { facilityId: detail.stay.facilityId })
      facilityRooms = rooms.map((r) => ({ id: r.id, code: r.code }))
    } else {
      facilityRooms = []
    }
  } catch (e) {
    if (e instanceof NotFoundError) notFound()
    throw e
  }
  return (
    <StayDetail
      detail={detail}
      facilityRooms={facilityRooms}
      canDelete={canDelete(ctx, 'short_term_guests', detail.stay.facilityId ?? undefined)}
    />
  )
}
