import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { facilities, userFacilities, userPermissions, userProfiles } from '@/db'
import type { DB } from '@/db/client'
import type { AccessContext, Permission } from '@/domain/access'
import '@/modules/registrations'
import { addIncidentComment } from '@/modules/leasing'
import { createIncident, setIncidentStatus } from '@/modules/leasing/server/incidents/service'
import {
  notifyIncidentAdded,
  notifyIncidentComment,
  notifyIncidentStatus,
} from '@/modules/leasing/server/incidents/notify'
import { createTestDb } from '../helpers/db'

vi.mock('@/lib/env', () => ({
  getServerEnv: () => ({ telegramBotToken: 'test-token', telegramBotUsername: 'siris_test_bot' }),
}))

const ctxOf = (userId: string, fullName: string, perms: Permission[], facilityIds: string[]): AccessContext => ({
  userId,
  email: `${userId}@x.com`,
  fullName,
  permissions: new Set(perms),
  facilityIds: new Set(facilityIds),
  isAdmin: false,
})

type Sent = { chat: string; text: string; markup: string }

function stubTelegram() {
  const sent: Sent[] = []
  vi.stubGlobal('fetch', async (_url: string, init: { body: string }) => {
    const body = JSON.parse(init.body)
    sent.push({ chat: String(body.chat_id), text: body.text, markup: JSON.stringify(body.reply_markup) })
    return Response.json({ ok: true, result: { message_id: sent.length } })
  })
  return sent
}

afterEach(() => vi.unstubAllGlobals())

describe('bot nhắn riêng cho người thực hiện và người theo dõi sự cố', () => {
  let db: DB
  let facilityId: string
  let reporter: AccessContext
  const reporterId = crypto.randomUUID()
  const doerId = crypto.randomUUID()
  const followerId = crypto.randomUUID()

  beforeEach(async () => {
    db = await createTestDb()
    const [facility] = await db.insert(facilities).values({ code: 'A', name: 'Toà A' }).returning()
    facilityId = facility.id
    await db.insert(userProfiles).values([
      { id: reporterId, email: 'r@x.com', fullName: 'Người báo', telegramUserId: '1000' },
      { id: doerId, email: 'd@x.com', fullName: 'An', telegramUserId: '1001' },
      { id: followerId, email: 'f@x.com', fullName: 'Bình', telegramUserId: '1002' },
    ])
    for (const userId of [reporterId, doerId, followerId]) {
      await db.insert(userFacilities).values({ userId, facilityId })
      await db.insert(userPermissions).values({ userId, permission: 'incidents' })
    }
    reporter = ctxOf(reporterId, 'Người báo', ['incidents'], [facilityId])
  })

  const make = () =>
    createIncident(db, reporter, {
      facilityId,
      title: 'Hỏng <vòi> nước',
      assigneeIds: [doerId],
      followerIds: [followerId],
    })
  const doer = () => ctxOf(doerId, 'An', ['incidents'], [facilityId])

  it('báo người được giao và người theo dõi, không báo người báo', async () => {
    const inc = await make()
    const sent = stubTelegram()
    expect(await notifyIncidentAdded(db, reporter, inc.id, inc.added)).toBe(2)
    expect(sent.find((s) => s.chat === '1001')!.text).toContain('Bạn được giao sự cố')
    expect(sent.find((s) => s.chat === '1002')!.text).toContain('Bạn được thêm theo dõi sự cố')
    expect(sent[0].text).toContain('Hỏng &lt;vòi&gt; nước')
    expect(sent[0].markup).toContain(`startapp=inc_${inc.id}`)
  })

  it('đổi trạng thái báo người có tên, trừ người đổi', async () => {
    const inc = await make()
    const after = await setIncidentStatus(db, doer(), inc.id, 'in_progress')
    const sent = stubTelegram()
    expect(await notifyIncidentStatus(db, doer(), inc.id, { from: after.from, to: 'in_progress' })).toBe(1)
    expect(sent.map((s) => s.chat)).toEqual(['1002'])
    expect(sent[0].text).toContain('Đổi trạng thái sự cố')
  })

  it('trao đổi gửi riêng, người được nhắc nhận tin mở đầu bằng tên người viết', async () => {
    const inc = await make()
    const { id } = await addIncidentComment(db, doer(), inc.id, {
      body: 'Thợ hẹn <3 giờ>',
      mentionIds: [followerId],
    })
    const sent = stubTelegram()
    expect(await notifyIncidentComment(db, doer(), id)).toBe(1)
    expect(sent[0].chat).toBe('1002')
    expect(sent[0].text).toContain('An nhắc bạn')
    expect(sent[0].text).toContain('<b>An</b>: Thợ hẹn &lt;3 giờ&gt;')
  })
})
