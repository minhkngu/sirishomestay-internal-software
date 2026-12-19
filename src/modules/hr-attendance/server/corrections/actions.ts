'use server'

import '@/modules/registrations'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { db } from '@/db/client'
import { toActionResult } from '@/lib/action-result'
import { runAfterSafe } from '@/lib/telegram/run-after'
import { parseInput } from '@/lib/zod-errors'
import { getAccessContext, getStorage } from '@/modules/platform'
import { notifyCorrectionCancelled, notifyCorrectionDecided, notifyCorrectionSent } from './notify'
import { saveCorrectionNotice } from './notice'
import {
  approveCorrection,
  cancelCorrection,
  createCorrection,
  getCorrectionDay,
  rejectCorrection,
  saveCorrectionApprovers,
  submitCorrection,
} from './service'

const idOf = (id: unknown) => parseInput(z.uuid(), id)

function revalidate() {
  revalidatePath('/my-schedule')
  revalidatePath('/approvals')
  revalidatePath('/hr/attendance')
  revalidatePath('/hr/timesheet')
}

/** Chỉ đọc: bản ghi, ca và mẫu ca của một ngày cho form yêu cầu. */
export async function getCorrectionDayAction(day: string) {
  const ctx = await getAccessContext()
  return toActionResult(() => getCorrectionDay(db, ctx, parseInput(z.iso.date(), day)))
}

export async function createCorrectionAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => ({ id: (await createCorrection(db, ctx, input)).id }))
}

export async function submitCorrectionAction(id: string) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const row = await submitCorrection(db, ctx, idOf(id))
    runAfterSafe(() => notifyCorrectionSent(db, row, ctx))
    revalidate()
  })
}

export async function cancelCorrectionAction(id: string) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const row = await cancelCorrection(db, ctx, getStorage(), idOf(id))
    runAfterSafe(() => notifyCorrectionCancelled(row))
    revalidate()
  })
}

export async function approveCorrectionAction(id: string) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const row = await approveCorrection(db, ctx, idOf(id))
    runAfterSafe(() => notifyCorrectionDecided(db, row, ctx))
    revalidate()
  })
}

export async function rejectCorrectionAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const row = await rejectCorrection(db, ctx, input)
    runAfterSafe(() => notifyCorrectionDecided(db, row, ctx))
    revalidate()
  })
}

export async function saveCorrectionNoticeAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const notice = await saveCorrectionNotice(db, ctx, input)
    revalidatePath('/settings')
    return notice
  })
}

export async function saveCorrectionApproversAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const userIds = await saveCorrectionApprovers(db, ctx, input)
    revalidatePath('/settings')
    revalidatePath('/approvals')
    return { userIds }
  })
}
