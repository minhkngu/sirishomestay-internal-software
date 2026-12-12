import { beforeEach, describe, expect, it } from 'vitest'
import { userProfiles } from '@/db'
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
    assigneeId: staff,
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
    await expect(createTask(db, manager, input({ assigneeId: crypto.randomUUID() }))).rejects.toBeInstanceOf(
      ValidationError,
    )
    await expect(createTask(db, manager, input({ dueOn: '10/12/2026' }))).rejects.toBeInstanceOf(ValidationError)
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
      assigneeName: 'Nhân viên',
      priority: 'high',
      dueOn: '2026-12-20',
      canEdit: false,
      canSetStatus: true,
    })
  })

  it('người thực hiện đổi trạng thái, ghi dòng hệ thống và giờ hoàn thành; người giao sửa, xoá', async () => {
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

    await expect(updateTask(db, worker, id, input({ title: 'Đổi' }))).rejects.toBeInstanceOf(ForbiddenError)
    await updateTask(db, manager, id, input({ title: 'Đổi tên việc', priority: 'low' }))
    expect((await getTask(db, manager, id)).title).toBe('Đổi tên việc')
    await expect(deleteTask(db, worker, id)).rejects.toBeInstanceOf(ForbiddenError)
    await deleteTask(db, manager, id)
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
})
