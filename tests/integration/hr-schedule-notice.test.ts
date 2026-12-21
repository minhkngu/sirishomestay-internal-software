import { beforeEach, describe, expect, it, vi } from 'vitest'
import { telegramGroups, telegramNotificationRules } from '@/db'
import type { DB } from '@/db/client'
import type { AccessContext } from '@/domain/access'
import { ForbiddenError, ValidationError } from '@/domain/errors'
import { saveEmployee } from '@/modules/hr'
import { notifySchedulePublished, saveShift } from '@/modules/hr-schedule'
import { createTestDb } from '../helpers/db'

vi.mock('@/lib/env', () => ({
  getServerEnv: () => ({ telegramBotToken: 'test-token', telegramBotUsername: 'siris_test_bot' }),
}))

const boss: AccessContext = {
  userId: crypto.randomUUID(),
  email: 'ql@example.com',
  fullName: 'Quản lý',
  permissions: new Set(['hr', 'hr_schedule']),
  facilityIds: new Set(),
  isAdmin: false,
}
const viewer: AccessContext = { ...boss, permissions: new Set(['hr_schedule_view']) }

describe('nút Báo lịch làm việc qua Telegram', () => {
  let db: DB
  const sent: { chat_id: string; text: string }[] = []

  const addShift = (employeeId: string, day: string) =>
    saveShift(db, boss, {
      employeeId,
      startsAt: `${day}T08:00:00+07:00`,
      endsAt: `${day}T17:00:00+07:00`,
    })
  const addRule = async (enabled = true) => {
    const [group] = await db
      .insert(telegramGroups)
      .values({ botUsername: 'siris_test_bot', chatId: '-100', title: 'Nhân sự' })
      .returning()
    await db
      .insert(telegramNotificationRules)
      .values({ name: 'Báo lịch', eventType: 'schedule_published', groupId: group.id, enabled })
  }

  beforeEach(async () => {
    sent.length = 0
    db = await createTestDb()
    const an = await saveEmployee(db, boss, { fullName: 'An <A>', group: 'customer_service', startDate: '2026-01-01' })
    const binh = await saveEmployee(db, boss, { fullName: 'Bình', group: 'customer_service', startDate: '2026-01-01' })
    await addShift(an.id, '2026-12-01')
    await addShift(an.id, '2026-12-02')
    await addShift(binh.id, '2026-12-03')
    await addShift(binh.id, '2027-01-05')
    vi.stubGlobal('fetch', async (_url: string, init: { body: string }) => {
      sent.push(JSON.parse(init.body))
      return Response.json({ ok: true, result: { message_id: sent.length } })
    })
  })

  it('gửi một tin vào nhóm đã cấu hình, kèm số ca từng người của đúng tháng', async () => {
    await addRule()
    const result = await notifySchedulePublished(db, boss, { month: '2026-12', note: 'Đổi ca báo trước 25' })
    expect(result).toEqual({ sent: 1, employeeCount: 2, shiftCount: 3 })
    expect(sent).toHaveLength(1)
    expect(sent[0].chat_id).toBe('-100')
    expect(sent[0].text).toContain('LỊCH LÀM VIỆC THÁNG 12/2026 ĐÃ XẾP XONG')
    expect(sent[0].text).toContain('• An &lt;A&gt;: 2 ca')
    expect(sent[0].text).toContain('• Bình: 1 ca')
    expect(sent[0].text).toContain('Đổi ca báo trước 25')
  })

  it('chưa có quy tắc nào bật cho Báo lịch thì báo lỗi, không gửi gì', async () => {
    await addRule(false)
    await expect(notifySchedulePublished(db, boss, { month: '2026-12' })).rejects.toThrow(ValidationError)
    expect(sent).toHaveLength(0)
  })

  it('tháng không có ca thì không gửi', async () => {
    await addRule()
    await expect(notifySchedulePublished(db, boss, { month: '2026-11' })).rejects.toThrow(
      'Tháng này chưa có ca làm việc nào để báo',
    )
    expect(sent).toHaveLength(0)
  })

  it('tháng sai định dạng bị từ chối; chỉ xem lịch thì không được báo', async () => {
    await addRule()
    await expect(notifySchedulePublished(db, boss, { month: '12/2026' })).rejects.toThrow(ValidationError)
    await expect(notifySchedulePublished(db, viewer, { month: '2026-12' })).rejects.toThrow(ForbiddenError)
    expect(sent).toHaveLength(0)
  })

  it('Telegram từ chối thì báo lỗi thay vì báo đã gửi', async () => {
    await addRule()
    vi.stubGlobal('fetch', async () => Response.json({ ok: false, description: 'chat not found' }, { status: 400 }))
    await expect(notifySchedulePublished(db, boss, { month: '2026-12' })).rejects.toThrow(/Không gửi được thông báo/)
  })
})
