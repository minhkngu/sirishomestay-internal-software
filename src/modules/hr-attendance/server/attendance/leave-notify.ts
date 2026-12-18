import { eq } from 'drizzle-orm'
import { hrAttendance, hrEmployees } from '@/db'
import type { DB } from '@/db/client'
import type { AccessContext } from '@/domain/access'
import { VN_TIME_ZONE } from '@/domain/dates'
import { formatLeaveChangeMessage, LEAVE_KIND_LABELS } from '@/lib/telegram/notifications'
import { dispatchTelegramEvent, getTelegramBotUsername } from '@/modules/platform'

type LeaveKind = keyof typeof LEAVE_KIND_LABELS

export type LeaveSnapshot = {
  employeeName: string
  kind: LeaveKind
  noNotice: boolean
  day: string
  shiftLabel: string | null
  note: string
}

const hhmm = (date: Date) =>
  new Intl.DateTimeFormat('en-GB', {
    timeZone: VN_TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(date)

/** Chụp lại thông tin một bản ghi ngày nghỉ; trả null nếu không phải bản ghi nghỉ. Gọi trước khi xoá. */
export async function snapshotLeave(db: DB, id: string): Promise<LeaveSnapshot | null> {
  const [row] = await db
    .select({
      kind: hrAttendance.kind,
      noNotice: hrAttendance.noNotice,
      day: hrAttendance.day,
      note: hrAttendance.note,
      plannedStart: hrAttendance.plannedStart,
      plannedEnd: hrAttendance.plannedEnd,
      employeeName: hrEmployees.fullName,
    })
    .from(hrAttendance)
    .innerJoin(hrEmployees, eq(hrEmployees.id, hrAttendance.employeeId))
    .where(eq(hrAttendance.id, id))
  if (!row || (row.kind !== 'paid_leave' && row.kind !== 'unpaid_leave')) return null
  return {
    employeeName: row.employeeName,
    kind: row.kind,
    noNotice: row.noNotice,
    day: row.day,
    shiftLabel: row.plannedStart && row.plannedEnd ? `${hhmm(row.plannedStart)}–${hhmm(row.plannedEnd)}` : null,
    note: row.note,
  }
}

/** Báo vào nhóm Telegram đã cấu hình cho sự kiện leave_created hoặc leave_deleted; lỗi gửi không làm hỏng thao tác chính. */
export async function notifyLeaveChanged(
  db: DB,
  actor: AccessContext,
  mode: 'created' | 'deleted',
  leave: LeaveSnapshot,
): Promise<void> {
  const msg = formatLeaveChangeMessage({
    mode,
    ...leave,
    actorName: actor.fullName || actor.email,
    botUsername: getTelegramBotUsername(),
  })
  await dispatchTelegramEvent(db, {
    eventType: msg.eventType,
    facilityId: null,
    text: msg.text,
    variables: msg.variables,
    replyMarkup: msg.replyMarkup,
  })
}
