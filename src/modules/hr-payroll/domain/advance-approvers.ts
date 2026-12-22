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
 * `null` là chưa chọn ai: mọi người có quyền Duyệt chi duyệt được.
 * Đã chọn thì chỉ những người đó duyệt được, kể cả quản trị viên (quản trị luôn sửa được danh sách này).
 */
export type AdvanceApproverIds = ReadonlySet<string> | null

/**
 * Người duyệt: có quyền Duyệt chi và được chọn làm người duyệt. Không tự duyệt yêu cầu của mình trừ quản trị viên.
 * Hồ sơ nhân sự không gắn cơ sở nên không xét cơ sở.
 */
export const canDecideAdvance = (ctx: AccessContext, request: { createdBy: string }, approverIds: AdvanceApproverIds) =>
  can(ctx, 'payments_approve') &&
  (approverIds === null || approverIds.has(ctx.userId)) &&
  (ctx.isAdmin || request.createdBy !== ctx.userId)
