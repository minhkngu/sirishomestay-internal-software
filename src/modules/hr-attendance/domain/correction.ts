import { z } from 'zod'
import { can, type AccessContext } from '@/domain/access'
import { formatDateVN, VN_TIME_ZONE } from '@/domain/dates'
import type { CorrectionApproverIds } from './correction-approvers'

export const CORRECTION_KINDS = ['wrong', 'missing'] as const
export type CorrectionKind = (typeof CORRECTION_KINDS)[number]
export const CORRECTION_KIND_LABELS: Record<CorrectionKind, string> = {
  wrong: 'Sai ngày, giờ',
  missing: 'Thiếu chấm công',
}
export type CorrectionStatus = 'draft' | 'pending' | 'approved' | 'rejected'
export const CORRECTION_STATUS_LABELS: Record<CorrectionStatus, string> = {
  draft: 'Chưa gửi',
  pending: 'Chờ duyệt',
  approved: 'Đã duyệt',
  rejected: 'Từ chối',
}
export const CORRECTION_MAX_PHOTOS = 5
export const CORRECTION_NOTE = 'Sửa theo yêu cầu đã duyệt'
export const CORRECTION_OWNER = 'attendance_request'

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Giờ không hợp lệ')
/** Giờ ra được chọn 24:00 (hết ngày). */
const endTime = z.string().regex(/^(([01]\d|2[0-3]):[0-5]\d|24:00)$/, 'Giờ không hợp lệ')
/** Ô giờ bỏ trống là không đổi giờ đó. */
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? null : v), schema.nullable().default(null))

export const correctionInput = z
  .object({
    kind: z.enum(CORRECTION_KINDS),
    /** Bản ghi đang sai; chỉ dùng khi `kind` là `wrong`. */
    attendanceId: z.uuid().nullable().default(null),
    day: z.iso.date('Chọn ngày đúng'),
    /** Ca đã xếp của ngày đúng, hoặc mẫu ca khi ngày đó chưa xếp ca. */
    shiftId: z.uuid().nullable().default(null),
    templateId: z.uuid().nullable().default(null),
    /** Chỉ cần một trong hai: giờ vào hoặc giờ ra đúng. */
    startTime: optional(time),
    endTime: optional(endTime),
    reason: z.string().trim().min(1, 'Nhập lý do').max(1000),
  })
  .refine((v) => v.kind !== 'wrong' || v.attendanceId, { path: ['attendanceId'], message: 'Chọn bản ghi đang sai' })
  .refine((v) => v.shiftId || v.templateId, { path: ['templateId'], message: 'Chọn ca làm' })
  .refine((v) => v.startTime || v.endTime, { path: ['startTime'], message: 'Nhập giờ vào hoặc giờ ra đúng' })
  .refine((v) => !v.startTime || !v.endTime || v.startTime !== v.endTime, {
    path: ['endTime'],
    message: 'Giờ ra phải khác giờ vào',
  })

export const correctionRejectInput = z.object({
  id: z.uuid(),
  reason: z.string().trim().min(1, 'Nhập lý do từ chối').max(500),
})

/**
 * Người duyệt: có quyền Duyệt sửa chấm công. Không tự duyệt yêu cầu của mình trừ quản trị viên.
 * Danh sách chọn người ở Cài đặt chỉ quyết định ai nhận tin (`receivesCorrectionNotice`), không chặn người đủ quyền.
 */
export const canDecideCorrection = (ctx: AccessContext, request: { createdBy: string }) =>
  can(ctx, 'hr_attendance_approve') && (ctx.isAdmin || request.createdBy !== ctx.userId)

/** Có nhận tin Telegram khi có yêu cầu mới: chưa chọn ai thì mọi người duyệt được nhận, đã chọn thì chỉ người được chọn. */
export const receivesCorrectionNotice = (userId: string, approverIds: CorrectionApproverIds) =>
  approverIds === null || approverIds.has(userId)

const clock = new Intl.DateTimeFormat('en-GB', {
  timeZone: VN_TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})
export const clockText = (value: Date | null) => (value ? clock.format(value) : '--:--')

/** "08/12/2026 · 08:15 – --:--"; thiếu cả hai giờ thì báo chưa chấm công. */
export const dayTimesText = (day: string, start: Date | null, end: Date | null) =>
  `${formatDateVN(day)} · ${start || end ? `${clockText(start)} – ${clockText(end)}` : 'chưa chấm công'}`

/**
 * Giờ đề nghị của một yêu cầu. Mốc nhân viên không nhập thì giữ nguyên bản ghi đang sai (kind `wrong`),
 * còn yêu cầu thiếu chấm công thì để trống.
 */
export const requestedTimesText = (kind: CorrectionKind, day: string, start: Date | null, end: Date | null) => {
  const blank = kind === 'wrong' ? 'giữ nguyên' : '--:--'
  return `${formatDateVN(day)} · ${start ? clockText(start) : blank} – ${end ? clockText(end) : blank}`
}

/** Tên ca kèm giờ; tên đã chứa giờ bắt đầu (vd. "Ca 09:00-18:00") thì không lặp lại. */
export const shiftLabelOf = (name: string | null | undefined, start: string, end: string) =>
  name?.includes(start) ? name : [name, `${start}–${end}`].filter(Boolean).join(' ')
