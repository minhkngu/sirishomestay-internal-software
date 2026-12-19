import { z } from 'zod'
import { validTelegramTags } from '@/domain/telegram-template'

export const CORRECTION_NOTICE_KEY = 'attendanceCorrectionNotice'
export const CORRECTION_TEMPLATE_MAX = 2000

/** Mẫu tin gửi người duyệt yêu cầu sửa chấm công; rỗng là mẫu mặc định. */
export const correctionNoticeSchema = z.object({
  template: z
    .string()
    .max(CORRECTION_TEMPLATE_MAX, `Mẫu tin tối đa ${CORRECTION_TEMPLATE_MAX} ký tự`)
    .refine(validTelegramTags, 'Mẫu tin chỉ dùng được thẻ <b>, <i>, <u>, và thẻ mở phải có thẻ đóng'),
})
export type CorrectionNotice = z.infer<typeof correctionNoticeSchema>
export const CORRECTION_NOTICE_DEFAULTS: CorrectionNotice = { template: '' }
