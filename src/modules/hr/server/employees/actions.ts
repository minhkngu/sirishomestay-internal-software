'use server'
import '@/modules/registrations'
import { revalidatePath } from 'next/cache'
import { db } from '@/db/client'
import { toActionResult } from '@/lib/action-result'
import { getAccessContext } from '@/modules/platform'
import { deleteEmployee, getEmployee, listEmployeeAccounts, saveEmployee } from './service'

export async function saveEmployeeAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const row = await saveEmployee(db, ctx, input)
    revalidatePath('/hr')
    revalidatePath(`/hr/${row.id}`)
    revalidatePath('/hr/timesheet')
    revalidatePath('/hr/payroll')
    revalidatePath('/my-schedule')
    return { id: row.id }
  })
}

export async function getEmployeeAction(id: string) {
  const ctx = await getAccessContext()
  return toActionResult(() => getEmployee(db, ctx, id))
}

export async function listEmployeeAccountsAction() {
  const ctx = await getAccessContext()
  return toActionResult(() => listEmployeeAccounts(db, ctx))
}

export async function deleteEmployeeAction(id: string) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await deleteEmployee(db, ctx, id)
    for (const path of ['/hr', '/hr/timesheet', '/hr/payroll']) revalidatePath(path)
  })
}
