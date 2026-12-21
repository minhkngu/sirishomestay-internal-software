import { eq } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { userProfiles } from '@/db'
import type { DB } from '@/db/client'
import type { AccessContext, Permission } from '@/domain/access'
import '@/modules/registrations'
import { addTaskComment, createTask, notifyTaskComment, setTaskStatus } from '@/modules/tasks'
import { createTestDb } from '../helpers/db'

vi.mock('@/lib/env', () => ({
  getServerEnv: () => ({ telegramBotToken: 'test-token', telegramBotUsername: 'siris_test_bot' }),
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

  it('chỉ báo người theo dõi còn hoạt động và đã liên kết, không báo người viết, người làm hay người giao', async () => {
    const id = await makeTask()
    const c = await addTaskComment(db, ctxOf(doer), id, { body: 'Đã thay <gas> xong' })
    const sent = await notifyTaskComment(db, c.id)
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
    expect(await notifyTaskComment(db, c.id)).toBe(1)
    expect(calls.map((x) => x.chat_id)).toEqual(['914'])
  })

  it('cắt bớt lời trao đổi quá dài', async () => {
    const id = await makeTask()
    const c = await addTaskComment(db, ctxOf(doer), id, { body: 'a'.repeat(1500) })
    await notifyTaskComment(db, c.id)
    expect(calls[0].text).toContain('…')
    expect(calls[0].text.length).toBeLessThan(700)
  })

  it('dòng đổi trạng thái của hệ thống không báo', async () => {
    const id = await makeTask()
    await setTaskStatus(db, ctxOf(doer), id, 'doing')
    expect(calls).toHaveLength(0)
    expect(await notifyTaskComment(db, crypto.randomUUID())).toBe(0)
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
    expect(await notifyTaskComment(db, c.id)).toBe(1)
    expect(calls).toHaveLength(2)
  })
})
