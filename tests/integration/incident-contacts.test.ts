import { beforeEach, describe, expect, it } from 'vitest'
import { facilities } from '@/db'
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

const ctxOf = (facilityIds: string[]): AccessContext => ({
  userId: crypto.randomUUID(),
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
  })

  it('gắn khi báo, sửa lại, và xoá sự cố thì liên kết mất', async () => {
    const ctx = ctxOf([fa])
    const tu = await createContact(db, ctx, { name: 'Anh Tư', phone: '0903112233', group: 'electrician' })
    const nam = await createContact(db, ctx, { name: 'Anh Năm', phone: '0903555666', group: 'plumber' })
    const inc = await createIncident(db, ctx, { title: 'Chập điện', facilityId: fa, contactIds: [tu.id, nam.id] })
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
})
