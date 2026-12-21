import { it, expect } from 'vitest'
import { auditLogs, facilities, rooms, stockItems, stockMoves } from '@/db'
import { createTestDb } from '../helpers/db'
import {
  createStockItem,
  receiveStock,
  moveStock,
  consumeStock,
  listStock,
  updateStockItem,
  deleteStockItem,
} from '@/modules/assets/server/stock/service'
import type { AccessContext } from '@/domain/access'

it('nhập, chuyển vật tư trong cơ sở và từ chối chuyển quá số lượng hoặc thiếu quyền', async () => {
  const db = await createTestDb()
  const [facility] = await db.insert(facilities).values({ code: 'BT', name: 'Bình Thạnh' }).returning()
  const [room] = await db.insert(rooms).values({ facilityId: facility.id, code: '301' }).returning()
  const ctx: AccessContext = {
    userId: crypto.randomUUID(),
    email: 'a@x.com',
    fullName: 'A',
    permissions: new Set(['assets']),
    facilityIds: new Set([facility.id]),
    isAdmin: false,
  }
  const warehouse = { kind: 'warehouse' as const, id: facility.id }
  const destination = { kind: 'room' as const, id: room.id }
  await expect(
    createStockItem(db, ctx, { facilityId: facility.id, name: '', unit: 'cái', category: '' }),
  ).rejects.toThrow('Thông tin vật tư chưa hợp lệ')
  const item = await createStockItem(db, ctx, {
    facilityId: facility.id,
    name: 'Bóng đèn',
    unit: 'cái',
    category: 'Điện',
  })
  await receiveStock(db, ctx, item.id, warehouse, 20, 'Nhập')
  await moveStock(db, ctx, item.id, warehouse, destination, 3, 'Lắp')
  expect(await db.select().from(stockMoves)).toHaveLength(2)
  const levels = await listStock(db, ctx, { facilityId: facility.id })
  expect(levels.find((x) => x.locationKind === 'warehouse')?.quantity).toBe(17)
  expect(levels.find((x) => x.locationKind === 'room')?.quantity).toBe(3)
  await expect(moveStock(db, ctx, item.id, warehouse, destination, 25, 'Lắp')).rejects.toThrow(
    'Không đủ số lượng tại vị trí nguồn',
  )
  await expect(
    moveStock(db, { ...ctx, facilityIds: new Set() }, item.id, warehouse, destination, 1, ''),
  ).rejects.toThrow('Không tìm thấy')
  await expect(
    consumeStock(db, { ...ctx, permissions: new Set(['meters']) }, item.id, warehouse, 1, ''),
  ).rejects.toThrow('Bạn không có quyền')
  await consumeStock(db, ctx, item.id, destination, 2, 'Hỏng')
  expect((await listStock(db, ctx, { location: destination }))[0].quantity).toBe(1)
})

it('chuyển vật tư sang toà khác: trừ ở toà đi, cộng vào vật tư cùng loại ở toà đến, ghi nhật ký cả hai toà', async () => {
  const db = await createTestDb()
  const [fa] = await db.insert(facilities).values({ code: 'BT', name: 'Bình Thạnh' }).returning()
  const [fb] = await db.insert(facilities).values({ code: 'TD', name: 'Thảo Điền' }).returning()
  const [roomB] = await db.insert(rooms).values({ facilityId: fb.id, code: '201' }).returning()
  const mk = (facilityIds: string[]): AccessContext => ({
    userId: crypto.randomUUID(),
    email: 'a@x.com',
    fullName: 'A',
    permissions: new Set(['assets']),
    facilityIds: new Set(facilityIds),
    isAdmin: false,
  })
  const ctx = mk([fa.id, fb.id])
  const khoA = { kind: 'warehouse' as const, id: fa.id }
  const phongB = { kind: 'room' as const, id: roomB.id }
  const item = await createStockItem(db, ctx, { facilityId: fa.id, name: 'Bóng đèn', unit: 'cái', category: 'Điện' })
  await receiveStock(db, ctx, item.id, khoA, 10, 'Nhập')

  // Thiếu quyền ở toà đến → từ chối, không đổi gì
  await expect(moveStock(db, mk([fa.id]), item.id, khoA, phongB, 4, 'x')).rejects.toThrow('Không tìm thấy')
  // Quá tồn → từ chối
  await expect(moveStock(db, ctx, item.id, khoA, phongB, 11, 'x')).rejects.toThrow('Không đủ số lượng tại vị trí nguồn')

  await moveStock(db, ctx, item.id, khoA, phongB, 4, 'Điều sang')
  // Lần hai cộng dồn vào cùng vật tư ở toà đến, không tạo trùng
  await moveStock(db, ctx, item.id, khoA, phongB, 1, 'Thêm')

  const itemsB = (await db.select().from(stockItems)).filter((i) => i.facilityId === fb.id)
  expect(itemsB).toHaveLength(1)
  expect(itemsB[0]).toMatchObject({ name: 'Bóng đèn', unit: 'cái', category: 'Điện' })
  expect((await listStock(db, ctx, { facilityId: fa.id })).find((x) => x.locationKind === 'warehouse')?.quantity).toBe(
    5,
  )
  expect((await listStock(db, ctx, { facilityId: fb.id }))[0]).toMatchObject({
    locationKind: 'room',
    locationId: roomB.id,
    quantity: 5,
  })
  const logs = (await db.select().from(auditLogs)).filter(
    (l) => l.entity === 'stock_move' && l.summary.includes('Bóng đèn'),
  )
  expect(new Set(logs.map((l) => l.facilityId))).toEqual(new Set([fa.id, fb.id]))
})

it('sửa vật tư; xoá cần quyền Xoá và hết tồn kho', async () => {
  const db = await createTestDb()
  const [facility] = await db.insert(facilities).values({ code: 'BT', name: 'Bình Thạnh' }).returning()
  const mk = (perms: string[]): AccessContext => ({
    userId: crypto.randomUUID(),
    email: 'a@x.com',
    fullName: 'A',
    permissions: new Set(perms as never),
    facilityIds: new Set([facility.id]),
    isAdmin: false,
  })
  const ctx = mk(['assets'])
  const item = await createStockItem(db, ctx, {
    facilityId: facility.id,
    name: 'Bóng đèn',
    unit: 'cái',
    category: 'Điện',
  })
  const warehouse = { kind: 'warehouse' as const, id: facility.id }
  await updateStockItem(db, ctx, item.id, { name: 'Bóng LED', unit: 'bóng', category: 'Điện' })
  expect((await listStock(db, ctx, {}))[0]).toMatchObject({ name: 'Bóng LED', unit: 'bóng' })
  await expect(updateStockItem(db, ctx, item.id, { name: '', unit: 'cái', category: '' })).rejects.toThrow()
  await receiveStock(db, ctx, item.id, warehouse, 5, 'Nhập')
  const canDel = mk(['assets', 'assets_delete'])
  await expect(deleteStockItem(db, ctx, item.id)).rejects.toThrow('Bạn không có quyền')
  await expect(deleteStockItem(db, canDel, item.id)).rejects.toThrow('còn tồn kho')
  await consumeStock(db, ctx, item.id, warehouse, 5, 'Dùng hết')
  await deleteStockItem(db, canDel, item.id)
  expect(await listStock(db, ctx, {})).toHaveLength(0)
})
