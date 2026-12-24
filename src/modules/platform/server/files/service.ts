import { and, asc, eq, inArray, isNotNull, isNull, notInArray } from 'drizzle-orm'
import { files, tenants } from '@/db'
import type { DB } from '@/db/client'
import {
  assertCan,
  assertCanView,
  assertCanDelete,
  DELETE_PERMISSION_OF,
  facilityKey,
  can,
  canDelete,
  type AccessContext,
} from '@/domain/access'
import { ForbiddenError, NotFoundError, ValidationError } from '@/domain/errors'
import { recordAudit } from '../audit'
import type { StorageAdapter } from '../storage/types'
import {
  ALLOWED_TYPES,
  EXT,
  FACILITYLESS_OWNERS,
  IMAGE_OWNERS,
  fileAccessPermission,
  resolveOwner,
  type OwnerType,
} from './owners'

export { fileAccessPermission }
export type FileRow = typeof files.$inferSelect

export type UploadRequest = {
  ownerType: OwnerType
  ownerId: string
  contentType: string
  name?: string
  meta?: Record<string, unknown>
}

/** Xin URL tải lên (ảnh có thêm URL cho thumbnail). Tệp chưa hiện ở danh sách cho tới khi `confirmUpload`. */
export async function requestUpload(db: DB, ctx: AccessContext, storage: StorageAdapter, req: UploadRequest) {
  const { facilityId, permission, locked, allows } = await resolveOwner(db, req.ownerType, req.ownerId)
  if (allows) {
    if (!(await allows(ctx, true))) throw new ForbiddenError()
  } else
    assertCan(
      ctx,
      permission ?? fileAccessPermission(req.ownerType, req.meta),
      FACILITYLESS_OWNERS.includes(req.ownerType) ? undefined : facilityKey(facilityId),
    )
  if (locked) throw new ValidationError('Biên bản đã hoàn tất, không sửa được')
  const rule = ALLOWED_TYPES[req.ownerType]
  if (!rule.types.includes(req.contentType)) throw new ValidationError(rule.message)

  const id = crypto.randomUUID()
  const ext = EXT[req.contentType]
  const base = `${req.ownerType}/${req.ownerId}/${id}`
  const storageKey = `${base}.${ext}`
  const withThumb = IMAGE_OWNERS.includes(req.ownerType)
  const thumbKey = withThumb ? `${base}_thumb.${ext}` : null
  await db.insert(files).values({
    id,
    storageKey,
    thumbKey,
    name: req.name ?? '',
    contentType: req.contentType,
    ownerType: req.ownerType,
    ownerId: req.ownerId,
    facilityId,
    uploadedBy: ctx.userId,
    // Bản xuất tải tay chưa qua renderer nên không thể xác nhận danh sách giấy tờ đã được che.
    meta: req.ownerType === 'export' ? null : (req.meta ?? null),
  })
  return {
    fileId: id,
    uploadUrl: await storage.createUploadUrl(storageKey, req.contentType, rule.maxBytes),
    thumbUploadUrl: thumbKey ? await storage.createUploadUrl(thumbKey, req.contentType, rule.maxBytes) : null,
  }
}

