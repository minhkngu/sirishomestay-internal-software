import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  facilities,
  paymentRequestEvents,
  paymentRequests,
  telegramGroups,
  telegramNotificationRules,
  userProfiles,
} from '@/db'
import type { AccessContext } from '@/domain/access'
import { notifyRequest } from '@/modules/payments/server/requests/notify'
import { resendRequest } from '@/modules/payments/server/requests/resend'
import { createRequest } from '@/modules/payments/server/requests/service'
import { getApprovalSettingsPage, saveApprovalSettings } from '@/modules/payments/server/settings/service'
import { createTestDb } from '../helpers/db'

vi.mock('@/lib/env', () => ({
  getServerEnv: () => ({ telegramBotToken: 'test-token', telegramBotUsername: 'siris_test_bot' }),
}))

afterEach(() => vi.unstubAllGlobals())

describe('gửi duyệt lại qua Telegram', () => {
  it('gửi tin mới, đóng tin cũ, ghi lịch sử và khoá 12 tiếng', async () => {
    const db = await createTestDb()
    const userId = crypto.randomUUID()
    await db.insert(userProfiles).values({ id: userId, email: 'an@test.invalid', fullName: 'An' })
    const [facility] = await db.insert(facilities).values({ code: 'TD', name: 'Thảo Điền' }).returning()
    const [group] = await db
      .insert(telegramGroups)
      .values({ botUsername: 'siris_test_bot', chatId: '-100', title: 'Kế toán' })
      .returning()
    await db
      .insert(telegramNotificationRules)
      .values({ name: 'Duyệt chi', eventType: 'payment_request', groupId: group.id })
    const sender: AccessContext = {
      userId,
      email: 'an@test.invalid',
      fullName: 'An',
      permissions: new Set(['payments']),
      facilityIds: new Set([facility.id]),
      isAdmin: false,
    }
    const calls: string[] = []
    vi.stubGlobal('fetch', async (url: string) => {
      calls.push(url.split('/').pop()!)
      return Response.json({ ok: true, result: { message_id: calls.length + 10 } })
    })

    const { id } = await createRequest(db, sender, {
      lines: [
        {
          type: 'manual_repair',
          facilityId: facility.id,
          title: 'Sửa máy lạnh',
          amount: 850000,
          payee: { name: 'Anh Năm' },
        },
      ],
    })
    // Tin của lần lập phiếu đã tới từ hơn 12 tiếng trước.
    await db.update(paymentRequests).set({ telegramMessages: [{ chatId: '-100', messageId: 1 }] })
    await db.update(paymentRequestEvents).set({ createdAt: new Date(Date.now() - 13 * 3_600_000) })

    await resendRequest(db, sender, { id })

    expect(calls).toEqual(['sendMessage', 'editMessageText'])
    const [row] = await db.select().from(paymentRequests)
    expect(row.telegramMessages).toEqual([{ chatId: '-100', messageId: 11 }])
    expect((await db.select().from(paymentRequestEvents)).map((e) => e.action)).toContain('resent')
    await expect(resendRequest(db, sender, { id })).rejects.toThrow('cách nhau 12 tiếng')
  })

  it('theo cài đặt: nhóm, người nhận và mẫu tin của từng lúc; tắt thì không gửi', async () => {
    const db = await createTestDb()
    const userId = crypto.randomUUID()
    await db
      .insert(userProfiles)
      .values({ id: userId, email: 'an@test.invalid', fullName: 'An', isAdmin: true, telegramUserId: '555' })
    const [facility] = await db.insert(facilities).values({ code: 'TD', name: 'Thảo Điền' }).returning()
    const [group] = await db
      .insert(telegramGroups)
      .values({ botUsername: 'siris_test_bot', chatId: '-100', title: 'Kế toán' })
      .returning()
    await db
      .insert(telegramNotificationRules)
      .values({ name: 'Duyệt chi', eventType: 'payment_request', groupId: group.id })
    const admin: AccessContext = {
      userId,
      email: 'an@test.invalid',
      fullName: 'An',
      permissions: new Set(),
      facilityIds: new Set(),
      isAdmin: true,
    }
    const sent: { chat: string; text: string }[] = []
    vi.stubGlobal('fetch', async (_url: string, init: { body: string }) => {
      const body = JSON.parse(init.body)
      sent.push({ chat: String(body.chat_id), text: body.text })
      return Response.json({ ok: true, result: { message_id: sent.length } })
    })
    const { id } = await createRequest(db, admin, {
      lines: [
        {
          type: 'manual_repair',
          facilityId: facility.id,
          title: 'Sửa cổng',
          amount: 100000,
          payee: { name: 'Anh Năm' },
        },
      ],
    })
    await db.update(paymentRequests).set({ status: 'paid' })

    await notifyRequest(db, id, admin)
    expect(sent.map((m) => m.chat)).toEqual(['-100', '555'])
    expect(sent[0].text).toContain('ĐÃ CHI')
    expect(sent[0].text).toContain('Chi bởi: An')
    expect(sent[0].text).toContain('1. Sửa cổng\n💰 100.000 ₫')

    sent.length = 0
    const { settings } = await getApprovalSettingsPage(db, admin)
    await saveApprovalSettings(db, admin, {
      settings: {
        ...settings,
        events: { ...settings.events, paid: { ...settings.events.paid, topic: false, creator: false } },
      },
      people: [],
    })
    await notifyRequest(db, id, admin)
    expect(sent).toEqual([])

    // Chọn thẳng nhóm khác, người cụ thể và mẫu tin riêng.
    const [other] = await db
      .insert(telegramGroups)
      .values({ botUsername: 'siris_test_bot', chatId: '-200', title: 'Ban giám đốc' })
      .returning()
    const chosen = crypto.randomUUID()
    await db
      .insert(userProfiles)
      .values({ id: chosen, email: 'binh@test.invalid', fullName: 'Bình', telegramUserId: '777' })
    const withPaid = (patch: object) => ({
      settings: { ...settings, events: { ...settings.events, paid: { ...settings.events.paid, ...patch } } },
      people: [],
    })
    await saveApprovalSettings(
      db,
      admin,
      withPaid({ groupId: other.id, creator: false, userIds: [chosen], template: 'Xong <b>{{ma}}</b>' }),
    )
    await notifyRequest(db, id, admin)
    expect(sent.map((m) => m.chat)).toEqual(['-200', '777'])
    expect(sent[0].text).toMatch(/^Xong <b>YC-\d+<\/b>$/)

    await expect(saveApprovalSettings(db, admin, withPaid({ template: '<b>Xong' }))).rejects.toThrow('thẻ đóng')
  })
})
