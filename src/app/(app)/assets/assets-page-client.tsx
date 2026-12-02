'use client'

import { useState } from 'react'
import {
  AssetsView,
  type AssetCategoryRow,
  type AssetModelItem,
  type AssetRow,
  type StockRow,
  type TreeFacility,
} from '@/modules/assets/ui'
import type { ContactOption } from '@/modules/contacts/ui'
import { PurchaseDetailDialog, PurchaseFormDialog, type PurchaseModelOption } from '@/modules/purchasing/ui'

/** Bọc AssetsView để mở nhanh popup chi tiết lô / tạo đơn mua hàng ngay tại trang Tài sản, không chuyển trang. */
export function AssetsPageClient({
  tree,
  assets,
  stock,
  categories,
  models,
  purchases = [],
  deletableAssetIds,
  deletableStockIds,
  rooms,
  contactOptions,
  canEditPurchase,
  canDeletePurchase,
}: {
  tree: TreeFacility[]
  assets: AssetRow[]
  stock: StockRow[]
  categories: AssetCategoryRow[]
  models: AssetModelItem[]
  purchases?: { id: string; code: string; name: string; facilityId: string | null }[]
  deletableAssetIds: string[]
  deletableStockIds: string[]
  rooms: { id: string; code: string; facilityId: string }[]
  contactOptions: ContactOption[] | null
  canEditPurchase: boolean
  canDeletePurchase: boolean
}) {
  const [viewingPurchaseId, setViewingPurchaseId] = useState<string | null>(null)
  const [creatingPurchaseAsset, setCreatingPurchaseAsset] = useState<AssetRow | null>(null)
  const facilities = tree.map((f) => ({ id: f.id, name: f.name }))
  const purchaseModels: PurchaseModelOption[] = models
    .filter((m) => m.isActive)
    .map((m) => ({
      id: m.id,
      name: m.name,
      brand: m.brand,
      model: m.model,
      categoryName: m.categoryName,
      group: m.group,
      unit: m.unit,
      defaultPrice: m.defaultPrice,
    }))

  function handleOpenPurchase(asset: AssetRow) {
    if (asset.purchaseId) setViewingPurchaseId(asset.purchaseId)
    else setCreatingPurchaseAsset(asset)
  }

  return (
    <>
      <AssetsView
        tree={tree}
        assets={assets}
        stock={stock}
        categories={categories}
        models={models}
        purchases={purchases}
        deletableAssetIds={deletableAssetIds}
        deletableStockIds={deletableStockIds}
        onOpenPurchase={handleOpenPurchase}
      />
      {viewingPurchaseId && (
        <PurchaseDetailDialog
          purchaseId={viewingPurchaseId}
          facilities={facilities}
          rooms={rooms}
          canEdit={canEditPurchase}
          canDelete={canDeletePurchase}
          open
          onOpenChange={(o) => !o && setViewingPurchaseId(null)}
        />
      )}
      {creatingPurchaseAsset && (
        <PurchaseFormDialog
          facilities={facilities}
          contactOptions={contactOptions}
          models={purchaseModels}
          linkedAsset={{
            id: creatingPurchaseAsset.id,
            code: creatingPurchaseAsset.code,
            name: creatingPurchaseAsset.name,
            brand: creatingPurchaseAsset.brand,
            model: creatingPurchaseAsset.model,
            categoryId: creatingPurchaseAsset.categoryId,
            facilityId: creatingPurchaseAsset.facilityId,
            expectedPrice: creatingPurchaseAsset.value,
          }}
          open
          onOpenChange={(o) => !o && setCreatingPurchaseAsset(null)}
          onSaved={(createdPurchaseId) => {
            setCreatingPurchaseAsset(null)
            if (createdPurchaseId) setViewingPurchaseId(createdPurchaseId)
          }}
        />
      )}
    </>
  )
}
