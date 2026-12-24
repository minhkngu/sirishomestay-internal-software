import { and, eq } from 'drizzle-orm'
import { facilities, rooms, tenants } from '@/db'
import type { DB } from '@/db/client'
import { assertCan, can, facilityKey, type AccessContext } from '@/domain/access'
import { todayVN } from '@/domain/dates'
import { ValidationError } from '@/domain/errors'
import { recordAudit } from '@/modules/platform'
import { findDuplicateField, tenantSearchText, toTenantRow } from '@/modules/tenants'
import type { Tenant } from '@/modules/tenants'
import type { ImportTarget } from '../../domain/targets'
import { createDefaultMeters } from '@/modules/meters'
import { applyOpsRows } from './ops'
import { OPS_TARGETS, type ImportError, type NormalizedRow, type OpsTarget } from './validate'

const DUP_FIELD_MSG: Record<string, string> = {
  passportNumber: 'Số passport đã tồn tại',
  idNumber: 'Số CCCD đã tồn tại',
  taxCode: 'Mã số thuế đã tồn tại',
}

/** Báo các dòng khách trỏ tới mã cơ sở chưa tồn tại (dùng ở bước xem trước). */
export async function findMissingFacilities(db: DB, ctx: AccessContext, rows: NormalizedRow[]): Promise<ImportError[]> {
  const known = new Set(
    (await db.select({ id: facilities.id, code: facilities.code }).from(facilities))
      .filter((f) => can(ctx, 'import', f.id))
      .map((f) => f.code),
  )
  const out: ImportError[] = []
  for (const r of rows) {
    if ((r.target !== 'rooms' || !ctx.isAdmin) && !known.has(r.facilityCode)) {
      out.push({ row: r.row, field: 'facilityCode', message: `Không tìm thấy cơ sở "${r.facilityCode}"` })
    }
  }
  return out
}

type TenantRow = ReturnType<typeof toTenantRow>

function mainKey(row: TenantRow): string {
  return `${row.kind}:${row.passportNumber ?? row.idNumber ?? row.taxCode ?? ''}`
}

const MAIN_FIELD = { foreign: 'passportNumber', vietnamese: 'idNumber', company: 'taxCode' } as const
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Tìm khách đã có theo mã khách hoặc giấy tờ chính (passport / CCCD / MST). Số điện thoại KHÔNG dùng để gộp.
 * Hồ sơ ngoài phạm vi nhập không lộ chi tiết: dòng báo lỗi chung, người có quyền xử lý. Mã khách và giấy tờ
 * thuộc hai hồ sơ khác nhau, hoặc mã trỏ tới hồ sơ khác loại, là lỗi dòng.
 */
async function resolveTenant(
  db: Pick<DB, 'select'>,
  ctx: AccessContext,
  row: TenantRow,
  customerCode?: string,
): Promise<{ existing?: Tenant; conflict?: { field: string; message: string } }> {
  const mainField = MAIN_FIELD[row.kind as keyof typeof MAIN_FIELD] ?? 'idNumber'
  let cond
  if (row.kind === 'foreign' && row.passportNumber)
    cond = and(eq(tenants.kind, 'foreign'), eq(tenants.passportNumber, row.passportNumber))
  else if (row.kind === 'vietnamese' && row.idNumber)
    cond = and(eq(tenants.kind, 'vietnamese'), eq(tenants.idNumber, row.idNumber))
  else if (row.kind === 'company' && row.taxCode)
    cond = and(eq(tenants.kind, 'company'), eq(tenants.taxCode, row.taxCode))
  let [existing] = cond ? await db.select().from(tenants).where(cond) : []
  const inScope = (t: Tenant) => can(ctx, 'import', facilityKey(t.homeFacilityId))
  if (existing && !inScope(existing))
    return { conflict: { field: mainField, message: 'Giấy tờ này cần đối chiếu, chưa ghi được dòng này' } }
  if (customerCode) {
    if (!UUID.test(customerCode)) return { conflict: { field: 'customerCode', message: 'Mã khách không hợp lệ' } }
    const [byCode] = await db.select().from(tenants).where(eq(tenants.id, customerCode))
    if (!byCode || !inScope(byCode))
      return {
        conflict: { field: 'customerCode', message: 'Không tìm thấy khách với mã này trong phạm vi của bạn' },
      }
    if (existing && existing.id !== byCode.id)
      return {
        conflict: {
          field: 'customerCode',
          message: 'Mã khách và giấy tờ thuộc hai hồ sơ khác nhau, sửa lại một trong hai',
        },
      }
    if (byCode.kind !== row.kind && byCode.kind !== 'unclassified')
      return { conflict: { field: 'kind', message: 'Loại khách khác với hồ sơ có mã này' } }
    existing = byCode
  }
  const dup = await findDuplicateField(db, row, existing?.id)
  if (dup) return { existing, conflict: { field: dup, message: DUP_FIELD_MSG[dup] } }
  return { existing }
}

