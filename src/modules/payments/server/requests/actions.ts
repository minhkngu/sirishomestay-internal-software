'use server'
import '@/modules/registrations'
import { revalidatePath } from 'next/cache'
import { db } from '@/db/client'
import { ForbiddenError } from '@/domain/errors'
import { toActionResult } from '@/lib/action-result'
import { runAfterSafe } from '@/lib/telegram/run-after'
import { getFinanceCashBalance, getFinanceCashOfRequest } from '@/modules/cashbook'
import { getAccessContext, getStorage } from '@/modules/platform'
import { adjustRequestLine } from './adjust'
import { notifyAdjusted, notifyDeleted, notifyRequest } from './notify'
import { payRequest } from './pay'
import { changePaidRequestMethodToTransfer, reopenPaidRequest } from './payout-edit'
import { getRequestLineDetails } from './line-details'
import { resendRequest } from './resend'
import {
  approveRequest,
  approveSavedDirectly,
  createRequest,
  deleteRequest,
  getRequest,
  returnRequest,
  updateRequest,
} from './service'
import { getRequestFormData } from './sources'
import { versionInput } from './schemas'

/** Chi tiền ghi vào nhiều màn nên làm mới cả các màn đó. */
function revalidatePayments() {
  for (const path of ['/payments', '/cashbook', '/short-term-cash', '/purchasing', '/finance-cash'])
    revalidatePath(path)
  revalidatePath('/payments/[id]', 'page')
}

const idOf = (input: unknown) => versionInput.pick({ id: true }).parse(input).id

/**
 * `notify: false` khi form còn ảnh phải tải lên: tin Telegram gửi sau, bằng `announcePaymentRequestAction`,
 * để ảnh đi kèm tin (ảnh chỉ tải được sau khi có phiếu).
 */
export async function createPaymentRequestAction(input: unknown, opts?: { notify?: boolean }) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const result = await createRequest(db, ctx, input)
    // Còn ảnh phải tải lên (notify: false) thì announcePaymentRequestAction duyệt và báo tin sau.
    let approved = false
    if (opts?.notify !== false) {
      approved = await approveSavedDirectly(db, ctx, result.id)
      runAfterSafe(() => notifyRequest(db, result.id, ctx))
    }
    revalidatePayments()
    return { ...result, approved }
  })
}

export async function updatePaymentRequestAction(input: unknown, opts?: { notify?: boolean }) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const result = await updateRequest(db, ctx, input)
    let approved = false
    if (opts?.notify !== false) {
      approved = await approveSavedDirectly(db, ctx, result.id)
      runAfterSafe(() => notifyRequest(db, result.id, ctx))
    }
    revalidatePayments()
    return { ...result, approved }
  })
}

/** Gửi tin Telegram của phiếu sau khi ảnh đã tải xong. Chỉ người lập (hoặc quản trị viên vừa sửa) gọi được. */
export async function announcePaymentRequestAction(id: string) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const request = await getRequest(db, ctx, idOf({ id }))
    if (request.createdBy !== ctx.userId && !ctx.isAdmin)
      throw new ForbiddenError('Chỉ người lập phiếu gửi được tin này')
    const approved = await approveSavedDirectly(db, ctx, request.id)
    await notifyRequest(db, request.id, ctx)
    if (approved) revalidatePayments()
    return { approved }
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

/** `refund` chỉ có nghĩa khi xoá phiếu đã chi: true hoàn các khoản đã ghi, false giữ nguyên chúng. */
export async function deletePaymentRequestAction(id: string, refund = true) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const removed = await deleteRequest(db, ctx, getStorage(), id, refund)
    runAfterSafe(() => notifyDeleted(removed, ctx))
    revalidatePayments()
  })
}

/** Chỉ đọc: số dư sổ tiền mặt của tài chính, hiện trong hộp thoại chi phiếu. */
export async function getCashBalanceAction() {
  const ctx = await getAccessContext()
  return toActionResult(() => getFinanceCashBalance(db, ctx))
}

/** Chỉ đọc: tiền mặt phiếu đã trừ khỏi sổ, hỏi khi quản trị xoá phiếu đã chi. */
export async function getPaidCashAction(id: string) {
  const ctx = await getAccessContext()
  return toActionResult(() => getFinanceCashOfRequest(db, ctx, idOf({ id })))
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

/** Đổi phương thức chi từ Tiền mặt sang Chuyển khoản tại Quỹ kế toán. */
export async function changePaidRequestMethodToTransferAction(id: string) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await changePaidRequestMethodToTransfer(db, ctx, idOf({ id }))
    revalidatePayments()
  })
}

/** Xoá dòng chi ở Quỹ kế toán: hoàn tiền về quỹ và đưa phiếu về Chờ chi để chi lại. */
export async function reopenPaidRequestAction(id: string) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await reopenPaidRequest(db, ctx, idOf({ id }))
    revalidatePayments()
  })
}