async function loadFile(
  db: Pick<DB, 'select'>,
  ctx: AccessContext,
  fileId: string,
  view = false,
  allowPending = false,
) {
  const [f] = await db.select().from(files).where(eq(files.id, fileId))
  if (
    !f ||
    (!allowPending && f.deletionRequestedAt) ||
    f.ownerType === 'pending_contract_delete' ||
    f.ownerType === 'pending_contract_restore'
  )
    throw new NotFoundError()
  const ownerType = f.ownerType as OwnerType
  const meta = f.meta as { docType?: string; identityTenantIds?: string[] } | null
  const resolved =
    (!view && ownerType === 'handover_photo') ||
    ownerType === 'tenant_document' ||
    ownerType === 'short_term_guest_document' ||
    ownerType === 'payment_request' ||
    // Luật riêng theo bản ghi: người gửi tự tải ảnh minh chứng khi chưa có quyền Chấm công.
    ownerType === 'attendance_request' ||
    // Ảnh sự cố và công việc chỉ người có tên trong đó mới xem được.
    ownerType === 'incident_photo' ||
    ownerType === 'task_photo' ||
    (ownerType === 'export' && (!meta?.docType || (!ctx.isAdmin && !Array.isArray(meta.identityTenantIds))))
      ? await resolveOwner(db, ownerType, f.ownerId)
      : null
  const facilityId = resolved ? resolved.facilityId : f.facilityId
  const permission = resolved?.permission ?? fileAccessPermission(ownerType, meta)
  if (resolved?.allows) {
    // Xem được tệp mà không được sửa thì báo thiếu quyền; không xem được thì coi như không có.
    if (!(await resolved.allows(ctx, !view)))
      throw (await resolved.allows(ctx, false)) ? new ForbiddenError() : new NotFoundError()
  } else
    (view && ownerType !== 'tenant_document' ? assertCanView : assertCan)(
      ctx,
      permission,
      FACILITYLESS_OWNERS.includes(ownerType) ? undefined : facilityKey(facilityId),
    )
  if (!view && resolved?.locked) throw new ValidationError('Biên bản đã hoàn tất, không sửa được')
  if (ownerType === 'export' && !ctx.isAdmin) {
    if (!Array.isArray(meta?.identityTenantIds)) {
      // Bản cũ chưa ghi danh sách khách: có thể chứa số giấy tờ đầy đủ.
      if (!resolved?.isReceipt)
        throw new ForbiddenError('Bản xuất cũ chưa xác định được khách có giấy tờ đầy đủ. Vui lòng xuất lại.')
    } else if (meta.identityTenantIds.length) {
      const ids = [...new Set(meta.identityTenantIds)]
      const people = await db
        .select({ facilityId: tenants.homeFacilityId })
        .from(tenants)
        .where(inArray(tenants.id, ids))
      if (people.length !== ids.length) throw new NotFoundError()
      for (const person of people) assertCan(ctx, 'tenants', facilityKey(person.facilityId))
    }
  }
  return { row: { ...f, facilityId }, permission, allowsDelete: resolved?.allowsDelete }
}

function matchesMagicBytes(raw: ArrayBuffer, contentType: string): boolean {
  const buf = new Uint8Array(raw)
  if (contentType === 'image/jpeg') {
    return buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff
  }
  if (contentType === 'image/png') {
    return (
      buf.length >= 8 &&
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47 &&
      buf[4] === 0x0d &&
      buf[5] === 0x0a &&
      buf[6] === 0x1a &&
      buf[7] === 0x0a
    )
  }
  if (contentType === 'image/webp') {
    return (
      buf.length >= 12 &&
      buf[0] === 0x52 &&
      buf[1] === 0x49 &&
      buf[2] === 0x46 &&
      buf[3] === 0x46 &&
      buf[8] === 0x57 &&
      buf[9] === 0x45 &&
      buf[10] === 0x42 &&
      buf[11] === 0x50
    )
  }
  if (contentType === 'application/pdf') {
    return (
      buf.length >= 5 && buf[0] === 0x25 && buf[1] === 0x50 && buf[2] === 0x44 && buf[3] === 0x46 && buf[4] === 0x2d
    )
  }
  if (contentType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') {
    return buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04
  }
  return false
}

