import { z } from 'zod'

export const CORRECTION_APPROVERS_KEY = 'attendanceCorrectionApprovers'

/** Những người được chọn duyệt yêu cầu sửa chấm công. */
export const correctionApproversSchema = z.object({
  userIds: z.array(z.uuid()).max(100, 'Chọn tối đa 100 người'),
})
export type CorrectionApproverSetting = z.infer<typeof correctionApproversSchema>

/**
 * `null` là chưa chọn ai: mọi người có quyền Duyệt sửa chấm công đều nhận tin.
 * Đã chọn thì chỉ những người đó nhận tin; người đủ quyền nhưng không được chọn vẫn duyệt được trong ứng dụng.
 */
export type CorrectionApproverIds = ReadonlySet<string> | null