/** Xem trước: báo trùng với CSDL và trùng giữa các dòng trong file (không ghi gì). */
export async function findImportConflicts(db: DB, ctx: AccessContext, rows: NormalizedRow[]): Promise<ImportError[]> {
  const facByCode = new Map((await db.select().from(facilities)).map((f) => [f.code, f.id]))
  const out: ImportError[] = []
  const seenMain = new Map<string, string>()
  for (const r of rows) {
    if (r.target !== 'tenants') continue
    const fid = facByCode.get(r.facilityCode)
    if (!fid) continue
    const row = toTenantRow({ ...r.data, homeFacilityId: fid })
    assertCan(ctx, 'import', fid)
    const { conflict } = await resolveTenant(db, ctx, row, r.customerCode)
    if (conflict) {
      out.push({ row: r.row, field: conflict.field, message: conflict.message })
      continue
    }
    const key = mainKey(row)
    const ownerOfMain = seenMain.get(key)
    if (ownerOfMain && row.phone && ownerOfMain !== row.phone) {
      // cùng một giấy tờ nhưng số điện thoại khác nhau giữa các dòng: dòng sau sẽ ghi đè, báo để người dùng biết
      out.push({ row: r.row, field: 'passportNumber', message: 'Giấy tờ trùng với một dòng khác trong file' })
      continue
    }
    if (row.phone) seenMain.set(key, row.phone)
  }
  return out
}

