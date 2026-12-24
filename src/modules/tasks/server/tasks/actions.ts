'use server'

import '@/modules/registrations'

import { revalidatePath } from 'next/cache'
import { db } from '@/db/client'
import { toActionResult } from '@/lib/action-result'
import { runAfterSafe } from '@/lib/telegram/run-after'
import { getAccessContext, getStorage, purgeOwnerFiles } from '@/modules/platform'
import {
  addTaskComment,
  createTask,
  deleteTask,
  listTaskComments,
  listTaskMentionable,
  listTaskPhotos,
  setTaskPlaceDone,
  setTaskStatus,
  updateTask,
} from './service'
import { notifyTaskAdded, notifyTaskComment, notifyTaskStatus } from './notify'

/** Ảnh và trao đổi của cửa sổ chi tiết, tải một lần. */
async function taskPanel(ctx: Awaited<ReturnType<typeof getAccessContext>>, id: string) {
  const [photos, comments] = await Promise.all([listTaskPhotos(db, ctx, id), listTaskComments(db, ctx, id)])
  return { photos, comments }
}
const refresh = () => {
  revalidatePath('/tasks', 'layout')
  revalidatePath('/')
}
export async function createTaskAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const { id, added } = await createTask(db, ctx, input)
    refresh()
    runAfterSafe(async () => void (await notifyTaskAdded(db, ctx, id, added)))
    return { id }
  })
}
export async function updateTaskAction(id: string, input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const { added } = await updateTask(db, ctx, id, input)
    refresh()
    runAfterSafe(async () => void (await notifyTaskAdded(db, ctx, id, added)))
    return {}
  })
}
export async function setTaskStatusAction(id: string, status: unknown, withPanel = false) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const change = await setTaskStatus(db, ctx, id, status)
    refresh()
    if (change) runAfterSafe(async () => void (await notifyTaskStatus(db, ctx, id, change)))
    // Kèm trao đổi để hiện ngay dòng đổi trạng thái.
    return { panel: withPanel ? await taskPanel(ctx, id).catch(() => null) : null }
  })
}
export async function deleteTaskAction(id: string) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await deleteTask(db, ctx, id)
    await purgeOwnerFiles(db, ctx, getStorage(), 'task_photo', id)
    refresh()
    return {}
  })
}
export async function setTaskPlaceDoneAction(placeId: string, done: boolean) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const place = await setTaskPlaceDone(db, ctx, { placeId, done })
    refresh()
    return place
  })
}
export async function listTaskPhotosAction(taskId: string) {
  const ctx = await getAccessContext()
  return toActionResult(() => listTaskPhotos(db, ctx, taskId))
}
export async function getTaskPanelAction(taskId: string) {
  const ctx = await getAccessContext()
  return toActionResult(() => taskPanel(ctx, taskId))
}
export async function listTaskCommentsAction(taskId: string) {
  const ctx = await getAccessContext()
  return toActionResult(() => listTaskComments(db, ctx, taskId))
}
export async function listTaskMentionableAction(taskId: string) {
  const ctx = await getAccessContext()
  return toActionResult(() => listTaskMentionable(db, ctx, taskId))
}
export async function addTaskCommentAction(taskId: string, input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const r = await addTaskComment(db, ctx, taskId, input)
    runAfterSafe(async () => void (await notifyTaskComment(db, ctx, r.id)))
    revalidatePath('/')
    return r
  })
}
