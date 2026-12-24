import { describe, it, expect, beforeEach } from 'vitest'
import { eq } from 'drizzle-orm'
import {
  facilities,
  files,
  rooms,
  leases,
  tenants,
  auditLogs,
  userFacilities,
  userPermissions,
  userProfiles,
} from '@/db'
import '@/modules/registrations'
import { createIncident } from '@/modules/leasing/server/incidents/service'
import { createTenant } from '@/modules/tenants/server/tenants/service'
import {
  requestUpload,
  confirmUpload,
  deleteFile,
  listFiles,
  getDownloadUrl,
  retryPendingFileDeletions,
  fileAccessPermission,
} from '@/modules/platform/server/files/service'
import { MAX_IMAGE_BYTES } from '@/modules/platform/domain/upload-limits'
import { MemoryStorage } from '@/modules/platform/server/storage/memory'
import { ForbiddenError, NotFoundError, ValidationError } from '@/domain/errors'
import type { AccessContext, Permission } from '@/domain/access'
import { createTestDb } from '../helpers/db'
import type { DB } from '@/db/client'

function ctxOf(perms: Permission[], facilityIds: string[] = [], isAdmin = false): AccessContext {
  return {
    userId: crypto.randomUUID(),
    email: 'a@x.com',
    fullName: 'A',
    permissions: new Set(perms),
    facilityIds: new Set(facilityIds),
    isAdmin,
  }
}

