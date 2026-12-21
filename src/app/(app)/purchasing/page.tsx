import { notFound } from 'next/navigation'
import { PageHeader } from '@/components/list/page-header'
import { db } from '@/db/client'
import { can, canDelete, assertCanView, canView } from '@/domain/access'
import { listAssetCategories, listAssetModels, listStock, getAsset } from '@/modules/assets'
import { listContacts } from '@/modules/contacts'
import { listFacilities, listRooms } from '@/modules/facilities'
import { getAccessContext } from '@/modules/platform'
import { listPurchases } from '@/modules/purchasing'
import { PurchaseList } from '@/modules/purchasing/ui'

export default async function PurchasingPage({ searchParams }: { searchParams: Promise<{ open?: string }> }) {
  const ctx = await getAccessContext()
  try {
    assertCanView(ctx, 'purchasing')
  } catch {
    notFound()
  }
  const { open } = await searchParams
  const [items, facilities, rooms, contacts, models, categories, stockList] = await Promise.all([
    listPurchases(db, ctx, {}),
    listFacilities(db, ctx),
    listRooms(db, ctx, {}),
    canView(ctx, 'contacts') ? listContacts(db, ctx, {}) : Promise.resolve(null),
    listAssetModels(db, ctx, {}),
    listAssetCategories(db, ctx, {}),
    listStock(db, ctx, {}),
  ])
  const uniqueStock = Array.from(new Map(stockList.map((s) => [s.itemId, s])).values())

  const openPurchaseId =
    open && items.some((i) => i.id === open)
      ? open
      : open
        ? ((await getAsset(db, ctx, open).catch(() => null))?.purchaseId ?? undefined)
        : undefined

  return (
    <div className="space-y-4">
      <PageHeader title="Mua hàng" />
      <p className="-mt-2 text-sm text-muted-foreground max-md:hidden">
        Chọn mẫu chuẩn (hãng, model), số lượng, tổng giá và nhà cung cấp. Khi hàng về, tài sản phòng/hạ tầng sẽ tự sinh
        đủ mã; dụng cụ/đồ vải cộng thẳng vào kho Vật tư.
      </p>
      <PurchaseList
        items={items}
        facilities={facilities.map((f) => ({ id: f.id, name: f.name, commonLocations: f.commonLocations }))}
        rooms={rooms.map((r) => ({ id: r.id, code: r.code, facilityId: r.facilityId }))}
        contactOptions={
          contacts
            ?.slice()
            .sort((a, b) => Number(b.group === 'supplier') - Number(a.group === 'supplier'))
            .map((c) => ({ id: c.id, name: c.name, phone: c.phone, group: c.group })) ?? null
        }
        models={models.map((m) => ({
          id: m.id,
          name: m.name,
          brand: m.brand,
          model: m.model,
          categoryName: m.categoryName,
          group: m.group,
          unit: m.unit,
          defaultPrice: m.defaultPrice,
        }))}
        categories={categories.map((c) => ({ id: c.id, name: c.name, group: c.group }))}
        stockOptions={uniqueStock.map((s) => ({
          id: s.itemId,
          name: s.name,
          unit: s.unit,
          category: s.category,
          facilityId: s.facilityId,
        }))}
        canEdit={can(ctx, 'purchasing')}
        canDelete={canDelete(ctx, 'purchasing')}
        initialOpenId={openPurchaseId}
      />
    </div>
  )
}
