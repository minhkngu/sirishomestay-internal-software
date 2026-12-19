'use server'
import '@/modules/registrations'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { db } from '@/db/client'
import { assertCan } from '@/domain/access'
import { ValidationError } from '@/domain/errors'
import { toActionResult } from '@/lib/action-result'
import { formatPayrollDisbursementAlertMessage, formatSalaryAdvancePaidMessage } from '@/lib/telegram/notifications'
import {
  dispatchTelegramEvent,
  getAccessContext,
  getTelegramBotUsername,
  readTelegramPhotos,
  TELEGRAM_MAX_PHOTOS,
  telegramPhotoCaption,
  type TelegramPhoto,
} from '@/modules/platform'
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

const notifyDisbursementSchema = z.object({
  month: z.string().regex(/^\d{4}-\d{2}$/, 'Tháng không hợp lệ'),
  employeeCount: z.number().int().positive('Không có dữ liệu bảng lương để báo'),
  totalPayable: z.number().finite().nonnegative(),
  sections: z.array(
    z.object({
      label: z.string().trim().min(1),
      count: z.number().int().nonnegative(),
      payable: z.number().finite().nonnegative(),
      members: z
        .array(z.object({ fullName: z.string().trim().min(1), payable: z.number().finite().nonnegative() }))
        .optional(),
    }),
  ),
  note: z.string().max(1000).optional(),
})

export async function notifyPayrollDisbursementAction(rawInput: {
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
    const parsed = notifyDisbursementSchema.safeParse(rawInput)
    if (!parsed.success) {
      throw new ValidationError(parsed.error.issues[0].message)
    }
    const input = parsed.data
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

const notifyAdvanceSchema = z.object({
  kind: z.enum(['request', 'paid']),
  month: z.string().regex(/^\d{4}-\d{2}$/, 'Tháng không hợp lệ'),
  items: z
    .array(
      z.object({
        /** Khoản ứng, để lấy ảnh biên nhận gửi kèm tin. */
        id: z.string().uuid().optional(),
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        fullName: z.string().trim().min(1),
        amount: z.number().finite().positive(),
        methodLabel: z.string().trim().min(1).max(40),
      }),
    )
    .min(1, 'Không có khoản ứng để báo'),
  note: z.string().max(1000).optional(),
})

export async function notifySalaryAdvancePaidAction(rawInput: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    assertCan(ctx, 'hr_payroll')
    const parsed = notifyAdvanceSchema.safeParse(rawInput)
    if (!parsed.success) {
      throw new ValidationError(parsed.error.issues[0].message)
    }
    const msg = formatSalaryAdvancePaidMessage({
      ...parsed.data,
      actorName: ctx.fullName || ctx.email,
      botUsername: getTelegramBotUsername(),
    })
    // Ảnh biên nhận của các khoản đi kèm tin, gộp tối đa một album.
    const photos: TelegramPhoto[] = []
    let extra = 0
    for (const item of parsed.data.items) {
      if (!item.id) continue
      const found = await readTelegramPhotos(db, ctx, 'advance_receipt', item.id)
      const room = TELEGRAM_MAX_PHOTOS - photos.length
      photos.push(...found.photos.slice(0, room))
      extra += found.extra + Math.max(0, found.photos.length - room)
    }
    const res = await dispatchTelegramEvent(db, {
      eventType: 'salary_advance_paid',
      facilityId: null,
      text: msg.text,
      variables: msg.variables,
      replyMarkup: msg.replyMarkup,
      photos,
      photoCaption: telegramPhotoCaption('Biên nhận ứng lương', extra),
    })
    if (res.matched === 0) {
      throw new ValidationError(
        "Chưa có quy tắc Telegram nào đang bật cho mục 'Báo ứng lương và Đã chi'. Vào Cài đặt → Thông báo Telegram để thêm quy tắc.",
      )
    }
    if (res.sent === 0 && res.errors.length > 0) {
      throw new ValidationError(`Không gửi được thông báo: ${res.errors[0]}`)
    }
    return { sent: res.sent }
  })
}
