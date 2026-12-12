import { eq } from 'drizzle-orm'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { telegramGroups, telegramNotificationRules } from '@/db'
import {
  renameTelegramDestinations,
  sendTelegramGroupMessage,
  upsertTelegramGroupFromWebhook,
} from '@/modules/platform'
import { createTestDb } from '../helpers/db'

vi.mock('@/lib/env', () => ({
  getServerEnv: () => ({ telegramBotToken: 'test-token', telegramBotUsername: 'siris_test_bot' }),
}))

const OLD = '-5000000001'
const NEW = '-1005000000002'

/** Telegram từ chối Chat ID cũ và trả về Chat ID của siêu nhóm. */
function mockUpgradedChat() {
  const sentTo: string[] = []
  vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
    const { chat_id } = JSON.parse(String(init.body)) as { chat_id: string }
    sentTo.push(chat_id)
    return chat_id === OLD
      ? Response.json(
          {
            ok: false,
            description: 'Bad Request: group chat was upgraded to a supergroup chat',
            parameters: { migrate_to_chat_id: Number(NEW) },
          },
          { status: 400 },
        )
      : Response.json({ ok: true })
  })
  return sentTo
}

async function seed(withNewRow: boolean) {
  const db = await createTestDb()
  const base = { botUsername: 'siris_test_bot', title: 'Vận hành' }
  const [old] = await db
    .insert(telegramGroups)
    .values({ ...base, chatId: OLD, chatType: 'group' })
    .returning()
  const [next] = withNewRow
    ? await db
        .insert(telegramGroups)
        .values({ ...base, chatId: NEW })
        .returning()
    : []
  await db
    .insert(telegramNotificationRules)
    .values({ name: 'Sự cố mới', eventType: 'incident_created', groupId: old.id })
  return { db, old, next }
}

afterEach(() => vi.unstubAllGlobals())

describe('nhóm Telegram được nâng cấp thành siêu nhóm', () => {
  it('đổi Chat ID đã lưu rồi gửi lại', async () => {
    const { db, old } = await seed(false)
    const sentTo = mockUpgradedChat()

    expect(await sendTelegramGroupMessage(db, OLD, 'xin chào')).toMatchObject({ ok: true })

    expect(sentTo).toEqual([OLD, NEW])
    const [row] = await db.select().from(telegramGroups).where(eq(telegramGroups.id, old.id))
    expect(row).toMatchObject({ chatId: NEW, chatType: 'supergroup' })
  })

  it('siêu nhóm đã kết nối sẵn thì chuyển quy tắc sang đó và bỏ dòng cũ', async () => {
    const { db, next } = await seed(true)
    mockUpgradedChat()

    expect(await sendTelegramGroupMessage(db, OLD, 'xin chào')).toMatchObject({ ok: true })

    const groups = await db.select().from(telegramGroups)
    expect(groups.map((g) => g.id)).toEqual([next!.id])
    const [rule] = await db.select().from(telegramNotificationRules)
    expect(rule.groupId).toBe(next!.id)
  })
})

describe('đổi tên topic và nhóm trên Telegram', () => {
  async function seedTopic() {
    const db = await createTestDb()
    const base = { botUsername: 'siris_test_bot', chatId: NEW }
    await db.insert(telegramGroups).values([
      { ...base, title: 'Vận hành' },
      { ...base, title: 'Vận hành › Kỹ thuật', messageThreadId: 12 },
    ])
    const titles = async () =>
      (await db.select().from(telegramGroups)).map((g) => g.title).sort((a, b) => a.localeCompare(b, 'vi'))
    return { db, titles }
  }

  it('đổi tên topic chỉ sửa đúng topic đó, đổi tên nhóm giữ tên topic', async () => {
    const { db, titles } = await seedTopic()

    await renameTelegramDestinations(db, NEW, { topic: { threadId: 12, name: 'Bảo trì' } })
    expect(await titles()).toEqual(['Vận hành', 'Vận hành › Bảo trì'])

    await renameTelegramDestinations(db, NEW, { chatName: 'Siris' })
    expect(await titles()).toEqual(['Siris', 'Siris › Bảo trì'])
  })

  it('gõ /connect lại không đưa tên topic về tên lúc mới tạo', async () => {
    const { db, titles } = await seedTopic()
    await renameTelegramDestinations(db, NEW, { topic: { threadId: 12, name: 'Bảo trì' } })

    await upsertTelegramGroupFromWebhook(db, {
      chatId: NEW,
      messageThreadId: 12,
      title: 'Vận hành › Kỹ thuật',
      chatType: 'supergroup',
    })

    expect(await titles()).toEqual(['Vận hành', 'Vận hành › Bảo trì'])
  })
})
