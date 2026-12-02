import { can, facilityKey, type AccessContext } from '@/domain/access'

function maskNumber(v: string | null): string | null {
  if (!v) return v
  return '•••••' + v.slice(-4)
}

/** Người không có nhóm `tenants` chỉ thấy 4 số cuối của passport/CCCD. */
export function maskTenant<
  T extends { homeFacilityId: string | null; passportNumber: string | null; idNumber: string | null },
>(t: T, ctx: AccessContext): T {
  if (can(ctx, 'tenants', facilityKey(t.homeFacilityId))) return t
  return { ...t, passportNumber: maskNumber(t.passportNumber), idNumber: maskNumber(t.idNumber) }
}

/** Ghi nhận những khách có số giấy tờ đầy đủ trong bản xuất để kiểm lại quyền khi tải. */
export function documentIdentity(ctx: AccessContext) {
  const tenantIds = new Set<string>()
  const tenantsByNumber = new Map<string, Set<string>>()
  function number(t: {
    id: string
    homeFacilityId: string | null
    kind: string
    idNumber: string | null
    passportNumber: string | null
  }) {
    const raw = t.kind === 'foreign' ? t.passportNumber : t.idNumber
    if (!raw) return raw
    if (!can(ctx, 'tenants', facilityKey(t.homeFacilityId))) return maskNumber(raw)
    const ids = tenantsByNumber.get(raw) ?? new Set<string>()
    ids.add(t.id)
    tenantsByNumber.set(raw, ids)
    return raw
  }
  function onField(key: string, value: string) {
    if (!['so_giay_to', 'giay_to', 'giay_to_ben_chuyen', 'giay_to_ben_nhan'].includes(key)) return
    for (const id of tenantsByNumber.get(value) ?? []) tenantIds.add(id)
  }
  return { number, tenantIds, onField }
}
