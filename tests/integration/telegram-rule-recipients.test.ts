import { eq } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { facilities, telegramGroups, userFacilities, userProfiles } from '@/db'
import type { DB } from '@/db/client'
import type { AccessContext } from '@/domain/access'
import { ValidationError } from '@/domain/errors'
import {
  dispatchTelegramEvent,
  listActiveScheduledRules,
  listEnabledEventTypes,
  listNotificationRules,
  listTelegramDeliveries,
  listTelegramRecipients,
  saveNotificationRule,
  sendToRuleTargets,
  toggleNotificationRule,
  upsertTelegramGroupFromWebhook,
} from '@/modules/platform'
import { runOperation } from '@/lib/operation'
import { createTestDb } from '../helpers/db'

vi.mock('@/lib/env', () => ({
  getServerEnv: () => ({ telegramBotToken: 'test-token', telegramBotUsername: 'siris_test_bot' }),
}))

const admin: AccessContext = {
  userId: '11111111-1111-4111-8111-111111111111',
  email: 'admin@siris.vn',
  fullName: 'Admin',
  permissions: new Set(['settings']),
  facilityIds: new Set(),
  isAdmin: true,
}

afterEach(() => vi.unstubAllGlobals())

async function setup() {
  const db = await createTestDb()
  const [td, bt] = await db
    .insert(facilities)
    .values([
      { code: 'TD', name: 'Thảo Điền' },
      { code: 'BT', name: 'Bình Thạnh' },
    ])
    .returning()
  const [an, binh, chi, dung, boss] = await db
    .insert(userProfiles)
    .values([
      {
        id: crypto.randomUUID(),
        email: 'an@t.invalid',
        fullName: 'An',
        telegramUserId: '1001',
        telegramUsername: 'an',
      },
      { id: crypto.randomUUID(), email: 'binh@t.invalid', fullName: 'Bình', telegramUserId: '1002' },
      { id: crypto.randomUUID(), email: 'chi@t.invalid', fullName: 'Chi' },
      {
        id: crypto.randomUUID(),
        email: 'dung@t.invalid',
        fullName: 'Dũng',
        telegramUserId: '1004',
        isActive: false,
      },
      { id: crypto.randomUUID(), email: 'boss@t.invalid', fullName: 'Sếp', telegramUserId: '1005', isAdmin: true },
    ])
    .returning()
  await db.insert(userFacilities).values([
    { userId: an.id, facilityId: td.id },
    { userId: binh.id, facilityId: bt.id },
    { userId: chi.id, facilityId: td.id },
  ])
  const group = await upsertTelegramGroupFromWebhook(db, {
    chatId: '-100500',
    messageThreadId: null,
    title: 'Nhóm vận hành',
    chatType: 'supergroup',
  })
  return { db, td, bt, an, binh, chi, dung, boss, group }
}

type Call = { method: string; chat: string; protect: unknown }
function stubTelegram(failFor: string[] = []) {
  const calls: Call[] = []
  vi.stubGlobal('fetch', async (url: string, init: { body: string | FormData }) => {
    const body = init.body
    const get = (key: string) => (typeof body === 'string' ? JSON.parse(body)[key] : body.get(key))
    const chat = String(get('chat_id'))
    calls.push({ method: url.split('/').pop()!, chat, protect: get('protect_content') })
    if (failFor.includes(chat)) return Response.json({ ok: false, description: 'chat not found' }, { status: 400 })
    return Response.json({ ok: true, result: { message_id: calls.length } })
  })
  return calls
}

