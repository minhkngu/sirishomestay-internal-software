import { z } from 'zod'

export const CORRECTION_APPROVERS_KEY = 'attendanceCorrectionApprovers'

/** Những người được chọn duyệt yêu cầu sửa chấm công. */
export const correctionApproversSchema = z.object({
  userIds: z.array(z.uuid()).max(100, 'Chọn tối đa 100 người'),
})
export type CorrectionApproverSetting = z.infer<typeof correctionApproversSchema>

/**
 * `null` là chưa chọn ai: mọi người có quyền Chấm công duyệt được như trước.
 * Đã chọn thì chỉ những người đó duyệt được, kể cả quản trị viên (quản trị luôn sửa được danh sách này).
 */
export type CorrectionApproverIds = ReadonlySet<string> | null
