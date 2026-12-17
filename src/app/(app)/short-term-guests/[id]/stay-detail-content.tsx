import { notFound } from 'next/navigation'
import { db } from '@/db/client'
import { canDelete, assertCanView, assertCan } from '@/domain/access'
import { NotFoundError } from '@/domain/errors'
import { listRooms } from '@/modules/facilities'
import { getAccessContext } from '@/modules/platform'
import { getShortTermStayDetail } from '@/modules/short-term'
import { StayDetail, StayEditPanel } from '@/modules/short-term/ui'

async function loadStay(id: string, forEdit: boolean) {
  const ctx = await getAccessContext()
  try {
    if (forEdit) assertCan(ctx, 'short_term_guests')
    else assertCanView(ctx, 'short_term_guests')
    const detail = await getShortTermStayDetail(db, ctx, id)
    const facilityRooms = detail.stay.facilityId
      ? (await listRooms(db, ctx, { facilityId: detail.stay.facilityId })).map((r) => ({ id: r.id, code: r.code }))
      : []
    return { ctx, detail, facilityRooms }
  } catch (e) {
    if (e instanceof NotFoundError) notFound()
    throw e
  }
}

/** Thân chi tiết khách ngắn hạn; dùng cho cả trang đầy đủ lẫn popup. */
export async function StayDetailContent({ id }: { id: string }) {
  const { ctx, detail, facilityRooms } = await loadStay(id, false)
  return (
    <StayDetail
      detail={detail}
      facilityRooms={facilityRooms}
      canDelete={canDelete(ctx, 'short_term_guests', detail.stay.facilityId ?? undefined)}
    />
  )
}

/** Thân form sửa hồ sơ khách ngắn hạn; bấm "Sửa" ở danh sách vào thẳng đây (một lần bấm). */
export async function StayEditContent({ id }: { id: string }) {
  const { detail } = await loadStay(id, true)
  return <StayEditPanel detail={detail} />
}