/** Nhập trong một transaction, upsert idempotent. Chỉ nhóm `import`. */
export async function runImport(
  db: DB,
  ctx: AccessContext,
  target: ImportTarget,
  rowsIn: NormalizedRow[],
): Promise<{ created: number; updated: number }> {
  assertCan(ctx, 'import')
  return db.transaction(async (tx) => {
    let created = 0
    let updated = 0
    if ((OPS_TARGETS as string[]).includes(target)) {
      const res = await applyOpsRows(
        tx as unknown as DB,
        ctx,
        rowsIn.filter((r): r is Extract<NormalizedRow, { target: OpsTarget }> => r.target === target),
      )
      if (res.errors.length) throw new ValidationError(`Dòng ${res.errors[0].row}: ${res.errors[0].message}`)
      await recordAudit(tx, ctx, {
        action: 'import',
        entity: `import_${target}`,
        summary: 'Nhập dữ liệu từ Excel',
        after: { created: res.created, updated: res.updated, rows: rowsIn.length },
      })
      return { created: res.created, updated: res.updated }
    }
    const facByCode = new Map((await tx.select().from(facilities)).map((f) => [f.code, f]))

    for (const r of rowsIn) {
      if (r.target === 'rooms' && target === 'rooms') {
        let fac = facByCode.get(r.facilityCode)
        assertCan(ctx, 'import', facilityKey(fac?.id ?? null))
        if (!fac) {
          ;[fac] = await tx
            .insert(facilities)
            .values({ code: r.facilityCode, name: r.facilityName ?? r.facilityCode })
            .returning()
          facByCode.set(r.facilityCode, fac)
          await recordAudit(tx, ctx, {
            action: 'create',
            entity: 'facility',
            summary: 'Tạo cơ sở',
            entityId: fac.id,
            facilityId: fac.id,
            after: fac,
          })
        }
        const d = r.data
        const patch = {
          floor: d.floor ?? null,
          roomType: d.roomType ?? null,
          areaM2: d.areaM2?.toString() ?? null,
          listPrice: d.listPrice ?? null,
          capacity: d.capacity ?? null,
        }
        const [existing] = await tx
          .select()
          .from(rooms)
          .where(and(eq(rooms.facilityId, fac.id), eq(rooms.code, d.code)))
        if (!existing) {
          const [room] = await tx
            .insert(rooms)
            .values({ facilityId: fac.id, code: d.code, ...patch })
            .returning()
          await createDefaultMeters(tx, [room.id], todayVN())
          await recordAudit(tx, ctx, {
            action: 'create',
            entity: 'room',
            summary: 'Tạo phòng',
            entityId: room.id,
            facilityId: fac.id,
            after: room,
          })
          created++
        } else {
          const changes = Object.fromEntries(
            Object.entries(patch).filter(
              ([k, v]) => v !== null && String(existing[k as keyof typeof existing]) !== String(v),
            ),
          )
          if (Object.keys(changes).length) {
            const [after] = await tx
              .update(rooms)
              .set({ ...changes, updatedAt: new Date() })
              .where(eq(rooms.id, existing.id))
              .returning()
            await recordAudit(tx, ctx, {
              action: 'update',
              entity: 'room',
              summary: 'Sửa phòng',
              entityId: existing.id,
              facilityId: fac.id,
              before: existing,
              after,
            })
            updated++
          }
        }
      } else if (r.target === 'tenants' && target === 'tenants') {
        const fac = facByCode.get(r.facilityCode)
        if (!fac) throw new ValidationError(`Dòng ${r.row}: Không tìm thấy cơ sở "${r.facilityCode}"`)
        assertCan(ctx, 'import', fac.id)
        const row = toTenantRow({ ...r.data, homeFacilityId: fac.id })
        const { existing, conflict } = await resolveTenant(tx, ctx, row, r.customerCode)
        if (conflict)
          throw new ValidationError(`Dòng ${r.row}: ${conflict.message}`, { [conflict.field]: conflict.message })
        // Khoá hồ sơ đích rồi mới ghi: hồ sơ đổi giữa xem trước và ghi sẽ được đọc lại ở đây.
        if (existing) await tx.select({ id: tenants.id }).from(tenants).where(eq(tenants.id, existing.id)).for('update')

        if (!existing) {
          const [t] = await tx.insert(tenants).values(row).returning()
          await recordAudit(tx, ctx, {
            action: 'create',
            entity: 'tenant',
            summary: 'Tạo khách thuê',
            entityId: t.id,
            facilityId: t.homeFacilityId ?? undefined,
            after: t,
          })
          created++
        } else {
          const { searchText, ...cols } = row
          const changed = Object.entries(cols).some(([k, v]) => (existing as Record<string, unknown>)[k] !== v)
          if (changed) {
            const [after] = await tx
              .update(tenants)
              // cột liên hệ không có trong tệp: giữ nguyên và vẫn tìm được theo nick đang lưu
              .set({
                ...cols,
                searchText: existing.contactHandle
                  ? tenantSearchText({ ...cols, contactHandle: existing.contactHandle })
                  : searchText,
                updatedAt: new Date(),
              })
              .where(eq(tenants.id, existing.id))
              .returning()
            await recordAudit(tx, ctx, {
              action: 'update',
              entity: 'tenant',
              summary: 'Sửa khách thuê',
              entityId: existing.id,
              facilityId: after.homeFacilityId ?? undefined,
              before: existing,
              after,
            })
            updated++
          }
        }
      }
    }
    await recordAudit(tx, ctx, {
      action: 'import',
      entity: `import_${target}`,
      summary: 'Nhập dữ liệu từ Excel',
      after: { created, updated, rows: rowsIn.length },
    })
    return { created, updated }
  })
}
