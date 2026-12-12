import { z } from 'zod'

/** Bốn lúc phiếu có tin Telegram. */
export const NOTICE_EVENTS = ['pending', 'approved', 'returned', 'paid'] as const
export type NoticeEvent = (typeof NOTICE_EVENTS)[number]
export const NOTICE_LABELS: Record<NoticeEvent, string> = {
  pending: 'Chờ duyệt',
  approved: 'Đã duyệt, chờ chi',
  returned: 'Bị từ chối',
  paid: 'Đã chi',
}

/** Dòng đầu của mẫu mặc định. */
export const NOTICE_HEADINGS: Record<NoticeEvent, string> = {
  pending: 'CHỜ DUYỆT CHI',
  approved: 'ĐÃ DUYỆT, CHỜ CHI',
  returned: 'PHIẾU CẦN XEM LẠI',
  paid: 'ĐÃ CHI',
}

/** Ai là người xử lý tiếp; bị từ chối và đã chi thì không còn bước nào. */
export const NEXT_ACTOR_LABELS: Partial<Record<NoticeEvent, string>> = {
  pending: 'Người duyệt',
  approved: 'Người chi',
}

export const TEMPLATE_MAX = 2000

/** Telegram từ chối cả tin nếu có dấu < lạ, hoặc thẻ mở mà không đóng. */
function validTags(template: string): boolean {
  const open: string[] = []
  const rest = template.replace(/<(\/?)(b|i|u)>/g, (_, closing: string, tag: string) => {
    if (!closing) open.push(tag)
    else if (open.pop() !== tag) open.push('?')
    return ''
  })
  return !open.length && !rest.includes('<')
}

const eventSchema = z.object({
  /** Gửi vào nhóm. */
  topic: z.boolean(),
  /** Nhóm, topic nhận; null là theo quy tắc Telegram "Yêu cầu thanh toán". */
  groupId: z.uuid().nullable().default(null),
  /** Nhắn riêng người gửi phiếu. */
  creator: z.boolean(),
  /** Nhắn riêng người xử lý tiếp. */
  next: z.boolean(),
  /** Nhắn riêng những người chỉ định. */
  userIds: z.array(z.uuid()).max(50).default([]),
  /** Mẫu tin riêng; rỗng là mẫu mặc định. */
  template: z
    .string()
    .max(TEMPLATE_MAX, `Mẫu tin tối đa ${TEMPLATE_MAX} ký tự`)
    .refine(validTags, 'Mẫu tin chỉ dùng được thẻ <b>, <i>, <u>, và thẻ mở phải có thẻ đóng')
    .default(''),
})
export type NoticeRule = z.infer<typeof eventSchema>

const HOURS = 'Số giờ phải từ 1 đến 168'
export const approvalSettingsSchema = z.object({
  events: z.object({ pending: eventSchema, approved: eventSchema, returned: eventSchema, paid: eventSchema }),
  resendHours: z.number({ error: HOURS }).int(HOURS).min(1, HOURS).max(168, HOURS),
})
export type ApprovalSettings = z.infer<typeof approvalSettingsSchema>

const rule = (topic: boolean, creator: boolean, next: boolean): NoticeRule => ({
  topic,
  groupId: null,
  creator,
  next,
  userIds: [],
  template: '',
})

export const APPROVAL_DEFAULTS: ApprovalSettings = {
  events: {
    pending: rule(true, false, false),
    approved: rule(true, true, true),
    returned: rule(false, true, false),
    paid: rule(true, true, false),
  },
  resendHours: 12,
}
