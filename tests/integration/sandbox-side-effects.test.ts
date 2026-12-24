import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DB } from '@/db/client'
import { runInRollback } from '@/db/sandbox-tx'
import type { AccessContext } from '@/domain/access'
import { ForbiddenError } from '@/domain/errors'
import { assertNotSandbox } from '@/modules/platform'
import { SandboxAwareStorage } from '@/modules/platform/server/storage/sandbox'
import { MemoryStorage } from '@/modules/platform/server/storage/memory'
import {
  editTelegramMessage,
  sendTelegramGroupMessage,
  sendTelegramPhotos,
} from '@/modules/platform/server/telegram-notifications'
import { createTestDb } from '../helpers/db'

// getServerEnv giữ kết quả sau lần gọi đầu nên không đặt biến môi trường được: giả lập cấu hình bot.
vi.mock('@/lib/env', () => ({ getServerEnv: () => ({ telegramBotToken: 'token-gia', telegramBotUsername: null }) }))

const baseCtx: AccessContext = {
  userId: crypto.randomUUID(),
  email: 'a@x.com',
  fullName: 'A',
  permissions: new Set(),
  facilityIds: new Set(),
  isAdmin: true,
}

describe('assertNotSandbox', () => {
  it('ném ForbiddenError khi đang xem thử', () => {
    expect(() => assertNotSandbox({ ...baseCtx, sandbox: { realUserId: 'x', realName: 'X' } })).toThrow(ForbiddenError)
  })
  it('không ném khi không xem thử', () => {
    expect(() => assertNotSandbox(baseCtx)).not.toThrow()
  })
})

describe('SandboxAwareStorage', () => {
  let db: DB
  let real: MemoryStorage
  let storage: SandboxAwareStorage
  beforeEach(async () => {
    db = await createTestDb()
    real = new MemoryStorage()
    storage = new SandboxAwareStorage(real)
  })

  it('ngoài xem thử thì ghi, xoá, tạo URL tải lên đều đi vào adapter thật', async () => {
    await storage.write('a.txt', new Uint8Array([1]), 'text/plain')
    expect(new Uint8Array(await real.read('a.txt'))).toEqual(new Uint8Array([1]))
    await storage.delete('a.txt')
    expect(real.deleted).toEqual(['a.txt'])
    expect(await storage.createUploadUrl('k', 'image/png', 10)).toMatch(/^memory:\/\/upload\/k/)
  })

  it('trong xem thử thì ghi và xoá thành rỗng, tải lên đi vào chỗ bỏ đi, đọc vẫn thật', async () => {
    await real.write('co-san.txt', new Uint8Array([7]))
    await runInRollback(db, async () => {
      await storage.write('moi.txt', new Uint8Array([1]), 'text/plain')
      await storage.delete('co-san.txt')
      expect(await storage.createUploadUrl('khoa/1', 'image/png', 10)).toBe('/api/sandbox/sink?key=khoa%2F1')
      expect(new Uint8Array(await storage.read('co-san.txt'))).toEqual(new Uint8Array([7]))
    })
    await expect(real.read('moi.txt')).rejects.toThrow()
    expect(real.deleted).toEqual([])
  })
})

describe('Telegram khi xem thử', () => {
  const spy = vi.fn()
  beforeEach(() => {
    spy.mockReset()
    spy.mockResolvedValue({
      ok: true,
      json: async () => ({ ok: true, result: { message_id: 1 } }),
      text: async () => '',
    })
    vi.stubGlobal('fetch', spy)
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })
  const photo = { data: new Uint8Array([1]).buffer, contentType: 'image/jpeg', name: 'a.jpg' }

  it('trong xem thử: không gọi fetch, vẫn trả thành công cùng kiểu', async () => {
    const db = await createTestDb()
    await runInRollback(db, async () => {
      expect(await sendTelegramGroupMessage(db, '-100', 'xin chào')).toMatchObject({ ok: true, chatId: '-100' })
      expect(await sendTelegramPhotos('-100', [photo])).toBe(true)
      await editTelegramMessage('-100', 5, 'sửa')
    })
    expect(spy).not.toHaveBeenCalled()
  })

  it('ngoài xem thử: có gọi fetch', async () => {
    const db = await createTestDb()
    await sendTelegramGroupMessage(db, '-100', 'xin chào')
    await editTelegramMessage('-100', 5, 'sửa')
    expect(spy).toHaveBeenCalledTimes(2)
  })
})

describe('Soi quyền', () => {
  it('ngoài xem thử thì API không trả gì', async () => {
    const { GET } = await import('@/app/api/sandbox/xray/route')
    expect((await GET()).status).toBe(404)
  })
})
