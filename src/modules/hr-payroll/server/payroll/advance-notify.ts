import { z } from 'zod'
import type { DB } from '@/db/client'
import type { AccessContext } from '@/domain/access'
import { ForbiddenError, ValidationError } from '@/domain/errors'
import { formatSalaryAdvancePaidMessage } from '@/lib/telegram/notifications'
import {
  dispatchTelegramEvent,
  getTelegramBotUsername,
  readTelegramPhotos,
  TELEGRAM_MAX_PHOTOS,
  telegramPhotoCaption,
  type TelegramPhoto,
} from '@/modules/platform'
import { canPayAdvance } from '../adjustments/service'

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

/** Báo các khoản ứng đã chi (hoặc đang chờ chi) vào nhóm Telegram, kèm ảnh biên nhận. */
export async function notifyAdvancePaid(db: DB, ctx: AccessContext, rawInput: unknown) {
  if (!canPayAdvance(ctx)) throw new ForbiddenError('Bạn không có quyền báo khoản ứng')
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
      "Chưa có quy tắc Telegram nào đang bật cho mục 'Đã chi ứng lương'. Vào Cài đặt → Thông báo Telegram để thêm quy tắc.",
    )
  }
  if (res.sent === 0 && res.errors.length > 0) {
    throw new ValidationError(`Không gửi được thông báo: ${res.errors[0]}`)
  }
  return { sent: res.sent }
}
