import { eq } from 'drizzle-orm'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { hrSalaryAdvancePrompts, hrSalaryAdvances, userPermissions, userProfiles } from '@/db'
import type { DB } from '@/db/client'
import type { AccessContext, Permission } from '@/domain/access'
import { addDays, todayVN } from '@/domain/dates'
import { resolveTelegramStartParam } from '@/lib/telegram/deep-link'
import { saveEmployee } from '@/modules/hr'
import { requestSalaryAdvance } from '@/modules/hr-payroll'
import { createTestDb } from '../helpers/db'

vi.mock('@/lib/env', () => ({
  getServerEnv: () => ({ telegramBotToken: 'test-token', telegramBotUsername: 'siris_test_bot' }),
}))

import { notifyAdvanceDecided, notifyAdvanceRequested } from '@/modules/hr-payroll/server/adjustments/notify'
import { handleAdvanceCallback, handleAdvanceReply } from '@/modules/hr-payroll/server/adjustments/telegram-actions'

const person = (fullName: string, permissions: Permission[] = [], isAdmin = false): AccessContext => ({
  userId: crypto.randomUUID(),
  email: `${crypto.randomUUID()}@example.com`,
  fullName,
  permissions: new Set(permissions),
  facilityIds: new Set(),
  isAdmin,
})
const staff = person('Nhân viên')
const approver = person('Duyệt', ['hr_advance_approve'])
const noRights = person('Không quyền')
const boss = person('Quản trị', ['hr'], true)

