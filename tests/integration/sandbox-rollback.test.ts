import { describe, it, expect, beforeEach } from 'vitest'
import { auditLogs } from '@/db'
import { currentSandboxTx, inSandbox, runInRollback, scopedDb } from '@/db/sandbox-tx'
import { recordAudit } from '@/modules/platform'
import type { AccessContext } from '@/domain/access'
import { createTestDb } from '../helpers/db'
import type { DB } from '@/db/client'

const ctx: AccessContext = {
  userId: crypto.randomUUID(),
  email: 'a@x.com',
  fullName: 'A',
  permissions: new Set(),
  facilityIds: new Set(),
  isAdmin: true,
}
const entry = { action: 'create' as const, entity: 'room', summary: 'Tạo phòng 101' }

describe('runInRollback', () => {
  let db: DB
  let scoped: DB
  beforeEach(async () => {
    db = await createTestDb()
    scoped = scopedDb(() => db)
  })
  const rows = () => db.select().from(auditLogs)

  it('ghi qua scopedDb trong runInRollback rồi rollback, vẫn trả kết quả của fn', async () => {
    const out = await runInRollback(db, async () => {
      await recordAudit(scoped, ctx, entry)
      return 'ok'
    })
    expect(out).toBe('ok')
    expect(await rows()).toHaveLength(0)
  })

  it('ngoài runInRollback thì scopedDb ghi thật', async () => {
    await recordAudit(scoped, ctx, entry)
    expect(await rows()).toHaveLength(1)
  })

  it('inSandbox đúng trong fn, sai ngoài fn', async () => {
    expect(inSandbox()).toBe(false)
    await runInRollback(db, async () => {
      expect(inSandbox()).toBe(true)
    })
    expect(inSandbox()).toBe(false)
  })

  it('fn ném lỗi: lỗi được ném tiếp và không còn dòng', async () => {
    await expect(
      runInRollback(db, async () => {
        await recordAudit(scoped, ctx, entry)
        throw new Error('boom')
      }),
    ).rejects.toThrow('boom')
    expect(await rows()).toHaveLength(0)
  })

  it('runInRollback lồng dùng lại cùng giao dịch', async () => {
    await runInRollback(db, async () => {
      const outer = currentSandboxTx()
      await runInRollback(db, async () => {
        expect(currentSandboxTx()).toBe(outer)
      })
    })
  })

  it('hai runInRollback song song có giao dịch riêng', async () => {
    const seen: (object | undefined)[] = []
    await Promise.all([
      runInRollback(db, async () => {
        seen.push(currentSandboxTx())
      }),
      runInRollback(db, async () => {
        seen.push(currentSandboxTx())
      }),
    ])
    expect(seen[0]).toBeDefined()
    expect(seen[0]).not.toBe(seen[1])
    expect(await rows()).toHaveLength(0)
  })

  it('giao dịch lồng bên trong fn (savepoint) vẫn rollback hết', async () => {
    await runInRollback(db, async () => {
      await scoped.transaction(async (tx) => {
        await recordAudit(tx, ctx, entry)
      })
    })
    expect(await rows()).toHaveLength(0)
  })
})
