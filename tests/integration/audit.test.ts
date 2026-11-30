import { describe, it, expect, beforeAll } from 'vitest'
import { auditLogs, userProfiles } from '@/db'
import { recordAudit, listAuditLogs, listAuditUsers } from '@/modules/platform'
import { ForbiddenError } from '@/domain/errors'
import type { AccessContext } from '@/domain/access'
import { createTestDb } from '../helpers/db'
import type { DB } from '@/db/client'

const ctx: AccessContext = {
  userId: crypto.randomUUID(),
  email: 'a@x.com',
  fullName: 'A',
  permissions: new Set(['audit']),
  facilityIds: new Set(),
  isAdmin: true,
}

describe('recordAudit', () => {
  let db: DB
  beforeAll(async () => {
    db = await createTestDb()
  })

  it('rollback transaction → không còn dòng nhật ký', async () => {
    await expect(
      db.transaction(async (tx) => {
        await recordAudit(tx, ctx, { action: 'create', entity: 'room', summary: 'Tạo phòng 101' })
        throw new Error('rollback')
      }),
    ).rejects.toThrow('rollback')
    expect(await db.select().from(auditLogs)).toHaveLength(0)
  })

  it('commit → có dòng với user_id và dữ liệu', async () => {
    const entityId = crypto.randomUUID()
    await db.transaction(async (tx) => {
      await recordAudit(tx, ctx, {
        action: 'update',
        entity: 'tenant',
        entityId,
        summary: 'Sửa khách',
        before: { a: 1 },
        after: { a: 2 },
      })
    })
    const rows = await db.select().from(auditLogs)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      userId: ctx.userId,
      action: 'update',
      entity: 'tenant',
      entityId,
      summary: 'Sửa khách',
      before: { a: 1 },
      after: { a: 2 },
    })
  })

  it('nhân viên chỉ thấy nhật ký và người thao tác tại cơ sở được giao', async () => {
    const a = crypto.randomUUID(),
      b = crypto.randomUUID()
    const actorA = crypto.randomUUID(),
      actorB = crypto.randomUUID()
    await db.insert(userProfiles).values([
      { id: actorA, email: 'audit-a@example.com', fullName: 'A' },
      { id: actorB, email: 'audit-b@example.com', fullName: 'B' },
    ])
    const entry = { action: 'update' as const, entity: 'scope', summary: 'Kiểm phạm vi' }
    await recordAudit(db, { ...ctx, userId: actorA }, { ...entry, facilityId: a })
    await recordAudit(db, { ...ctx, userId: actorB }, { ...entry, facilityId: b })
    await recordAudit(db, ctx, entry)
    const staff = { ...ctx, isAdmin: false, facilityIds: new Set([a]) }
    expect((await listAuditLogs(db, staff, { entity: 'scope' })).map((r) => r.facilityId)).toEqual([a])
    expect(await listAuditUsers(db, staff)).toEqual([{ id: actorA, fullName: 'A' }])
    // Lọc theo toà: quản trị viên chọn đúng toà nào chỉ thấy toà đó.
    expect((await listAuditLogs(db, ctx, { entity: 'scope', facilityId: b })).map((r) => r.facilityId)).toEqual([b])
    expect(await listAuditLogs(db, { ...staff, facilityIds: new Set() }, {})).toEqual([])
  })

  it('listAuditLogs lọc theo người và đối tượng, cần quyền nhật ký', async () => {
    const other = crypto.randomUUID()
    await db.transaction(async (tx) => {
      await recordAudit(tx, { ...ctx, userId: other }, { action: 'create', entity: 'room', summary: 'Tạo phòng 102' })
    })
    expect((await listAuditLogs(db, ctx, {})).length).toBeGreaterThanOrEqual(2)
    expect((await listAuditLogs(db, ctx, { userId: other })).map((l) => l.summary)).toEqual(['Tạo phòng 102'])
    expect(await listAuditLogs(db, ctx, { facilityId: crypto.randomUUID() })).toEqual([])
    expect((await listAuditLogs(db, ctx, { entity: 'tenant' })).every((l) => l.entity === 'tenant')).toBe(true)
    await expect(listAuditLogs(db, { ...ctx, isAdmin: false, permissions: new Set(['invoices']) }, {})).rejects.toThrow(
      ForbiddenError,
    )
  })
})
