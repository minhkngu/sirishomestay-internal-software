import { PageHeader } from '@/components/list/page-header'
import Link from 'next/link'
import { buttonVariants } from '@/components/ui/button'
import { db } from '@/db/client'
import { can, canDelete, assertCanView } from '@/domain/access'
import { getAccessContext, getSettings } from '@/modules/platform'
import { listFacilities, listRooms } from '@/modules/facilities'
import { listDepositContracts, listLeases } from '@/modules/leasing'
import { countOpenReviewItems, searchTenants } from '@/modules/tenants'
import { TenantList } from '@/modules/tenants/ui'
import { notFound } from 'next/navigation'

export default async function TenantsPage() {
  const ctx = await getAccessContext()
  try {
    assertCanView(ctx, 'tenants')
  } catch {
    notFound()
  }
  // Nạp đủ danh sách trong quyền một lần; lọc, tìm và phân trang làm ở trình duyệt
  const [facs, list, settings, activeLeases, pendingDeposits, allRooms, reviewCount] = await Promise.all([
    listFacilities(db, ctx),
    searchTenants(db, ctx, { limit: null }),
    getSettings(db),
    listLeases(db, ctx, { status: 'active' }),
    listDepositContracts(db, ctx, { status: 'pending' }),
    listRooms(db, ctx, {}),
    can(ctx, 'tenants') ? countOpenReviewItems(db, ctx) : Promise.resolve(0),
  ])
  // Phòng đang thuê và phòng đang cọc của từng khách
  const roomsByTenant: Record<string, { id: string; code: string; facilityId: string }[]> = {}
  for (const l of activeLeases)
    (roomsByTenant[l.tenantId] ??= []).push({ id: l.roomId, code: l.roomCode, facilityId: l.facilityId })
  const depositsByTenant: Record<string, { id: string; code: string; facilityId: string }[]> = {}
  for (const d of pendingDeposits)
    (depositsByTenant[d.tenantId] ??= []).push({ id: d.roomId, code: d.roomCode, facilityId: d.facilityId })
  return (
    <div className="space-y-4">
      <PageHeader
        title="Khách thuê"
        action={
          <>
            {can(ctx, 'tenants') && (
              <Link href="/tenants/review" className={buttonVariants({ variant: 'outline' })}>
                Cần đối chiếu{reviewCount > 0 ? ` (${reviewCount})` : ''}
              </Link>
            )}
            <Link data-add href="/tenants/new" className={buttonVariants()}>
              Thêm khách
            </Link>
          </>
        }
      />
      <TenantList
        tenants={list}
        facilities={facs.map((f) => ({ id: f.id, name: f.name }))}
        visaWarningDays={settings.visaWarningDays}
        rooms={allRooms.map((r) => ({ id: r.id, code: r.code, facilityId: r.facilityId }))}
        roomsByTenant={roomsByTenant}
        depositsByTenant={depositsByTenant}
        deleteFacilityIds={facs.filter((f) => canDelete(ctx, 'tenants', f.id)).map((f) => f.id)}
        canDeleteGlobal={ctx.isAdmin || canDelete(ctx, 'tenants')}
      />
    </div>
  )
}