describe('yêu cầu ứng lương qua Telegram', () => {
  let db: DB, advanceId: string
  const sent: { method: string; body: Record<string, unknown> }[] = []

  beforeEach(async () => {
    sent.length = 0
    db = await createTestDb()
    await db.insert(userProfiles).values([
      { id: staff.userId, email: staff.email, fullName: staff.fullName, telegramUserId: '111' },
      { id: approver.userId, email: approver.email, fullName: approver.fullName, telegramUserId: '222' },
      { id: noRights.userId, email: noRights.email, fullName: noRights.fullName, telegramUserId: '333' },
      { id: boss.userId, email: boss.email, fullName: boss.fullName },
    ])
    await db.insert(userPermissions).values({ userId: approver.userId, permission: 'hr_advance_approve' })
    await saveEmployee(db, boss, {
      fullName: 'Nhân viên',
      group: 'customer_service',
      startDate: '2026-01-01',
      userProfileId: staff.userId,
    })
    advanceId = (
      await requestSalaryAdvance(db, staff, {
        amount: '2000000',
        paidOn: addDays(todayVN(), 2),
        method: 'transfer',
        reason: 'Việc gia đình',
      })
    ).id
    vi.stubGlobal('fetch', async (url: string, init: { body: string }) => {
      sent.push({ method: url.split('/').pop()!, body: JSON.parse(init.body) })
      return Response.json({ ok: true, result: { message_id: 1000 + sent.length } })
    })
  })

  const row = async () => (await db.select().from(hrSalaryAdvances).where(eq(hrSalaryAdvances.id, advanceId)))[0]
  const buttons = (body: Record<string, unknown>) =>
    (body.reply_markup as { inline_keyboard: { callback_data?: string }[][] }).inline_keyboard
      .flat()
      .map((b) => b.callback_data)
      .filter(Boolean)

  it('tin yêu cầu mới có nút Duyệt, Từ chối và chỉ gửi cho người duyệt đã liên kết Telegram', async () => {
    await notifyAdvanceRequested(db, await row())
    const messages = sent.filter((s) => s.method === 'sendMessage')
    expect(messages.map((m) => m.body.chat_id)).toEqual(['222'])
    expect(buttons(messages[0].body)).toEqual([`ad:a:${advanceId}`, `ad:r:${advanceId}`])
    expect(String(messages[0].body.text)).toContain('Việc gia đình')
    expect((await row()).telegramMessages).toEqual([{ chatId: '222', messageId: expect.any(Number) }])
  })

  it('bấm Duyệt: duyệt thật, đóng tin cũ và báo cho nhân viên', async () => {
    await notifyAdvanceRequested(db, await row())
    sent.length = 0
    const result = await handleAdvanceCallback(db, approver, `ad:a:${advanceId}`, '222', async () => 1)
    expect(result).toEqual({ text: 'Đã duyệt', alert: false })
    expect((await row()).status).toBe('pending')
    expect(sent.map((s) => s.method)).toContain('editMessageText')
    expect(sent.some((s) => s.method === 'sendMessage' && s.body.chat_id === '111')).toBe(true)
  })

  it('bấm Từ chối: hỏi lý do và lưu prompt; trả lời lý do thì từ chối thật', async () => {
    const result = await handleAdvanceCallback(db, approver, `ad:r:${advanceId}`, '222', async () => 555)
    expect(result.alert).toBe(false)
    expect(await db.select().from(hrSalaryAdvancePrompts)).toHaveLength(1)
    expect(await handleAdvanceReply(db, boss, '222', 555, 'x')).toBeNull()
    expect(await handleAdvanceReply(db, approver, '222', 555, 'Vượt hạn mức')).toBe('❌ Đã từ chối yêu cầu.')
    expect(await row()).toMatchObject({ status: 'rejected', rejectReason: 'Vượt hạn mức' })
    expect(await db.select().from(hrSalaryAdvancePrompts)).toHaveLength(0)
    expect(sent.some((s) => s.method === 'sendMessage' && s.body.chat_id === '111')).toBe(true)
  })

  it('người không được duyệt bấm nút thì bị từ chối quyền, yêu cầu không đổi', async () => {
    const a = await handleAdvanceCallback(db, noRights, `ad:a:${advanceId}`, '333', async () => 1)
    expect(a.alert).toBe(true)
    const r = await handleAdvanceCallback(db, noRights, `ad:r:${advanceId}`, '333', async () => 1)
    expect(r).toEqual({ text: 'Bạn không được duyệt yêu cầu này.', alert: true })
    expect((await row()).status).toBe('requested')
  })

  it('nút trên tin cũ: yêu cầu đã xử lý hoặc id lạ báo lại, không ném lỗi', async () => {
    await handleAdvanceCallback(db, approver, `ad:a:${advanceId}`, '222', async () => 1)
    const again = await handleAdvanceCallback(db, approver, `ad:r:${advanceId}`, '222', async () => 1)
    expect(again).toEqual({ text: 'Yêu cầu đã được xử lý.', alert: true })
    const bad = await handleAdvanceCallback(db, approver, 'ad:a:khong-phai-uuid', '222', async () => 1)
    expect(bad.alert).toBe(true)
  })

  it('tin kết quả gửi cho nhân viên đã liên kết, nhân viên chưa liên kết thì bỏ qua', async () => {
    const decided = { ...(await row()), status: 'rejected' as const, rejectReason: 'Chưa đến kỳ' }
    await notifyAdvanceDecided(db, decided, approver)
    expect(sent.filter((s) => s.method === 'sendMessage').map((s) => s.body.chat_id)).toEqual(['111'])
    await db.update(userProfiles).set({ telegramUserId: null }).where(eq(userProfiles.id, staff.userId))
    sent.length = 0
    await notifyAdvanceDecided(db, decided, approver)
    expect(sent.filter((s) => s.method === 'sendMessage')).toHaveLength(0)
  })

  it('liên kết mở từ tin Telegram đi tới trang Duyệt đúng yêu cầu', () => {
    expect(resolveTelegramStartParam(`ad_${advanceId}`)).toBe(`/approvals?focus=${advanceId}`)
    expect(resolveTelegramStartParam('ad_khong-phai-uuid')).toBe('/')
  })
})
