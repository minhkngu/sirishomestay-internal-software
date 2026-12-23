import { describe, it, expect, beforeEach } from 'vitest'
import { eq } from 'drizzle-orm'
import { facilities, rooms, tenants, auditLogs, meters } from '@/db'
import { parseWorkbook } from '@/lib/excel'
import { suggestMapping } from '@/modules/import/domain/targets'
import { validateRows } from '@/modules/import/server/import/validate'
import { runImport, findImportConflicts } from '@/modules/import/server/import/run'
import { ForbiddenError, type AccessContext, type Permission } from '@/domain/access'
import { createTestDb } from '../helpers/db'
import { roomsWorkbook, tenantsWorkbook, buildXlsx, TENANT_HEADERS } from '../fixtures/build'
import type { DB } from '@/db/client'

function ctxOf(perms: Permission[], isAdmin = false): AccessContext {
  return {
    userId: crypto.randomUUID(),
    email: 'a@x.com',
    fullName: 'A',
    permissions: new Set(perms),
    facilityIds: new Set(),
    isAdmin,
  }
}

async function load(buf: ArrayBuffer, target: 'rooms' | 'tenants') {
  const { sheets } = await parseWorkbook(buf)
  const sheet = sheets[0]
  const mapping = suggestMapping(sheet.headers, target)
  return validateRows(target, sheet.rows, mapping)
}

describe('parseWorkbook', () => {
  it('đọc tiêu đề, bỏ dòng trống, giữ số dòng Excel', async () => {
    const { sheets } = await parseWorkbook(await tenantsWorkbook())
    expect(sheets[0].name).toBe('Khách')
    expect(sheets[0].headers[2]).toBe('Họ tên')
    expect(sheets[0].rows).toHaveLength(3)
    expect(sheets[0].rows.map((r) => r.__row)).toEqual([2, 3, 5])
  })
})

