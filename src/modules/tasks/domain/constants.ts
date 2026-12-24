export const TASK_STATUSES = ['todo', 'doing', 'done'] as const
export type TaskStatus = (typeof TASK_STATUSES)[number]
export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  todo: 'Cần làm',
  doing: 'Đang làm',
  done: 'Hoàn thành',
}

export const TASK_PRIORITIES = ['low', 'normal', 'high'] as const
export type TaskPriority = (typeof TASK_PRIORITIES)[number]
export const TASK_PRIORITY_LABELS: Record<TaskPriority, string> = {
  low: 'Thấp',
  normal: 'Bình thường',
  high: 'Cao',
}

export const TASK_COMMENT_MAX_LENGTH = 2000

/** Vai trong công việc dùng chung với sự cố (`src/domain/members.ts`). */
export {
  MEMBER_ROLES as TASK_MEMBER_ROLES,
  MEMBER_ROLE_LABELS as TASK_MEMBER_ROLE_LABELS,
  MAX_MEMBERS_PER_ROLE as TASK_MAX_MEMBERS_PER_ROLE,
  type MemberRole as TaskMemberRole,
} from '@/domain/members'

/** Quá hạn: còn dở và hạn đã qua (so theo ngày VN dạng YYYY-MM-DD). */
export function isOverdue(task: { status: string; dueOn: string | null }, today: string): boolean {
  return task.status !== 'done' && !!task.dueOn && task.dueOn < today
}
