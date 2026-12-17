import { beforeEach, describe, expect, it } from 'vitest'
import { facilities } from '@/db'
import type { DB } from '@/db/client'
import type { AccessContext, Permission } from '@/domain/access'
import { ForbiddenError, ValidationError } from '@/domain/errors'
import {
  archiveContact,
  createContact,
  deleteContact,
  listContactLinks,
  listContacts,
  listLinksOfContact,
  registerContactEntityResolver,
  setContactLinks,
} from '@/modules/contacts'
import { createTestDb } from '../helpers/db'

const context = (permissions: Permission[], facilityIds: string[] = []): AccessContext => ({
  userId: crypto.randomUUID(),
  email: 'test@example.com',
  fullName: 'Test',
  permissions: new Set(permissions),
  facilityIds: new Set(facilityIds),
  isAdmin: false,
})

describe('liên hệ', () => {
  let db: DB
  let facilityId: string

  beforeEach(async () => {
    db = await createTestDb()
    const [fac] = await db.insert(facilities).values({ code: 'TD', name: 'Thảo Điền' }).returning()
    facilityId = fac.id
    // Test này không nạp module sự cố nên đăng ký giả: coi mọi sự cố đều xem được
    registerContactEntityResolver(
      'incident',
      async (_db, ids) => new Map(ids.map((id) => [id, { title: id, sub: '', href: '' }])),
    )
  })

  const input = { name: 'Anh Tư', phone: '0903112233', group: 'electrician' }

  it('quyền Xem chỉ xem được: tạo, sửa, xoá bị chặn', async () => {
    const editor = context(['contacts'])
    const created = await createContact(db, editor, input)
    const viewer = context(['contacts_view'])
    expect((await listContacts(db, viewer, {})).map((c) => c.name)).toEqual(['Anh Tư'])
    await expect(createContact(db, viewer, input)).rejects.toThrow(ForbiddenError)
    await expect(archiveContact(db, viewer, created.id, true)).rejects.toThrow(ForbiddenError)
    await expect(listContacts(db, context([]), {})).rejects.toThrow(ForbiddenError)
  })

  it('tạo rồi lọc theo tên và theo số điện thoại', async () => {
    const ctx = context(['contacts'])
    await createContact(db, ctx, input)
    await createContact(db, ctx, { name: 'Điện lạnh Phát', phone: '0909000111', group: 'aircon' })
    expect((await listContacts(db, ctx, { q: 'Tư' })).map((c) => c.name)).toEqual(['Anh Tư'])
    expect((await listContacts(db, ctx, { q: '0909' })).map((c) => c.name)).toEqual(['Điện lạnh Phát'])
    expect(await listContacts(db, ctx, { group: 'aircon' })).toHaveLength(1)
  })

  it('thiếu số điện thoại thì báo lỗi', async () => {
    await expect(createContact(db, context(['contacts']), { name: 'A', phone: '' })).rejects.toThrow(ValidationError)
  })

  it('không có quyền Liên hệ thì bị chặn', async () => {
    await expect(createContact(db, context([]), input)).rejects.toThrow(ForbiddenError)
  })

  it('listContactLinks trả kèm tài khoản nhận tiền cho popup', async () => {
    const ctx = context(['contacts'])
    const bank = { bankName: 'ACB', bankAccount: '000111', bankAccountName: 'NGUYEN VAN TU' }
    const c = await createContact(db, ctx, { ...input, ...bank })
    const incidentId = crypto.randomUUID()
    await setContactLinks(db, ctx, { entityType: 'incident', entityId: incidentId, contactIds: [c.id] })
    expect((await listContactLinks(db, 'incident', [incidentId])).get(incidentId)?.[0]).toMatchObject(bank)
  })

  it('setContactLinks thay toàn bộ danh sách', async () => {
    const ctx = context(['contacts'])
    const a = await createContact(db, ctx, input)
    const b = await createContact(db, ctx, { name: 'Anh Năm', phone: '0903555666' })
    const incidentId = crypto.randomUUID()
    await setContactLinks(db, ctx, { entityType: 'incident', entityId: incidentId, contactIds: [a.id, b.id] })
    expect((await listContactLinks(db, 'incident', [incidentId])).get(incidentId)).toHaveLength(2)
    await setContactLinks(db, ctx, { entityType: 'incident', entityId: incidentId, contactIds: [b.id] })
    expect((await listContactLinks(db, 'incident', [incidentId])).get(incidentId)?.map((c) => c.id)).toEqual([b.id])
    expect(await listLinksOfContact(db, ctx, a.id)).toHaveLength(0)
    expect(await listLinksOfContact(db, ctx, b.id)).toHaveLength(1)
  })

  it('xoá: có liên kết thì chặn, không liên kết thì cần quyền Xoá', async () => {
    const ctx = context(['contacts', 'contacts_delete'])
    const a = await createContact(db, ctx, input)
    await setContactLinks(db, ctx, { entityType: 'incident', entityId: crypto.randomUUID(), contactIds: [a.id] })
    await expect(deleteContact(db, ctx, a.id)).rejects.toThrow(ValidationError)
    const b = await createContact(db, ctx, { name: 'Anh Năm', phone: '0903555666' })
    await expect(deleteContact(db, context(['contacts']), b.id)).rejects.toThrow(ForbiddenError)
    await deleteContact(db, ctx, b.id)
    expect(await listContacts(db, ctx)).toHaveLength(1)
  })

  it('lưu trữ thì ẩn khỏi danh sách mặc định', async () => {
    const ctx = context(['contacts'])
    const a = await createContact(db, ctx, input)
    await archiveContact(db, ctx, a.id, true)
    expect(await listContacts(db, ctx)).toHaveLength(0)
    expect(await listContacts(db, ctx, { includeArchived: true })).toHaveLength(1)
  })

  it('liên hệ gắn cơ sở chỉ người thuộc cơ sở đó thấy', async () => {
    const admin = { ...context(['contacts']), isAdmin: true }
    await createContact(db, admin, { ...input, facilityId })
    expect(await listContacts(db, context(['contacts'], []))).toHaveLength(0)
    expect(await listContacts(db, context(['contacts'], [facilityId]))).toHaveLength(1)
  })
})
