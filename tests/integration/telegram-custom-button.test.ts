import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { DB } from '@/db/client'
import type { AccessContext } from '@/domain/access'
import { ValidationError } from '@/domain/errors'
import { isScheduledEventType } from '@/lib/telegram/notifications'
import {
  listActiveScheduledRules,
  listNotificationRules,
  saveNotificationRule,
  upsertTelegramGroupFromWebhook,
} from '@/modules/platform'
import { createTestDb } from '../helpers/db'

const holder = vi.hoisted(() => ({ db: undefined as unknown, ctx: undefined as unknown }))

vi.mock('@/db/client', () => ({
  get db() {
    return holder.db
  },
}))
vi.mock('@/lib/env', () => ({
  getServerEnv: () => ({
    telegramBotToken: 'test-token',
    telegramBotUsername: 'siris_test_bot',
    storageDriver: 'memory',
  }),
}))
vi.mock('@/modules/platform', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/modules/platform')>()),
  getAccessContext: async () => holder.ctx,
}))

import { POST } from '@/app/api/telegram/notifications/run/route'

const admin: AccessContext = {
  userId: '11111111-1111-4111-8111-111111111111',
  email: 'admin@siris.vn',
  fullName: 'Admin',
  permissions: new Set(['settings']),
  facilityIds: new Set(),
  isAdmin: true,
}

describe('nút gửi tay do người dùng tạo (custom_button)', () => {
  let db: DB, groupId: string
  const sent: { chat_id: string; text: string }[] = []
  const press = (ruleId: string) =>
    POST(
      new Request('http://localhost/api/telegram/notifications/run', {
        method: 'POST',
        body: JSON.stringify({ ruleId }),
      }),
    )

  beforeEach(async () => {
    sent.length = 0
    db = await createTestDb()
    holder.db = db
    holder.ctx = admin
    groupId = (
      await upsertTelegramGroupFromWebhook(db, {
        chatId: '-100777',
        messageThreadId: null,
        title: 'Nhóm Vận Hành',
        chatType: 'supergroup',
      })
    ).id
    vi.stubGlobal('fetch', async (_url: string, init: { body: string }) => {
      sent.push(JSON.parse(init.body))
      return Response.json({ ok: true, result: { message_id: sent.length } })
    })
  })

  it('bắt buộc có nội dung; bỏ qua cơ sở và giờ hẹn, không phải tin hẹn giờ', async () => {
    await expect(
      saveNotificationRule(db, admin, { name: 'Trống', eventType: 'custom_button', groupId, messageTemplate: '  ' }),
    ).rejects.toThrow(ValidationError)
    await expect(
      saveNotificationRule(db, admin, { name: 'Thiếu', eventType: 'custom_button', groupId }),
    ).rejects.toThrow(ValidationError)

    const rule = await saveNotificationRule(db, admin, {
      name: 'Nhắc họp',
      eventType: 'custom_button',
      groupId,
      facilityIds: [crypto.randomUUID()],
      scheduleTime: '09:00',
      messageTemplate: 'Họp {{thu}} {{ngay}}',
    })
    expect(rule).toMatchObject({ eventType: 'custom_button', facilityIds: [], scheduleTime: null, enabled: true })
    expect((await listNotificationRules(db, admin)).map((r) => r.id)).toContain(rule.id)
    // Bộ chạy hẹn giờ lấy mọi quy tắc đang bật nhưng bỏ qua loại không phải hẹn giờ, nên nút không tự gửi.
    expect(isScheduledEventType('custom_button')).toBe(false)
    expect((await listActiveScheduledRules(db)).map((r) => r.rule.id)).toContain(rule.id)
  })

  it('bấm gửi: tin đi đúng nội dung đã soạn vào nhóm, biến ngày giờ điền lúc bấm', async () => {
    const rule = await saveNotificationRule(db, admin, {
      name: 'Nhắc họp',
      eventType: 'custom_button',
      groupId,
      messageTemplate: '📢 <b>Họp</b> {{thu}} {{ngay}} lúc {{gio}} nhé',
    })
    const res = await press(rule.id)
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ ok: true, sent: 1 })
    expect(sent).toHaveLength(1)
    expect(sent[0].chat_id).toBe('-100777')
    expect(sent[0].text).toMatch(/^📢 <b>Họp<\/b> .+ \d{2}\/\d{2}\/\d{4} lúc \d{2}:\d{2} nhé$/)
    const [after] = (await listNotificationRules(db, admin)).filter((r) => r.id === rule.id)
    expect(after.lastSentAt).not.toBeNull()
  })

  it('không có quyền cài đặt thì không bấm gửi được', async () => {
    const rule = await saveNotificationRule(db, admin, {
      name: 'Nhắc họp',
      eventType: 'custom_button',
      groupId,
      messageTemplate: 'Nội dung',
    })
    holder.ctx = { ...admin, isAdmin: false, permissions: new Set<string>() }
    expect((await press(rule.id)).status).toBe(403)
    expect(sent).toHaveLength(0)
  })
})
