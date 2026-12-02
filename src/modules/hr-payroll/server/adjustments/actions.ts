'use server'
import '@/modules/registrations'
import { revalidatePath } from 'next/cache'
import { db } from '@/db/client'
import { toActionResult } from '@/lib/action-result'
import { getAccessContext } from '@/modules/platform'
import { recordAllowance, recordSalaryAdvance, recordViolation, saveViolationRule } from './service'

export async function saveViolationRuleAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const result = await saveViolationRule(db, ctx, input)
    revalidatePath('/settings')
    revalidatePath('/hr/payroll')
    return result
  })
}
export async function recordViolationAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const result = await recordViolation(db, ctx, input)
    revalidatePath('/hr/payroll')
    return result
  })
}
export async function recordAllowanceAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const result = await recordAllowance(db, ctx, input)
    revalidatePath('/hr/payroll')
    return result
  })
}
export async function recordSalaryAdvanceAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const result = await recordSalaryAdvance(db, ctx, input)
    revalidatePath('/hr/payroll')
    return result
  })
}
