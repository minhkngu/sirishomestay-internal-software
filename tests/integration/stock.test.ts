import { it, expect } from 'vitest'
import { facilities, rooms, stockMoves } from '@/db'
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

it('nhập, chuyển vật tư trong cơ sở và từ chối chuyển quá số lượng hoặc khác cơ sở', async () => {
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
