import { and, asc, eq, inArray, isNotNull } from 'drizzle-orm'
import { files, tenants } from '@/db'
import type { DB } from '@/db/client'
import {
  assertCan,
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
import { ALLOWED_TYPES, EXT, IMAGE_OWNERS, fileAccessPermission, resolveOwner, type OwnerType } from './owners'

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
  const { facilityId, permission } = await resolveOwner(db, req.ownerType, req.ownerId)
  assertCan(
    ctx,
    permission ?? fileAccessPermission(req.ownerType, req.meta),
    req.ownerType === 'template' ? undefined : facilityKey(facilityId),
  )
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

async function loadFile(db: Pick<DB, 'select'>, ctx: AccessContext, fileId: string) {
  const [f] = await db.select().from(files).where(eq(files.id, fileId))
  if (!f || f.ownerType === 'pending_contract_delete' || f.ownerType === 'pending_contract_restore')
    throw new NotFoundError()
  const ownerType = f.ownerType as OwnerType
  const meta = f.meta as { docType?: string; identityTenantIds?: string[] } | null
  const resolved =
    ownerType === 'tenant_document' ||
    ownerType === 'short_term_guest_document' ||
    (ownerType === 'export' && (!meta?.docType || (!ctx.isAdmin && !Array.isArray(meta.identityTenantIds))))
      ? await resolveOwner(db, ownerType, f.ownerId)
      : null
  const facilityId = resolved ? resolved.facilityId : f.facilityId
  const permission = resolved?.permission ?? fileAccessPermission(ownerType, meta)
  assertCan(ctx, permission, ownerType === 'template' ? undefined : facilityKey(facilityId))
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
  return { row: { ...f, facilityId }, permission }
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
    if (f.ownerType === 'lease_photo') {
      if (!storage) throw new ValidationError('Không thể kiểm tra ảnh')
      const main = await storage.read(f.storageKey)
      if (main.byteLength > ALLOWED_TYPES.lease_photo.maxBytes) throw new ValidationError('Ảnh vượt quá 2 MiB')
      const thumb = f.thumbKey ? await storage.read(f.thumbKey) : null
      if (!thumb || thumb.byteLength > ALLOWED_TYPES.lease_photo.maxBytes)
        throw new ValidationError('Ảnh vượt quá 2 MiB')
    }
    const [after] = await tx
      .update(files)
      .set({ confirmedAt: new Date(), updatedAt: new Date() })
      .where(eq(files.id, fileId))
      .returning()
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
  const { facilityId, permission } = await resolveOwner(db, ownerType, ownerId)
  assertCan(
    ctx,
    permission ?? fileAccessPermission(ownerType),
    ownerType === 'template' ? undefined : facilityKey(facilityId),
  )
  return db
    .select()
    .from(files)
    .where(and(eq(files.ownerType, ownerType), eq(files.ownerId, ownerId), isNotNull(files.confirmedAt)))
    .orderBy(asc(files.createdAt))
}

export async function deleteFile(db: DB, ctx: AccessContext, storage: StorageAdapter, fileId: string): Promise<void> {
  const { row: f, permission } = await loadFile(db, ctx, fileId)
  if (DELETE_PERMISSION_OF[permission]) assertCanDelete(ctx, permission, facilityKey(f.facilityId))
  await db.transaction(async (tx) => {
    await tx.delete(files).where(eq(files.id, fileId))
    await recordAudit(tx, ctx, {
      action: 'delete',
      entity: 'file',
      entityId: fileId,
      facilityId: f.facilityId ?? undefined,
      summary: `Xoá tệp ${f.name || f.ownerType}`,
      before: { ownerType: f.ownerType, ownerId: f.ownerId, name: f.name },
    })
  })
  await storage.delete(f.storageKey)
  if (f.thumbKey) await storage.delete(f.thumbKey)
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
  const { row: f } = await loadFile(db, ctx, fileId)
  if (!f.confirmedAt) throw new NotFoundError()
  return storage.createDownloadUrl(
    thumb && f.thumbKey ? f.thumbKey : f.storageKey,
    300,
    f.ownerType === 'export' && !thumb && !(inline && f.contentType === 'application/pdf') ? f.name : undefined,
  )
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
