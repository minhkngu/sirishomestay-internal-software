import { db } from '@/db/client'
import { can, canDelete, canView } from '@/domain/access'
import { RequirePermission, getAccessContext } from '@/modules/platform'
import { listContacts } from '@/modules/contacts'
import { listFacilities, listRooms } from '@/modules/facilities'
import { listAssetCategories, listAssetModels, listAssets, listStock } from '@/modules/assets'
import { listPurchases } from '@/modules/purchasing'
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
  const [list, stock, categories, models, purchaseList, contacts] = await Promise.all([
    listAssets(db, ctx, {}),
    listStock(db, ctx, {}),
    listAssetCategories(db, ctx, { includeInactive: true }),
    listAssetModels(db, ctx, { includeInactive: true }),
    listPurchases(db, ctx, {}),
    canView(ctx, 'contacts') ? listContacts(db, ctx, {}) : Promise.resolve(null),
  ])

  const catGroup = new Map(categories.map((c) => [c.id, c.group]))
  const purchaseMap = new Map(purchaseList.map((p) => [p.id, { code: p.code, qty: p.quantity }]))

  return (
    <AssetsPageClient
      tree={tree}
      categories={categories.map((c) => ({
        id: c.id,
        name: c.name,
        group: c.group,
        codePrefix: c.codePrefix,
        sortOrder: c.sortOrder,
        isActive: c.isActive,
      }))}
      models={models.map((m) => ({
        id: m.id,
        categoryId: m.categoryId,
        categoryName: m.categoryName,
        group: m.group,
        codePrefix: m.codePrefix,
        name: m.name,
        brand: m.brand,
        model: m.model,
        unit: m.unit,
        defaultPrice: m.defaultPrice,
        note: m.note,
        isActive: m.isActive,
      }))}
      assets={list.map((a) => {
        const g = a.categoryId ? catGroup.get(a.categoryId) : undefined
        const group: 'room_asset' | 'infrastructure' =
          g === 'infrastructure' || (!g && a.locationKind === 'common') ? 'infrastructure' : 'room_asset'
        const pInfo = a.purchaseId ? purchaseMap.get(a.purchaseId) : undefined
        return {
          id: a.id,
          code: a.code,
          name: a.name,
          brand: a.brand,
          model: a.model,
          category: a.category,
          categoryId: a.categoryId,
          modelId: a.modelId,
          group,
          locationNote: a.locationNote,
          value: a.value,
          condition: a.condition,
          status: a.status,
          locationKind: a.locationKind,
          locationId: a.locationId,
          facilityId: a.facilityId,
          purchaseId: a.purchaseId,
          purchaseCode: pInfo?.code ?? null,
          purchaseQty: pInfo?.qty ?? null,
        }
      })}
      stock={stock}
      purchases={purchaseList
        .filter((p) => p.trackingGroup !== 'stock')
        .map((p) => ({ id: p.id, code: p.code, name: p.name, facilityId: p.facilityId }))}
      deletableAssetIds={list.filter((a) => canDelete(ctx, 'assets', a.facilityId)).map((a) => a.id)}
      deletableStockIds={[...new Set(stock.filter((r) => canDelete(ctx, 'assets', r.facilityId)).map((r) => r.itemId))]}
      rooms={allRooms.map((r) => ({ id: r.id, code: r.code, facilityId: r.facilityId }))}
      contactOptions={contacts?.map((c) => ({ id: c.id, name: c.name, phone: c.phone, group: c.group })) ?? null}
      canEditPurchase={can(ctx, 'assets')}
      canDeletePurchase={canDelete(ctx, 'assets')}
    />
  )
}
