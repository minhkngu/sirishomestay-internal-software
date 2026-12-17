import { eq } from 'drizzle-orm'
import { describe, expect, it, vi } from 'vitest'
import { telegramNotificationRules } from '@/db'
import type { AccessContext } from '@/domain/access'
import { ValidationError } from '@/domain/errors'
import { buildScheduledTelegramDigest } from '@/modules/dashboard'
import {
  claimScheduledRule,
  listActiveScheduledRules,
  markScheduledRuleResult,
  saveNotificationRule,
  upsertTelegramGroupFromWebhook,
} from '@/modules/platform'
import { createTestDb } from '../helpers/db'

vi.mock('@/lib/env', () => ({
  getServerEnv: () => ({
    telegramBotToken: 'test-token',
    telegramBotUsername: 'siris_test_bot',
    storageDriver: 'memory',
  }),
}))

const adminCtx: AccessContext = {
  userId: '11111111-1111-4111-8111-111111111111',
  email: 'admin@siris.vn',
  fullName: 'Admin',
  permissions: new Set(['settings']),
  facilityIds: new Set(),
  isAdmin: true,
}

describe('telegram custom_scheduled notifications', () => {
  it('tạo, validate, dựng nội dung và tự tắt sau khi gửi xong quy tắc 1 lần', async () => {
    const db = await createTestDb()
    const group = await upsertTelegramGroupFromWebhook(db, {
      chatId: '-100999888',
      messageThreadId: null,
      title: 'Nhóm Vận Hành',
      chatType: 'supergroup',
    })

    await expect(
      saveNotificationRule(db, adminCtx, {
        name: 'Thiếu nội dung',
        eventType: 'custom_scheduled',
        groupId: group.id,
        scheduleTime: '09:00',
        messageTemplate: '   ',
      }),
    ).rejects.toThrow(ValidationError)

    await expect(
      saveNotificationRule(db, adminCtx, {
        name: 'Sai ngày',
        eventType: 'custom_scheduled',
        groupId: group.id,
        scheduleTime: '09:00',
        scheduleDate: '2026-02-30',
        messageTemplate: 'Nội dung',
      }),
    ).rejects.toThrow(ValidationError)

    const weeklyRule = await saveNotificationRule(db, adminCtx, {
      name: 'Họp đầu tuần',
      eventType: 'custom_scheduled',
      groupId: group.id,
      scheduleTime: '08:30',
      scheduleDays: [5, 1],
      messageTemplate: '📢 Họp {{thu}} ngày {{ngay}} lúc {{gio}}',
    })
    expect(weeklyRule.scheduleDays).toEqual([1, 5])
    expect(weeklyRule.scheduleDate).toBeNull()

    const digest = await buildScheduledTelegramDigest(db, {
      eventType: 'custom_scheduled',
      facilityIds: [],
      today: '2026-12-10',
      customTemplate: weeklyRule.messageTemplate,
      scheduleTime: weeklyRule.scheduleTime,
    })
    expect(digest?.text).toBe('📢 Họp Thứ Năm ngày 10/12/2026 lúc 08:30')

    const onceRule = await saveNotificationRule(db, adminCtx, {
      name: 'Nhắc đóng tiền điện',
      eventType: 'custom_scheduled',
      groupId: group.id,
      scheduleTime: '14:00',
      scheduleDate: '2026-12-10',
      messageTemplate: '⚡ Nhắc kiểm tra công tơ ngày {{ngay}}',
    })
    expect(onceRule.scheduleDate).toBe('2026-12-10')

    expect(await listActiveScheduledRules(db)).toHaveLength(2)
    expect(await claimScheduledRule(db, onceRule.id, '2026-12-10')).toBe(true)
    expect(await claimScheduledRule(db, onceRule.id, '2026-12-10')).toBe(false)

    await markScheduledRuleResult(db, onceRule.id, true, undefined, { disableOnSuccess: true })
    const [after] = await db
      .select()
      .from(telegramNotificationRules)
      .where(eq(telegramNotificationRules.id, onceRule.id))
    expect(after.enabled).toBe(false)
    expect(after.lastSentDate).toBe('2026-12-10')
  })
})
