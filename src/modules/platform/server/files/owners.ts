import { eq } from 'drizzle-orm'
import { tenants } from '@/db'
import type { DB } from '@/db/client'
import type { AccessContext, UsePermission } from '@/domain/access'
import { NotFoundError, ValidationError } from '@/domain/errors'
import { MAX_DOCUMENT_BYTES, MAX_EXPORT_BYTES, MAX_IMAGE_BYTES } from '../../domain/upload-limits'

export const OWNER_TYPES = [
  'tenant_document',
  'short_term_guest_document',
  'lease_photo',
  'handover_photo',
  'incident_photo',
  'task_photo',
  'maintenance_log_photo',
  'signed_contract',
  'signed_addendum',
  'advance_receipt',
  'payment_request',
  'attendance_request',
  'template',
  'export',
] as const
export type OwnerType = (typeof OWNER_TYPES)[number]

/** Nhóm quyền cần để thao tác với tệp của từng loại chủ sở hữu. `export` phụ thuộc loại giấy tờ gốc. */
export function fileAccessPermission(ownerType: OwnerType, meta?: { docType?: string } | null): UsePermission {
  switch (ownerType) {
    case 'tenant_document':
      return 'tenants'
    case 'lease_photo':
    case 'handover_photo':
    case 'signed_contract':
    case 'signed_addendum':
      return 'contracts'
    case 'short_term_guest_document':
      return 'tenants'
    case 'incident_photo':
      return 'incidents'
    case 'task_photo':
      return 'tasks'
    case 'maintenance_log_photo':
      return 'maintenance'
    case 'template':
      return 'templates'
    case 'advance_receipt':
      return 'hr_payroll'
    case 'payment_request':
      return 'payments'
    case 'attendance_request':
      return 'hr_attendance'
    case 'export':
      return meta?.docType?.startsWith('invoice') || meta?.docType === 'receipt' ? 'invoices' : 'contracts'
  }
}

/** Cơ sở của chủ sở hữu (null = không thuộc cơ sở nào, vd. mẫu giấy tờ). Không tồn tại → NotFoundError. */
export type OwnerResolver = (
  db: Pick<DB, 'select'>,
  ownerId: string,
) => Promise<{
  facilityId: string | null
  permission?: UsePermission
  isReceipt?: boolean
  locked?: boolean
  /** Luật riêng theo bản ghi (người lập, trạng thái…): có thì thay cho kiểm nhóm quyền. */
  allows?: (ctx: AccessContext, write: boolean) => boolean | Promise<boolean>
  /** Luật riêng cho xoá tệp, khi người thêm được tệp chưa chắc xoá được. */
  allowsDelete?: (ctx: AccessContext) => boolean
}>

const resolvers: Partial<Record<OwnerType, OwnerResolver>> = {
  tenant_document: async (db, id) => {
    const [t] = await db.select({ f: tenants.homeFacilityId }).from(tenants).where(eq(tenants.id, id))
    if (!t) throw new NotFoundError()
    return { facilityId: t.f }
  },
  template: async () => ({ facilityId: null }),
  // bản xuất: thử lần lượt các resolver mà từng module đăng ký (hợp đồng, bàn giao, hoá đơn…)
  export: async (db, id) => {
    for (const { resolver, permission } of exportResolvers) {
      try {
        return { ...(await resolver(db, id)), permission }
      } catch (e) {
        if (!(e instanceof NotFoundError)) throw e
      }
    }
    throw new NotFoundError()
  },
}
const exportResolvers: { permission: UsePermission; resolver: OwnerResolver }[] = []

/** Module nào xuất giấy tờ thì đăng ký cách tìm cơ sở của thực thể gốc (ownerId của bản xuất). */
export function registerExportOwnerResolver(permission: 'contracts' | 'invoices', resolver: OwnerResolver) {
  exportResolvers.push({ permission, resolver })
}

