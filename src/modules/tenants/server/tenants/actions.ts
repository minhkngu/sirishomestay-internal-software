'use server'

import '@/modules/registrations'

import { revalidatePath } from 'next/cache'
import { db } from '@/db/client'
import { getAccessContext } from '@/modules/platform'
import { toActionResult } from '@/lib/action-result'
import { assertCan, facilityKey } from '@/domain/access'
import { archiveTenant, createTenant, deleteTenants, getTenant, updateTenant } from './service'

export async function createTenantAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const t = await createTenant(db, ctx, input)
    revalidatePath('/tenants')
    return { id: t.id }
  })
}

export async function updateTenantAction(id: string, input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await updateTenant(db, ctx, id, input)
    revalidatePath('/tenants')
    return { id }
  })
}

/** Lấy hồ sơ để bổ sung ngay từ form hợp đồng; chỉ người sửa được hồ sơ này mới nhận dữ liệu đầy đủ. */
export async function getTenantForFixAction(id: string) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const t = await getTenant(db, ctx, id)
    assertCan(ctx, 'tenants', facilityKey(t.homeFacilityId))
    return t
  })
}

export async function archiveTenantAction(id: string, archived: boolean) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await archiveTenant(db, ctx, id, archived)
    revalidatePath('/tenants')
    revalidatePath(`/tenants/${id}`)
    return { id }
  })
}

export async function deleteTenantAction(id: string) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await deleteTenants(db, ctx, [id])
    revalidatePath('/tenants')
    return { id }
  })
}

export async function deleteTenantsAction(ids: string[]) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const count = await deleteTenants(db, ctx, ids)
    revalidatePath('/tenants')
    return { count }
  })
}
