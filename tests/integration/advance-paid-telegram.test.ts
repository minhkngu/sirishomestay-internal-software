import { eq } from 'drizzle-orm'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { files, telegramGroups, telegramNotificationRules, userProfiles } from '@/db'
import type { DB } from '@/db/client'
import type { AccessContext } from '@/domain/access'
import { saveEmployee } from '@/modules/hr'
import { recordSalaryAdvance } from '@/modules/hr-payroll'
import { createTestDb } from '../helpers/db'

const holder = vi.hoisted(() => ({ db: undefined as unknown, ctx: undefined as unknown }))

vi.mock('@/db/client', () => ({
  get db() {
    return holder.db
  },
}))
vi.mock('@/lib/env', () => ({
  getServerEnv: () => ({ telegramBotToken: 'test-token', telegramBotUsername: 'siris_test_bot' }),
}))
vi.mock('@/modules/platform/server/storage', () => ({
  getStorage: () => ({ read: async (key: string) => new TextEncoder().encode(key).buffer }),
}))
vi.mock('@/modules/platform', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/modules/platform')>()),
  getAccessContext: async () => holder.ctx,
}))

import { notifySalaryAdvancePaidAction } from '@/modules/hr-payroll/server/payroll/actions'

const userId = crypto.randomUUID()
const hr: AccessContext = {
  userId,
  email: 'hr@test.invalid',
  fullName: 'Quản lý',
  permissions: new Set(['hr', 'hr_payroll']),
  facilityIds: new Set(),
  isAdmin: false,
}

describe('báo ứng lương đã chi qua Telegram', () => {
  let db: DB, advanceId: string
  const sent: { method: string; names: string[] }[] = []

  beforeEach(async () => {
    sent.length = 0
    db = await createTestDb()
    holder.db = db
    holder.ctx = hr
    await db.insert(userProfiles).values({ id: userId, email: hr.email, fullName: hr.fullName })
    const employee = await saveEmployee(db, hr, { fullName: 'An', group: 'customer_service', startDate: '2026-01-01' })
    const advance = await recordSalaryAdvance(db, hr, {
      employeeId: employee.id,
      paidOn: '2026-12-01',
      amount: '300000',
      method: 'transfer',
    })
    advanceId = advance.id
    const [group] = await db
      .insert(telegramGroups)
      .values({ botUsername: 'siris_test_bot', chatId: '-100', title: 'Nhân sự' })
      .returning()
    await db
      .insert(telegramNotificationRules)
      .values({ name: 'Ứng lương', eventType: 'salary_advance_paid', groupId: group.id })
    vi.stubGlobal('fetch', async (url: string, init: { body: string | FormData }) => {
      const body = init.body
      const names =
        typeof body === 'string'
          ? []
          : [...body.entries()].flatMap(([, v]) => (v instanceof Blob && 'name' in v ? [String(v.name)] : []))
      sent.push({ method: url.split('/').pop()!, names })
      return Response.json({ ok: true, result: { message_id: sent.length } })
    })
  })

  const attach = (name: string, contentType = 'image/jpeg') =>
    db.insert(files).values({
      storageKey: `test/${name}`,
      name,
      contentType,
      ownerType: 'advance_receipt',
      ownerId: advanceId,
      uploadedBy: userId,
      confirmedAt: new Date(),
    })
  const notify = () =>
    notifySalaryAdvancePaidAction({
      kind: 'paid',
      month: '2026-12',
      items: [{ id: advanceId, date: '2026-12-01', fullName: 'An', amount: 300000, methodLabel: 'Chuyển khoản' }],
    })

  it('có biên nhận: ảnh đi trước tin Đã chi vào nhóm, bỏ PDF', async () => {
    await attach('bien-nhan.jpg')
    await attach('phieu.pdf', 'application/pdf')
    const result = await notify()
    expect(result).toEqual({ ok: true, data: { sent: 1 } })
    expect(sent.map((s) => s.method)).toEqual(['sendPhoto', 'sendMessage'])
    expect(sent[0].names).toEqual(['bien-nhan.jpg'])
  })

  it('chưa có biên nhận: chỉ gửi tin, không gửi ảnh', async () => {
    const result = await notify()
    expect(result).toEqual({ ok: true, data: { sent: 1 } })
    expect(sent.map((s) => s.method)).toEqual(['sendMessage'])
  })

  it('không còn ảnh nếu biên nhận đã bị xoá khỏi khoản ứng', async () => {
    await attach('bien-nhan.jpg')
    await db.delete(files).where(eq(files.ownerId, advanceId))
    await notify()
    expect(sent.map((s) => s.method)).toEqual(['sendMessage'])
  })
})
