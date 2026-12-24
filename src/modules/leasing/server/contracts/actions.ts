'use server'

import '@/modules/registrations'

import { revalidatePath } from 'next/cache'
import { after } from 'next/server'
import { db } from '@/db/client'
import { inSandboxRuntime } from '@/lib/action-runner'
import { toActionResult } from '@/lib/action-result'
import { getAccessContext, getStorage } from '@/modules/platform'
import { recordingContractBlocks } from '@/modules/tenants'
import { cancelDepositContract, createDepositContract, updateDepositContract, type DepositInput } from './deposits'
import { convertDepositToLease, createLease, updateLease, type LeaseInput } from './leases'
import { exportContract, setSignStatus, deleteContract, cleanupPendingContractFiles } from './lifecycle'
import type { SignStatus } from './shared'

const refresh = () => {
  revalidatePath('/contracts')
  revalidatePath('/facilities', 'layout')
  revalidatePath('/rooms', 'layout')
}

export async function createDepositContractAction(input: DepositInput) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const r = await createDepositContract(db, ctx, input)
    refresh()
    return { id: r.contract.id, warnings: r.warnings }
  })
}
export async function cancelDepositContractAction(id: string, outcome: 'forfeit' | 'refund') {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await cancelDepositContract(db, ctx, id, outcome)
    refresh()
    return {}
  })
}
/** Tạo lại bản PDF hợp đồng và biên bản bàn giao sau khi lưu; lỗi chỉ trả về cảnh báo, không làm hỏng việc đã lưu. */
export async function refreshContractDocumentsAction(leaseId: string) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const { syncContractDocuments } = await import('./documents')
    const r = await syncContractDocuments(db, ctx, getStorage(), leaseId)
    revalidatePath(`/contracts/${leaseId}`)
    return r
  })
}
/** Sau khi trả lời xong, tạo bản PDF cho hợp đồng vừa lưu (không làm chậm thao tác). */
function syncAfterResponse(leaseId: string) {
  if (inSandboxRuntime()) return // xem thử: không tạo tệp thật
  after(async () => {
    try {
      const ctx = await getAccessContext()
      const { syncContractDocuments } = await import('./documents')
      await syncContractDocuments(db, ctx, getStorage(), leaseId)
    } catch {
      /* bản PDF sẽ tạo lại ở lần lưu sau */
    }
  })
}
export async function createLeaseAction(input: LeaseInput) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const r = await recordingContractBlocks(db, ctx, () => createLease(db, ctx, input))
    refresh()
    syncAfterResponse(r.lease.id)
    return { id: r.lease.id, code: r.lease.code, handoverItems: r.handoverItems }
  })
}
export async function convertDepositToLeaseAction(depositId: string, input: LeaseInput) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const r = await recordingContractBlocks(db, ctx, () => convertDepositToLease(db, ctx, depositId, input))
    refresh()
    syncAfterResponse(r.lease.id)
    return { id: r.lease.id, code: r.lease.code, handoverItems: r.handoverItems }
  })
}
export async function setSignStatusAction(
  kind: 'lease' | 'deposit',
  id: string,
  status: SignStatus,
  signedFileId?: string,
) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await recordingContractBlocks(db, ctx, () => setSignStatus(db, ctx, kind, id, status, signedFileId))
    refresh()
    return {}
  })
}
export async function exportContractAction(
  kind: 'lease' | 'deposit',
  id: string,
  templateId?: string,
  format: 'docx' | 'pdf' = 'docx',
) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const r = await exportContract(db, ctx, getStorage(), kind, id, templateId, format)
    refresh()
    return r
  })
}

