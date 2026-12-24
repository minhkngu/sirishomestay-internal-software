import { beforeEach, describe, expect, it } from 'vitest'
import { facilities, files, incidentMembers, incidents, userProfiles } from '@/db'
import type { DB } from '@/db/client'
import type { AccessContext, Permission } from '@/domain/access'
import { ForbiddenError, NotFoundError, ValidationError } from '@/domain/errors'
import '@/modules/registrations'
import { getDashboard } from '@/modules/dashboard/server/dashboard/service'
import {
  addIncidentComment,
  deleteIncidentComment,
  listIncidentComments,
  listIncidentMentionable,
  listIncidentRefOptions,
  updateIncidentComment,
} from '@/modules/leasing'
import { setIncidentStatus } from '@/modules/leasing/server/incidents/service'
import { createTestDb } from '../helpers/db'

const ctxOf = (userId: string, perms: Permission[], facilityIds: string[], isAdmin = false): AccessContext => ({
  userId,
  email: `${userId}@x.com`,
  fullName: userId,
  permissions: new Set(perms),
  facilityIds: new Set(facilityIds),
  isAdmin,
})

describe('thread trao đổi trong sự cố', () => {
  let db: DB
  let facilityId: string
  let otherFacilityId: string
  let incidentId: string
  const a = crypto.randomUUID()
  const b = crypto.randomUUID()
  beforeEach(async () => {
    db = await createTestDb()
    ;[{ id: facilityId }, { id: otherFacilityId }] = await db
      .insert(facilities)
      .values([
        { code: 'A', name: 'Toà A' },
        { code: 'B', name: 'Toà B' },
      ])
      .returning()
    await db.insert(userProfiles).values([
      { id: a, email: 'a@x.com', fullName: 'An' },
      { id: b, email: 'b@x.com', fullName: 'Bình' },
    ])
    ;[{ id: incidentId }] = await db
      .insert(incidents)
      .values({ facilityId, title: 'Hỏng vòi nước', reportedBy: a })
      .returning()
    // Chỉ người có tên mới đọc, gửi được: An thực hiện, Bình theo dõi.
    await db.insert(incidentMembers).values([
      { incidentId, userId: a, role: 'assignee' },
      { incidentId, userId: b, role: 'follower' },
    ])
  })

  it('gửi và đọc theo thứ tự, có tên người viết và cờ mine', async () => {
    const ctxA = ctxOf(a, ['incidents'], [facilityId])
    const ctxB = ctxOf(b, ['incidents'], [facilityId])
    await addIncidentComment(db, ctxA, incidentId, { body: '  Đã gọi thợ  ' })
    await addIncidentComment(db, ctxB, incidentId, { body: 'Thợ hẹn 3 giờ chiều' })
    const list = await listIncidentComments(db, ctxA, incidentId)
    expect(list.map((c) => c.body)).toEqual(['Đã gọi thợ', 'Thợ hẹn 3 giờ chiều'])
    expect(list.map((c) => c.authorName)).toEqual(['An', 'Bình'])
    expect(list.map((c) => c.mine)).toEqual([true, false])
    expect(list.map((c) => c.canDelete)).toEqual([true, false])
  })

  it('nội dung rỗng hoặc quá dài bị từ chối', async () => {
    const ctx = ctxOf(a, ['incidents'], [facilityId])
    await expect(addIncidentComment(db, ctx, incidentId, { body: '   ' })).rejects.toBeInstanceOf(ValidationError)
    await expect(addIncidentComment(db, ctx, incidentId, { body: 'x'.repeat(2001) })).rejects.toBeInstanceOf(
      ValidationError,
    )
  })

  it('chỉ người có quyền Sự cố ở toà đó mới gửi, chỉ xem thì đọc được; không có tên thì không thấy', async () => {
    const viewer = ctxOf(b, ['incidents_view'], [facilityId])
    const outsider = ctxOf(b, ['incidents'], [otherFacilityId])
    await expect(addIncidentComment(db, viewer, incidentId, { body: 'x' })).rejects.toBeInstanceOf(ForbiddenError)
    await expect(addIncidentComment(db, outsider, incidentId, { body: 'x' })).rejects.toBeInstanceOf(NotFoundError)
    await expect(listIncidentComments(db, viewer, incidentId)).resolves.toEqual([])
    await expect(listIncidentComments(db, outsider, incidentId)).rejects.toBeInstanceOf(NotFoundError)
    const stranger = ctxOf(crypto.randomUUID(), [], [], true)
    await expect(listIncidentComments(db, stranger, incidentId)).rejects.toBeInstanceOf(NotFoundError)
  })

  it('xoá: chỉ tin của mình, admin xoá được mọi tin', async () => {
    const ctxA = ctxOf(a, ['incidents'], [facilityId])
    const ctxB = ctxOf(b, ['incidents'], [facilityId])
    const admin = ctxOf(b, [], [], true)
    const { id } = await addIncidentComment(db, ctxA, incidentId, { body: 'của An' })
    await expect(deleteIncidentComment(db, ctxB, id)).rejects.toBeInstanceOf(ForbiddenError)
    await deleteIncidentComment(db, admin, id)
    expect(await listIncidentComments(db, ctxA, incidentId)).toEqual([])
  })

  it('sửa tin: chỉ tác giả, có dấu đã sửa', async () => {
    const ctxA = ctxOf(a, ['incidents'], [facilityId])
    const ctxB = ctxOf(b, ['incidents'], [facilityId])
    const { id } = await addIncidentComment(db, ctxA, incidentId, { body: 'gõ sai' })
    await expect(updateIncidentComment(db, ctxB, id, { body: 'x' })).rejects.toBeInstanceOf(ForbiddenError)
    await expect(updateIncidentComment(db, ctxA, id, { body: '  ' })).rejects.toBeInstanceOf(ValidationError)
    await updateIncidentComment(db, ctxA, id, { body: 'đã sửa đúng' })
    const [c] = await listIncidentComments(db, ctxA, incidentId)
    expect(c.body).toBe('đã sửa đúng')
    expect(c.editedAt).not.toBeNull()
  })

  it('đổi trạng thái sự cố tự ghi dòng hệ thống, không sửa không xoá được', async () => {
    const ctxA = ctxOf(a, ['incidents'], [facilityId])
    await setIncidentStatus(db, ctxA, incidentId, 'in_progress')
    const [row] = await listIncidentComments(db, ctxA, incidentId)
    expect(row.kind).toBe('status')
    expect(row.body).toBe('Mới → Đang xử lý')
    expect(row.canEdit).toBe(false)
    expect(row.canDelete).toBe(false)
    await expect(deleteIncidentComment(db, ctxOf(a, [], [], true), row.id)).rejects.toBeInstanceOf(ForbiddenError)
  })

  it('nhắc tên chỉ nhận người có tên trong sự cố; ảnh chỉ nhận ảnh của sự cố này', async () => {
    const ctxA = ctxOf(a, ['incidents'], [facilityId])
    const ctxB = ctxOf(b, ['incidents'], [facilityId])
    const stranger = crypto.randomUUID()
    const adminId = crypto.randomUUID()
    await db.insert(userProfiles).values({ id: adminId, email: 'ad@x.com', fullName: 'Quản trị', isAdmin: true })
    expect((await listIncidentMentionable(db, ctxA, incidentId)).map((u) => u.id)).toEqual([b])
    const [photo, foreign] = await db
      .insert(files)
      .values([
        {
          ownerType: 'incident_photo',
          ownerId: incidentId,
          storageKey: 'k1',
          contentType: 'image/png',
          name: 'a.png',
          confirmedAt: new Date(),
        },
        {
          ownerType: 'incident_photo',
          ownerId: crypto.randomUUID(),
          storageKey: 'k2',
          contentType: 'image/png',
          confirmedAt: new Date(),
        },
      ])
      .returning()
    await addIncidentComment(db, ctxA, incidentId, {
      body: '@Bình xem giúp',
      mentionIds: [b, stranger],
      photoIds: [photo.id, foreign.id],
    })
    const [c] = await listIncidentComments(db, ctxB, incidentId)
    expect(c.mentions).toEqual([{ id: b, name: 'Bình' }])
    expect(c.photos).toEqual([{ id: photo.id, name: 'a.png' }])
    // tin chỉ có ảnh vẫn hợp lệ, tin rỗng không ảnh thì không
    await addIncidentComment(db, ctxA, incidentId, { body: '', photoIds: [photo.id] })
    await expect(addIncidentComment(db, ctxA, incidentId, { body: '' })).rejects.toBeInstanceOf(ValidationError)
  })

  it('nhắc việc "Sự cố có tin mới" cho người có tên, hết khi đã mở thread', async () => {
    const ctxA = { ...ctxOf(a, ['incidents'], [facilityId]) }
    const ctxB = { ...ctxOf(b, ['incidents'], [facilityId]) }
    await addIncidentComment(db, ctxA, incidentId, { body: 'Nhờ bạn xử lý gấp' })
    const has = async (c: AccessContext) =>
      (await getDashboard(db, c, '2026-12-10')).reminders.find((r) => r.kind === 'incident_new_messages')
    expect((await has(ctxB))?.count).toBe(1)
    // người viết không tự được nhắc
    expect(await has(ctxA)).toBeUndefined()
    await listIncidentComments(db, ctxB, incidentId)
    expect(await has(ctxB)).toBeUndefined()
  })

  it('gắn sự cố cũ: chỉ gắn được sự cố trong phạm vi, bỏ chính nó, tin chỉ có sự cố cũng hợp lệ', async () => {
    const ctxA = ctxOf(a, ['incidents'], [facilityId])
    const [old, foreign] = await db
      .insert(incidents)
      .values([
        { facilityId, title: 'Rò nước tầng 2', reportedBy: a },
        { facilityId: otherFacilityId, title: 'Sự cố toà khác', reportedBy: a },
      ])
      .returning()
    await db.insert(incidentMembers).values([
      { incidentId: old.id, userId: a, role: 'assignee' },
      { incidentId: foreign.id, userId: a, role: 'assignee' },
    ])
    const options = await listIncidentRefOptions(db, ctxA, incidentId)
    expect(options.map((o) => o.id)).toEqual([old.id])
    await addIncidentComment(db, ctxA, incidentId, { body: '', incidentRefIds: [old.id, foreign.id, incidentId] })
    const [c] = await listIncidentComments(db, ctxA, incidentId)
    expect(c.refs).toEqual([{ id: old.id, title: 'Rò nước tầng 2', status: old.status }])
    await expect(
      addIncidentComment(db, ctxA, incidentId, { body: '', incidentRefIds: [foreign.id] }),
    ).rejects.toBeInstanceOf(ValidationError)
  })
})
