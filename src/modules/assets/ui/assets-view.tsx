'use client'

import { useMemo, useState } from 'react'
import { LinkTabs } from '@/components/link-tabs'
import { formatVND } from '@/domain/money'
import { cn } from '@/lib/utils'
import { ASSET_CONDITION, ASSET_STATUS_LABELS } from '@/domain/asset-labels'
import { AssetForm, type PendingPurchaseOption, type ReceivePurchaseFn } from './asset-form'
import { AssetTable, assetState, type AssetRow } from './asset-table'
import type { AssetCategoryRow } from './category-settings'
import type { TreeFacility } from './location-types'
import { ModelList, type AssetModelItem } from './model-list'
import type { PurchaseHoverInfo } from './purchase-hover-badge'
import type { StockRow } from './stock-table'

function SummaryCell({
  label,
  value,
  suffix,
  tone,
  className,
}: {
  label: string
  value: string
  suffix?: string
  tone?: 'attention'
  className?: string
}) {
  return (
    <div className={cn('px-4 py-3.5', className)}>
      <p className="text-[13px] font-medium text-muted-foreground">{label}</p>
      <p
        className={cn(
          'mt-1 text-xl font-semibold tracking-tight tabular-nums sm:text-2xl',
          tone === 'attention' && 'text-rose-700',
        )}
      >
        {value}
        {suffix && <span className="ml-1 align-baseline text-sm font-normal text-muted-foreground">{suffix}</span>}
      </p>
    </div>
  )
}

/** Hai tab của trang Tài sản. Đổi tab là đổi URL để mỗi tab chỉ tải dữ liệu người đó được xem. */
export function AssetsTabs({ tab }: { tab: 'items' | 'models' }) {
  return (
    <LinkTabs
      label="Tài sản và mẫu sản phẩm"
      tabs={[
        { href: '/assets', label: 'Tài sản & vật tư', current: tab === 'items' },
        { href: '/assets?tab=models', label: 'Mẫu sản phẩm', current: tab === 'models' },
      ]}
    />
  )
}

/** Tab Mẫu sản phẩm: nơi định nghĩa duy nhất các sản phẩm để chọn khi mua hàng hoặc nhập đồ có sẵn. */
export function AssetModelsView({
  models,
  categories,
  canEdit,
  canDelete,
  showTabs,
}: {
  models: AssetModelItem[]
  categories: AssetCategoryRow[]
  canEdit: boolean
  canDelete: boolean
  showTabs: boolean
}) {
  return (
    <div className="space-y-4">
      <div className="min-w-0">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">Mẫu sản phẩm</h1>
        <p className="mt-1 text-sm text-muted-foreground max-md:hidden">
          Nơi định nghĩa duy nhất các sản phẩm (tài sản từng chiếc và vật tư theo số lượng) để chọn khi mua hàng hoặc
          nhập đồ có sẵn.
        </p>
      </div>
      {showTabs && <AssetsTabs tab="models" />}
      <ModelList canEdit={canEdit} canDelete={canDelete} categories={categories} models={models} />
    </div>
  )
}

export function AssetsView({
  tree,
  assets,
  stock,
  categories = [],
  models = [],
  purchaseMap = {},
  pendingPurchases = [],
  onReceivePurchase,
  deletableAssetIds = [],
  deletableStockIds = [],
  canEdit = true,
  showModelsTab = false,
}: {
  tree: TreeFacility[]
  assets: AssetRow[]
  stock: StockRow[]
  categories?: AssetCategoryRow[]
  models?: AssetModelItem[]
  purchaseMap?: Record<string, PurchaseHoverInfo>
  pendingPurchases?: PendingPurchaseOption[]
  onReceivePurchase?: ReceivePurchaseFn
  deletableAssetIds?: string[]
  deletableStockIds?: string[]
  canEdit?: boolean
  showModelsTab?: boolean
}) {
  const [facilityId, setFacility] = useState('')
  const [location, setLocation] = useState('')

  const shownAssets = useMemo(() => {
    const match = (kind: string, id: string) => {
      if (!location) return true
      if (location === 'warehouse' || location === 'common' || location === 'unassigned') return kind === location
      return kind === 'room' && id === location
    }
    return assets.filter((a) => (!facilityId || a.facilityId === facilityId) && match(a.locationKind, a.locationId))
  }, [assets, facilityId, location])

  const shownStock = useMemo(() => {
    const match = (kind: string | null, id: string | null) => {
      if (!location) return true
      if (location === 'warehouse' || location === 'common' || location === 'unassigned')
        return kind === location || (location === 'unassigned' && kind === null)
      return kind === 'room' && id === location
    }
    return stock.filter((r) => (!facilityId || r.facilityId === facilityId) && match(r.locationKind, r.locationId))
  }, [stock, facilityId, location])

  const totalValue = shownAssets.reduce((sum, a) => sum + a.value, 0)
  const attention = shownAssets.filter((a) =>
    ([ASSET_STATUS_LABELS.broken, ASSET_CONDITION.scratched, ASSET_CONDITION.damaged] as string[]).includes(
      assetState(a),
    ),
  ).length

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold tracking-tight text-foreground">Tài sản &amp; Vật tư</h1>
          <p className="mt-1 text-sm text-muted-foreground max-md:hidden">
            Sắp xếp vị trí, phân bổ và theo dõi tài sản, hạ tầng, vật tư đang có tại các cơ sở.
          </p>
        </div>
        <div data-actions className="flex shrink-0 items-center gap-2">
          {canEdit && (
            <AssetForm
              facilities={tree}
              categories={categories}
              models={models}
              pendingPurchases={pendingPurchases}
              onReceivePurchase={onReceivePurchase}
            />
          )}
        </div>
      </div>

      {showModelsTab && <AssetsTabs tab="items" />}

      <div
        data-stats
        className="grid grid-cols-2 overflow-hidden rounded-2xl border border-border/70 bg-card lg:grid-cols-4"
      >
        <SummaryCell
          label="Tài sản"
          value={String(shownAssets.length)}
          suffix="chiếc"
          className="border-b border-border/60 lg:border-b-0 lg:border-r"
        />
        <SummaryCell
          label="Tổng giá trị"
          value={formatVND(totalValue)}
          suffix="₫"
          className="border-b border-l border-border/60 lg:border-b-0 lg:border-l-0 lg:border-r"
        />
        <SummaryCell
          label="Cần chú ý"
          value={String(attention)}
          suffix="món"
          tone={attention > 0 ? 'attention' : undefined}
          className="border-b border-border/60 lg:border-b-0 lg:border-r"
        />
        <SummaryCell
          label="Vật tư"
          value={String(shownStock.length)}
          suffix="dòng"
          className="border-l border-border/60 lg:border-l-0"
        />
      </div>

      <AssetTable
        assets={shownAssets}
        allAssets={assets}
        stock={shownStock}
        facilities={tree}
        categories={categories}
        models={models}
        purchaseMap={purchaseMap}
        facilityId={facilityId}
        location={location}
        onFacilityChange={(value) => {
          setFacility(value)
          setLocation('')
        }}
        onLocationChange={setLocation}
        deletableIds={deletableAssetIds}
        deletableStockIds={deletableStockIds}
        canEdit={canEdit}
      />
    </div>
  )
}