describe('runImport', () => {
  let db: DB
  const admin = ctxOf([], true)
  beforeEach(async () => {
    db = await createTestDb()
  })

  it('nhập phòng: tạo cơ sở chưa có, chạy lại không tạo trùng', async () => {
    const { valid, errors } = await load(await roomsWorkbook(), 'rooms')
    expect(errors).toEqual([])
    expect(await runImport(db, admin, 'rooms', valid)).toEqual({ created: 3, updated: 0 })
    expect((await db.select().from(facilities)).map((f) => f.code).sort()).toEqual(['A', 'B'])
    expect(await runImport(db, admin, 'rooms', valid)).toEqual({ created: 0, updated: 0 })
    expect(await db.select().from(rooms)).toHaveLength(3)
    const [r] = await db.select().from(rooms).where(eq(rooms.code, '102'))
    expect(r.listPrice).toBe(5500000)
  })

  it('phòng trùng mã ở hai toà khác nhau: ghép đúng từng toà, chạy lại không tạo trùng hay ghi đè toà kia', async () => {
    const buf = await buildXlsx({
      Phòng: [
        ['Mã cơ sở', 'Tên cơ sở', 'Mã phòng', 'Tầng', 'Loại phòng', 'Giá niêm yết', 'Sức chứa'],
        ['A', 'Cơ sở A', '101', '1', 'Studio', 5000000, 2],
        ['B', 'Cơ sở B', '101', '1', 'Studio', 7000000, 3],
      ],
    })
    const { valid, errors } = await load(buf, 'rooms')
    expect(errors).toEqual([])
    expect(await runImport(db, admin, 'rooms', valid)).toEqual({ created: 2, updated: 0 })
    expect(await runImport(db, admin, 'rooms', valid)).toEqual({ created: 0, updated: 0 })
    const all = await db.select().from(rooms)
    expect(all).toHaveLength(2)
    expect(all.map((r) => r.listPrice).sort()).toEqual([5000000, 7000000])
    expect(new Set(all.map((r) => r.facilityId)).size).toBe(2)
  })

  it('nhập Excel tạo phòng mới cũng có đủ hai công tơ, chạy lại không tạo thêm', async () => {
    const { valid } = await load(await roomsWorkbook(), 'rooms')
    await runImport(db, admin, 'rooms', valid)
    await runImport(db, admin, 'rooms', valid)
    expect(await db.select().from(meters)).toHaveLength(3 * 2)
  })

  it('nhập khách: lần 2 created 0; đổi SĐT rồi chạy lại → updated 1', async () => {
    await runImport(db, admin, 'rooms', (await load(await roomsWorkbook(), 'rooms')).valid)
    const first = await load(await tenantsWorkbook(), 'tenants')
    expect(first.errors).toEqual([])
    expect(await runImport(db, admin, 'tenants', first.valid)).toEqual({ created: 3, updated: 0 })

    expect(await runImport(db, admin, 'tenants', first.valid)).toEqual({ created: 0, updated: 0 })
    expect(await db.select().from(tenants)).toHaveLength(3)

    const changed = await load(await tenantsWorkbook({ phone2: '0907777777' }), 'tenants')
    expect(await runImport(db, admin, 'tenants', changed.valid)).toEqual({ created: 0, updated: 1 })
    const vn = (await db.select().from(tenants)).find((t) => t.kind === 'vietnamese')!
    expect(vn.phone).toBe('+84907777777')
    expect(vn.searchText).toContain('0907777777')
  })

  it('ghi một dòng nhật ký action import; chỉ settings được nhập', async () => {
    const { valid } = await load(await roomsWorkbook(), 'rooms')
    await expect(runImport(db, ctxOf(['tenants', 'contracts']), 'rooms', valid)).rejects.toThrow(ForbiddenError)
    await runImport(db, admin, 'rooms', valid)
    const logs = (await db.select().from(auditLogs)).filter((l) => l.action === 'import')
    expect(logs).toHaveLength(1)
    expect(logs[0].after).toMatchObject({ created: 3, updated: 0 })
  })

  it('khách thuộc cơ sở chưa tồn tại → lỗi báo số dòng, không ghi gì', async () => {
    const { valid } = await load(await tenantsWorkbook(), 'tenants')
    await expect(runImport(db, admin, 'tenants', valid)).rejects.toThrow(/Dòng 2.*"A"/)
    expect(await db.select().from(tenants)).toHaveLength(0)
  })

  it('không gộp hai người khác nhau chỉ vì trùng số điện thoại', async () => {
    await runImport(db, admin, 'rooms', (await load(await roomsWorkbook(), 'rooms')).valid)
    await runImport(db, admin, 'tenants', (await load(await tenantsWorkbook(), 'tenants')).valid)
    const other = await buildXlsx({
      K: [TENANT_HEADERS, ['Nước ngoài', 'A', 'Người Khác', '+1 415 555 0100', 'ZZ999', null, null, null, null]],
    })
    const { valid } = await load(other, 'tenants')
    expect(await runImport(db, admin, 'tenants', valid)).toMatchObject({ created: 1 })
    const sharing = (await db.select().from(tenants)).filter((t) => t.phone === '+14155550100')
    expect(sharing.map((t) => t.passportNumber).sort()).toEqual(['X1234567', 'ZZ999'])
  })

  it('ghi nhật ký từng dòng (create/update có before/after) và cơ sở tự tạo', async () => {
    await runImport(db, admin, 'rooms', (await load(await roomsWorkbook(), 'rooms')).valid)
    const logs = await db.select().from(auditLogs)
    expect(logs.filter((l) => l.entity === 'facility' && l.action === 'create')).toHaveLength(2)
    expect(logs.filter((l) => l.entity === 'room' && l.action === 'create')).toHaveLength(3)
    await runImport(db, admin, 'tenants', (await load(await tenantsWorkbook(), 'tenants')).valid)
    await runImport(
      db,
      admin,
      'tenants',
      (await load(await tenantsWorkbook({ phone2: '0907777777' }), 'tenants')).valid,
    )
    const upd = (await db.select().from(auditLogs)).find((l) => l.entity === 'tenant' && l.action === 'update')!
    expect((upd.before as { phone: string }).phone).toBe('+84901234567')
    expect((upd.after as { phone: string }).phone).toBe('+84907777777')
  })

  it('xem trước: trùng số điện thoại không phải lỗi, trùng giấy tờ giữa các dòng vẫn báo', async () => {
    await runImport(db, admin, 'rooms', (await load(await roomsWorkbook(), 'rooms')).valid)
    await runImport(db, admin, 'tenants', (await load(await tenantsWorkbook(), 'tenants')).valid)
    const file = await buildXlsx({
      K: [
        TENANT_HEADERS,
        ['Nước ngoài', 'A', 'Người Khác', '+1 415 555 0100', 'ZZ999', null, null, null, null], // dùng chung SĐT với John (CSDL)
        ['Nước ngoài', 'A', 'Mới 1', '+1 415 555 0200', 'NEW1', null, null, null, null],
        ['Nước ngoài', 'A', 'Mới 2', '+1 415 555 0200', 'NEW2', null, null, null, null], // dùng chung SĐT trong file
        ['Nước ngoài', 'A', 'Mới 1', '+1 415 555 0300', 'NEW1', null, null, null, null], // cùng giấy tờ, khác SĐT
      ],
    })
    const { valid } = await load(file, 'tenants')
    const conflicts = await findImportConflicts(db, admin, valid)
    expect(conflicts.map((c) => [c.row, c.field])).toEqual([[5, 'passportNumber']])
  })
})

