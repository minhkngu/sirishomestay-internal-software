import { and, eq, or } from 'drizzle-orm'
import { tenants } from '@/db'
import type { DB } from '@/db/client'
import { can, facilityKey, type AccessContext } from '@/domain/access'
import { ValidationError } from '@/domain/errors'
import { normalizePhone } from '@/domain/phone'
import type { TenantKind } from '@/domain/tenant-kind'
import { assertTenantReadyForContract } from './service'

type Tenant = typeof tenants.$inferSelect

export type ImportCustomerRef = {
  /** Mã khách (UUID) đã xác nhận. */
  code?: string | null
  /** Loại giấy tờ, giúp tách hai số trùng giữa các loại khách. */
  kind?: TenantKind | null
  /** Số giấy tờ định danh mạnh: hộ chiếu, CCCD hoặc mã số thuế. */
  document?: string | null
  /** Chỉ để gợi ý, không bao giờ dùng để chọn người. */
  phone?: string | null
}

/** Lỗi gắn với một cột của dòng Excel (cột là khoá trường trong bản đồ cột). */
function rowError(field: string, message: string) {
  return new ValidationError(message, { [field]: message })
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const canUse = (ctx: AccessContext, t: Tenant) => can(ctx, 'import', facilityKey(t.homeFacilityId))
const hasDocument = (t: Tenant, doc: string) => [t.passportNumber, t.idNumber, t.taxCode].includes(doc)

/**
 * Chọn hồ sơ khách cho một dòng Excel bằng đúng quy tắc của biểu mẫu: mã khách trong phạm vi hoặc giấy tờ kèm loại.
 * Số điện thoại không chọn người; chỉ dùng để gợi ý mã khi dòng thiếu căn cứ. Hồ sơ ngoài phạm vi
 * không lộ ra (lỗi chung), nhiều kết quả hoặc hai căn cứ khác nhau đều là lỗi dòng, không bao giờ chọn dòng đầu.
 * `fields` đặt tên cột cho từng căn cứ để lỗi hiện đúng cột.
 */
export async function resolveCustomerForImport(
  db: Pick<DB, 'select'>,
  ctx: AccessContext,
  ref: ImportCustomerRef,
  fields: { code: string; document: string; kind: string; phone: string },
  opts: { forContract?: boolean } = {},
): Promise<Tenant> {
  const code = ref.code?.trim() || null
  const document = ref.document?.trim() || null
  let byCode: Tenant | null = null
  if (code) {
    if (!UUID.test(code)) throw rowError(fields.code, 'Mã khách không hợp lệ')
    const [t] = await db.select().from(tenants).where(eq(tenants.id, code)).for('update')
    // Mã không tồn tại hoặc ngoài phạm vi: cùng một thông báo, không lộ hồ sơ của cơ sở khác.
    if (!t || !canUse(ctx, t)) throw rowError(fields.code, 'Không tìm thấy khách với mã này trong phạm vi của bạn')
    byCode = t
  }
  let byDoc: Tenant | null = null
  if (document) {
    const hits = await db
      .select()
      .from(tenants)
      .where(
        and(
          or(eq(tenants.passportNumber, document), eq(tenants.idNumber, document), eq(tenants.taxCode, document)),
          ref.kind ? eq(tenants.kind, ref.kind) : undefined,
        ),
      )
      .limit(5)
    const usable = hits.filter((t) => canUse(ctx, t))
    if (usable.length === 0 || usable.length !== hits.length) {
      // Không có, hoặc có hồ sơ ngoài phạm vi lẫn trong kết quả: không chọn và không nói rõ lý do.
      if (!byCode)
        throw rowError(
          fields.document,
          'Không chọn được khách theo giấy tờ này trong phạm vi của bạn. Nhập khách trước hoặc dùng mã khách',
        )
    } else if (usable.length > 1) {
      throw rowError(
        fields.document,
        `Có ${usable.length} khách trùng giấy tờ này. Thêm cột loại khách hoặc dùng mã khách`,
      )
    } else {
      byDoc = usable[0]
      if (!byCode) {
        const [locked] = await db.select().from(tenants).where(eq(tenants.id, byDoc.id)).for('update')
        byDoc = locked
      }
    }
  }
  if (byCode && document && !hasDocument(byCode, document))
    throw rowError(fields.document, 'Mã khách và giấy tờ thuộc hai hồ sơ khác nhau, sửa lại một trong hai')
  if (byCode && byDoc && byCode.id !== byDoc.id)
    throw rowError(fields.document, 'Mã khách và giấy tờ thuộc hai hồ sơ khác nhau, sửa lại một trong hai')
  const chosen = byCode ?? byDoc
  if (!chosen) {
    const phone = ref.phone ? normalizePhone(String(ref.phone)) : null
    if (ref.phone && !phone) throw rowError(fields.phone, 'Số điện thoại khách không hợp lệ')
    let hint = ''
    if (phone) {
      const near = (await db.select().from(tenants).where(eq(tenants.phone, phone)).limit(8)).filter((t) =>
        canUse(ctx, t),
      )
      if (near.length) hint = ` Gợi ý theo số điện thoại (chưa xác nhận): ${near.map((t) => t.id).join(', ')}`
    }
    throw rowError(fields.code, `Cần mã khách hoặc loại và số giấy tờ của khách; số điện thoại chỉ để gợi ý.${hint}`)
  }
  if (opts.forContract) await assertTenantReadyForContract(db, chosen.id)
  return chosen
}
