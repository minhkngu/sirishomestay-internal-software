import { beforeEach, describe, expect, it } from 'vitest'
import { facilities, userPermissions, userProfiles } from '@/db'
import type { DB } from '@/db/client'
import type { AccessContext } from '@/domain/access'
import { createContact, listLinksOfContact } from '@/modules/contacts'
import {
  createIncident,
  deleteIncident,
  incidentBoardExtras,
  updateIncident,
} from '@/modules/leasing/server/incidents/service'
import { createTestDb } from '../helpers/db'

// Chỉ người có tên trong sự cố mới xem được: mọi ca đóng vai người thực hiện này.
const workerId = crypto.randomUUID()

const ctxOf = (facilityIds: string[]): AccessContext => ({
  userId: workerId,
  email: 'a@x.com',
  fullName: 'A',
  permissions: new Set(['incidents', 'contacts']),
  facilityIds: new Set(facilityIds),
  isAdmin: false,
})

describe('gắn liên hệ vào sự cố', () => {
  let db: DB
  let fa: string
  beforeEach(async () => {
    db = await createTestDb()
    fa = (await db.insert(facilities).values({ code: 'A', name: 'A' }).returning())[0].id
    await db.insert(userProfiles).values({ id: workerId, email: 'w@x.com', fullName: 'Kỹ thuật', allFacilities: true })
    await db.insert(userPermissions).values({ userId: workerId, permission: 'incidents' })
  })

  it('gắn khi báo, sửa lại, và xoá sự cố thì liên kết mất', async () => {
    const ctx = ctxOf([fa])
    const tu = await createContact(db, ctx, { name: 'Anh Tư', phone: '0903112233', group: 'electrician' })
    const nam = await createContact(db, ctx, { name: 'Anh Năm', phone: '0903555666', group: 'plumber' })
    const inc = await createIncident(db, ctx, {
      assigneeIds: [workerId],
      title: 'Chập điện',
      facilityId: fa,
      contactIds: [tu.id, nam.id],
    })
    let extras = await incidentBoardExtras(db, ctx, [inc])
    expect(extras.contacts.get(inc.id)).toHaveLength(2)
    await updateIncident(db, ctx, inc.id, { contactIds: [nam.id] })
    extras = await incidentBoardExtras(db, ctx, [inc])
    expect(extras.contacts.get(inc.id)?.map((c) => c.id)).toEqual([nam.id])
    expect(await listLinksOfContact(db, ctx, tu.id)).toHaveLength(0)
    const history = await listLinksOfContact(db, ctx, nam.id)
    expect(history).toHaveLength(1)
    expect(history[0].info?.title).toBe('Chập điện')
    await deleteIncident(db, ctx, inc.id)
    expect(await listLinksOfContact(db, ctx, nam.id)).toHaveLength(0)
  })

  it('hồ sơ liên hệ dùng chung chỉ hiện sự cố ở cơ sở người xem thuộc về', async () => {
    const fb = (await db.insert(facilities).values({ code: 'B', name: 'B' }).returning())[0].id
    const admin = { ...ctxOf([]), isAdmin: true }
    const shared = await createContact(db, admin, { name: 'Anh Tư', phone: '0903112233', group: 'electrician' })
    await createIncident(db, admin, {
      assigneeIds: [workerId],
      title: 'Sự cố toà A',
      facilityId: fa,
      contactIds: [shared.id],
    })
    await createIncident(db, admin, {
      assigneeIds: [workerId],
      title: 'Sự cố toà B',
      facilityId: fb,
      contactIds: [shared.id],
    })
    const titles = async (ctx: AccessContext) =>
      (await listLinksOfContact(db, ctx, shared.id)).map((h) => h.info?.title)
    expect(await titles(ctxOf([fa]))).toEqual(['Sự cố toà A'])
    expect(await titles(ctxOf([fb]))).toEqual(['Sự cố toà B'])
    expect((await titles(admin)).sort()).toEqual(['Sự cố toà A', 'Sự cố toà B'])
    // Có quyền Liên hệ nhưng không có quyền Sự cố thì không thấy sự cố nào
    expect(await titles({ ...ctxOf([fa]), permissions: new Set(['contacts']) })).toEqual([])
  })
})
