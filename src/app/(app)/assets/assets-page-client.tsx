'use client'

import { useState } from 'react'
import { AssetsView, type AssetRow, type StockRow, type TreeFacility } from '@/modules/assets/ui'
import type { ContactOption } from '@/modules/contacts/ui'
import { PurchaseDetailDialog, PurchaseFormDialog } from '@/modules/purchasing/ui'

/** Bọc AssetsView để mở nhanh popup chi tiết / tạo đơn mua hàng ngay tại trang Tài sản, không chuyển trang. */
export function AssetsPageClient({
  tree,
  assets,
  stock,
  deletableAssetIds,
  deletableStockIds,
  rooms,
  contactOptions,
  canDeletePurchase,
}: {
  tree: TreeFacility[]
  assets: AssetRow[]
  stock: StockRow[]
  deletableAssetIds: string[]
  deletableStockIds: string[]
  rooms: { id: string; code: string; facilityId: string }[]
  contactOptions: ContactOption[] | null
  canDeletePurchase: boolean
}) {
  const [viewingPurchaseId, setViewingPurchaseId] = useState<string | null>(null)
  const [creatingPurchaseAsset, setCreatingPurchaseAsset] = useState<AssetRow | null>(null)
  const facilities = tree.map((f) => ({ id: f.id, name: f.name }))

  function handleOpenPurchase(asset: AssetRow) {
    if (asset.hasPurchase) setViewingPurchaseId(asset.id)
    else setCreatingPurchaseAsset(asset)
  }

  return (
    <>
      <AssetsView
        tree={tree}
        assets={assets}
        stock={stock}
        deletableAssetIds={deletableAssetIds}
        deletableStockIds={deletableStockIds}
        onOpenPurchase={handleOpenPurchase}
      />
      {viewingPurchaseId && (
        <PurchaseDetailDialog
          assetId={viewingPurchaseId}
          facilities={facilities}
          rooms={rooms}
          canDelete={canDeletePurchase}
          open
          onOpenChange={(o) => !o && setViewingPurchaseId(null)}
        />
      )}
      {creatingPurchaseAsset && (
        <PurchaseFormDialog
          facilities={facilities}
          contactOptions={contactOptions}
          linkedAsset={{
            id: creatingPurchaseAsset.id,
            code: creatingPurchaseAsset.code,
            name: creatingPurchaseAsset.name,
            category: creatingPurchaseAsset.category,
            facilityId: creatingPurchaseAsset.facilityId,
            expectedPrice: creatingPurchaseAsset.value,
          }}
          open
          onOpenChange={(o) => !o && setCreatingPurchaseAsset(null)}
          onSaved={() => {
            const id = creatingPurchaseAsset.id
            setCreatingPurchaseAsset(null)
            setViewingPurchaseId(id)
          }}
        />
      )}
    </>
  )
}
