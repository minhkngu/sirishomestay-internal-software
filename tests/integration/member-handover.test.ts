import { beforeEach, describe, expect, it } from 'vitest'
import { facilities, userPermissions, userProfiles } from '@/db'
import type { DB } from '@/db/client'
import type { AccessContext, Permission } from '@/domain/access'
import '@/modules/registrations'
import { createIncident, getIncidentPeek } from '@/modules/leasing/server/incidents/service'
import { createTask, getTask } from '@/modules/tasks'
import { saveUserAccess } from '@/modules/users/server/users/service'
import { createTestDb } from '../helpers/db'

const ctxOf = (userId: string, perms: Permission[] = [], isAdmin = false): AccessContext => ({
  userId,
  email: `${userId}@x.com`,
  fullName: userId,
  permissions: new Set(perms),
  facilityIds: new Set(),
  isAdmin,
})

describe('khoá tài khoản thì chuyển người thực hiện', () => {
  let db: DB
  let facilityId: string
  const admin = crypto.randomUUID()
  const doer = crypto.randomUUID()
  const first = crypto.randomUUID()
  const second = crypto.randomUUID()
  const boss = ctxOf(admin, [], true)

  beforeEach(async () => {
    db = await createTestDb()
    facilityId = (await db.insert(facilities).values({ code: 'A', name: 'Toà A' }).returning())[0].id
    await db.insert(userProfiles).values([
      { id: admin, email: 'ad@x.com', fullName: 'Quản trị', isAdmin: true },
      { id: doer, email: 'd@x.com', fullName: 'Người làm', allFacilities: true },
      { id: first, email: 'f1@x.com', fullName: 'Theo dõi 1', allFacilities: true },
      { id: second, email: 'f2@x.com', fullName: 'Theo dõi 2', allFacilities: true },
    ])
    for (const userId of [doer, first, second])
      await db.insert(userPermissions).values({ userId, permission: 'incidents' })
  })

  const lock = (userId: string) =>
    saveUserAccess(db, boss, userId, {
      fullName: 'Người làm',
      facilityIds: [],
      allFacilities: true,
      permissions: ['incidents'],
      isAdmin: false,
      roleIds: [],
      isActive: false,
    })

  it('người theo dõi được thêm sớm nhất lên làm người thực hiện, ở cả công việc và sự cố', async () => {
    const task = await createTask(db, boss, { title: 'Việc', assigneeIds: [doer], followerIds: [first] })
    const incident = await createIncident(db, boss, {
      facilityId,
      title: 'Sự cố',
      assigneeIds: [doer],
      followerIds: [first],
    })
    await lock(doer)
    const ctx = ctxOf(first, ['incidents'])
    expect((await getTask(db, ctx, task.id)).myRole).toBe('assignee')
    await expect(getIncidentPeek(db, { ...ctx, isAdmin: true }, incident.id)).resolves.toMatchObject({
      myRole: 'assignee',
    })
  })

  it('còn người thực hiện khác thì không chuyển; không có người theo dõi thì vẫn khoá được', async () => {
    const shared = await createTask(db, boss, { title: 'Chung', assigneeIds: [doer, second], followerIds: [first] })
    await createTask(db, boss, { title: 'Một mình', assigneeIds: [doer] })
    await lock(doer)
    expect((await getTask(db, ctxOf(first), shared.id)).myRole).toBe('follower')
  })
})
