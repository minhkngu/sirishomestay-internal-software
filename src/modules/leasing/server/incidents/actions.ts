'use server'

import '@/modules/registrations'

import { revalidatePath } from 'next/cache'
import { db } from '@/db/client'
import { toActionResult } from '@/lib/action-result'
import { runAfterSafe } from '@/lib/telegram/run-after'
import { getAccessContext } from '@/modules/platform'
import {
  addIncidentComment,
  deleteIncidentComment,
  listIncidentComments,
  listIncidentMentionable,
  listIncidentRefOptions,
  updateIncidentComment,
} from './comments'
import { notifyIncidentAdded, notifyIncidentComment, notifyIncidentStatus } from './notify'
import {
  createIncident,
  deleteIncident,
  getIncidentEditOptions,
  getIncidentPeek,
  setIncidentLinks,
  setIncidentPlaceDone,
  setIncidentStatus,
  suggestIncidentHandlers,
  updateIncident,
  type IncidentStatus,
} from './service'

const refresh = () => {
  revalidatePath('/incidents', 'layout')
  revalidatePath('/rooms', 'layout')
  revalidatePath('/contracts', 'layout')
}

export async function createIncidentAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const r = await createIncident(db, ctx, input)
    refresh()
    runAfterSafe(async () => void (await notifyIncidentAdded(db, ctx, r.id, r.added)))
    return { id: r.id }
  })
}
export async function updateIncidentAction(id: string, input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const r = await updateIncident(db, ctx, id, input)
    refresh()
    runAfterSafe(async () => void (await notifyIncidentAdded(db, ctx, id, r.added)))
    return {}
  })
}
export async function setIncidentStatusAction(id: string, status: IncidentStatus) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const r = await setIncidentStatus(db, ctx, id, status)
    refresh()
    runAfterSafe(async () => void (await notifyIncidentStatus(db, ctx, id, { from: r.from, to: status })))
    return {}
  })
}
/** Tick xong hoặc bỏ tick một vị trí của sự cố. */
export async function setIncidentPlaceDoneAction(placeId: string, done: boolean) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const place = await setIncidentPlaceDone(db, ctx, { placeId, done })
    // Chỉ làm mới danh sách sự cố (tiến độ trên thẻ); không làm mới cả các nhóm trang để tick nhanh.
    revalidatePath('/incidents')
    return place
  })
}
export async function setIncidentLinksAction(id: string, ids: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await setIncidentLinks(db, ctx, id, ids)
    refresh()
    return {}
  })
}

/** Đọc nhanh một sự cố để xem trong ô nhỏ; không ghi gì nên không revalidate. */
export async function getIncidentPeekAction(id: string) {
  const ctx = await getAccessContext()
  return toActionResult(() => getIncidentPeek(db, ctx, id))
}

/** Thread trao đổi của sự cố; chỉ đọc. */
export async function listIncidentCommentsAction(incidentId: string) {
  const ctx = await getAccessContext()
  return toActionResult(() => listIncidentComments(db, ctx, incidentId))
}
export async function addIncidentCommentAction(incidentId: string, input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const r = await addIncidentComment(db, ctx, incidentId, input)
    runAfterSafe(async () => void (await notifyIncidentComment(db, ctx, r.id)))
    return r
  })
}
export async function updateIncidentCommentAction(commentId: string, input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await updateIncidentComment(db, ctx, commentId, input)
    return {}
  })
}
/** Người có thể nhắc tên trong thread; chỉ đọc. */
export async function listIncidentMentionableAction(incidentId: string) {
  const ctx = await getAccessContext()
  return toActionResult(() => listIncidentMentionable(db, ctx, incidentId))
}
/** Sự cố cũ có thể gắn vào tin; chỉ đọc. */
export async function listIncidentRefOptionsAction(incidentId: string) {
  const ctx = await getAccessContext()
  return toActionResult(() => listIncidentRefOptions(db, ctx, incidentId))
}
export async function deleteIncidentCommentAction(commentId: string) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await deleteIncidentComment(db, ctx, commentId)
    return {}
  })
}

export async function deleteIncidentAction(id: string) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await deleteIncident(db, ctx, id)
    refresh()
    return {}
  })
}

/** Dữ liệu cho form sửa sự cố; chỉ đọc. */
export async function getIncidentEditOptionsAction(id: string) {
  const ctx = await getAccessContext()
  return toActionResult(() => getIncidentEditOptions(db, ctx, id))
}

/** Gợi ý người xử lý theo nội dung sự cố; chỉ đọc. */
export async function suggestIncidentHandlersAction(input: { title: string; description?: string }) {
  const ctx = await getAccessContext()
  return toActionResult(() => suggestIncidentHandlers(db, ctx, input))
}