describe('runImport — hợp đồng, cọc, công nợ, chỉ số, tài sản', () => {
  let db: DB
  const admin = ctxOf([], true)
  const ident = (keys: string[]) => Object.fromEntries(keys.map((k) => [k, k]))
  async function run(target: Parameters<typeof validateRows>[0], rows: Record<string, unknown>[], actor = admin) {
    const { valid, errors } = validateRows(target, rows, ident(Object.keys(rows[0]).filter((k) => !k.startsWith('__'))))
    expect(errors).toEqual([])
    return runImport(db, actor, target, valid)
  }
  const lease = {
    facilityCode: 'A',
    roomCode: '101',
    tenantDocument: '012345678901',
    startDate: '01/01/2026',
    endDate: '31/12/2027',
    monthlyRent: '9.000.000',
    depositAmount: '9.000.000',
    legacyCode: 'OLD-1',
  }
  beforeEach(async () => {
    db = await createTestDb()
    const { meters } = await import('@/db')
    const [f] = await db.insert(facilities).values({ code: 'A', name: 'A' }).returning()
    const [r] = await db.insert(rooms).values({ facilityId: f.id, code: '101' }).returning()
    await db.insert(tenants).values({
      kind: 'vietnamese',
      homeFacilityId: f.id,
      fullName: 'K',
      phone: '+84901234567',
      idNumber: '012345678901',
    })
    await db.insert(meters).values({ roomId: r.id, utility: 'electric', installedOn: '2025-01-01', startReading: 0 })
  })
  it('hợp đồng: hai dòng cùng mã cũ khác ngày bắt đầu → lần 2 cập nhật, không tạo hợp đồng thứ hai', async () => {
    const { leases } = await import('@/db')
    expect(await run('leases', [lease])).toEqual({ created: 1, updated: 0 })
    expect(await run('leases', [{ ...lease, startDate: '02/01/2026', endDate: '31/12/2028' }])).toEqual({
      created: 0,
      updated: 1,
    })
    const all = await db.select().from(leases)
    expect(all).toHaveLength(1)
    expect(all[0]).toMatchObject({ legacyCode: 'OLD-1', endDate: '2028-12-31', status: 'active' })
  })
  it('số dư cọc nhập 2 lần → số dư không đổi; sửa số thì cập nhật chính dòng đó', async () => {
    const { depositEntries } = await import('@/db')
    await run('leases', [lease])
    const dep = { facilityCode: 'A', legacyCode: 'OLD-1', amount: '5.000.000' }
    await run('deposits', [dep])
    expect(await run('deposits', [dep])).toEqual({ created: 0, updated: 0 })
    expect(await run('deposits', [{ ...dep, amount: '6.000.000' }])).toEqual({ created: 0, updated: 1 })
    const rowsDb = await db.select().from(depositEntries)
    expect(rowsDb).toHaveLength(1)
    expect(rowsDb[0]).toMatchObject({ amount: 6000000, status: 'done' })
  })
  it('công nợ nhập 2 lần → một hoá đơn import:debt; đã có khoản thu → lỗi dòng', async () => {
    const { invoices, payments } = await import('@/db')
    await run('leases', [lease])
    const debt = { facilityCode: 'A', roomCode: '101', amount: '3.000.000' }
    await run('debts', [debt])
    await run('debts', [{ ...debt, amount: '4.000.000' }])
    const inv = await db.select().from(invoices)
    expect(inv).toHaveLength(1)
    expect(inv[0].source).toBe('import:debt')
    await db.insert(payments).values({
      invoiceId: inv[0].id,
      paidOn: '2026-11-01',
      amount: 100,
      method: 'cash',
      receivedBy: crypto.randomUUID(),
    })
    const { valid } = validateRows('debts', [debt], ident(Object.keys(debt)))
    await expect(runImport(db, admin, 'debts', valid)).rejects.toThrow('Công nợ đã có khoản thu')
  })
  it('quyền nhập đủ để ghi chỉ số và tài sản tại cơ sở được giao', async () => {
    const [facility] = await db.select().from(facilities).where(eq(facilities.code, 'A'))
    const actor = { ...ctxOf(['import']), facilityIds: new Set([facility.id]) }
    const { meterReadings, assets } = await import('@/db')
    const reading = { facilityCode: 'A', roomCode: '101', utility: 'Điện', period: '11/2026', value: 150 }
    await run('meter_readings', [reading], actor)
    await run('meter_readings', [{ ...reading, value: 160 }], actor)
    const rd = await db.select().from(meterReadings)
    expect(rd).toHaveLength(1)
    expect(rd[0].value).toBe(160)
    const asset = { facilityCode: 'A', code: 'TV1', name: 'Tivi', value: '5.000.000', roomCode: '101' }
    expect(await run('assets', [asset], actor)).toEqual({ created: 1, updated: 0 })
    expect(await run('assets', [asset], actor)).toEqual({ created: 0, updated: 0 })
    expect(await run('assets', [{ ...asset, name: 'Tivi mới' }], actor)).toEqual({ created: 0, updated: 1 })
    const outsider = ctxOf(['import'])
    await expect(run('assets', [asset], outsider)).rejects.toThrow()
    await expect(run('meter_readings', [reading], outsider)).rejects.toThrow()
    expect(await db.select().from(assets)).toHaveLength(1)
  })
})

