'use server'

import '@/modules/registrations'

import { revalidatePath } from 'next/cache'
import { db } from '@/db/client'
import { toActionResult } from '@/lib/action-result'
import { formatIncidentAlertMessage } from '@/lib/telegram/notifications'
import { runAfterSafe } from '@/lib/telegram/run-after'
import { listContactLinks } from '@/modules/contacts'
import { listFacilities, roomCodesByIds } from '@/modules/facilities'
import {
  dispatchTelegramEvent,
  getAccessContext,
  getTelegramBotUsername,
  readTelegramPhotos,
  telegramPhotoCaption,
} from '@/modules/platform'
import { userNamesByIds } from '@/modules/users'
import {
  addIncidentComment,
  deleteIncidentComment,
  listIncidentComments,
  listIncidentMentionable,
  listIncidentRefOptions,
  updateIncidentComment,
} from './comments'
import {
  acceptIncident,
  createIncident,
  deleteIncident,
  getIncident,
  getIncidentEditOptions,
  getIncidentHandlerOptions,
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

async function notifyIncident(
  mode: 'created' | 'updated',
  id: string,
  ctx: Awaited<ReturnType<typeof getAccessContext>>,
) {
  const inc = await getIncident(db, ctx, id)
  const [facilities, roomCodes, assignees, contactLinks] = await Promise.all([
    listFacilities(db, ctx),
    inc.roomId ? roomCodesByIds(db, ctx, [inc.roomId]) : Promise.resolve(new Map<string, string>()),
    inc.assigneeId ? userNamesByIds(db, ctx, [inc.assigneeId]) : Promise.resolve(new Map<string, string>()),
    listContactLinks(db, 'incident', [id]),
  ])
  const facilityName = facilities.find((f) => f.id === inc.facilityId)?.name ?? null
  const msg = formatIncidentAlertMessage({
    mode,
    id: inc.id,
    title: inc.title,
    status: inc.status,
    priority: inc.priority,
    facilityName,
    roomCode: inc.roomId ? (roomCodes.get(inc.roomId) ?? null) : null,
    assigneeName: inc.assigneeId ? (assignees.get(inc.assigneeId) ?? null) : null,
    contactNames: (contactLinks.get(id) ?? []).map((c) => c.name),
    actorName: ctx.fullName || ctx.email,
    description: inc.description,
    botUsername: getTelegramBotUsername(),
  })
  // Ảnh hiện có của sự cố đi kèm tin; sự cố mới thường chưa có ảnh vì ảnh thêm sau ở trang chi tiết.
  const { photos, extra } = await readTelegramPhotos(db, ctx, 'incident_photo', id)
  await dispatchTelegramEvent(db, {
    eventType: mode === 'created' ? 'incident_created' : 'incident_updated',
    facilityId: inc.facilityId,
    text: msg.text,
    variables: msg.variables,
    replyMarkup: msg.replyMarkup,
    photos,
    photoCaption: telegramPhotoCaption(`Ảnh sự cố: ${inc.title}`, extra),
  })
}

export async function createIncidentAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const r = await createIncident(db, ctx, input)
    refresh()
    runAfterSafe(() => notifyIncident('created', r.id, ctx))
    return { id: r.id }
  })
}
export async function updateIncidentAction(id: string, input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await updateIncident(db, ctx, id, input)
    refresh()
    return {}
  })
}
export async function setIncidentStatusAction(id: string, status: IncidentStatus) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await setIncidentStatus(db, ctx, id, status)
    refresh()
    runAfterSafe(() => notifyIncident('updated', id, ctx))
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
  return toActionResult(async () => addIncidentComment(db, ctx, incidentId, input))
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

/** Dữ liệu cho popup nhận xử lý; chỉ đọc. */
export async function getIncidentHandlerOptionsAction(id: string) {
  const ctx = await getAccessContext()
  return toActionResult(() => getIncidentHandlerOptions(db, ctx, id))
}

/** Nhận xử lý: ghi người xử lý và chuyển sang đang xử lý. */
export async function acceptIncidentAction(id: string, input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await acceptIncident(db, ctx, id, input)
    refresh()
    runAfterSafe(() => notifyIncident('updated', id, ctx))
    return {}
  })
}
