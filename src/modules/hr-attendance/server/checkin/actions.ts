'use server'
import '@/modules/registrations'
import { revalidatePath } from 'next/cache'
import { db } from '@/db/client'
import { toActionResult } from '@/lib/action-result'
import { getAccessContext } from '@/modules/platform'
import { clockIn, clockOut, saveCheckinSettings } from './service'

const PATHS = ['/my-schedule', '/hr/timesheet', '/hr/payroll', '/my-payroll']

export async function clockInAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await clockIn(db, ctx, input)
    for (const path of PATHS) revalidatePath(path)
  })
}

export async function clockOutAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await clockOut(db, ctx, input)
    for (const path of PATHS) revalidatePath(path)
  })
}

export async function saveCheckinSettingsAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const settings = await saveCheckinSettings(db, ctx, input)
    revalidatePath('/settings')
    return settings
  })
}
