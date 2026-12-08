'use server'
import '@/modules/registrations'
import { revalidatePath } from 'next/cache'
import { db } from '@/db/client'
import { ForbiddenError } from '@/domain/errors'
import { toActionResult } from '@/lib/action-result'
import { runAfterSafe } from '@/lib/telegram/run-after'
import { getAccessContext, getStorage } from '@/modules/platform'
import { adjustRequestLine } from './adjust'
import { notifyAdjusted, notifyDeleted, notifyRequest } from './notify'
import { payRequest } from './pay'
import { getRequestLineDetails } from './line-details'
import { resendRequest } from './resend'
import { approveRequest, createRequest, deleteRequest, getRequest, returnRequest, updateRequest } from './service'
import { getRequestFormData } from './sources'
import { versionInput } from './schemas'

/** Chi tiền ghi vào nhiều màn nên làm mới cả các màn đó. */
function revalidatePayments() {
  for (const path of ['/payments', '/cashbook', '/short-term-cash', '/purchasing']) revalidatePath(path)
  revalidatePath('/payments/[id]', 'page')
}

const idOf = (input: unknown) => versionInput.pick({ id: true }).parse(input).id

export async function createPaymentRequestAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const result = await createRequest(db, ctx, input)
    runAfterSafe(() => notifyRequest(db, result.id, ctx))
    revalidatePayments()
    return result
  })
}

export async function updatePaymentRequestAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const result = await updateRequest(db, ctx, input)
    runAfterSafe(() => notifyRequest(db, result.id, ctx))
    revalidatePayments()
    return result
  })
}

export async function approvePaymentRequestAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await approveRequest(db, ctx, input)
    const id = idOf(input)
    runAfterSafe(() => notifyRequest(db, id, ctx))
    revalidatePayments()
  })
}

export async function returnPaymentRequestAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await returnRequest(db, ctx, input)
    const id = idOf(input)
    runAfterSafe(() => notifyRequest(db, id, ctx))
    revalidatePayments()
  })
}

export async function adjustPaymentLineAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await adjustRequestLine(db, ctx, input)
    const id = idOf(input)
    runAfterSafe(() => notifyAdjusted(db, id, ctx))
    revalidatePayments()
  })
}

export async function payPaymentRequestAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await payRequest(db, ctx, input)
    const id = idOf(input)
    runAfterSafe(() => notifyRequest(db, id, ctx))
    revalidatePayments()
  })
}

export async function resendPaymentRequestAction(id: string) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await resendRequest(db, ctx, { id })
    revalidatePayments()
  })
}

export async function deletePaymentRequestAction(id: string) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const removed = await deleteRequest(db, ctx, getStorage(), id)
    runAfterSafe(() => notifyDeleted(removed, ctx))
    revalidatePayments()
  })
}

/** Chỉ đọc: dữ liệu cho form sửa phiếu mở từ danh sách. */
export async function getPaymentFormDataAction(id: string) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const request = await getRequest(db, ctx, idOf({ id }))
    if (!request.allowed.edit) throw new ForbiddenError('Phiếu này không sửa được nữa')
    return getRequestFormData(db, ctx, id)
  })
}

/** Chỉ đọc: chi tiết các khoản cho ô xem nhanh ở danh sách. */
export async function getPaymentLineDetailsAction(id: string) {
  const ctx = await getAccessContext()
  return toActionResult(() => getRequestLineDetails(db, ctx, idOf({ id })))
}
