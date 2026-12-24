import { db } from '@/db/client'
import { canDelete, canView, can } from '@/domain/access'
import { RequirePermission, getAccessContext } from '@/modules/platform'
import { listFacilities, listRooms } from '@/modules/facilities'
import { listAssetCategories, listAssetModels, listAssets, listStock } from '@/modules/assets'
import { AssetModelsView, AssetsView } from '@/modules/assets/ui'
import { listPurchaseHoverMap, listPurchases } from '@/modules/purchasing'
import { receivePurchaseAction } from '@/modules/purchasing/actions'

export default async function AssetsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab } = await searchParams
  const ctx = await getAccessContext()
  // Người chỉ quản lý mẫu vào thẳng tab Mẫu, không tải danh sách tài sản.
  const models = tab === 'models' || (!canView(ctx, 'assets') && canView(ctx, 'catalog'))
  return <RequirePermission perm={models ? 'catalog' : 'assets'}>{models ? <Models /> : <Assets />}</RequirePermission>
}

async function Models() {
  const ctx = await getAccessContext()
  const [categories, models] = await Promise.all([
    listAssetCategories(db, ctx, { includeInactive: true }),
    listAssetModels(db, ctx, { includeInactive: true }),
  ])
  return (
    <AssetModelsView
      canEdit={can(ctx, 'catalog')}
      canDelete={canDelete(ctx, 'catalog')}
      showTabs={canView(ctx, 'assets')}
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
    />
  )
}

async function Assets() {
  const ctx = await getAccessContext()
  const facs = await listFacilities(db, ctx)
  const allRooms = await listRooms(db, ctx, {})
  const tree = facs.map((f) => ({
    id: f.id,
    name: f.name,
    commonLocations: f.commonLocations ?? [],
    rooms: allRooms.filter((r) => r.facilityId === f.id).map((r) => ({ id: r.id, code: r.code })),
  }))
  const [list, stock, categories, models, purchasesList] = await Promise.all([
    listAssets(db, ctx, {}),
    listStock(db, ctx, {}),
    listAssetCategories(db, ctx, { includeInactive: true }),
    listAssetModels(db, ctx, { includeInactive: true }),
    // Lô mua chờ nhập kho chỉ hiện cho người có quyền Mua hàng.
    canView(ctx, 'purchasing') ? listPurchases(db, ctx, {}) : Promise.resolve([]),
  ])
  const pendingPurchases = purchasesList
    .filter(
      (p) => p.state === 'ordered' && (p.trackingGroup === 'stock' ? p.quantity > 0 : p.quantity - p.assetCount > 0),
    )
    .map((p) => ({
      id: p.id,
      code: p.code,
      name: p.name,
      categoryName: p.categoryName,
      trackingGroup: p.trackingGroup,
      facilityId: p.facilityId,
      quantity: p.quantity,
      assetCount: p.assetCount,
      unit: p.unit,
    }))
  const purchaseMap = canView(ctx, 'purchasing')
    ? await listPurchaseHoverMap(
        db,
        ctx,
        list.map((a) => a.purchaseId).filter((x): x is string => !!x),
      )
    : {}

  return (
    <AssetsView
      canEdit={can(ctx, 'assets')}
      showModelsTab={canView(ctx, 'catalog')}
      tree={tree}
      purchaseMap={purchaseMap}
      pendingPurchases={pendingPurchases}
      onReceivePurchase={receivePurchaseAction}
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
      assets={list.map((a) => ({
        id: a.id,
        code: a.code,
        name: a.name,
        brand: a.brand,
        model: a.model,
        category: a.category,
        categoryId: a.categoryId,
        modelId: a.modelId,
        locationNote: a.locationNote,
        note: a.note,
        value: a.value,
        condition: a.condition,
        status: a.status,
        locationKind: a.locationKind,
        locationId: a.locationId,
        facilityId: a.facilityId,
        purchaseId: a.purchaseId,
      }))}
      stock={stock}
      deletableAssetIds={list.filter((a) => canDelete(ctx, 'assets', a.facilityId)).map((a) => a.id)}
      deletableStockIds={[...new Set(stock.filter((r) => canDelete(ctx, 'assets', r.facilityId)).map((r) => r.itemId))]}
    />
  )
}