export async function updateLeaseAction(
  id: string,
  input: import('./lease-types').LeaseEditInput,
  confirmedSigned: boolean,
) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await recordingContractBlocks(db, ctx, () => updateLease(db, ctx, id, input, confirmedSigned))
    refresh()
    revalidatePath(`/contracts/${id}`)
    return {}
  })
}
export async function updateLeaseOccupantsAction(id: string, occupantIds: string[]) {
  const ctx = await getAccessContext()
  const { updateLeaseOccupants } = await import('./leases')
  return toActionResult(async () => {
    await updateLeaseOccupants(db, ctx, id, occupantIds)
    refresh()
    revalidatePath(`/contracts/${id}`)
    return {}
  })
}
export async function updateLeaseAssetsAction(id: string, changes: import('./leases').LeaseAssetChanges) {
  const ctx = await getAccessContext()
  const { updateLeaseAssets } = await import('./leases')
  return toActionResult(async () => {
    await updateLeaseAssets(db, ctx, id, changes)
    refresh()
    revalidatePath(`/contracts/${id}`)
    revalidatePath('/assets')
    return {}
  })
}
export async function updateDepositContractAction(id: string, input: DepositInput, confirmedSigned: boolean) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await updateDepositContract(db, ctx, id, input, confirmedSigned)
    refresh()
    revalidatePath(`/contracts/${id}`)
    return {}
  })
}
export async function deleteContractAction(
  kind: 'lease' | 'deposit',
  id: string,
  confirmed: boolean,
  paymentRemoval?: 'to_wallet' | 'mistake',
) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const result = await deleteContract(db, ctx, kind, id, confirmed, getStorage(), paymentRemoval)
    refresh()
    return result
  })
}

export async function retryContractFileCleanupAction() {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const { assertCanDelete } = await import('@/domain/access')
    assertCanDelete(ctx, 'contracts')
    const pendingFiles = await cleanupPendingContractFiles(db, getStorage(), ctx)
    refresh()
    return { pendingFiles }
  })
}

