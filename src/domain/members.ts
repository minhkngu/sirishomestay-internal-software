import type { AccessContext } from './access'
import { ValidationError } from './errors'

/**
 * Người tham gia một công việc hoặc sự cố, mỗi người một vai.
 * Chỉ người có tên mới mở được (kể cả quản trị viên); người tạo không có tên thì không mở được.
 */
export const MEMBER_ROLES = ['assignee', 'follower'] as const
export type MemberRole = (typeof MEMBER_ROLES)[number]
export const MEMBER_ROLE_LABELS: Record<MemberRole, string> = {
  assignee: 'Người thực hiện',
  follower: 'Người theo dõi',
}
export const MAX_MEMBERS_PER_ROLE = 30

export type Members = Record<MemberRole, string[]>
export const noMembers = (): Members => ({ assignee: [], follower: [] })

export const roleIn = (m: Members, userId: string): MemberRole | null =>
  MEMBER_ROLES.find((r) => m[r].includes(userId)) ?? null

/** Sửa, đổi người, đổi trạng thái, xoá: người thực hiện, hoặc quản trị viên có tên. */
export const canManageAsMember = (ctx: Pick<AccessContext, 'userId' | 'isAdmin'>, m: Members) => {
  const role = roleIn(m, ctx.userId)
  return role === 'assignee' || (role !== null && ctx.isAdmin)
}

/** Mỗi người chỉ giữ một vai; chọn trùng là lỗi nhập. */
export function splitMembers(assigneeIds: string[], followerIds: string[]): Members {
  const members: Members = { assignee: [...new Set(assigneeIds)], follower: [...new Set(followerIds)] }
  if (members.assignee.some((id) => members.follower.includes(id))) {
    const message = 'Mỗi người chỉ giữ một vai trò'
    throw new ValidationError(message, { followerIds: message })
  }
  return members
}

/** Người mới được đưa vào, hoặc đổi vai, so với trước — để báo tin. */
export const addedMembers = (before: Members, after: Members) =>
  MEMBER_ROLES.flatMap((role) =>
    after[role].filter((userId) => !before[role].includes(userId)).map((userId) => ({ userId, role })),
  )

/**
 * Khi người thực hiện `leaving` nghỉ: nếu không còn người thực hiện nào đang làm thì người theo dõi đang làm
 * được thêm sớm nhất lên thay. `rows` phải xếp theo thời điểm được thêm. Trả null nếu không cần hoặc không có ai.
 */
export function successorOf(
  rows: { userId: string; role: MemberRole; active: boolean }[],
  leaving: string,
): string | null {
  const others = rows.filter((r) => r.userId !== leaving && r.active)
  if (others.some((r) => r.role === 'assignee')) return null
  return others.find((r) => r.role === 'follower')?.userId ?? null
}

/** Người vừa tạo mà không có tên vẫn tải được ảnh đã chọn trong form tạo trong khoảng này. */
export const CREATOR_UPLOAD_MS = 15 * 60_000
