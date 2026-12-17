import { beforeEach, describe, expect, it } from 'vitest'
import { facilities, rooms } from '@/db'
import type { DB } from '@/db/client'
import type { AccessContext } from '@/domain/access'
import { ForbiddenError, NotFoundError, ValidationError } from '@/domain/errors'
import {
  createIncident,
  deleteIncident,
  getIncident,
  incidentBoardExtras,
  listIncidentLinks,
  setIncidentLinks,
  updateIncident,
} from '@/modules/leasing/server/incidents/service'
import { createTestDb } from '../helpers/db'

const ctxOf = (facilityIds: string[], perms: AccessContext['permissions'] = new Set(['incidents'])): AccessContext => ({
  userId: crypto.randomUUID(),
  email: 'a@x.com',
  fullName: 'A',
  permissions: perms,
  facilityIds: new Set(facilityIds),
  isAdmin: false,
})

describe('gắn sự cố cũ để tham khảo', () => {
  let db: DB
  let fa: string
  let fb: string
  beforeEach(async () => {
    db = await createTestDb()
    fa = (await db.insert(facilities).values({ code: 'A', name: 'A' }).returning())[0].id
    fb = (await db.insert(facilities).values({ code: 'B', name: 'B' }).returning())[0].id
  })

  it('gắn lúc báo sự cố mới, đọc lại đúng danh sách, và sửa lại được', async () => {
    const ctx = ctxOf([fa])
    const old1 = await createIncident(db, ctx, { title: 'Rò nước', facilityId: fa })
    const old2 = await createIncident(db, ctx, { title: 'Hỏng khoá', facilityId: fa })
    const fresh = await createIncident(db, ctx, {
      title: 'Rò nước lại',
      facilityId: fa,
      relatedIds: [old1.id, old2.id],
    })
    expect((await listIncidentLinks(db, ctx, fresh.id)).map((l) => l.id).sort()).toEqual([old1.id, old2.id].sort())
    await setIncidentLinks(db, ctx, fresh.id, [old2.id])
    expect((await listIncidentLinks(db, ctx, fresh.id)).map((l) => l.id)).toEqual([old2.id])
    await setIncidentLinks(db, ctx, fresh.id, [])
    expect(await listIncidentLinks(db, ctx, fresh.id)).toHaveLength(0)
  })

  it('không tự gắn chính nó, bỏ trùng, tối đa 10, và không gắn sự cố ngoài phạm vi', async () => {
    const ctx = ctxOf([fa])
    const mine = await createIncident(db, ctx, { title: 'A', facilityId: fa })
    await setIncidentLinks(db, ctx, mine.id, [mine.id])
    expect(await listIncidentLinks(db, ctx, mine.id)).toHaveLength(0)
    const other = await createIncident(db, ctxOf([fb]), { title: 'B', facilityId: fb })
    await expect(setIncidentLinks(db, ctx, mine.id, [other.id])).rejects.toThrow(NotFoundError)
    const many = Array.from({ length: 11 }, () => crypto.randomUUID())
    await expect(setIncidentLinks(db, ctx, mine.id, many)).rejects.toThrow(ValidationError)
  })

  it('thiếu quyền Sự cố thì bị chặn', async () => {
    const mine = await createIncident(db, ctxOf([fa]), { title: 'A', facilityId: fa })
    await expect(setIncidentLinks(db, ctxOf([fa], new Set()), mine.id, [])).rejects.toThrow(ForbiddenError)
  })

  it('xoá sự cố: người báo hoặc admin xoá được, người khác không; liên kết đi theo', async () => {
    const reporter = ctxOf([fa])
    const a = await createIncident(db, reporter, { title: 'A', facilityId: fa })
    const b = await createIncident(db, reporter, { title: 'B', facilityId: fa, relatedIds: [a.id] })
    await expect(deleteIncident(db, ctxOf([fa]), a.id)).rejects.toThrow(ForbiddenError)
    await deleteIncident(db, reporter, a.id)
    await expect(getIncident(db, reporter, a.id)).rejects.toThrow(NotFoundError)
    expect(await listIncidentLinks(db, reporter, b.id)).toHaveLength(0)
    const c = await createIncident(db, reporter, { title: 'C', facilityId: fa })
    await deleteIncident(db, { ...ctxOf([fa]), isAdmin: true }, c.id)
    await expect(getIncident(db, reporter, c.id)).rejects.toThrow(NotFoundError)
  })

  it('sửa sự cố đổi được vị trí (toà, phòng) và danh sách sự cố cũ trong một lần', async () => {
    const ctx = ctxOf([fa, fb])
    const [roomB] = await db.insert(rooms).values({ facilityId: fb, code: '201' }).returning()
    const old = await createIncident(db, ctx, { title: 'Cũ', facilityId: fa })
    const inc = await createIncident(db, ctx, { title: 'Mới', facilityId: fa })
    const after = await updateIncident(db, ctx, inc.id, { roomId: roomB.id, relatedIds: [old.id], title: 'Mới sửa' })
    expect(after).toMatchObject({ facilityId: fb, roomId: roomB.id, title: 'Mới sửa' })
    expect((await listIncidentLinks(db, ctx, inc.id)).map((l) => l.id)).toEqual([old.id])
    // chuyển sang toà ngoài phạm vi thì bị chặn
    await expect(updateIncident(db, ctxOf([fa]), inc.id, { facilityId: fa })).rejects.toThrow()
  })

  it('thẻ trên bảng nhận đủ danh sách sự cố cũ có sẵn tiêu đề, bỏ cái ngoài phạm vi', async () => {
    const ctx = ctxOf([fa])
    const a = await createIncident(db, ctx, { title: 'Cũ 1', facilityId: fa })
    const b = await createIncident(db, ctx, { title: 'Cũ 2', facilityId: fa })
    const other = await createIncident(db, ctxOf([fb]), { title: 'Toà khác', facilityId: fb })
    const fresh = await createIncident(db, ctx, { title: 'Mới', facilityId: fa, relatedIds: [a.id, b.id] })
    // gắn thêm một sự cố ở toà khác bằng quyền rộng hơn, người chỉ có toà A không được thấy nó
    await setIncidentLinks(db, ctxOf([fa, fb]), fresh.id, [a.id, b.id, other.id])
    const extras = await incidentBoardExtras(db, ctx, [fresh])
    const list = extras.related.get(fresh.id) ?? []
    expect(list.map((x) => x.title).sort()).toEqual(['Cũ 1', 'Cũ 2'])
    expect(list.every((x) => x.status === 'new')).toBe(true)
  })
})
