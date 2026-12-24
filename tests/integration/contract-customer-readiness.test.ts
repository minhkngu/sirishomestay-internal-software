import '@/modules/registrations'
import { beforeEach, describe, expect, it } from 'vitest'
import { eq } from 'drizzle-orm'
import {
  customerReviewItems,
  depositContracts,
  facilities,
  invoices,
  leaseOccupants,
  leases,
  rooms,
  tenants,
  tenantWalletEntries,
} from '@/db'
import type { DB } from '@/db/client'
import { ForbiddenError, type AccessContext } from '@/domain/access'
import { ValidationError } from '@/domain/errors'
import { createDepositContract } from '@/modules/leasing/server/contracts/deposits'
import { convertDepositToLease, createLease, updateLease } from '@/modules/leasing/server/contracts/leases'
import { setSignStatus } from '@/modules/leasing/server/contracts/lifecycle'
import { createAssignment } from '@/modules/leasing/server/addenda/service'
import { recordingContractBlocks } from '@/modules/tenants/server/customers/service'
import { listContractTenants, updateTenant } from '@/modules/tenants/server/tenants/service'
import { createTestDb } from '../helpers/db'

const ctx: AccessContext = {
  userId: crypto.randomUUID(),
  email: 'a@x.com',
  fullName: 'A',
  permissions: new Set(['settings']),
  facilityIds: new Set(),
  isAdmin: true,
}

