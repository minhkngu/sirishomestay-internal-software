'use server'

import '@/modules/registrations'

import { revalidatePath } from 'next/cache'
import { db } from '@/db/client'
import { toActionResult } from '@/lib/action-result'
import { getAccessContext } from '@/modules/platform'
import {
  createManualHousekeepingTask,
  deleteHousekeepingTask,
  generateAutoHousekeepingTasks,
  moveHousekeepingTask,
  updateHousekeepingTask,
} from './service'
import { addHousekeepingScheduleDates, createHousekeepingSchedule, removeHousekeepingSchedule } from './schedules'

export async function createManualHousekeepingTaskAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const res = await createManualHousekeepingTask(db, ctx, input)
    revalidatePath('/housekeeping')
    revalidatePath('/')
    return res
  })
}

export async function moveHousekeepingTaskAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const res = await moveHousekeepingTask(db, ctx, input)
    revalidatePath('/housekeeping')
    revalidatePath('/')
    return res
  })
}

export async function updateHousekeepingTaskAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const res = await updateHousekeepingTask(db, ctx, input)
    revalidatePath('/housekeeping')
    revalidatePath('/')
    return res
  })
}

export async function deleteHousekeepingTaskAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await deleteHousekeepingTask(db, ctx, input)
    revalidatePath('/housekeeping')
    revalidatePath('/')
  })
}

export async function generateAutoHousekeepingTasksAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const res = await generateAutoHousekeepingTasks(db, ctx, input)
    revalidatePath('/housekeeping')
    revalidatePath('/short-term-guests')
    revalidatePath('/')
    return res
  })
}

export async function createHousekeepingScheduleAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const res = await createHousekeepingSchedule(db, ctx, input)
    revalidatePath('/housekeeping')
    revalidatePath('/')
    return res
  })
}

export async function addHousekeepingScheduleDatesAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const res = await addHousekeepingScheduleDates(db, ctx, input)
    revalidatePath('/housekeeping')
    revalidatePath('/')
    return res
  })
}

export async function removeHousekeepingScheduleAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const res = await removeHousekeepingSchedule(db, ctx, input)
    revalidatePath('/housekeeping')
    revalidatePath('/')
    return res
  })
}
