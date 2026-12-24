import { formatDateVN } from '@/domain/dates'
import type { MemberRole } from '@/domain/members'
import { buildTelegramDeepLink } from './inline'

/** Tin riêng cho người thực hiện và người theo dõi của công việc hoặc sự cố. */
export type MemberNotice =
  | { kind: 'added'; role: MemberRole; actor: string; dueOn?: string | null; note?: string }
  | { kind: 'status'; from: string; to: string; actor: string }
  | { kind: 'comment'; author: string; body: string; mentioned: boolean }

/** Tin chỉ trích chừng này ký tự của lời trao đổi; phần còn lại xem trong hệ thống. */
const PREVIEW_LENGTH = 500

const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

export function formatMemberNotice(input: {
  /** 'công việc' | 'sự cố' */
  subject: 'công việc' | 'sự cố'
  title: string
  place?: string | null
  notice: MemberNotice
  botUsername: string | null | undefined
  startParam: string
}): { text: string; replyMarkup?: unknown } {
  const { notice, subject } = input
  const title = `📌 <b>${escape(input.title)}</b>`
  const place = input.place ? `🏢 ${escape(input.place)}` : null
  let lines: (string | null)[]
  if (notice.kind === 'added')
    lines = [
      notice.role === 'assignee' ? `🆕 <b>Bạn được giao ${subject}</b>` : `👀 <b>Bạn được thêm theo dõi ${subject}</b>`,
      title,
      place,
      notice.dueOn ? `📅 Hạn: ${formatDateVN(notice.dueOn)}` : null,
      notice.note ? `↪️ ${escape(notice.note)}` : null,
      `👤 ${escape(notice.actor)}`,
    ]
  else if (notice.kind === 'status')
    lines = [
      `🔄 <b>Đổi trạng thái ${subject}</b>`,
      title,
      place,
      `${escape(notice.from)} → <b>${escape(notice.to)}</b>`,
      `👤 ${escape(notice.actor)}`,
    ]
  else {
    const body = notice.body.length > PREVIEW_LENGTH ? `${notice.body.slice(0, PREVIEW_LENGTH)}…` : notice.body
    const header = notice.mentioned ? `${escape(notice.author)} nhắc bạn` : 'Trao đổi mới'
    lines = [`💬 <b>${header}</b> · ${escape(input.title)}`, place, `<b>${escape(notice.author)}</b>: ${escape(body)}`]
  }
  const url = buildTelegramDeepLink(input.botUsername, input.startParam)
  return {
    text: lines.filter(Boolean).join('\n'),
    replyMarkup: url
      ? { inline_keyboard: [[{ text: subject === 'sự cố' ? 'Mở sự cố' : 'Mở công việc', url }]] }
      : undefined,
  }
}