describe('files', () => {
  let db: DB
  let storage: MemoryStorage
  let fa: string
  let fb: string
  let tenantA: string
  let staffA: AccessContext
  beforeEach(async () => {
    db = await createTestDb()
    storage = new MemoryStorage()
    fa = (await db.insert(facilities).values({ code: 'A', name: 'A' }).returning())[0].id
    fb = (await db.insert(facilities).values({ code: 'B', name: 'B' }).returning())[0].id
    staffA = ctxOf(['tenants', 'contracts'], [fa])
    tenantA = (
      await createTenant(db, ctxOf([], [], true), {
        kind: 'vietnamese',
        homeFacilityId: fa,
        fullName: 'A',
        phone: '0901234567',
        idNumber: '012345678901',
      })
    ).id
  })
  const doc = { ownerType: 'tenant_document' as const, ownerId: '' }

  /** Người báo và thực hiện sự cố: chỉ người có tên mới xem, thêm, xoá ảnh được. */
  async function incidentWorker() {
    const ctx = ctxOf(['incidents'], [fa])
    await db.insert(userProfiles).values({ id: ctx.userId, email: 'w@x.com', fullName: 'Kỹ thuật' })
    await db.insert(userFacilities).values({ userId: ctx.userId, facilityId: fa })
    await db.insert(userPermissions).values({ userId: ctx.userId, permission: 'incidents' })
    return ctx
  }

  it('giữ yêu cầu xóa khi thumbnail lỗi, ẩn tệp và hoàn tất khi chạy lại', async () => {
    const [room] = await db.insert(rooms).values({ facilityId: fa, code: '101' }).returning()
    const editor = await incidentWorker()
    const incident = await createIncident(db, editor, {
      assigneeIds: [editor.userId],
      roomId: room.id,
      title: 'Thử xóa',
    })
    const { fileId } = await requestUpload(db, editor, storage, {
      ownerType: 'incident_photo',
      ownerId: incident.id,
      contentType: 'image/jpeg',
    })
    await confirmUpload(db, editor, fileId)
    const [original] = await db.select().from(files).where(eq(files.id, fileId))
    await storage.write(original.storageKey, new Uint8Array([1]))
    await storage.write(original.thumbKey!, new Uint8Array([2]))
    const remove = storage.delete.bind(storage)
    let fail = true
    storage.delete = async (key) => {
      if (key === original.thumbKey && fail) {
        fail = false
        throw new Error('lỗi thumbnail')
      }
      await remove(key)
    }
    await expect(deleteFile(db, editor, storage, fileId)).rejects.toThrow('lỗi thumbnail')
    const [pending] = await db.select().from(files).where(eq(files.id, fileId))
    expect(pending).toMatchObject({
      id: fileId,
      ownerType: 'incident_photo',
      ownerId: incident.id,
      facilityId: fa,
      storageKey: original.storageKey,
      thumbKey: original.thumbKey,
    })
    expect(pending.deletionRequestedAt).toBeInstanceOf(Date)
    expect(await listFiles(db, editor, 'incident_photo', incident.id)).toHaveLength(0)
    const viewOnly = { ...ctxOf(['incidents_view'], [fa]), userId: editor.userId }
    await expect(deleteFile(db, viewOnly, storage, fileId)).rejects.toThrow(ForbiddenError)
    await expect(getDownloadUrl(db, editor, storage, fileId, false)).rejects.toThrow(NotFoundError)
    await expect(getDownloadUrl(db, editor, storage, fileId, true)).rejects.toThrow(NotFoundError)
    await expect(storage.read(original.storageKey)).rejects.toThrow()
    await expect(storage.read(original.thumbKey!)).resolves.toBeDefined()
    await deleteFile(db, editor, storage, fileId)
    expect(await db.select().from(files).where(eq(files.id, fileId))).toHaveLength(0)
    await expect(storage.read(original.thumbKey!)).rejects.toThrow()
    const logs = await db.select().from(auditLogs).where(eq(auditLogs.entityId, fileId))
    expect(logs.filter((log) => log.action === 'delete')).toHaveLength(1)
  })

  it('chạy lại theo lô chỉ dành cho quản trị viên và xử lý tệp không có thumbnail', async () => {
    const [file] = await db
      .insert(files)
      .values({
        ownerType: 'template',
        ownerId: crypto.randomUUID(),
        storageKey: 'only-main',
        contentType: 'application/pdf',
        confirmedAt: new Date(),
        deletionRequestedAt: new Date(),
      })
      .returning()
    await storage.write(file.storageKey, new Uint8Array([1]))
    await expect(retryPendingFileDeletions(db, staffA, storage)).rejects.toThrow(ForbiddenError)
    const result = await retryPendingFileDeletions(db, ctxOf([], [], true), storage)
    expect(result).toEqual({ examined: 1, failures: [] })
    expect(await db.select().from(files).where(eq(files.id, file.id))).toHaveLength(0)
    await expect(storage.read(file.storageKey)).rejects.toThrow()
    const logs = await db.select().from(auditLogs).where(eq(auditLogs.entityId, file.id))
    expect(logs.filter((log) => log.action === 'delete')).toHaveLength(1)
    expect(await retryPendingFileDeletions(db, ctxOf([], [], true), storage)).toEqual({ examined: 0, failures: [] })
  })

  it('quyền xem sự cố chỉ được đọc ảnh trong cơ sở, người sửa được xoá', async () => {
    const [room] = await db.insert(rooms).values({ facilityId: fa, code: '101' }).returning()
    const editor = await incidentWorker()
    // Cùng người (có tên trong sự cố) nhưng chỉ còn quyền Xem.
    const viewer = { ...ctxOf(['incidents_view'], [fa]), userId: editor.userId }
    const incident = await createIncident(db, editor, {
      assigneeIds: [editor.userId],
      roomId: room.id,
      title: 'Hỏng đèn',
    })
    const req = { ownerType: 'incident_photo' as const, ownerId: incident.id, contentType: 'image/jpeg' }
    const { fileId } = await requestUpload(db, editor, storage, req)
    await confirmUpload(db, editor, fileId)
    const [row] = await db.select().from(files).where(eq(files.id, fileId))
    await storage.write(row.storageKey, new Uint8Array([1]))
    await storage.write(row.thumbKey!, new Uint8Array([2]))
    expect(await listFiles(db, viewer, 'incident_photo', incident.id)).toHaveLength(1)
    await expect(getDownloadUrl(db, viewer, storage, fileId, true)).resolves.toBeTruthy()
    await expect(requestUpload(db, viewer, storage, req)).rejects.toThrow(ForbiddenError)
    await expect(deleteFile(db, viewer, storage, fileId)).rejects.toThrow(ForbiddenError)
    await expect(getDownloadUrl(db, { ...viewer, facilityIds: new Set([fb]) }, storage, fileId, false)).rejects.toThrow(
      NotFoundError,
    )
    expect(await db.select().from(files).where(eq(files.id, fileId))).toHaveLength(1)
    expect(new Uint8Array(await storage.read(row.storageKey))).toEqual(new Uint8Array([1]))
    expect(new Uint8Array(await storage.read(row.thumbKey!))).toEqual(new Uint8Array([2]))
    await deleteFile(db, editor, storage, fileId)
    expect(await db.select().from(files).where(eq(files.id, fileId))).toHaveLength(0)
  })

  it('ảnh hợp đồng chỉ hiện sau xác nhận và tuân theo quyền cơ sở', async () => {
    const [room] = await db.insert(rooms).values({ facilityId: fa, code: '301' }).returning()
    const [lease] = await db
      .insert(leases)
      .values({
        code: 'L1',
        roomId: room.id,
        tenantId: tenantA,
        startDate: '2026-01-01',
        endDate: '2026-12-31',
        monthlyRent: 1,
        depositAmount: 0,
      })
      .returning()
    const req = { ownerType: 'lease_photo' as const, ownerId: lease.id, contentType: 'image/jpeg' }
    await expect(requestUpload(db, ctxOf(['invoices'], [fa]), storage, req)).rejects.toThrow(ForbiddenError)
    await expect(requestUpload(db, ctxOf(['tenants', 'contracts'], [fb]), storage, req)).rejects.toThrow(NotFoundError)
    await expect(requestUpload(db, staffA, storage, { ...req, contentType: 'application/pdf' })).rejects.toThrow(
      ValidationError,
    )
    const up = await requestUpload(db, staffA, storage, req)
    expect(up.thumbUploadUrl).toBeTruthy()
    expect(await listFiles(db, staffA, 'lease_photo', lease.id)).toHaveLength(0)
    const [stored] = await db.select().from(files).where(eq(files.id, up.fileId))
    await storage.write(stored.storageKey, new Uint8Array(MAX_IMAGE_BYTES + 1))
    await expect(confirmUpload(db, staffA, up.fileId, storage)).rejects.toThrow(ValidationError)
    await storage.write(stored.storageKey, new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0]))
    await storage.write(stored.thumbKey!, new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0]))
    await confirmUpload(db, staffA, up.fileId, storage)
    expect(await listFiles(db, staffA, 'lease_photo', lease.id)).toHaveLength(1)
  })

  it('xin URL tải lên, xác nhận → có bản ghi gắn đúng chủ sở hữu và cơ sở', async () => {
    const up = await requestUpload(db, staffA, storage, {
      ...doc,
      ownerId: tenantA,
      contentType: 'image/webp',
      name: 'passport.webp',
    })
    expect(up.uploadUrl).toContain('tenant_document')
    expect(up.thumbUploadUrl).toBeTruthy()
    await confirmUpload(db, staffA, up.fileId)
    const list = await listFiles(db, staffA, 'tenant_document', tenantA)
    expect(list).toHaveLength(1)
    expect(list[0]).toMatchObject({ id: up.fileId, name: 'passport.webp', facilityId: fa, ownerId: tenantA })
  })

  it('quyền chỉ xem khách không được mở ảnh giấy tờ định danh', async () => {
    const up = await requestUpload(db, staffA, storage, { ...doc, ownerId: tenantA, contentType: 'image/webp' })
    await confirmUpload(db, staffA, up.fileId)
    const viewer = ctxOf(['tenants_view'], [fa])
    await expect(listFiles(db, viewer, 'tenant_document', tenantA)).rejects.toThrow(ForbiddenError)
    await expect(getDownloadUrl(db, viewer, storage, up.fileId, false)).rejects.toThrow(ForbiddenError)
  })

  it('file chưa xác nhận không hiện trong danh sách', async () => {
    await requestUpload(db, staffA, storage, { ...doc, ownerId: tenantA, contentType: 'image/webp' })
    expect(await listFiles(db, staffA, 'tenant_document', tenantA)).toHaveLength(0)
  })

  it('người cơ sở khác → NotFoundError; thiếu quyền → ForbiddenError', async () => {
    const other = ctxOf(['tenants', 'contracts'], [fb])
    await expect(
      requestUpload(db, other, storage, { ...doc, ownerId: tenantA, contentType: 'image/webp' }),
    ).rejects.toThrow(NotFoundError)
    await expect(
      requestUpload(db, ctxOf(['invoices'], [fa]), storage, { ...doc, ownerId: tenantA, contentType: 'image/webp' }),
    ).rejects.toThrow(ForbiddenError)
    const up = await requestUpload(db, staffA, storage, { ...doc, ownerId: tenantA, contentType: 'image/webp' })
    await confirmUpload(db, staffA, up.fileId)
    await expect(listFiles(db, other, 'tenant_document', tenantA)).rejects.toThrow(NotFoundError)
    await expect(getDownloadUrl(db, other, storage, up.fileId, false)).rejects.toThrow(NotFoundError)
    await expect(deleteFile(db, other, storage, up.fileId)).rejects.toThrow(NotFoundError)
  })

  it('quyền tải và xoá tệp đi theo cơ sở hiện tại của khách', async () => {
    const { fileId } = await requestUpload(db, staffA, storage, { ...doc, ownerId: tenantA, contentType: 'image/png' })
    await confirmUpload(db, staffA, fileId)
    await db.update(tenants).set({ homeFacilityId: fb }).where(eq(tenants.id, tenantA))
    const a = ctxOf(['tenants', 'tenants_delete'], [fa])
    const b = ctxOf(['tenants', 'tenants_delete'], [fb])
    await expect(getDownloadUrl(db, a, storage, fileId, false)).rejects.toThrow(NotFoundError)
    await expect(deleteFile(db, a, storage, fileId)).rejects.toThrow(NotFoundError)
    await expect(getDownloadUrl(db, b, storage, fileId, false)).resolves.toBeTruthy()
    await deleteFile(db, b, storage, fileId)
  })

  it('ảnh đính kèm xem tại chỗ, ảnh xuất ra thì tải về', async () => {
    const { fileId } = await requestUpload(db, staffA, storage, { ...doc, ownerId: tenantA, contentType: 'image/png' })
    await confirmUpload(db, staffA, fileId)
    expect(await getDownloadUrl(db, staffA, storage, fileId, false)).not.toContain('download=')
    const exportId = crypto.randomUUID()
    await db.insert(files).values({
      id: exportId,
      ownerType: 'export',
      ownerId: tenantA,
      facilityId: fa,
      storageKey: `export/${exportId}.png`,
      contentType: 'image/png',
      name: 'hoa-don.png',
      meta: { docType: 'invoice_monthly' },
      confirmedAt: new Date(),
    })
    const admin = { ...staffA, isAdmin: true }
    expect(await getDownloadUrl(db, admin, storage, exportId, false)).toContain('download=hoa-don.png')
    expect(await getDownloadUrl(db, admin, storage, exportId, false, true)).not.toContain('download=')
  })

  it('chủ sở hữu không tồn tại → NotFoundError', async () => {
    await expect(
      requestUpload(db, staffA, storage, { ...doc, ownerId: crypto.randomUUID(), contentType: 'image/webp' }),
    ).rejects.toThrow(NotFoundError)
  })

  it('từ chối loại file không hợp lệ cho từng loại chủ sở hữu', async () => {
    await expect(
      requestUpload(db, staffA, storage, { ...doc, ownerId: tenantA, contentType: 'application/x-msdownload' }),
    ).rejects.toThrow(ValidationError)
    await expect(
      requestUpload(db, staffA, storage, { ...doc, ownerId: tenantA, contentType: 'application/pdf' }),
    ).rejects.toThrow('Chỉ nhận ảnh')
  })

  it('mẫu giấy tờ chỉ nhóm templates tải lên, nhận .docx', async () => {
    const docx = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    await expect(
      requestUpload(db, staffA, storage, { ownerType: 'template', ownerId: crypto.randomUUID(), contentType: docx }),
    ).rejects.toThrow(ForbiddenError)
    const up = await requestUpload(db, ctxOf(['templates']), storage, {
      ownerType: 'template',
      ownerId: crypto.randomUUID(),
      contentType: docx,
    })
    expect(up.thumbUploadUrl).toBeNull()
  })

  it('xoá gọi adapter.delete cho cả file chính và thumbnail rồi xoá bản ghi', async () => {
    const up = await requestUpload(db, staffA, storage, { ...doc, ownerId: tenantA, contentType: 'image/jpeg' })
    await confirmUpload(db, staffA, up.fileId)
    const [row] = await db.select().from(files).where(eq(files.id, up.fileId))
    await expect(deleteFile(db, staffA, storage, up.fileId)).rejects.toThrow(ForbiddenError)
    await deleteFile(db, ctxOf(['tenants', 'tenants_delete'], [fa]), storage, up.fileId)
    expect(storage.deleted.sort()).toEqual([row.storageKey, row.thumbKey!].sort())
    expect(await db.select().from(files)).toHaveLength(0)
  })

  it('URL tải xuống: ảnh gốc hoặc thumbnail, có hạn 5 phút', async () => {
    const up = await requestUpload(db, staffA, storage, { ...doc, ownerId: tenantA, contentType: 'image/webp' })
    await confirmUpload(db, staffA, up.fileId)
    const [row] = await db.select().from(files).where(eq(files.id, up.fileId))
    expect(await getDownloadUrl(db, staffA, storage, up.fileId, false)).toContain(`${row.storageKey}?expires=300`)
    expect(await getDownloadUrl(db, staffA, storage, up.fileId, true)).toContain(row.thumbKey!)
  })

  it('fileAccessPermission theo loại chủ sở hữu', () => {
    expect(fileAccessPermission('tenant_document')).toBe('tenants')
    expect(fileAccessPermission('handover_photo')).toBe('contracts')
    expect(fileAccessPermission('incident_photo')).toBe('incidents')
    expect(fileAccessPermission('signed_contract')).toBe('contracts')
    expect(fileAccessPermission('template')).toBe('templates')
  })
})