export async function quickContractDataAction(kind: 'lease' | 'deposit', id: string) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const { getLease } = await import('./lease-queries')
    const { getDepositContract } = await import('./deposits')
    const { listRooms } = await import('@/modules/facilities')
    const { listContractTenants, displayName } = await import('@/modules/tenants')
    const { getTerminationCheckoutAssets, listAddenda } = await import('../addenda/service')
    const { addendumFormData } = await import('../addenda/queries')
    const { latestExtensionReference } = await import('../../domain/extension-reference')
    const { listLeaseOccupants } = await import('./lease-queries')
    const { depositBalance } = await import('@/domain/deposit')
    const contract = kind === 'lease' ? await getLease(db, ctx, id) : await getDepositContract(db, ctx, id)
    const isActiveLease = kind === 'lease' && 'status' in contract && contract.status === 'active'
    const [allRooms, allTenants, form, checkoutAssets] = await Promise.all([
      listRooms(db, ctx, { includeInactive: true }),
      listContractTenants(db, ctx, null),
      isActiveLease ? addendumFormData(db, ctx, id) : null,
      isActiveLease ? getTerminationCheckoutAssets(db, ctx, id) : [],
    ])
    const currentDepositBalance =
      kind === 'lease'
        ? depositBalance(
            (contract as Awaited<ReturnType<typeof getLease>>).depositEntries.map((e) => ({
              id: e.id,
              date: e.date,
              type: e.type,
              amount: e.amount,
              status: e.status,
            })),
          )
        : 0
    const editContract =
      kind === 'lease'
        ? (() => {
            const l = contract as Awaited<ReturnType<typeof getLease>>
            return {
              kind: 'lease' as const,
              id: l.id,
              roomId: l.roomId,
              tenantId: l.tenantId,
              depositAmount: l.depositAmount,
              signStatus: l.signStatus,
              startDate: l.startDate,
              endDate: l.endDate,
              monthlyRent: l.monthlyRent,
              note: l.note,
            }
          })()
        : (() => {
            const c = contract as Awaited<ReturnType<typeof getDepositContract>>
            return {
              kind: 'deposit' as const,
              id: c.id,
              roomId: c.roomId,
              tenantId: c.tenantId,
              depositAmount: c.depositAmount,
              signStatus: c.signStatus,
              expectedMoveIn: c.expectedMoveIn,
              agreedRent: c.agreedRent,
            }
          })()
    const occupants =
      kind === 'lease'
        ? await listLeaseOccupants(db, ctx, contract.facilityId, [
            ...new Set([contract.tenantId, ...(contract as Awaited<ReturnType<typeof getLease>>).terms.occupantIds]),
          ])
        : []
    const people = allTenants.map((t) => ({
      id: t.id,
      name: displayName(t),
      idNumber: t.kind === 'company' ? t.taxCode : (t.idNumber ?? t.passportNumber),
      phone: t.phone,
      isCompany: t.kind === 'company',
    }))
    // Các mục sửa kèm theo hợp đồng thuê: dùng chung cho popup ở danh sách và ở trang chi tiết
    const extras =
      kind === 'lease'
        ? await (async () => {
            const l = contract as Awaited<ReturnType<typeof getLease>>
            const { can } = await import('@/domain/access')
            const { listInvoiceTemplates } = await import('@/modules/documents')
            const { listTemplates, isUsableTemplate } = await import('@/modules/documents')
            const billing = can(ctx, 'invoices', l.facilityId)
            const [templates, contractTemplates] = await Promise.all([
              listInvoiceTemplates(db, ctx),
              listTemplates(db, ctx, 'lease'),
            ])
            return {
              billing,
              signStatus: l.signStatus,
              signedFileId: l.signedFileId,
              invoiceTemplateId: l.invoiceTemplateId,
              contractTemplateId: l.contractTemplateId,
              contractTemplates: contractTemplates
                .filter(isUsableTemplate)
                .map((t) => ({ id: t.id, name: t.name, isDefault: t.isDefault })),
              invoiceTemplates: templates
                .filter((t) => t.kind === 'standard')
                .map((t) => ({ id: t.id, name: t.name, isDefault: t.isDefault })),
              depositEntries: l.depositEntries.map((e) => ({
                id: e.id,
                date: e.date,
                type: e.type,
                amount: e.amount,
                status: e.status,
              })),
            }
          })()
        : null
    const feeData =
      kind === 'lease'
        ? await (async () => {
            const l = contract as Awaited<ReturnType<typeof getLease>>
            const { listFeeTypes, listFeeTypePrices, listFeeUnits } = await import('@/modules/facilities')
            const { resolveFeePrice } = await import('../../domain/fee-price')
            const { can } = await import('@/domain/access')
            const { listLeaseMeterInitials } = await import('@/modules/meters')
            const [types, prices, units] = await Promise.all([
              listFeeTypes(db, ctx),
              listFeeTypePrices(db, ctx),
              listFeeUnits(db),
            ])
            const unitName = new Map(units.map((u) => [u.id, u.name]))
            const { meters, leaseFeeMeters, leaseFeeSnapshots, leases } = await import('@/db')
            const { and, eq, isNull, ne } = await import('drizzle-orm')
            const [meterRows, busyRows, links, initials] = await Promise.all([
              db
                .select({
                  id: meters.id,
                  utility: meters.utility,
                  name: meters.name,
                  code: meters.code,
                  serial: meters.serial,
                })
                .from(meters)
                .where(and(eq(meters.roomId, l.roomId), isNull(meters.removedOn))),
              // Đồng hồ đang gắn phí của hợp đồng đang chạy khác mới coi là bận; đồng hồ của chính hợp đồng này vẫn chọn lại được
              db
                .select({ meterId: leaseFeeMeters.meterId })
                .from(leaseFeeMeters)
                .innerJoin(leaseFeeSnapshots, eq(leaseFeeSnapshots.id, leaseFeeMeters.leaseFeeId))
                .innerJoin(leases, eq(leases.id, leaseFeeSnapshots.leaseId))
                .where(and(eq(leases.status, 'active'), ne(leases.id, l.id))),
              db
                .select({ leaseFeeId: leaseFeeMeters.leaseFeeId, meterId: leaseFeeMeters.meterId })
                .from(leaseFeeMeters)
                .innerJoin(leaseFeeSnapshots, eq(leaseFeeSnapshots.id, leaseFeeMeters.leaseFeeId))
                .where(eq(leaseFeeSnapshots.leaseId, l.id)),
              listLeaseMeterInitials(db, ctx, l.id),
            ])
            const busyIds = new Set(busyRows.map((r) => r.meterId))
            const linkOf = new Map(links.map((r) => [r.leaseFeeId, r.meterId]))
            const meterLabels = new Map(
              meterRows.map((m) => [
                m.id,
                `${m.name || (m.utility === 'electric' ? 'Điện' : m.utility === 'water' ? 'Nước' : 'Đồng hồ')}${m.code ? ` · ${m.code}` : ''}${m.serial ? ` · ${m.serial}` : ''}`,
              ]),
            )
            const roomMeters = meterRows.map((m) => ({
              id: m.id,
              label: meterLabels.get(m.id)!,
              busy: busyIds.has(m.id),
            }))
            const canEditMeters = can(ctx, 'meters', l.facilityId)
            return {
              editable: true,
              units: units.map((u) => ({ id: u.id, name: u.name })),
              current: l.fees.map((f) => {
                const meterId = canEditMeters && f.leaseFeeId ? (linkOf.get(f.leaseFeeId) ?? null) : null
                const opening = canEditMeters && f.leaseFeeId ? (initials[f.leaseFeeId] ?? null) : null
                return {
                  leaseFeeId: f.leaseFeeId ?? null,
                  feeTypeId: f.feeTypeId,
                  name: f.name,
                  unit: f.unit,
                  unitPrice: f.unitPrice,
                  quantitySource: f.quantitySource ?? 'legacy_fixed',
                  quantity: f.quantity,
                  meterId,
                  meterLabel: meterId ? (meterLabels.get(meterId) ?? null) : null,
                  opening: opening
                    ? { readingId: opening.readingId, value: opening.value, readOn: opening.readOn }
                    : null,
                }
              }),
              canEditMeters,
              options: types.map((t) => ({
                id: t.id,
                name: t.name,
                unit: unitName.get(t.unitId) ?? '',
                price: resolveFeePrice(t.defaultPrice, prices[t.id] ?? {}, l.facilityId),
                meter: t.quantityFrom === 'meter',
                source: (t.quantityFrom === 'manual' ? 'legacy_fixed' : t.quantityFrom) as
                  'occupants' | 'room' | 'meter' | 'period_input' | 'legacy_fixed',
              })),
              roomMeters,
            }
          })()
        : null
    const { listFacilities } = await import('@/modules/facilities')
    const facility = (await listFacilities(db, ctx)).find((f) => f.id === contract.facilityId)
    const assetData =
      kind === 'lease'
        ? await (async () => {
            const { can } = await import('@/domain/access')
            if (!can(ctx, 'assets', contract.facilityId)) return null
            const { listAssets } = await import('@/modules/assets')
            const all = await listAssets(db, ctx, { facilityId: contract.facilityId })
            const room = (contract as Awaited<ReturnType<typeof getLease>>).roomId
            const pick = (a: (typeof all)[number]) => ({
              id: a.id,
              code: a.code,
              name: a.name,
              model: a.model,
              condition: a.condition,
              where:
                a.locationKind === 'room'
                  ? 'Phòng khác'
                  : a.locationKind === 'warehouse'
                    ? 'Kho'
                    : a.locationKind === 'common'
                      ? 'Khu chung'
                      : 'Chưa gán',
            })
            return {
              inRoom: all.filter((a) => a.locationKind === 'room' && a.locationId === room).map(pick),
              available: all.filter((a) => !(a.locationKind === 'room' && a.locationId === room)).map(pick),
            }
          })()
        : null
    // Phụ lục gia hạn mới nhất: form Sửa hợp đồng cảnh báo đỏ khi giá trị đang nhập khác phụ lục
    const extensionReference = kind === 'lease' ? latestExtensionReference(await listAddenda(db, ctx, id)) : null
    return {
      assetData,
      extensionReference,
      facility: { id: contract.facilityId, name: facility?.name ?? '' },
      feeData,
      extras,
      occupants,
      people,
      contract: editContract,
      rooms: allRooms.filter((r) => r.facilityId === contract.facilityId).map((r) => ({ id: r.id, label: r.code })),
      tenants: allTenants.map((t) => ({ id: t.id, label: displayName(t) })),
      form: form
        ? {
            startDate: form.startDate,
            endDate: form.endDate,
            finalInvoiceExists: form.finalInvoiceExists,
            monthlyRent: form.monthlyRent,
            depositAmount: form.depositAmount,
            today: form.today,
            meters: form.meters,
            terminationMeters: form.terminationMeters,
            currentRoomId: form.currentRoomId,
            freeRooms: form.freeRooms,
            checkoutAssets,
            depositBalance: currentDepositBalance,
          }
        : null,
    }
  })
}

export async function previewContractRestoreAction(kind: 'lease' | 'deposit', id: string) {
  const ctx = await getAccessContext()
  const { previewContractRestore } = await import('./restore')
  return toActionResult(() => previewContractRestore(db, ctx, kind, id))
}

export async function restoreContractAction(kind: 'lease' | 'deposit', id: string, token: string) {
  const ctx = await getAccessContext()
  const { restoreContract } = await import('./restore')
  return toActionResult(async () => {
    const result = await restoreContract(db, ctx, kind, id, token, getStorage())
    refresh()
    return result
  })
}

export async function retryRestoredFileCleanupAction() {
  const ctx = await getAccessContext()
  const { cleanupPendingRestoredFiles } = await import('./restore')
  return toActionResult(async () => {
    const pendingFiles = await cleanupPendingRestoredFiles(db, ctx, getStorage())
    refresh()
    return { pendingFiles }
  })
}
