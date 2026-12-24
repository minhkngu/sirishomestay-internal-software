'use server'

import '@/modules/registrations'

import { eq } from 'drizzle-orm'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { facilities, rooms, shortTermCashCategories, shortTermCashTransactions } from '@/db'
import { db } from '@/db/client'
import { assertCan } from '@/domain/access'
import { formatTimeVN } from '@/domain/dates'
import { ValidationError } from '@/domain/errors'
import { toActionResult } from '@/lib/action-result'
import { formatShortTermCashAlertMessage, formatShortTermCashShiftReportMessage } from '@/lib/telegram/notifications'
import { runAfterSafe } from '@/lib/telegram/run-after'
import { dispatchTelegramEvent, getAccessContext } from '@/modules/platform'
import { fundDeltaForTransaction } from '../../domain/cash-fund'
import {
  applyGuestCredit,
  createGuestCredit,
  updateGuestCredit,
  deleteGuestCredit,
  deleteGuestCreditUsage,
} from './guest-credits'
import {
  collectBoxCash,
  createCashCategory,
  createCashTransaction,
  deleteCashTransaction,
  reimburseStaffAdvance,
  reimburseStaffAdvances,
  returnCashChange,
  undoReimburseStaffAdvance,
  undoReturnCashChange,
  updateCashCategory,
  updateCashTransaction,
} from './service'

async function loadShortTermCashAlertContext(tx: {
  facilityId: string | null
  roomId: string | null
  categoryId: string | null
}) {
  const [facilityRow, roomRow, categoryRow, allTxs] = await Promise.all([
    tx.facilityId
      ? db.select({ name: facilities.name }).from(facilities).where(eq(facilities.id, tx.facilityId)).limit(1)
      : Promise.resolve([]),
    tx.roomId
      ? db.select({ code: rooms.code }).from(rooms).where(eq(rooms.id, tx.roomId)).limit(1)
      : Promise.resolve([]),
    tx.categoryId
      ? db
          .select({ name: shortTermCashCategories.name })
          .from(shortTermCashCategories)
          .where(eq(shortTermCashCategories.id, tx.categoryId))
          .limit(1)
      : Promise.resolve([]),
    db
      .select({
        kind: shortTermCashTransactions.kind,
        amount: shortTermCashTransactions.amount,
        reimbursedAt: shortTermCashTransactions.reimbursedAt,
        reimbursementMethod: shortTermCashTransactions.reimbursementMethod,
        fundStatus: shortTermCashTransactions.fundStatus,
        changeDueAmount: shortTermCashTransactions.changeDueAmount,
        changeReturnedAt: shortTermCashTransactions.changeReturnedAt,
        changeReturnMethod: shortTermCashTransactions.changeReturnMethod,
      })
      .from(shortTermCashTransactions),
  ])
  const currentBalance = allTxs.reduce((sum, row) => sum + fundDeltaForTransaction(row), 0)
  return {
    facilityName: facilityRow[0]?.name ?? null,
    roomCode: roomRow[0]?.code ?? null,
    categoryName: categoryRow[0]?.name ?? null,
    currentBalance,
  }
}

export async function createCashCategoryAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const res = await createCashCategory(db, ctx, input)
    revalidatePath('/settings')
    revalidatePath('/short-term-cash')
    return res
  })
}

export async function updateCashCategoryAction(id: string, input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const res = await updateCashCategory(db, ctx, id, input)
    revalidatePath('/settings')
    revalidatePath('/short-term-cash')
    return res
  })
}

export async function createCashTransactionAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const res = await createCashTransaction(db, ctx, input)
    revalidatePath('/short-term-cash')
    runAfterSafe(async () => {
      const alertCtx = await loadShortTermCashAlertContext(res)
      const msg = formatShortTermCashAlertMessage({
        direction: res.kind,
        facilityName: alertCtx.facilityName,
        roomCode: alertCtx.roomCode,
        categoryName: alertCtx.categoryName,
        amount: res.amount,
        currentBalance: alertCtx.currentBalance,
        occurredOn: res.occurredOn,
        actorName: ctx.fullName || ctx.email,
        note: res.note,
      })
      await dispatchTelegramEvent(db, {
        eventType: 'short_term_cash',
        facilityId: res.facilityId,
        text: msg.text,
        variables: msg.variables,
      })
    })
    return res
  })
}

export async function updateCashTransactionAction(id: string, input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const res = await updateCashTransaction(db, ctx, id, input)
    revalidatePath('/short-term-cash')
    return res
  })
}

export async function reimburseStaffAdvancesAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const res = await reimburseStaffAdvances(db, ctx, input)
    revalidatePath('/short-term-cash')
    return res
  })
}

export async function reimburseStaffAdvanceAction(id: string, input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const res = await reimburseStaffAdvance(db, ctx, id, input)
    revalidatePath('/short-term-cash')
    return res
  })
}

export async function undoReimburseStaffAdvanceAction(id: string) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const res = await undoReimburseStaffAdvance(db, ctx, id)
    revalidatePath('/short-term-cash')
    return res
  })
}

