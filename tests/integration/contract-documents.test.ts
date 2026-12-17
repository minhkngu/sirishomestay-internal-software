import '@/modules/registrations'
import PizZip from 'pizzip'
import { getDownloadUrl } from '@/modules/platform'
import { exportDocument } from '@/modules/documents'
import { beforeEach, describe, expect, it } from 'vitest'
import { and, eq } from 'drizzle-orm'
import { facilities, files, handovers, rooms, tenants } from '@/db'
import type { DB } from '@/db/client'
import type { AccessContext } from '@/domain/access'
import { createTestDb } from '../helpers/db'
import { createLease } from '@/modules/leasing/server/contracts/leases'
import { exportContract } from '@/modules/leasing/server/contracts/lifecycle'
import { syncContractDocuments } from '@/modules/leasing/server/contracts/documents'
import { MemoryStorage } from '@/modules/platform/server/storage/memory'
import { addHtmlTemplate } from '../helpers/templates'

const admin: AccessContext = {
  userId: crypto.randomUUID(),
  email: 'a@x.com',
  fullName: 'A',
  permissions: new Set(['settings']),
  facilityIds: new Set(),
  isAdmin: true,
}

describe('bản PDF tự lưu của hợp đồng và biên bản bàn giao', () => {
  let db: DB, storage: MemoryStorage, leaseId: string
  beforeEach(async () => {
    db = await createTestDb()
    storage = new MemoryStorage()
    const facilityId = (await db.insert(facilities).values({ code: 'T', name: 'Test' }).returning())[0].id
    const roomId = (await db.insert(rooms).values({ facilityId, code: '101' }).returning())[0].id
    const tenantId = (
      await db
        .insert(tenants)
        .values({
          homeFacilityId: facilityId,
          kind: 'vietnamese',
          fullName: 'Khách',
          phone: '0901234567',
          idNumber: '012345678901',
        })
        .returning()
    )[0].id
    for (const docType of ['lease', 'handover_check_in'] as const) await addHtmlTemplate(db, admin, docType)
    leaseId = (
      await createLease(db, admin, {
        roomId,
        tenantId,
        startDate: '2026-01-01',
        endDate: '2026-12-31',
        monthlyRent: 1000,
        depositAmount: 500,
      })
    ).lease.id
  })
  const autoFiles = async (ownerId: string) =>
    (
      await db
        .select()
        .from(files)
        .where(and(eq(files.ownerType, 'export'), eq(files.ownerId, ownerId)))
    ).filter((f) => (f.meta as { auto?: boolean } | null)?.auto)

  it('số giấy tờ trong Word và quyền tải lại phụ thuộc quyền khách thuê', async () => {
    const [facility] = await db.select().from(facilities)
    const template = await addHtmlTemplate(db, admin, 'lease', {
      name: 'CCCD',
      html: '<p><span data-field="so_giay_to">Số giấy tờ</span></p>',
    })
    const staff: AccessContext = {
      ...admin,
      isAdmin: false,
      permissions: new Set(['contracts']),
      facilityIds: new Set([facility.id]),
    }
    const input = { docType: 'lease' as const, entityId: leaseId, templateId: template.id }
    const nameOnly = await addHtmlTemplate(db, admin, 'lease', {
      name: 'Chỉ ghi tên',
      html: '<p><span data-field="ten_khach">Tên</span></p>',
    })
    const plain = await exportDocument(db, admin, storage, { ...input, templateId: nameOnly.id })
    await expect(getDownloadUrl(db, staff, storage, plain.fileId, false)).resolves.toBeTruthy()
    const full = await exportDocument(db, admin, storage, input)
    await expect(getDownloadUrl(db, staff, storage, full.fileId, false)).rejects.toThrow()
    const masked = await exportDocument(db, staff, storage, input)
    await expect(getDownloadUrl(db, staff, storage, masked.fileId, false)).resolves.toBeTruthy()
    const [f] = await db.select().from(files).where(eq(files.id, masked.fileId))
    const xml = new PizZip(await storage.read(f.storageKey)).file('word/document.xml')!.asText()
    expect(xml).toContain('•••••8901')
    expect(xml).not.toContain('012345678901')
  })

  it('lưu lần đầu tạo bản PDF; lưu lại thì thay bằng bản mới, bản người dùng tự xuất được giữ', async () => {
    await exportContract(db, admin, storage, 'lease', leaseId) // bản Word do người dùng xuất
    const first = await syncContractDocuments(db, admin, storage, leaseId)
    expect(first.warnings).toEqual([])
    const [a] = await autoFiles(leaseId)
    expect(a.contentType).toBe('application/pdf')
    await syncContractDocuments(db, admin, storage, leaseId)
    const after = await autoFiles(leaseId)
    expect(after).toHaveLength(1)
    expect(after[0].id).not.toBe(a.id)
    expect(
      (
        await db
          .select()
          .from(files)
          .where(and(eq(files.ownerType, 'export'), eq(files.ownerId, leaseId)))
      ).length,
    ).toBe(2)
  })

  it('có biên bản bàn giao thì tạo thêm bản PDF cho biên bản; thiếu mẫu thì tự dùng mẫu mặc định', async () => {
    const { startHandover } = await import('@/modules/leasing/server/handovers/service')
    const h = await startHandover(db, admin, leaseId, 'check_in')
    expect((await syncContractDocuments(db, admin, storage, leaseId)).warnings).toEqual([])
    expect(await autoFiles(h.id)).toHaveLength(1)
    const out = await startHandover(db, admin, leaseId, 'check_out')
    const r = await syncContractDocuments(db, admin, storage, leaseId)
    expect(r.warnings).toEqual([])
    expect(await autoFiles(out.id)).toHaveLength(1)
    expect((await db.select().from(handovers)).length).toBe(2)
  })
})
