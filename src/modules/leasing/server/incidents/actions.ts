'use server'

import '@/modules/registrations'

import { revalidatePath } from 'next/cache'
import { db } from '@/db/client'
import { toActionResult } from '@/lib/action-result'
import { getAccessContext } from '@/modules/platform'
import {
  acceptIncident,
  createIncident,
  deleteIncident,
  getIncidentEditOptions,
  getIncidentHandlerOptions,
  getIncidentPeek,
  setIncidentLinks,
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
    return {}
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
    return {}
  })
}
