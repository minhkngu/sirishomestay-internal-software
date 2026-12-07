'use server'
import '@/modules/registrations'
import { revalidatePath } from 'next/cache'
import { db } from '@/db/client'
import { assertCan } from '@/domain/access'
import { ValidationError } from '@/domain/errors'
import { toActionResult } from '@/lib/action-result'
import { formatPayrollDisbursementAlertMessage } from '@/lib/telegram/notifications'
import { dispatchTelegramEvent, getAccessContext, getTelegramBotUsername } from '@/modules/platform'
import { saveDisbursement } from './disbursement'

export async function finalizePayrollAction(month: string) {
  void month
  return { ok: false as const, error: 'Không còn sử dụng thao tác chốt kỳ lương' }
}
export async function reopenPayrollAction(input: unknown) {
  void input
  return { ok: false as const, error: 'Không còn sử dụng thao tác mở lại kỳ lương' }
}

export async function saveDisbursementAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await saveDisbursement(db, ctx, input)
    revalidatePath('/hr/payments')
    revalidatePath('/hr/payroll')
    revalidatePath('/my-payroll')
  })
}

export async function notifyPayrollDisbursementAction(input: {
  month: string
  employeeCount: number
  totalPayable: number
  sections: Array<{
    label: string
    count: number
    payable: number
    members?: Array<{ fullName: string; payable: number }>
  }>
  note?: string
}) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    assertCan(ctx, 'hr_payroll')
    if (!input.month || input.employeeCount <= 0) {
      throw new ValidationError('Không có dữ liệu bảng lương để báo')
    }
    const msg = formatPayrollDisbursementAlertMessage({
      month: input.month,
      employeeCount: input.employeeCount,
      totalPayable: input.totalPayable,
      sections: input.sections,
      note: input.note,
      actorName: ctx.fullName || ctx.email,
      botUsername: getTelegramBotUsername(),
    })
    const res = await dispatchTelegramEvent(db, {
      eventType: 'payroll_disbursed',
      facilityId: null,
      text: msg.text,
      variables: msg.variables,
      replyMarkup: msg.replyMarkup,
    })
    if (res.matched === 0) {
      throw new ValidationError(
        "Chưa có quy tắc Telegram nào đang bật cho mục 'Báo chi lương'. Vào Cài đặt → Thông báo Telegram để thêm quy tắc.",
      )
    }
    if (res.sent === 0 && res.errors.length > 0) {
      throw new ValidationError(`Không gửi được thông báo: ${res.errors[0]}`)
    }
    return { sent: res.sent }
  })
}
