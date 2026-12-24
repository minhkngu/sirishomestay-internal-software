import { formatDateVN } from '@/domain/dates'
import type { MemberRole } from '@/domain/members'
import { buildTelegramDeepLink } from './inline'
import { renderTelegramTemplate, type TelegramTemplateVar } from './notifications'

/** Tin riêng cho người thực hiện và người theo dõi của công việc hoặc sự cố. */
export type MemberNotice =
  | { kind: 'added'; role: MemberRole; actor: string; dueOn?: string | null; note?: string }
  | { kind: 'status'; from: string; to: string; actor: string }
  | { kind: 'comment'; author: string; body: string; mentioned: boolean }

export type MemberSubject = 'công việc' | 'sự cố'

export type MemberTemplateCode = `member_${'incident' | 'task'}_${MemberNotice['kind']}`

export type MemberTemplate = {
  code: MemberTemplateCode
  subject: MemberSubject
  label: string
  description: string
  defaultTemplate: string
  variables: TelegramTemplateVar[]
}

/** Tin chỉ trích chừng này ký tự của lời trao đổi hoặc mô tả; phần còn lại xem trong hệ thống. */
const PREVIEW_LENGTH = 500

export const MEMBER_TEMPLATE_MAX = 2000

const DEFAULTS: Record<MemberNotice['kind'], string> = {
  added:
    '{{bieu_tuong}} <b>{{tieu_de_tin}}</b>\n📌 <b>{{tieu_de}}</b>\n🏢 {{vi_tri}}\n📅 Hạn: {{han}}\n↪️ {{ghi_chu}}\n👤 {{nguoi_thao_tac}}',
  status:
    '🔄 <b>{{tieu_de_tin}}</b>\n📌 <b>{{tieu_de}}</b>\n🏢 {{vi_tri}}\n{{trang_thai_cu}} → <b>{{trang_thai_moi}}</b>\n👤 {{nguoi_thao_tac}}',
  comment: '💬 <b>{{tieu_de_tin}}</b> · {{tieu_de}}\n🏢 {{vi_tri}}\n<b>{{nguoi_viet}}</b>: {{noi_dung}}',
}

const KIND_META: Record<MemberNotice['kind'], { label: string; description: string }> = {
  added: { label: 'Được giao, được thêm theo dõi', description: 'Gửi người vừa được giao hoặc thêm theo dõi' },
  status: { label: 'Đổi trạng thái', description: 'Gửi người thực hiện và người theo dõi, trừ người đổi' },
  comment: { label: 'Trao đổi mới', description: 'Gửi người thực hiện và người theo dõi, trừ người viết' },
}

const actor: TelegramTemplateVar = { key: 'nguoi_thao_tac', label: 'Người thao tác', sample: 'Lễ tân An' }

function variablesOf(subject: MemberSubject, kind: MemberNotice['kind']): TelegramTemplateVar[] {
  const incident = subject === 'sự cố'
  const header = {
    added: `Bạn được giao ${subject}`,
    status: `Đổi trạng thái ${subject}`,
    comment: 'Trao đổi mới',
  }[kind]
  const common: (TelegramTemplateVar | false)[] = [
    { key: 'tieu_de_tin', label: 'Dòng đầu theo từng lúc', sample: header },
    { key: 'tieu_de', label: `Tiêu đề ${subject}`, sample: incident ? 'Rò nước điều hoà' : 'Kiểm tra bình chữa cháy' },
    incident && { key: 'vi_tri', label: 'Cơ sở · Phòng', sample: 'Thảo Điền · P.302' },
    incident && { key: 'muc_do', label: 'Mức độ', sample: 'Ưu tiên cao' },
    { key: 'mo_ta', label: 'Mô tả', sample: incident ? 'Nước chảy xuống sàn phòng khách.' : 'Kiểm tra hạn sử dụng.' },
  ]
  const own: Record<MemberNotice['kind'], TelegramTemplateVar[]> = {
    added: [
      { key: 'bieu_tuong', label: 'Biểu tượng theo vai', sample: '🆕' },
      { key: 'han', label: 'Hạn', sample: '30/12/2026' },
      { key: 'ghi_chu', label: 'Ghi chú chuyển người', sample: 'Chuyển từ Bình' },
      actor,
    ],
    status: [
      { key: 'trang_thai_cu', label: 'Trạng thái cũ', sample: incident ? 'Đang xử lý' : 'Cần làm' },
      { key: 'trang_thai_moi', label: 'Trạng thái mới', sample: incident ? 'Xong' : 'Đang làm' },
      actor,
    ],
    comment: [
      { key: 'nguoi_viet', label: 'Người viết', sample: 'Lễ tân An' },
      { key: 'noi_dung', label: 'Nội dung trao đổi', sample: 'Đã gọi thợ, chiều nay qua.' },
    ],
  }
  return [...common.filter((v): v is TelegramTemplateVar => !!v), ...own[kind]]
}

