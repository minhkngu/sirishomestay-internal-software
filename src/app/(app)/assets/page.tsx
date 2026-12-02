import { db } from '@/db/client'
import { canDelete, canView } from '@/domain/access'
import { RequirePermission, getAccessContext } from '@/modules/platform'
import { listContacts } from '@/modules/contacts'
import { listFacilities, listRooms } from '@/modules/facilities'
import { listAssets, listPurchasedAssetIds, listStock } from '@/modules/assets'
import { AssetsPageClient } from './assets-page-client'

export default async function AssetsPage() {
  return (
    <RequirePermission perm="assets">
      <Assets />
    </RequirePermission>
  )
}

async function Assets() {
  const ctx = await getAccessContext()
  const facs = await listFacilities(db, ctx)
  const allRooms = await listRooms(db, ctx, {})
  const tree = facs.map((f) => ({
    id: f.id,
    name: f.name,
    rooms: allRooms.filter((r) => r.facilityId === f.id).map((r) => ({ id: r.id, code: r.code })),
  }))
  // Nạp đủ trong quyền một lần; lọc theo toà và phân trang làm ở trình duyệt
  const [list, stock, contacts] = await Promise.all([
    listAssets(db, ctx, {}),
    listStock(db, ctx, {}),
    canView(ctx, 'contacts') ? listContacts(db, ctx, {}) : Promise.resolve(null),
  ])
  const purchasedIds = await listPurchasedAssetIds(
    db,
    list.map((a) => a.id),
  )
  return (
    <AssetsPageClient
      tree={tree}
      assets={list.map((a) => ({
        id: a.id,
        code: a.code,
        name: a.name,
        category: a.category,
        value: a.value,
        condition: a.condition,
        status: a.status,
        locationKind: a.locationKind,
        locationId: a.locationId,
        facilityId: a.facilityId,
        hasPurchase: purchasedIds.has(a.id),
      }))}
      stock={stock}
      deletableAssetIds={list.filter((a) => canDelete(ctx, 'assets', a.facilityId)).map((a) => a.id)}
      deletableStockIds={[...new Set(stock.filter((r) => canDelete(ctx, 'assets', r.facilityId)).map((r) => r.itemId))]}
      rooms={allRooms.map((r) => ({ id: r.id, code: r.code, facilityId: r.facilityId }))}
      contactOptions={contacts?.map((c) => ({ id: c.id, name: c.name, phone: c.phone, group: c.group })) ?? null}
      canDeletePurchase={canDelete(ctx, 'assets')}
    />
  )
}
