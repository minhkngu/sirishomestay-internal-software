import { z } from 'zod'
import { can, type AccessContext } from '@/domain/access'

export const ADVANCE_APPROVERS_KEY = 'salaryAdvanceApprovers'

/** Tiền tố dữ liệu nút Telegram của yêu cầu ứng lương (`ad:a|r:<id>`). */
export const ADVANCE_CALLBACK_PREFIX = 'ad:'

/** Những người được chọn duyệt yêu cầu ứng lương. */
export const advanceApproversSchema = z.object({
  userIds: z.array(z.uuid()).max(100, 'Chọn tối đa 100 người'),
})
export type AdvanceApproverSetting = z.infer<typeof advanceApproversSchema>

/**
 * `null` là chưa chọn ai: mọi người có quyền Duyệt ứng lương đều nhận tin.
 * Đã chọn thì chỉ những người đó nhận tin; người đủ quyền nhưng không được chọn vẫn duyệt được trong ứng dụng.
 */
export type AdvanceApproverIds = ReadonlySet<string> | null

/**
 * Người duyệt: có quyền Duyệt ứng lương. Không tự duyệt yêu cầu của mình trừ quản trị viên.
 * Hồ sơ nhân sự không gắn cơ sở nên không xét cơ sở. Danh sách chọn người ở Cài đặt chỉ quyết định ai nhận tin
 * (`receivesAdvanceNotice`), không còn chặn người đủ quyền.
 */
export const canDecideAdvance = (ctx: AccessContext, request: { createdBy: string }) =>
  can(ctx, 'hr_advance_approve') && (ctx.isAdmin || request.createdBy !== ctx.userId)

/** Có nhận tin Telegram khi có yêu cầu mới: chưa chọn ai thì mọi người duyệt được nhận, đã chọn thì chỉ người được chọn. */
export const receivesAdvanceNotice = (userId: string, approverIds: AdvanceApproverIds) =>
  approverIds === null || approverIds.has(userId)