/** Các module sau (hợp đồng, bàn giao, sự cố, xuất giấy tờ) đăng ký cách tìm cơ sở của chủ sở hữu tệp. */
export function registerOwnerResolver(type: OwnerType, resolver: OwnerResolver) {
  resolvers[type] = resolver
}

export async function resolveOwner(db: Pick<DB, 'select'>, type: OwnerType, ownerId: string) {
  const r = resolvers[type]
  if (!r) throw new ValidationError('Loại tệp chưa được hỗ trợ')
  return r(db, ownerId)
}

const IMAGE = ['image/webp', 'image/jpeg', 'image/png']
const DOCX = ['application/vnd.openxmlformats-officedocument.wordprocessingml.document']
const PDF = ['application/pdf']

/** Loại tệp không thuộc cơ sở nào: chỉ kiểm nhóm quyền. */
export const FACILITYLESS_OWNERS: OwnerType[] = ['template', 'advance_receipt', 'payment_request', 'attendance_request']

export const IMAGE_OWNERS: OwnerType[] = [
  'tenant_document',
  'short_term_guest_document',
  'lease_photo',
  'handover_photo',
  'incident_photo',
  'task_photo',
  'maintenance_log_photo',
  'advance_receipt',
  'attendance_request',
]

export const ALLOWED_TYPES: Record<OwnerType, { types: string[]; message: string; maxBytes: number }> = {
  tenant_document: { types: IMAGE, message: 'Chỉ nhận ảnh (WebP, JPEG hoặc PNG)', maxBytes: MAX_IMAGE_BYTES },
  short_term_guest_document: { types: IMAGE, message: 'Chỉ nhận ảnh (WebP, JPEG hoặc PNG)', maxBytes: MAX_IMAGE_BYTES },
  lease_photo: { types: IMAGE, message: 'Chỉ nhận ảnh (WebP, JPEG hoặc PNG)', maxBytes: MAX_IMAGE_BYTES },
  handover_photo: { types: IMAGE, message: 'Chỉ nhận ảnh (WebP, JPEG hoặc PNG)', maxBytes: MAX_IMAGE_BYTES },
  incident_photo: { types: IMAGE, message: 'Chỉ nhận ảnh (WebP, JPEG hoặc PNG)', maxBytes: MAX_IMAGE_BYTES },
  task_photo: { types: IMAGE, message: 'Chỉ nhận ảnh (WebP, JPEG hoặc PNG)', maxBytes: MAX_IMAGE_BYTES },
  maintenance_log_photo: { types: IMAGE, message: 'Chỉ nhận ảnh (WebP, JPEG hoặc PNG)', maxBytes: MAX_IMAGE_BYTES },
  signed_contract: { types: [...PDF, ...IMAGE], message: 'Chỉ nhận PDF hoặc ảnh', maxBytes: MAX_DOCUMENT_BYTES },
  signed_addendum: { types: [...PDF, ...IMAGE], message: 'Chỉ nhận PDF hoặc ảnh', maxBytes: MAX_DOCUMENT_BYTES },
  advance_receipt: { types: IMAGE, message: 'Chỉ nhận ảnh (WebP, JPEG hoặc PNG)', maxBytes: MAX_IMAGE_BYTES },
  payment_request: { types: [...PDF, ...IMAGE], message: 'Chỉ nhận PDF hoặc ảnh', maxBytes: MAX_DOCUMENT_BYTES },
  attendance_request: { types: IMAGE, message: 'Chỉ nhận ảnh (WebP, JPEG hoặc PNG)', maxBytes: MAX_IMAGE_BYTES },
  template: { types: DOCX, message: 'Chỉ nhận file Word (.docx)', maxBytes: MAX_DOCUMENT_BYTES },
  export: { types: [...DOCX, ...PDF, 'image/png'], message: 'Định dạng xuất không hợp lệ', maxBytes: MAX_EXPORT_BYTES },
}

export const EXT: Record<string, string> = {
  'image/webp': 'webp',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'application/pdf': 'pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
}