const templateCode = (subject: MemberSubject, kind: MemberNotice['kind']): MemberTemplateCode =>
  `member_${subject === 'sự cố' ? 'incident' : 'task'}_${kind}`

export const MEMBER_TEMPLATES: MemberTemplate[] = (['sự cố', 'công việc'] as const).flatMap((subject) =>
  (['added', 'status', 'comment'] as const).map((kind) => ({
    code: templateCode(subject, kind),
    subject,
    ...KIND_META[kind],
    // Công việc không gửi vị trí.
    defaultTemplate: subject === 'sự cố' ? DEFAULTS[kind] : DEFAULTS[kind].replace('🏢 {{vi_tri}}\n', ''),
    variables: variablesOf(subject, kind),
  })),
)

export const memberTemplateOf = (subject: MemberSubject, kind: MemberNotice['kind']) =>
  MEMBER_TEMPLATES.find((t) => t.code === templateCode(subject, kind))!

/** Thay biến; dòng nào chỉ chứa biến không có giá trị (hạn, ghi chú, vị trí…) thì bỏ cả dòng. */
export function fillMemberTemplate(template: string, vars: Record<string, string | null | undefined>): string {
  const lines = template.split('\n').filter((line) => {
    const keys = [...line.matchAll(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g)].map((m) => m[1])
    return keys.length === 0 || keys.some((k) => vars[k])
  })
  return renderTelegramTemplate(lines.join('\n'), vars)
}

/** Xem trước mẫu với dữ liệu mẫu. */
export const previewMemberTemplate = (meta: MemberTemplate, template: string) =>
  fillMemberTemplate(template, Object.fromEntries(meta.variables.map((v) => [v.key, v.sample])))

const clip = (text: string) => (text.length > PREVIEW_LENGTH ? `${text.slice(0, PREVIEW_LENGTH)}…` : text)

export function formatMemberNotice(input: {
  subject: MemberSubject
  title: string
  place?: string | null
  description?: string | null
  priority?: string | null
  notice: MemberNotice
  botUsername: string | null | undefined
  startParam: string
  /** Mẫu người quản trị đã sửa; để trống thì dùng mẫu mặc định. */
  template?: string | null
}): { text: string; replyMarkup?: unknown } {
  const { notice, subject } = input
  const vars: Record<string, string | null | undefined> = {
    tieu_de: input.title,
    vi_tri: input.place,
    muc_do: input.priority,
    mo_ta: input.description ? clip(input.description) : '',
  }
  if (notice.kind === 'added')
    Object.assign(vars, {
      bieu_tuong: notice.role === 'assignee' ? '🆕' : '👀',
      tieu_de_tin: notice.role === 'assignee' ? `Bạn được giao ${subject}` : `Bạn được thêm theo dõi ${subject}`,
      han: notice.dueOn ? formatDateVN(notice.dueOn) : '',
      ghi_chu: notice.note,
      nguoi_thao_tac: notice.actor,
    })
  else if (notice.kind === 'status')
    Object.assign(vars, {
      tieu_de_tin: `Đổi trạng thái ${subject}`,
      trang_thai_cu: notice.from,
      trang_thai_moi: notice.to,
      nguoi_thao_tac: notice.actor,
    })
  else
    Object.assign(vars, {
      tieu_de_tin: notice.mentioned ? `${notice.author} nhắc bạn` : 'Trao đổi mới',
      nguoi_viet: notice.author,
      noi_dung: clip(notice.body),
    })
  const { defaultTemplate } = memberTemplateOf(subject, notice.kind)
  // Mẫu sửa hỏng tới mức không còn chữ nào thì vẫn phải báo được.
  const text =
    (input.template?.trim() && fillMemberTemplate(input.template, vars)) || fillMemberTemplate(defaultTemplate, vars)
  const url = buildTelegramDeepLink(input.botUsername, input.startParam)
  return {
    text,
    replyMarkup: url
      ? { inline_keyboard: [[{ text: subject === 'sự cố' ? 'Mở sự cố' : 'Mở công việc', url }]] }
      : undefined,
  }
}