export async function confirmUpload(
  db: DB,
  ctx: AccessContext,
  fileId: string,
  storage?: StorageAdapter,
): Promise<FileRow> {
  return db.transaction(async (tx) => {
    const { row: f } = await loadFile(tx, ctx, fileId)
    if (f.confirmedAt) return f
    const spec = ALLOWED_TYPES[f.ownerType as OwnerType]
    if (f.ownerType === 'lease_photo' && !storage) throw new ValidationError('Không thể kiểm tra ảnh')
    if (storage) {
      const main = await storage.read(f.storageKey)
      if (main.byteLength > spec.maxBytes) {
        await storage.delete(f.storageKey).catch(() => {})
        if (f.thumbKey) await storage.delete(f.thumbKey).catch(() => {})
        throw new ValidationError('Tệp vượt quá dung lượng cho phép')
      }
      if (!matchesMagicBytes(main, f.contentType)) {
        await storage.delete(f.storageKey).catch(() => {})
        if (f.thumbKey) await storage.delete(f.thumbKey).catch(() => {})
        throw new ValidationError('Nội dung tệp không khớp định dạng đã khai báo')
      }
      if (f.thumbKey) {
        const thumb = await storage.read(f.thumbKey)
        if (thumb.byteLength > spec.maxBytes) {
          await storage.delete(f.storageKey).catch(() => {})
          await storage.delete(f.thumbKey).catch(() => {})
          throw new ValidationError('Ảnh thu nhỏ vượt quá dung lượng cho phép')
        }
        if (
          !matchesMagicBytes(thumb, 'image/webp') &&
          !matchesMagicBytes(thumb, 'image/jpeg') &&
          !matchesMagicBytes(thumb, 'image/png')
        ) {
          await storage.delete(f.storageKey).catch(() => {})
          await storage.delete(f.thumbKey).catch(() => {})
          throw new ValidationError('Ảnh thu nhỏ không đúng định dạng ảnh')
        }
      }
    }
    const [after] = await tx
      .update(files)
      .set({ confirmedAt: new Date(), updatedAt: new Date() })
      .where(and(eq(files.id, fileId), isNull(files.deletionRequestedAt)))
      .returning()
    if (!after) throw new NotFoundError()
    await recordAudit(tx, ctx, {
      action: 'create',
      entity: 'file',
      entityId: fileId,
      facilityId: f.facilityId ?? undefined,
      summary: `Tải lên tệp ${f.name || f.ownerType}`,
      after: { ownerType: f.ownerType, ownerId: f.ownerId, name: f.name },
    })
    return after
  })
}

export async function listFiles(db: DB, ctx: AccessContext, ownerType: OwnerType, ownerId: string): Promise<FileRow[]> {
  const { facilityId, permission, allows } = await resolveOwner(db, ownerType, ownerId)
  if (allows) {
    if (!(await allows(ctx, false))) throw new NotFoundError()
  } else
    (ownerType === 'tenant_document' ? assertCan : assertCanView)(
      ctx,
      permission ?? fileAccessPermission(ownerType),
      FACILITYLESS_OWNERS.includes(ownerType) ? undefined : facilityKey(facilityId),
    )
  return db
    .select()
    .from(files)
    .where(
      and(
        eq(files.ownerType, ownerType),
        eq(files.ownerId, ownerId),
        isNotNull(files.confirmedAt),
        isNull(files.deletionRequestedAt),
      ),
    )
    .orderBy(asc(files.createdAt))
}

/** Dọn object ngoài transaction; chỉ tiến trình xoá được bản ghi chờ mới ghi nhật ký. */
async function finishFileDeletion(db: DB, ctx: AccessContext, storage: StorageAdapter, f: FileRow) {
  await storage.delete(f.storageKey)
  if (f.thumbKey) await storage.delete(f.thumbKey)
  await db.transaction(async (tx) => {
    const [deleted] = await tx
      .delete(files)
      .where(
        and(
          eq(files.id, f.id),
          isNotNull(files.deletionRequestedAt),
          eq(files.ownerType, f.ownerType),
          eq(files.ownerId, f.ownerId),
          eq(files.storageKey, f.storageKey),
          f.thumbKey === null ? isNull(files.thumbKey) : eq(files.thumbKey, f.thumbKey),
        ),
      )
      .returning()
    if (!deleted) return
    await recordAudit(tx, ctx, {
      action: 'delete',
      entity: 'file',
      entityId: deleted.id,
      facilityId: deleted.facilityId ?? undefined,
      summary: `Xoá tệp ${deleted.name || deleted.ownerType}`,
      before: { ownerType: deleted.ownerType, ownerId: deleted.ownerId, name: deleted.name },
    })
  })
}

export async function deleteFile(db: DB, ctx: AccessContext, storage: StorageAdapter, fileId: string): Promise<void> {
  const pending = await db.transaction(async (tx) => {
    const { row, permission, allowsDelete } = await loadFile(tx, ctx, fileId, false, true)
    if (allowsDelete && !allowsDelete(ctx)) throw new ForbiddenError()
    if (DELETE_PERMISSION_OF[permission]) assertCanDelete(ctx, permission, facilityKey(row.facilityId))
    const [marked] = await tx
      .update(files)
      .set({ deletionRequestedAt: new Date(), updatedAt: new Date() })
      .where(and(eq(files.id, fileId), isNull(files.deletionRequestedAt)))
      .returning()
    return marked ?? row
  })
  await finishFileDeletion(db, ctx, storage, pending)
}