export async function deleteCashTransactionAction(id: string) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await deleteCashTransaction(db, ctx, id)
    revalidatePath('/short-term-cash')
  })
}

export async function collectBoxCashAction(id: string, input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const res = await collectBoxCash(db, ctx, id, input)
    revalidatePath('/short-term-cash')
    runAfterSafe(async () => {
      const alertCtx = await loadShortTermCashAlertContext(res)
      const msg = formatShortTermCashAlertMessage({
        kindLabel: 'Thu hộp tiền mặt',
        direction: 'collect_box',
        facilityName: alertCtx.facilityName,
        roomCode: alertCtx.roomCode,
        categoryName: alertCtx.categoryName,
        amount: res.amount,
        currentBalance: alertCtx.currentBalance,
        occurredOn: res.collectedOn ?? (res.collectedAt ? new Date(res.collectedAt).toISOString().slice(0, 10) : null),
        actorName: ctx.fullName || ctx.email,
        note: res.note,
      })
      await dispatchTelegramEvent(db, {
        eventType: 'short_term_cash',
        facilityId: res.facilityId,
        text: msg.text,
        variables: msg.variables,
      })
    })
    return res
  })
}

export async function returnCashChangeAction(id: string, input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const res = await returnCashChange(db, ctx, id, input)
    revalidatePath('/short-term-cash')
    return res
  })
}

export async function undoReturnCashChangeAction(id: string) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const res = await undoReturnCashChange(db, ctx, id)
    revalidatePath('/short-term-cash')
    return res
  })
}

export async function createGuestCreditAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const res = await createGuestCredit(db, ctx, input)
    revalidatePath('/short-term-cash')
    return res
  })
}

export async function applyGuestCreditAction(creditId: string, input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const res = await applyGuestCredit(db, ctx, creditId, input)
    revalidatePath('/short-term-cash')
    return res
  })
}

export async function deleteGuestCreditUsageAction(usageId: string) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await deleteGuestCreditUsage(db, ctx, usageId)
    revalidatePath('/short-term-cash')
  })
}

export async function deleteGuestCreditAction(creditId: string) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await deleteGuestCredit(db, ctx, creditId)
    revalidatePath('/short-term-cash')
  })
}

export async function updateGuestCreditAction(creditId: string, input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const res = await updateGuestCredit(db, ctx, creditId, input)
    revalidatePath('/short-term-cash')
    return res
  })
}

const shiftReportInput = z.object({
  drawerCash: z.number().int('Tiền trong két phải là số nguyên').min(0, 'Tiền trong két không được âm').safe(),
  note: z.string().trim().max(300, 'Ghi chú tối đa 300 ký tự').optional(),
})

/** Nhân viên cuối ca báo tiền đếm trong két; tồn quỹ và tiền hộp lấy từ sổ, không nhận từ trình duyệt. */
export async function reportCashFundShiftAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    assertCan(ctx, 'short_term_cash')
    const parsed = shiftReportInput.safeParse(input)
    if (!parsed.success) throw new ValidationError(parsed.error.issues[0].message)

    const rows = await db
      .select({
        kind: shortTermCashTransactions.kind,
        amount: shortTermCashTransactions.amount,
        reimbursedAt: shortTermCashTransactions.reimbursedAt,
        reimbursementMethod: shortTermCashTransactions.reimbursementMethod,
        fundStatus: shortTermCashTransactions.fundStatus,
        changeDueAmount: shortTermCashTransactions.changeDueAmount,
        changeReturnedAt: shortTermCashTransactions.changeReturnedAt,
        changeReturnMethod: shortTermCashTransactions.changeReturnMethod,
      })
      .from(shortTermCashTransactions)
    const bookBalance = rows.reduce((sum, row) => sum + fundDeltaForTransaction(row), 0)
    const inBoxTotal = rows.reduce(
      (sum, row) => (row.kind === 'cash_in' && row.fundStatus === 'in_box' ? sum + row.amount : sum),
      0,
    )

    const msg = formatShortTermCashShiftReportMessage({
      bookBalance,
      inBoxTotal,
      drawerCash: parsed.data.drawerCash,
      reportedAt: formatTimeVN(new Date()),
      actorName: ctx.fullName || ctx.email,
      note: parsed.data.note,
    })
    const res = await dispatchTelegramEvent(db, {
      eventType: 'short_term_cash_report',
      facilityId: null,
      text: msg.text,
      variables: msg.variables,
    })
    if (res.matched === 0) {
      throw new ValidationError(
        "Chưa có quy tắc Telegram nào đang bật cho mục 'Báo quỹ cuối ca'. Vào Cài đặt → Thông báo Telegram để thêm quy tắc.",
      )
    }
    if (res.sent === 0 && res.errors.length > 0) {
      throw new ValidationError(`Không gửi được thông báo: ${res.errors[0]}`)
    }
    return { sent: res.sent, difference: parsed.data.drawerCash - bookBalance }
  })
}