describe('quy tắc Telegram gửi cho người', () => {
  let ctx: Awaited<ReturnType<typeof setup>>
  let db: DB
  beforeEach(async () => {
    ctx = await setup()
    db = ctx.db
  })

  it('danh sách người chọn chỉ có người đang hoạt động đã liên kết Telegram, kèm cơ sở của họ', async () => {
    const list = await listTelegramRecipients(db, admin)
    expect(list.map((p) => p.name).sort()).toEqual(['An', 'Bình', 'Sếp'].sort())
    expect(list.find((p) => p.name === 'An')).toMatchObject({ telegram: '@an', facilityIds: [ctx.td.id] })
    expect(list.find((p) => p.name === 'Bình')?.telegram).toBe('Đã liên kết')
    expect(list.find((p) => p.name === 'Sếp')?.isAdmin).toBe(true)
  })

  it('quy tắc phải có nhóm hoặc ít nhất một người; chỉ cho người: lưu được, groupId để trống', async () => {
    await expect(
      saveNotificationRule(db, admin, { name: 'x', eventType: 'incident_created', groupId: null, userIds: [] }),
    ).rejects.toThrow('Chọn nhóm hoặc ít nhất một người')
    const rule = await saveNotificationRule(db, admin, {
      name: 'Sự cố cho An',
      eventType: 'incident_created',
      userIds: [ctx.an.id, ctx.an.id],
    })
    expect(rule.groupId).toBeNull()
    expect(rule.userIds).toEqual([ctx.an.id])
    const listed = await listNotificationRules(db, admin)
    expect(listed).toHaveLength(1)
    expect(listed[0]).toMatchObject({ groupTitle: null, groupChatId: null, groupAllowForward: false })
  })

  it('từ chối người chưa liên kết, đã nghỉ, hoặc không thuộc cơ sở của quy tắc; quản trị viên thuộc mọi cơ sở', async () => {
    const save = (userIds: string[], facilityIds: string[] = []) =>
      saveNotificationRule(db, admin, { name: 'r', eventType: 'incident_created', userIds, facilityIds })
    await expect(save([ctx.chi.id])).rejects.toThrow('chưa liên kết Telegram')
    await expect(save([ctx.dung.id])).rejects.toThrow('không còn hoạt động')
    await expect(save([crypto.randomUUID()])).rejects.toThrow(ValidationError)
    await expect(save([ctx.binh.id], [ctx.td.id])).rejects.toThrow('không thuộc cơ sở')
    await expect(save([ctx.an.id, ctx.boss.id], [ctx.td.id])).resolves.toMatchObject({ facilityIds: [ctx.td.id] })
  })

  it('người đã có trong quy tắc vẫn lưu lại được sau khi họ gỡ liên kết Telegram', async () => {
    const rule = await saveNotificationRule(db, admin, {
      name: 'r',
      eventType: 'incident_created',
      groupId: ctx.group.id,
      userIds: [ctx.an.id],
    })
    await db.update(userProfiles).set({ telegramUserId: null }).where(eq(userProfiles.id, ctx.an.id))
    await expect(
      saveNotificationRule(db, admin, {
        id: rule.id,
        name: 'đổi tên',
        eventType: 'incident_created',
        groupId: ctx.group.id,
        userIds: [ctx.an.id],
      }),
    ).resolves.toMatchObject({ name: 'đổi tên' })
  })

  it('báo ngay: gửi vào nhóm và từng người đã chọn, tin riêng luôn chặn chuyển tiếp, người đã gỡ liên kết bị bỏ qua', async () => {
    await saveNotificationRule(db, admin, {
      name: 'Sự cố',
      eventType: 'incident_created',
      groupId: ctx.group.id,
      userIds: [ctx.an.id, ctx.binh.id, ctx.boss.id],
    })
    await db.update(userProfiles).set({ telegramUserId: null }).where(eq(userProfiles.id, ctx.binh.id))
    const calls = stubTelegram()
    const result = await dispatchTelegramEvent(db, {
      eventType: 'incident_created',
      text: 'Có sự cố',
      protectContent: true,
    })
    expect(result).toMatchObject({ matched: 1, sent: 3, errors: [] })
    expect(calls.map((c) => c.chat).sort()).toEqual(['-100500', '1001', '1005'])
    expect(calls.every((c) => c.method === 'sendMessage')).toBe(true)
    expect(calls.find((c) => c.chat === '1001')?.protect).toBe(true)
    expect(result.messages.map((m) => m.chatId).sort()).toEqual(['-100500', '1001', '1005'])
  })

  it('quy tắc chỉ cho người vẫn gửi được; một người lỗi không chặn người khác và quy tắc vẫn báo thành công', async () => {
    const rule = await saveNotificationRule(db, admin, {
      name: 'Sự cố',
      eventType: 'incident_created',
      userIds: [ctx.an.id, ctx.boss.id],
    })
    const calls = stubTelegram(['1001'])
    const result = await dispatchTelegramEvent(db, { eventType: 'incident_created', text: 'Có sự cố' })
    expect(result.matched).toBe(1)
    expect(result.sent).toBe(1)
    expect(result.errors).toHaveLength(1)
    expect(calls.map((c) => c.chat).sort()).toEqual(['1001', '1005'])
    const [after] = await listNotificationRules(db, admin)
    expect(after.id).toBe(rule.id)
    expect(after.lastError).toBeNull()
  })

  it('mỗi lần gửi có mã riêng kèm mã thao tác; gửi lại chỉ thêm lần gửi, không lưu nội dung hay mã chat', async () => {
    await saveNotificationRule(db, admin, {
      name: 'Sự cố',
      eventType: 'incident_created',
      userIds: [ctx.an.id, ctx.boss.id],
    })
    const send = () =>
      runOperation(() => dispatchTelegramEvent(db, { eventType: 'incident_created', text: 'nội dung riêng' }))
    stubTelegram(['1001', '1005'])
    await send()
    stubTelegram()
    await send()
    const auditor: AccessContext = { ...admin, permissions: new Set(['audit']) }
    const rows = await listTelegramDeliveries(db, auditor, {})
    expect(new Set(rows.map((row) => row.id)).size).toBe(2)
    expect(new Set(rows.map((row) => row.operationId)).size).toBe(2)
    expect(rows.map((row) => row.sent).sort()).toEqual([0, 2])
    expect(JSON.stringify(rows)).not.toMatch(/nội dung riêng|1001|1005/)
    const failed = await listTelegramDeliveries(db, auditor, { failedOnly: true })
    expect(failed).toHaveLength(1)
    expect(failed[0].error).toContain('chat not found')
    await expect(listTelegramDeliveries(db, admin, {})).resolves.toHaveLength(2)
  })

  it('ảnh đi trước tin tới từng người; lọc theo cơ sở của sự kiện vẫn áp dụng', async () => {
    await saveNotificationRule(db, admin, {
      name: 'Sự cố Thảo Điền',
      eventType: 'incident_created',
      userIds: [ctx.an.id],
      facilityIds: [ctx.td.id],
    })
    const calls = stubTelegram()
    const photo = { data: new ArrayBuffer(4), contentType: 'image/jpeg', name: 'a.jpg' }
    await dispatchTelegramEvent(db, {
      eventType: 'incident_created',
      text: 'x',
      facilityId: ctx.td.id,
      photos: [photo],
    })
    expect(calls.map((c) => `${c.method}:${c.chat}`)).toEqual(['sendPhoto:1001', 'sendMessage:1001'])
    calls.length = 0
    const other = await dispatchTelegramEvent(db, { eventType: 'incident_created', text: 'x', facilityId: ctx.bt.id })
    expect(other.matched).toBe(0)
    expect(calls).toHaveLength(0)
  })

  it('nhóm ngừng hoạt động nhưng còn người nhận: vẫn gửi cho người, không gửi vào nhóm', async () => {
    await saveNotificationRule(db, admin, {
      name: 'Sự cố',
      eventType: 'incident_created',
      groupId: ctx.group.id,
      userIds: [ctx.an.id],
    })
    await db.update(telegramGroups).set({ isActive: false })
    const calls = stubTelegram()
    const result = await dispatchTelegramEvent(db, { eventType: 'incident_created', text: 'x' })
    expect(result.sent).toBe(1)
    expect(calls.map((c) => c.chat)).toEqual(['1001'])
  })

  it('quy tắc không còn nơi nhận dùng được thì không tính là khớp', async () => {
    await saveNotificationRule(db, admin, { name: 'Sự cố', eventType: 'incident_created', groupId: ctx.group.id })
    await db.update(telegramGroups).set({ isActive: false })
    expect(await dispatchTelegramEvent(db, { eventType: 'incident_created', text: 'x' })).toMatchObject({
      matched: 0,
      sent: 0,
    })
    expect(await listEnabledEventTypes(db)).toEqual([])
  })

  it('loại tin hẹn giờ và nút trên tab nhận diện quy tắc chỉ gửi cho người', async () => {
    const rule = await saveNotificationRule(db, admin, {
      name: 'Nhắc',
      eventType: 'custom_scheduled',
      userIds: [ctx.an.id],
      scheduleTime: '08:00',
      messageTemplate: 'Họp',
    })
    expect(await listEnabledEventTypes(db)).toEqual(['custom_scheduled'])
    const [active] = await listActiveScheduledRules(db)
    expect(active.rule.id).toBe(rule.id)
    expect(active.target).toEqual({ chatId: null, threadId: null, allowForward: false, userIds: [ctx.an.id] })
    await toggleNotificationRule(db, admin, rule.id, false)
    expect(await listActiveScheduledRules(db)).toEqual([])
  })

  it('sendToRuleTargets: không có nơi nhận nào thì không thử gửi', async () => {
    const calls = stubTelegram()
    const res = await sendToRuleTargets(
      db,
      { chatId: null, threadId: null, allowForward: false, userIds: [ctx.chi.id] },
      { text: 'x' },
    )
    expect(res).toMatchObject({ attempted: 0, sent: 0 })
    expect(calls).toHaveLength(0)
  })
})
