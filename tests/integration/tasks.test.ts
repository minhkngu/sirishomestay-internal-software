import { eq } from 'drizzle-orm'
import { beforeEach, describe, expect, it } from 'vitest'
import { facilities, rooms, userProfiles } from '@/db'
import type { DB } from '@/db/client'
import type { AccessContext, Permission } from '@/domain/access'
import { ForbiddenError, NotFoundError, ValidationError } from '@/domain/errors'
import '@/modules/registrations'
import { getDashboard } from '@/modules/dashboard/server/dashboard/service'
import {
  addTaskComment,
  createTask,
  deleteTask,
  getTask,
  listTaskAssignees,
  listTaskComments,
  listTaskMentionable,
  listTasks,
  setTaskStatus,
  updateTask,
} from '@/modules/tasks'
import { createTestDb } from '../helpers/db'

const ctxOf = (userId: string, perms: Permission[] = [], isAdmin = false): AccessContext => ({
  userId,
  email: `${userId}@x.com`,
  fullName: userId,
  permissions: new Set(perms),
  facilityIds: new Set(),
  isAdmin,
})

describe('giao việc', () => {
  let db: DB
  const boss = crypto.randomUUID()
  const staff = crypto.randomUUID()
  const other = crypto.randomUUID()
  const admin = crypto.randomUUID()
  const manager = ctxOf(boss, ['tasks'])
  const worker = ctxOf(staff)
  const stranger = ctxOf(other)
  const input = (extra: Record<string, unknown> = {}) => ({
    title: 'Kiểm tra bình chữa cháy',
    assigneeIds: [staff],
    ...extra,
  })

  beforeEach(async () => {
    db = await createTestDb()
    await db.insert(userProfiles).values([
      { id: boss, email: 'boss@x.com', fullName: 'Quản lý' },
      { id: staff, email: 'staff@x.com', fullName: 'Nhân viên' },
      { id: other, email: 'other@x.com', fullName: 'Người ngoài' },
      { id: admin, email: 'admin@x.com', fullName: 'Admin', isAdmin: true },
    ])
  })

  it('chỉ admin hoặc người có quyền Giao việc mới giao được; nhập sai bị từ chối', async () => {
    await expect(createTask(db, worker, input())).rejects.toBeInstanceOf(ForbiddenError)
    await expect(createTask(db, manager, input({ title: '  ' }))).rejects.toBeInstanceOf(ValidationError)
    await expect(createTask(db, manager, input({ assigneeIds: [crypto.randomUUID()] }))).rejects.toBeInstanceOf(
      ValidationError,
    )
    await expect(createTask(db, manager, input({ dueOn: '10/12/2026' }))).rejects.toBeInstanceOf(ValidationError)
    await expect(createTask(db, manager, input({ assigneeIds: [] }))).rejects.toBeInstanceOf(ValidationError)
    const { id } = await createTask(db, ctxOf(admin, [], true), input())
    expect((await getTask(db, ctxOf(admin, [], true), id)).assignerName).toBe('Admin')
  })

  it('mỗi người chỉ thấy việc của mình; admin thấy tất cả; người ngoài không biết việc tồn tại', async () => {
    const { id } = await createTask(db, manager, input({ dueOn: '2026-12-20', priority: 'high' }))
    expect((await listTasks(db, worker)).map((t) => t.id)).toEqual([id])
    expect((await listTasks(db, manager)).map((t) => t.id)).toEqual([id])
    expect(await listTasks(db, stranger)).toEqual([])
    expect((await listTasks(db, ctxOf(admin, [], true))).map((t) => t.id)).toEqual([id])
    await expect(getTask(db, stranger, id)).rejects.toBeInstanceOf(NotFoundError)
    await expect(listTaskComments(db, stranger, id)).rejects.toBeInstanceOf(NotFoundError)
    const t = (await listTasks(db, worker))[0]
    expect(t).toMatchObject({
      assignees: [{ id: staff, name: 'Nhân viên' }],
      priority: 'high',
      dueOn: '2026-12-20',
      canEdit: true,
      canSetStatus: true,
    })
  })

  it('người thực hiện đổi trạng thái, ghi dòng hệ thống và giờ hoàn thành; người giao và người thực hiện sửa, xoá', async () => {
    const { id } = await createTask(db, manager, input())
    await setTaskStatus(db, worker, id, 'doing')
    await setTaskStatus(db, worker, id, 'done')
    const done = await getTask(db, worker, id)
    expect(done.status).toBe('done')
    expect(done.completedAt).not.toBeNull()
    const lines = (await listTaskComments(db, manager, id)).filter((c) => c.kind === 'status').map((c) => c.body)
    expect(lines).toEqual(['Cần làm → Đang làm', 'Đang làm → Hoàn thành'])
    await setTaskStatus(db, manager, id, 'todo')
    expect((await getTask(db, manager, id)).completedAt).toBeNull()
    await expect(setTaskStatus(db, worker, id, 'xong')).rejects.toBeInstanceOf(ValidationError)
    await expect(setTaskStatus(db, stranger, id, 'doing')).rejects.toBeInstanceOf(NotFoundError)

    await expect(updateTask(db, stranger, id, input({ title: 'Đổi' }))).rejects.toBeInstanceOf(NotFoundError)
    await updateTask(db, manager, id, input({ title: 'Đổi tên việc', priority: 'low' }))
    expect((await getTask(db, manager, id)).title).toBe('Đổi tên việc')
    await updateTask(db, worker, id, input({ title: 'Người làm đổi' }))
    expect((await getTask(db, manager, id)).title).toBe('Người làm đổi')
    await deleteTask(db, worker, id)
    expect(await listTasks(db, manager)).toEqual([])
  })

  it('danh sách người nhận chỉ cho người giao việc, bỏ tài khoản đã khoá', async () => {
    await db
      .insert(userProfiles)
      .values({ id: crypto.randomUUID(), email: 'off@x.com', fullName: 'Đã nghỉ', isActive: false })
    await expect(listTaskAssignees(db, worker)).rejects.toBeInstanceOf(ForbiddenError)
    const names = (await listTaskAssignees(db, manager)).map((a) => a.name)
    expect(names).toContain('Nhân viên')
    expect(names).not.toContain('Đã nghỉ')
  })

  it('trao đổi: chỉ người trong việc, nhắc tên chỉ người giao, người làm và admin', async () => {
    const { id } = await createTask(db, manager, input())
    await addTaskComment(db, worker, id, { body: 'Đã nhận việc', mentionIds: [boss, other, admin, staff] })
    await expect(addTaskComment(db, worker, id, { body: ' ' })).rejects.toBeInstanceOf(ValidationError)
    await expect(addTaskComment(db, stranger, id, { body: 'Cho em hỏi' })).rejects.toBeInstanceOf(NotFoundError)
    const [c] = await listTaskComments(db, manager, id)
    expect(c.mine).toBe(false)
    expect(c.mentions.map((m) => m.name).sort()).toEqual(['Admin', 'Quản lý'])
    expect((await listTaskMentionable(db, worker, id)).map((m) => m.name)).toEqual(['Admin', 'Quản lý'])
  })

  it('nhắc việc: người làm thấy việc được giao và quá hạn, người giao thấy việc đã xong', async () => {
    const late = await createTask(db, manager, input({ title: 'Việc trễ', dueOn: '2026-12-01' }))
    const fresh = await createTask(db, manager, input({ title: 'Việc mới', dueOn: '2026-12-30' }))
    const kinds = async (c: AccessContext) =>
      Object.fromEntries(
        (await getDashboard(db, c, '2026-12-10')).reminders.map((r) => [r.kind, r.items.map((i) => i.label)]),
      )
    expect(await kinds(worker)).toMatchObject({ task_overdue: ['Việc trễ'], task_assigned: ['Việc mới'] })
    expect((await kinds(manager)).task_overdue).toEqual(['Việc trễ'])
    expect((await kinds(manager)).task_assigned).toBeUndefined()
    expect(await kinds(stranger)).not.toHaveProperty('task_assigned')
    await setTaskStatus(db, worker, late.id, 'done')
    await setTaskStatus(db, worker, fresh.id, 'done')
    const after = await kinds(manager)
    expect(after.task_done?.sort()).toEqual(['Việc mới', 'Việc trễ'])
    expect(after.task_overdue).toBeUndefined()
    expect((await kinds(worker)).task_done).toBeUndefined()
  })

  describe('nhiều người và vai trò', () => {
    const watcher = crypto.randomUUID()
    const watcherCtx = ctxOf(watcher)
    const full = (extra: Record<string, unknown> = {}) =>
      input({ assigneeIds: [staff, other], followerIds: [watcher], ...extra })

    beforeEach(async () => {
      await db
        .insert(userProfiles)
        .values({ id: watcher, email: 'watcher@x.com', fullName: 'Theo dõi', isActive: true })
    })

    it('lưu nhiều người thực hiện, người theo dõi và hiển thị đúng vai trò', async () => {
      const { id } = await createTask(db, manager, full())
      const t = await getTask(db, manager, id)
      expect(t.assignees.map((p) => p.name).sort()).toEqual(['Người ngoài', 'Nhân viên'])
      expect(t.followers).toEqual([{ id: watcher, name: 'Theo dõi' }])
      expect((await getTask(db, watcherCtx, id)).myRole).toBe('follower')
      expect((await getTask(db, worker, id)).myRole).toBe('assignee')
      expect((await getTask(db, manager, id)).myRole).toBe('assigner')
      // Mọi người trong việc đều thấy việc ở danh sách của mình.
      for (const c of [worker, stranger, watcherCtx]) expect((await listTasks(db, c)).map((x) => x.id)).toEqual([id])
    })

    it('người theo dõi chỉ xem và trao đổi, không đổi trạng thái, sửa hay xoá', async () => {
      const { id } = await createTask(db, manager, full())
      const seen = await getTask(db, watcherCtx, id)
      expect(seen).toMatchObject({ canEdit: false, canSetStatus: false })
      await expect(setTaskStatus(db, watcherCtx, id, 'doing')).rejects.toBeInstanceOf(ForbiddenError)
      await expect(updateTask(db, watcherCtx, id, full({ title: 'Đổi' }))).rejects.toBeInstanceOf(ForbiddenError)
      await expect(deleteTask(db, watcherCtx, id)).rejects.toBeInstanceOf(ForbiddenError)
      await addTaskComment(db, watcherCtx, id, { body: 'Em theo dõi ạ', mentionIds: [boss, staff] })
      const [c] = await listTaskComments(db, manager, id)
      expect(c.body).toBe('Em theo dõi ạ')
      expect(c.mentions.map((m) => m.name).sort()).toEqual(['Nhân viên', 'Quản lý'])
    })

    it('người thực hiện đổi trạng thái, sửa, đổi người và xoá như admin', async () => {
      const { id } = await createTask(db, manager, full())
      await setTaskStatus(db, ctxOf(other), id, 'doing')
      expect((await getTask(db, manager, id)).status).toBe('doing')

      await updateTask(db, worker, id, full({ title: 'Người làm đổi', assigneeIds: [staff], followerIds: [] }))
      const edited = await getTask(db, worker, id)
      expect(edited).toMatchObject({ title: 'Người làm đổi', canEdit: true, canSetStatus: true })
      expect(edited.assignees.map((p) => p.id)).toEqual([staff])
      expect(edited.followers).toEqual([])
      // Người bị bỏ khỏi việc không còn thấy việc.
      await expect(getTask(db, watcherCtx, id)).rejects.toBeInstanceOf(NotFoundError)
      await expect(getTask(db, ctxOf(other), id)).rejects.toBeInstanceOf(NotFoundError)
      await setTaskStatus(db, worker, id, 'done')
      await deleteTask(db, worker, id)
      expect(await listTasks(db, manager)).toEqual([])
    })

    it('người thực hiện không có quyền Giao việc vẫn lấy được danh sách người để sửa việc; người theo dõi thì không', async () => {
      await expect(listTaskAssignees(db, worker)).rejects.toBeInstanceOf(ForbiddenError)
      await createTask(db, manager, full())
      expect((await listTaskAssignees(db, worker)).map((p) => p.name)).toContain('Nhân viên')
      await expect(listTaskAssignees(db, watcherCtx)).rejects.toBeInstanceOf(ForbiddenError)
      // Người thực hiện cũng tạo việc mới không được khi chưa có quyền Giao việc.
      await expect(createTask(db, worker, input())).rejects.toBeInstanceOf(ForbiddenError)
    })

    it('mỗi người chỉ giữ một vai trò và phải là tài khoản đang hoạt động', async () => {
      await expect(createTask(db, manager, full({ followerIds: [staff] }))).rejects.toBeInstanceOf(ValidationError)
      await expect(createTask(db, manager, full({ assigneeIds: [crypto.randomUUID()] }))).rejects.toBeInstanceOf(
        ValidationError,
      )
      await expect(createTask(db, manager, full({ followerIds: [crypto.randomUUID()] }))).rejects.toBeInstanceOf(
        ValidationError,
      )
    })

    it('việc cũ giữ người đã khoá khi sửa chỗ khác', async () => {
      const { id } = await createTask(db, manager, full())
      await db.update(userProfiles).set({ isActive: false }).where(eq(userProfiles.id, watcher))
      await updateTask(db, manager, id, full({ title: 'Sửa tiêu đề' }))
      expect((await getTask(db, manager, id)).followers).toEqual([{ id: watcher, name: 'Theo dõi' }])
    })
  })

  describe('cơ sở, phòng và vị trí', () => {
    const facilityId = crypto.randomUUID()
    const otherFacilityId = crypto.randomUUID()
    const roomId = crypto.randomUUID()
    const otherRoomId = crypto.randomUUID()
    const admin = ctxOf(crypto.randomUUID(), [], true)

    beforeEach(async () => {
      await db.insert(userProfiles).values({ id: admin.userId, email: 'a2@x.com', fullName: 'Admin 2', isAdmin: true })
      await db.insert(facilities).values([
        { id: facilityId, code: 'A', name: 'Toà A' },
        { id: otherFacilityId, code: 'B', name: 'Toà B' },
      ])
      await db.insert(rooms).values([
        { id: roomId, facilityId, code: '101', floor: '1' },
        { id: otherRoomId, facilityId: otherFacilityId, code: '201', floor: '2' },
      ])
    })

    it('chọn được phòng của cơ sở hoặc vị trí khu chung, phòng thì bỏ tên vị trí', async () => {
      const a = await createTask(db, admin, input({ facilityId, roomId, locationArea: 'Sảnh' }))
      expect(await getTask(db, admin, a.id)).toMatchObject({ roomId, placeLabel: 'Phòng 101', locationArea: '' })
      const b = await createTask(db, admin, input({ facilityId, locationArea: 'Sân thượng' }))
      expect(await getTask(db, admin, b.id)).toMatchObject({ roomId: null, placeLabel: 'Sân thượng' })
    })

    it('phải chọn cơ sở trước và phòng phải thuộc cơ sở đó', async () => {
      await expect(createTask(db, admin, input({ roomId }))).rejects.toBeInstanceOf(ValidationError)
      await expect(createTask(db, admin, input({ locationArea: 'Sảnh' }))).rejects.toBeInstanceOf(ValidationError)
      await expect(createTask(db, admin, input({ facilityId, roomId: otherRoomId }))).rejects.toBeInstanceOf(
        ValidationError,
      )
    })

    it('đổi cơ sở khi sửa thì phải chọn lại vị trí hợp lệ', async () => {
      const { id } = await createTask(db, admin, input({ facilityId, roomId }))
      await expect(updateTask(db, admin, id, input({ facilityId: otherFacilityId, roomId }))).rejects.toBeInstanceOf(
        ValidationError,
      )
      await updateTask(db, admin, id, input({ facilityId: otherFacilityId, roomId: otherRoomId }))
      expect((await getTask(db, admin, id)).placeLabel).toBe('Phòng 201')
    })
  })
})