describe('10A.2 · Excel chọn đúng khách, điện thoại chỉ để gợi ý', () => {
  let db: DB
  let facA: string
  let facB: string
  let tenantA1: string
  let tenantA2: string
  let tenantB: string
  const admin = ctxOf([], true)
  const ident = (keys: string[]) => Object.fromEntries(keys.map((k) => [k, k]))
  const scoped = (facilityId: string): AccessContext => ({
    ...ctxOf(['import']),
    facilityIds: new Set([facilityId]),
  })
  const leaseRow = {
    facilityCode: 'A',
    roomCode: '101',
    startDate: '01/01/2026',
    endDate: '31/12/2099',
    monthlyRent: '9.000.000',
    legacyCode: 'DOC-1',
  }
  const prep = (rows: Record<string, unknown>[]) => {
    const { valid, errors } = validateRows(
      'leases',
      rows,
      ident(Object.keys(rows[0]).filter((k) => !k.startsWith('__'))),
    )
    return { valid, errors }
  }
  const preview = async (actor: AccessContext, rows: Record<string, unknown>[]) => {
    const { valid, errors } = prep(rows)
    const { previewOpsRows } = await import('@/modules/import/server/import/ops')
    const res = await previewOpsRows(db, actor, valid as never)
    return [...errors, ...res.errors]
  }
  const countLeases = async () => (await db.select().from((await import('@/db')).leases)).length

  beforeEach(async () => {
    db = await createTestDb()
    const { meters } = await import('@/db')
    ;[{ id: facA }, { id: facB }] = await db
      .insert(facilities)
      .values([
        { code: 'A', name: 'A' },
        { code: 'B', name: 'B' },
      ])
      .returning()
    const [r] = await db.insert(rooms).values({ facilityId: facA, code: '101' }).returning()
    await db.insert(meters).values({ roomId: r.id, utility: 'electric', installedOn: '2025-01-01', startReading: 0 })
    // hai người chung một số điện thoại (hai vợ chồng), một người ở toà khác dùng số riêng
    ;[{ id: tenantA1 }, { id: tenantA2 }, { id: tenantB }] = await db
      .insert(tenants)
      .values([
        {
          kind: 'vietnamese',
          homeFacilityId: facA,
          fullName: 'Chồng',
          phone: '+84901111111',
          idNumber: '012345678901',
        },
        { kind: 'vietnamese', homeFacilityId: facA, fullName: 'Vợ', phone: '+84901111111', idNumber: '012345678902' },
        {
          kind: 'vietnamese',
          homeFacilityId: facB,
          fullName: 'Toà B',
          phone: '+84902222222',
          idNumber: '012345678903',
        },
      ])
      .returning()
  })

  it('chỉ có số điện thoại: lỗi ở dòng kèm gợi ý mã của cả hai người chung số, không chọn ai và không ghi hợp đồng', async () => {
    const rows = [{ ...leaseRow, tenantPhone: '0901111111' }]
    const errs = await preview(admin, rows)
    expect(errs).toHaveLength(1)
    expect(errs[0].field).toBe('tenantCode')
    expect(errs[0].message).toContain(tenantA1)
    expect(errs[0].message).toContain(tenantA2)
    await expect(runImport(db, admin, 'leases', prep(rows).valid)).rejects.toThrow('số điện thoại chỉ để gợi ý')
    expect(await countLeases()).toBe(0)
    // số điện thoại duy nhất cũng chỉ là gợi ý
    const single = await preview(admin, [{ ...leaseRow, tenantPhone: '0902222222' }])
    expect(single[0].message).toContain(tenantB)
    expect(await countLeases()).toBe(0)
  })

  it('điện thoại khớp đúng một người nhưng giấy tờ ghi sai: không nhận người đó, báo lỗi đúng cột giấy tờ', async () => {
    const rows = [{ ...leaseRow, tenantDocument: '999999999999', tenantPhone: '0902222222' }]
    const errs = await preview(admin, rows)
    expect(errs).toHaveLength(1)
    expect(errs[0].field).toBe('tenantDocument')
    await expect(runImport(db, admin, 'leases', prep(rows).valid)).rejects.toThrow('Không chọn được khách theo giấy tờ')
    expect(await countLeases()).toBe(0)
  })

  it('mã khách và giấy tờ của hai người khác nhau: lỗi, không ghi cho người nào', async () => {
    const rows = [{ ...leaseRow, tenantCode: tenantA1, tenantDocument: '012345678902' }]
    const errs = await preview(admin, rows)
    expect(errs[0]).toMatchObject({ field: 'tenantDocument' })
    expect(errs[0].message).toContain('hai hồ sơ khác nhau')
    expect(await countLeases()).toBe(0)
  })

  it('hai người chung số vẫn xác định đúng bằng giấy tờ; mã khách cho cùng kết quả', async () => {
    const { leases } = await import('@/db')
    await runImport(
      db,
      admin,
      'leases',
      prep([{ ...leaseRow, tenantDocument: '012345678902', tenantPhone: '0901111111' }]).valid,
    )
    const [l] = await db.select().from(leases)
    expect(l.tenantId).toBe(tenantA2)
    // chạy lại với mã khách (cùng mã hợp đồng cũ) vẫn đúng một hợp đồng, không nhận nhầm người chung số
    expect(await runImport(db, admin, 'leases', prep([{ ...leaseRow, tenantCode: tenantA2 }]).valid)).toEqual({
      created: 0,
      updated: 0,
    })
    expect(await countLeases()).toBe(1)
  })

  it('mã khách ngoài phạm vi báo cùng một thông báo như mã không tồn tại, không lộ hồ sơ', async () => {
    const actor = scoped(facA)
    const unknown = (await preview(actor, [{ ...leaseRow, tenantCode: crypto.randomUUID() }]))[0]
    const outside = (await preview(actor, [{ ...leaseRow, tenantCode: tenantB }]))[0]
    expect(outside.message).toBe(unknown.message)
    expect(outside.field).toBe('tenantCode')
    expect(await countLeases()).toBe(0)
  })

  it('đổi quyền sau xem trước: bước ghi kiểm lại, không tạo hợp đồng cho khách ngoài phạm vi', async () => {
    const rows = [{ ...leaseRow, tenantDocument: '012345678903' }]
    expect(await preview(admin, rows)).toEqual([])
    const narrowed = scoped(facA) // mất quyền cơ sở B giữa hai bước
    await expect(runImport(db, narrowed, 'leases', prep(rows).valid)).rejects.toThrow()
    expect(await countLeases()).toBe(0)
  })

  it('hồ sơ đích đã đổi sau xem trước (mất số điện thoại): bước ghi chặn theo điều kiện ký, không tạo hợp đồng', async () => {
    const rows = [{ ...leaseRow, tenantDocument: '012345678901' }]
    expect(await preview(admin, rows)).toEqual([])
    await db.update(tenants).set({ phone: null, profileStatus: 'needs_info' }).where(eq(tenants.id, tenantA1))
    await expect(runImport(db, admin, 'leases', prep(rows).valid)).rejects.toThrow('Hồ sơ khách chưa đủ')
    expect(await countLeases()).toBe(0)
  })

  it('sửa dòng lỗi bằng mã hợp lệ rồi nhập lại hai lần: chỉ có một hợp đồng', async () => {
    const bad = [{ ...leaseRow, tenantCode: 'khong-phai-ma' }]
    expect((await preview(admin, bad))[0]).toMatchObject({ field: 'tenantCode' })
    const fixed = [{ ...leaseRow, tenantCode: tenantA1 }]
    expect(await runImport(db, admin, 'leases', prep(fixed).valid)).toEqual({ created: 1, updated: 0 })
    expect(await runImport(db, admin, 'leases', prep(fixed).valid)).toEqual({ created: 0, updated: 0 })
    expect(await countLeases()).toBe(1)
  })

  it('cùng giấy tờ ở hai loại khách: thiếu loại thì báo mơ hồ, có loại thì chọn đúng', async () => {
    await db.insert(tenants).values({
      kind: 'foreign',
      homeFacilityId: facA,
      fullName: 'Ngoại',
      phone: '+84903333333',
      passportNumber: '012345678901',
      nationality: 'Mỹ',
    })
    const amb = await preview(admin, [{ ...leaseRow, tenantDocument: '012345678901' }])
    expect(amb[0].message).toContain('trùng giấy tờ')
    const ok = await preview(admin, [{ ...leaseRow, tenantDocument: '012345678901', tenantKind: 'Việt Nam' }])
    expect(ok).toEqual([])
  })

  it('nhập khách: giấy tờ đã thuộc hồ sơ ngoài phạm vi báo lỗi dòng chung chung, không ném lỗi quyền và không lộ', async () => {
    const actor = scoped(facA)
    const buf = await buildXlsx({
      Khách: [TENANT_HEADERS, ['Việt Nam', 'A', 'Người mới', '0904444444', null, null, '012345678903', null, null]],
    })
    const { valid, errors } = await load(buf, 'tenants')
    expect(errors).toEqual([])
    const conflicts = await findImportConflicts(db, actor, valid)
    expect(conflicts).toHaveLength(1)
    expect(conflicts[0]).toMatchObject({
      field: 'idNumber',
      message: 'Giấy tờ này cần đối chiếu, chưa ghi được dòng này',
    })
    await expect(runImport(db, actor, 'tenants', valid)).rejects.toThrow('cần đối chiếu')
    expect(await db.select().from(tenants)).toHaveLength(3)
  })
})