describe('10A.5 · mọi đường ghi hợp đồng kiểm hồ sơ bên đứng tên trên máy chủ', () => {
  let db: DB
  let facilityId: string
  let roomId: string
  let full: typeof tenants.$inferSelect
  let thin: typeof tenants.$inferSelect

  const lease = (tenantId: string) => ({
    roomId,
    tenantId,
    startDate: '2026-01-01',
    endDate: '2026-12-31',
    monthlyRent: 1000,
    depositAmount: 500,
  })
  const counts = async () => ({
    leases: (await db.select().from(leases)).length,
    deposits: (await db.select().from(depositContracts)).length,
    invoices: (await db.select().from(invoices)).length,
    wallet: (await db.select().from(tenantWalletEntries)).length,
    occupants: (await db.select().from(leaseOccupants)).length,
  })
  const fieldsOf = async (p: Promise<unknown>) => {
    const e = await p.then(
      () => null,
      (x) => x,
    )
    expect(e).toBeInstanceOf(ValidationError)
    return Object.keys((e as ValidationError).fieldErrors ?? {}).sort()
  }

  beforeEach(async () => {
    db = await createTestDb()
    facilityId = (await db.insert(facilities).values({ code: 'RD', name: 'RD' }).returning())[0].id
    roomId = (await db.insert(rooms).values({ facilityId, code: '101' }).returning())[0].id
    ;[full] = await db
      .insert(tenants)
      .values({
        kind: 'vietnamese',
        homeFacilityId: facilityId,
        fullName: 'Đủ',
        phone: '+84901234567',
        idNumber: '012345678901',
      })
      .returning()
    // hồ sơ tối thiểu tạo từ lượt ở: chỉ có tên, chưa phân loại
    ;[thin] = await db
      .insert(tenants)
      .values({ kind: 'unclassified', profileStatus: 'needs_info', homeFacilityId: facilityId, fullName: 'Mỏng' })
      .returning()
  })

  it('tạo hợp đồng với hồ sơ chưa đủ: lỗi theo trường, không phát sinh hợp đồng, hoá đơn, tiền', async () => {
    const before = await counts()
    expect(await fieldsOf(createLease(db, ctx, lease(thin.id)))).toEqual(['kind', 'tenantId'])
    expect(await counts()).toEqual(before)
  })

  it('thiếu điện thoại và CCCD của khách trong nước: báo từng trường; bổ sung đủ rồi cùng mã khách ký được', async () => {
    await db.update(tenants).set({ kind: 'vietnamese' }).where(eq(tenants.id, thin.id))
    expect(await fieldsOf(createLease(db, ctx, lease(thin.id)))).toEqual(['idNumber', 'phone', 'tenantId'])
    await db
      .update(tenants)
      .set({ phone: '+84907654321', idNumber: '012345678999', profileStatus: 'complete' })
      .where(eq(tenants.id, thin.id))
    const created = await createLease(db, ctx, lease(thin.id))
    expect(created.lease.tenantId).toBe(thin.id)
  })

  it('doanh nghiệp đứng tên cần tên pháp nhân và mã số thuế; người ở là cá nhân không bị kiểm như bên đứng tên', async () => {
    const [company] = await db
      .insert(tenants)
      .values({ kind: 'company', profileStatus: 'needs_info', homeFacilityId: facilityId, companyName: 'Cty' })
      .returning()
    expect(await fieldsOf(createLease(db, ctx, lease(company.id)))).toEqual(['taxCode', 'tenantId'])
    await db.update(tenants).set({ taxCode: '0100000009' }).where(eq(tenants.id, company.id))
    const ok = await createLease(db, ctx, { ...lease(company.id), occupantIds: [thin.id] })
    expect(ok.lease.tenantId).toBe(company.id)
  })

  it('lưu cọc chưa chuyển vẫn theo điều kiện riêng; chuyển cọc thành hợp đồng bị chặn khi hồ sơ chưa đủ', async () => {
    const { contract } = await createDepositContract(db, ctx, {
      roomId,
      tenantId: thin.id,
      depositAmount: 500,
      agreedRent: 1000,
      expectedMoveIn: '2026-01-01',
    })
    const before = await counts()
    expect(await fieldsOf(convertDepositToLease(db, ctx, contract.id, lease(thin.id)))).toContain('tenantId')
    expect(await counts()).toEqual(before)
    const [still] = await db.select().from(depositContracts).where(eq(depositContracts.id, contract.id))
    expect(still.status).toBe('pending')
  })

  it('đổi người đứng tên khi sửa hợp đồng và chuyển nhượng đều kiểm bên mới', async () => {
    const { lease: l } = await createLease(db, ctx, lease(full.id))
    expect(
      await fieldsOf(createAssignment(db, ctx, l.id, { effectiveDate: '2026-06-01', newTenantId: thin.id })),
    ).toContain('tenantId')
    const input = { ...lease(thin.id), tenantId: thin.id }
    await expect(updateLease(db, ctx, l.id, input, false)).rejects.toBeInstanceOf(ValidationError)
    const [after] = await db.select().from(leases).where(eq(leases.id, l.id))
    expect(after.tenantId).toBe(full.id)
  })

  it('xác nhận ký đọc lại hồ sơ: hồ sơ vừa bị sửa thiếu dữ liệu sau khi mở form thì không chuyển sang đã ký', async () => {
    const { lease: l } = await createLease(db, ctx, lease(full.id))
    await db.update(tenants).set({ phone: null, profileStatus: 'needs_info' }).where(eq(tenants.id, full.id))
    expect(await fieldsOf(setSignStatus(db, ctx, 'lease', l.id, 'signed'))).toContain('phone')
    const [row] = await db.select().from(leases).where(eq(leases.id, l.id))
    expect(row.signStatus).not.toBe('signed')
    await db.update(tenants).set({ phone: '+84901234567', profileStatus: 'complete' }).where(eq(tenants.id, full.id))
    await expect(setSignStatus(db, ctx, 'lease', l.id, 'signed')).resolves.toBeUndefined()
  })

  it('hồ sơ đang bị đối chiếu xung đột giấy tờ (là hồ sơ thứ hai của mục xung đột) chưa được dùng để ký', async () => {
    const [other] = await db
      .insert(tenants)
      .values({
        kind: 'vietnamese',
        homeFacilityId: facilityId,
        fullName: 'Trùng',
        phone: '+84907777777',
        idNumber: '012345678555',
      })
      .returning()
    await db.insert(customerReviewItems).values({ kind: 'id_conflict', tenantAId: full.id, tenantBId: other.id })
    expect(await fieldsOf(createLease(db, ctx, lease(other.id)))).toEqual(['tenantId'])
    await createLease(db, ctx, lease(full.id)) // hồ sơ thứ nhất vẫn ký được
  })
  it('ký bị chặn vì hồ sơ thiếu: lưu yêu cầu bổ sung độc lập, không lặp, nghiệp vụ không đổi', async () => {
    const before = await counts()
    const run = () => recordingContractBlocks(db, ctx, () => createLease(db, ctx, lease(thin.id)))
    for (let i = 0; i < 2; i++) await expect(run()).rejects.toBeInstanceOf(ValidationError)
    expect(await counts()).toEqual(before)
    const items = await db.select().from(customerReviewItems).where(eq(customerReviewItems.tenantAId, thin.id))
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({ kind: 'missing_info', status: 'open' })
    expect(JSON.stringify(items[0].evidence)).not.toContain('Mỏng')
    expect((items[0].evidence as { missing: string[] }).missing).toContain('kind')
  })

  it('hồ sơ được bổ sung đủ qua biểu mẫu thì mục thiếu thông tin tự đóng, không có người quyết định', async () => {
    await expect(recordingContractBlocks(db, ctx, () => createLease(db, ctx, lease(thin.id)))).rejects.toBeInstanceOf(
      ValidationError,
    )
    await updateTenant(db, ctx, thin.id, {
      kind: 'vietnamese',
      homeFacilityId: facilityId,
      fullName: 'Mỏng',
      phone: '0907654321',
      idNumber: '012345678999',
    })
    const [item] = await db.select().from(customerReviewItems).where(eq(customerReviewItems.tenantAId, thin.id))
    expect(item).toMatchObject({ status: 'resolved', decision: 'completed', decidedBy: null })
    const ok = await createLease(db, ctx, lease(thin.id))
    expect(ok.lease.tenantId).toBe(thin.id)
  })

  it('lỗi không phải do hồ sơ thiếu thì không tạo mục chờ', async () => {
    await expect(
      recordingContractBlocks(db, ctx, () => createLease(db, ctx, lease(crypto.randomUUID()))),
    ).rejects.toThrow()
    expect(await db.select().from(customerReviewItems)).toHaveLength(0)
  })

  it('khách có cơ sở nhà khác vẫn làm hợp đồng được ở toà người dùng phụ trách khi họ xem được khách', async () => {
    const [other] = await db.insert(facilities).values({ code: 'KH', name: 'KH' }).returning()
    const [otherRoom] = await db.insert(rooms).values({ facilityId: other.id, code: '201' }).returning()
    const staff: AccessContext = {
      ...ctx,
      isAdmin: false,
      permissions: new Set(['contracts', 'tenants']),
      facilityIds: new Set([other.id]),
    }
    const input = { ...lease(full.id), roomId: otherRoom.id }
    // chưa từng ở toà của nhân viên: ngoài phạm vi, không dùng được
    await expect(createLease(db, staff, input)).rejects.toThrow(ForbiddenError)
    await db.insert(leases).values({ ...lease(full.id), code: 'CU', roomId: otherRoom.id, status: 'ended' } as never)
    expect((await listContractTenants(db, staff, null)).map((t) => t.id)).toEqual([full.id])
    await expect(createLease(db, staff, input)).resolves.toMatchObject({
      lease: { tenantId: full.id, roomId: otherRoom.id },
    })
  })
})
