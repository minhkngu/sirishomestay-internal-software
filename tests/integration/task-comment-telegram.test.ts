import { eq } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { files, userProfiles } from '@/db'
import type { DB } from '@/db/client'
import type { AccessContext, Permission } from '@/domain/access'
import { MEMBER_TEMPLATES } from '@/lib/telegram/member-messages'
import '@/modules/registrations'
import { listNotificationRules, saveMemberTemplate } from '@/modules/platform'
import { addTaskComment, createTask, notifyTaskComment, setTaskStatus } from '@/modules/tasks'
import { notifyTaskAdded, notifyTaskStatus } from '@/modules/tasks/server/tasks/notify'
import { createTestDb } from '../helpers/db'

vi.mock('@/lib/env', () => ({
  getServerEnv: () => ({
    telegramBotToken: 'test-token',
    telegramBotUsername: 'siris_test_bot',
    storageDriver: 'memory',
  }),
}))

const ctxOf = (userId: string, perms: Permission[] = []): AccessContext => ({
  userId,
  email: `${userId}@x.com`,
  fullName: userId,
  permissions: new Set(perms),
  facilityIds: new Set(),
  isAdmin: false,
})

afterEach(() => vi.unstubAllGlobals())

describe('báo Telegram khi có trao đổi trong công việc', () => {
  let db: DB
  const boss = crypto.randomUUID()
  const doer = crypto.randomUUID()
  const f1 = crypto.randomUUID()
  const f2 = crypto.randomUUID()
  const f3 = crypto.randomUUID()
  const f4 = crypto.randomUUID()
  let calls: { chat_id: string; text: string; reply_markup?: { inline_keyboard: { url: string }[][] } }[]

  beforeEach(async () => {
    db = await createTestDb()
    await db.insert(userProfiles).values([
      { id: boss, email: 'boss@x.com', fullName: 'Quản lý', telegramUserId: '900' },
      { id: doer, email: 'doer@x.com', fullName: 'Người làm', telegramUserId: '901' },
      { id: f1, email: 'f1@x.com', fullName: 'Theo dõi 1', telegramUserId: '911' },
      { id: f2, email: 'f2@x.com', fullName: 'Theo dõi 2' },
      { id: f3, email: 'f3@x.com', fullName: 'Theo dõi 3', telegramUserId: '913' },
      { id: f4, email: 'f4@x.com', fullName: 'Theo dõi <4>', telegramUserId: '914' },
    ])
    calls = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init: { body: string }) => {
        calls.push(JSON.parse(init.body))
        return new Response(JSON.stringify({ ok: true, result: { message_id: 1, chat: { id: 1 } } }))
      }),
    )
  })

  const makeTask = async () => {
    const { id } = await createTask(db, ctxOf(boss, ['tasks']), {
      title: 'Sửa <máy> lạnh',
      assigneeIds: [doer],
      followerIds: [f1, f2, f3, f4],
    })
    // Người theo dõi nghỉ việc sau khi được gắn vào.
    await db.update(userProfiles).set({ isActive: false }).where(eq(userProfiles.id, f3))
    return id
  }

  it('chỉ báo người có tên còn hoạt động và đã liên kết, không báo người viết hay người giao', async () => {
    const id = await makeTask()
    const c = await addTaskComment(db, ctxOf(doer), id, { body: 'Đã thay <gas> xong' })
    const sent = await notifyTaskComment(db, ctxOf(doer), c.id)
    expect(sent).toBe(2)
    expect(calls.map((x) => x.chat_id).sort()).toEqual(['911', '914'])
    const text = calls[0].text
    expect(text).toContain('Trao đổi mới')
    expect(text).toContain('Sửa &lt;máy&gt; lạnh')
    expect(text).toContain('Đã thay &lt;gas&gt; xong')
    expect(calls[0].reply_markup?.inline_keyboard[0][0].url).toContain('startapp=tasks')
  })

  it('người theo dõi tự viết thì không tự nhận tin của mình', async () => {
    const id = await makeTask()
    const c = await addTaskComment(db, ctxOf(f1), id, { body: 'Cho mình hỏi chút' })
    expect(await notifyTaskComment(db, ctxOf(doer), c.id)).toBe(2)
    expect(calls.map((x) => x.chat_id).sort()).toEqual(['901', '914'])
  })

  it('người được nhắc tên nhận một tin mở đầu bằng tên người viết', async () => {
    const id = await makeTask()
    const c = await addTaskComment(db, ctxOf(doer), id, { body: 'Xem giúp', mentionIds: [f1] })
    expect(await notifyTaskComment(db, ctxOf(doer), c.id)).toBe(2)
    expect(calls.find((x) => x.chat_id === '911')!.text).toContain('nhắc bạn')
    expect(calls.find((x) => x.chat_id === '914')!.text).toContain('Trao đổi mới')
  })

  it('đổi trạng thái báo mọi người có tên, trừ người đổi', async () => {
    const id = await makeTask()
    const change = await setTaskStatus(db, ctxOf(doer), id, 'doing')
    expect(await notifyTaskStatus(db, ctxOf(doer), id, change!)).toBe(2)
    expect(calls.map((x) => x.chat_id).sort()).toEqual(['911', '914'])
    expect(calls[0].text).toContain('Đổi trạng thái công việc')
  })

  it('người được giao và người được thêm theo dõi nhận tin theo vai', async () => {
    const { id, added } = await createTask(db, ctxOf(boss, ['tasks']), {
      title: 'Kiểm kho',
      assigneeIds: [doer],
      followerIds: [f1],
    })
    expect(await notifyTaskAdded(db, ctxOf(boss, ['tasks']), id, added)).toBe(2)
    expect(calls.find((x) => x.chat_id === '901')!.text).toContain('Bạn được giao công việc')
    expect(calls.find((x) => x.chat_id === '911')!.text).toContain('Bạn được thêm theo dõi công việc')
  })

  it('tin chỉ có ảnh vẫn báo được, ghi rõ đã gửi ảnh', async () => {
    const id = await makeTask()
    const photoId = crypto.randomUUID()
    await db.insert(files).values({
      id: photoId,
      ownerType: 'task_photo',
      ownerId: id,
      storageKey: `task_photo/${photoId}`,
      contentType: 'image/jpeg',
      confirmedAt: new Date(),
    })
    const c = await addTaskComment(db, ctxOf(doer), id, { photoIds: [photoId] })
    await notifyTaskComment(db, ctxOf(doer), c.id)
    expect(calls.some((x) => x.text?.includes('Đã gửi 1 ảnh'))).toBe(true)
  })

  it('cắt bớt lời trao đổi quá dài', async () => {
    const id = await makeTask()
    const c = await addTaskComment(db, ctxOf(doer), id, { body: 'a'.repeat(1500) })
    await notifyTaskComment(db, ctxOf(doer), c.id)
    expect(calls[0].text).toContain('…')
    expect(calls[0].text.length).toBeLessThan(700)
  })

  it('dòng đổi trạng thái của hệ thống không báo', async () => {
    const id = await makeTask()
    await setTaskStatus(db, ctxOf(doer), id, 'doing')
    expect(calls).toHaveLength(0)
    expect(await notifyTaskComment(db, ctxOf(doer), crypto.randomUUID())).toBe(0)
  })

  it('dùng mẫu đã sửa trong Cài đặt; lưu lại đúng mẫu mặc định thì bỏ mẫu riêng', async () => {
    const admin = { ...ctxOf(boss), isAdmin: true }
    const code = 'member_task_comment' as const
    await expect(saveMemberTemplate(db, ctxOf(doer), { code, template: 'x' })).rejects.toThrow()
    await saveMemberTemplate(db, admin, { code, template: '{{nguoi_viet}} viết: {{noi_dung}}' })
    const id = await makeTask()
    const c = await addTaskComment(db, ctxOf(doer), id, { body: 'Xong rồi' })
    await notifyTaskComment(db, ctxOf(doer), c.id)
    expect(calls[0].text).toBe('Người làm viết: Xong rồi')

    const meta = MEMBER_TEMPLATES.find((t) => t.code === code)!
    await saveMemberTemplate(db, admin, { code, template: meta.defaultTemplate })
    expect((await listNotificationRules(db, admin)).filter((r) => r.eventType === code)).toHaveLength(0)
  })

  it('một người lỗi không làm mất tin của người khác', async () => {
    const id = await makeTask()
    const c = await addTaskComment(db, ctxOf(doer), id, { body: 'Xong rồi' })
    let n = 0
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init: { body: string }) => {
        calls.push(JSON.parse(init.body))
        n += 1
        return n === 1
          ? new Response(JSON.stringify({ ok: false, description: 'Forbidden: bot was blocked by the user' }), {
              status: 403,
            })
          : new Response(JSON.stringify({ ok: true, result: { message_id: 2, chat: { id: 1 } } }))
      }),
    )
    expect(await notifyTaskComment(db, ctxOf(doer), c.id)).toBe(1)
    expect(calls).toHaveLength(2)
  })
})
