'use server'

import '@/modules/registrations'

import { revalidatePath } from 'next/cache'
import { db } from '@/db/client'
import { getAccessContext } from '@/modules/platform'
import { toActionResult } from '@/lib/action-result'
import { ValidationError } from '@/domain/errors'
import { z } from 'zod'
import { decideReview, mergeCustomers, revertMerge } from './review'
import { searchCustomers } from './service'

export async function decideReviewAction(itemId: string, input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await decideReview(db, ctx, itemId, input)
    revalidatePath('/tenants')
    revalidatePath('/tenants/review')
    revalidatePath('/short-term-guests')
    return { id: itemId }
  })
}

export async function mergeCustomersAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const m = await mergeCustomers(db, ctx, input)
    revalidatePath('/tenants')
    revalidatePath('/tenants/review')
    return { id: m.id }
  })
}

export async function revertMergeAction(mergeId: string) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const r = await revertMerge(db, ctx, mergeId)
    revalidatePath('/tenants')
    revalidatePath('/tenants/review')
    return r
  })
}

const searchSchema = z.object({
  q: z.string().max(100).optional(),
  purpose: z.enum(['stay', 'deposit', 'contract', 'occupant']),
  facilityId: z.uuid().optional(),
})

/** Tìm khách để chọn ở form: chỉ trả trường tối thiểu, đã lọc theo quyền và phạm vi của người dùng. */
export async function searchCustomersAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const parsed = searchSchema.safeParse(input)
    if (!parsed.success) throw new ValidationError('Từ khoá tìm kiếm chưa hợp lệ')
    return searchCustomers(db, ctx, parsed.data)
  })
}
