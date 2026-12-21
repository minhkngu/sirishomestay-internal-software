import { z } from 'zod'
import type { DB } from '@/db/client'
import { assertCan, type AccessContext } from '@/domain/access'
import { ValidationError } from '@/domain/errors'
import { formatSchedulePublishedMessage } from '@/lib/telegram/notifications'
import { parseInput } from '@/lib/zod-errors'
import { dispatchTelegramEvent, getTelegramBotUsername } from '@/modules/platform'
import { listMonthShifts } from './service'

const inputSchema = z.object({
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Tháng không hợp lệ'),
  note: z.string().trim().max(1000).optional(),
})

/**
 * Nút "Báo lịch": báo vào nhóm Telegram đã chọn ở Cài đặt (loại tin `schedule_published`) rằng lịch làm việc
 * của tháng đã xếp xong, kèm số ca từng người. Số liệu lấy từ lịch trong DB, không tin số do trình duyệt gửi.
 */
export async function notifySchedulePublished(db: DB, ctx: AccessContext, input: unknown) {
  assertCan(ctx, 'hr_schedule')
  const data = parseInput(inputSchema, input)
  const counts = new Map<string, { fullName: string; shiftCount: number }>()
  for (const shift of await listMonthShifts(db, ctx, data.month)) {
    const row = counts.get(shift.employeeId) ?? { fullName: shift.employeeName, shiftCount: 0 }
    row.shiftCount += 1
    counts.set(shift.employeeId, row)
  }
  if (counts.size === 0) throw new ValidationError('Tháng này chưa có ca làm việc nào để báo')
  const employees = [...counts.values()].sort((a, b) => a.fullName.localeCompare(b.fullName, 'vi'))
  const msg = formatSchedulePublishedMessage({
    month: data.month,
    employees,
    note: data.note,
    actorName: ctx.fullName || ctx.email,
    botUsername: getTelegramBotUsername(),
  })
  const res = await dispatchTelegramEvent(db, {
    eventType: 'schedule_published',
    facilityId: null,
    text: msg.text,
    variables: msg.variables,
    replyMarkup: msg.replyMarkup,
  })
  if (res.matched === 0) {
    throw new ValidationError(
      "Chưa có quy tắc Telegram nào đang bật cho mục 'Báo lịch'. Vào Cài đặt → Thông báo Telegram để thêm quy tắc.",
    )
  }
  if (res.sent === 0 && res.errors.length > 0) {
    throw new ValidationError(`Không gửi được thông báo: ${res.errors[0]}`)
  }
  return {
    sent: res.sent,
    employeeCount: employees.length,
    shiftCount: employees.reduce((n, e) => n + e.shiftCount, 0),
  }
}