/** Xoá mọi tệp của một bản ghi vừa bị xoá. Nơi gọi đã kiểm quyền xoá bản ghi đó. */
export async function purgeOwnerFiles(
  db: DB,
  ctx: AccessContext,
  storage: StorageAdapter,
  ownerType: OwnerType,
  ownerId: string,
): Promise<void> {
  const pending = await db
    .update(files)
    .set({ deletionRequestedAt: new Date(), updatedAt: new Date() })
    .where(and(eq(files.ownerType, ownerType), eq(files.ownerId, ownerId)))
    .returning()
  for (const file of pending) {
    try {
      await finishFileDeletion(db, ctx, storage, file)
    } catch (error) {
      // Tệp đã đánh dấu chờ xoá: lệnh dọn tệp sẽ chạy lại.
      console.error('purgeOwnerFiles failed:', file.id, error)
    }
  }
}

/** Dành cho lệnh vận hành: chạy lại từng lô, không đụng các tệp chờ của hợp đồng. */
export async function retryPendingFileDeletions(db: DB, ctx: AccessContext, storage: StorageAdapter, limit = 100) {
  if (!ctx.isAdmin) throw new ForbiddenError()
  const pending = await db
    .select()
    .from(files)
    .where(
      and(
        isNotNull(files.deletionRequestedAt),
        notInArray(files.ownerType, ['pending_contract_delete', 'pending_contract_restore']),
      ),
    )
    .orderBy(asc(files.deletionRequestedAt))
    .limit(Math.min(Math.max(1, limit), 1000))
  const failures: { id: string; error: string }[] = []
  for (const file of pending) {
    try {
      await finishFileDeletion(db, ctx, storage, file)
    } catch (error) {
      failures.push({ id: file.id, error: error instanceof Error ? error.message : String(error) })
    }
  }
  return { examined: pending.length, failures }
}

/** URL ký có hạn 5 phút kèm tên tệp gốc (không bao giờ trả URL công khai cố định). */
export async function getDownloadInfo(
  db: DB,
  ctx: AccessContext,
  storage: StorageAdapter,
  fileId: string,
  thumb: boolean,
  inline = false,
): Promise<{ url: string; fileName: string; contentType: string }> {
  const { row: f } = await loadFile(db, ctx, fileId, true)
  if (!f.confirmedAt) throw new NotFoundError()
  const isImage = f.contentType === 'image/png' || f.contentType === 'image/jpeg' || f.contentType === 'image/webp'
  // Tệp xuất ra (ảnh hoá đơn…) phải tải về máy; chỉ xem tại chỗ khi nơi gọi yêu cầu.
  const canServeInline =
    thumb || (inline && (isImage || f.contentType === 'application/pdf')) || (isImage && f.ownerType !== 'export')
  const url = await storage.createDownloadUrl(
    thumb && f.thumbKey ? f.thumbKey : f.storageKey,
    300,
    canServeInline ? undefined : f.name || f.id,
  )
  return { url, fileName: f.name || f.id, contentType: f.contentType }
}

/** URL ký có hạn 5 phút (không bao giờ trả URL công khai cố định). */
export async function getDownloadUrl(
  db: DB,
  ctx: AccessContext,
  storage: StorageAdapter,
  fileId: string,
  thumb: boolean,
  inline = false,
): Promise<string> {
  const info = await getDownloadInfo(db, ctx, storage, fileId, thumb, inline)
  return info.url
}

/** Số tệp hợp đồng chờ dọn: chờ xoá (cần quyền xoá hợp đồng) và chờ khôi phục, lọc theo cơ sở của người xem. */
export async function countPendingContractFiles(
  db: DB,
  ctx: AccessContext,
): Promise<{ deletes: number; restores: number }> {
  const deletes = canDelete(ctx, 'contracts')
    ? (
        await db
          .select({ facilityId: files.facilityId })
          .from(files)
          .where(eq(files.ownerType, 'pending_contract_delete'))
      ).filter((f) => (f.facilityId ? canDelete(ctx, 'contracts', f.facilityId) : ctx.isAdmin)).length
    : 0
  const restores = (
    await db.select({ facilityId: files.facilityId }).from(files).where(eq(files.ownerType, 'pending_contract_restore'))
  ).filter((f) => (f.facilityId ? can(ctx, 'contracts', f.facilityId) : ctx.isAdmin)).length
  return { deletes, restores }
}
