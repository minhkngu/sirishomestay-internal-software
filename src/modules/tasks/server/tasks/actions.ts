'use server'

import '@/modules/registrations'

import { revalidatePath } from 'next/cache'
import { db } from '@/db/client'
import { toActionResult } from '@/lib/action-result'
import { runAfterSafe } from '@/lib/telegram/run-after'
import { getAccessContext } from '@/modules/platform'
import {
  addTaskComment,
  createTask,
  deleteTask,
  listTaskComments,
  listTaskMentionable,
  setTaskStatus,
  updateTask,
} from './service'
import { notifyTaskComment } from './notify'

const refresh = () => {
  revalidatePath('/tasks', 'layout')
  revalidatePath('/')
}
export async function createTaskAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const r = await createTask(db, ctx, input)
    refresh()
    return r
  })
}
export async function updateTaskAction(id: string, input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await updateTask(db, ctx, id, input)
    refresh()
    return {}
  })
}
export async function setTaskStatusAction(id: string, status: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await setTaskStatus(db, ctx, id, status)
    refresh()
    return {}
  })
}
export async function deleteTaskAction(id: string) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await deleteTask(db, ctx, id)
    refresh()
    return {}
  })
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
    runAfterSafe(async () => void (await notifyTaskComment(db, r.id)))
    revalidatePath('/')
    return r
  })
}
