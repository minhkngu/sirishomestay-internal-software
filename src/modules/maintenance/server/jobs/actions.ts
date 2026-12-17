'use server'

import '@/modules/registrations'

import { revalidatePath } from 'next/cache'
import { db } from '@/db/client'
import { toActionResult } from '@/lib/action-result'
import { getAccessContext } from '@/modules/platform'
import { createJob, deleteJob, deleteLog, getJobDetail, logJobDone, setJobActive, updateJob } from './service'

function refresh() {
  revalidatePath('/maintenance')
  revalidatePath('/')
}

export async function createJobAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const r = await createJob(db, ctx, input)
    refresh()
    return { id: r.id }
  })
}

export async function updateJobAction(id: string, input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await updateJob(db, ctx, id, input)
    refresh()
    return { id }
  })
}

export async function setJobActiveAction(id: string, active: boolean) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await setJobActive(db, ctx, id, active)
    refresh()
    return { id }
  })
}

export async function deleteJobAction(id: string) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await deleteJob(db, ctx, id)
    refresh()
    return { id }
  })
}

export async function logJobDoneAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const r = await logJobDone(db, ctx, input)
    refresh()
    return r
  })
}

export async function deleteLogAction(logId: string) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await deleteLog(db, ctx, logId)
    refresh()
    return { logId }
  })
}

export async function getJobDetailAction(id: string) {
  const ctx = await getAccessContext()
  return toActionResult(() => getJobDetail(db, ctx, id))
}
