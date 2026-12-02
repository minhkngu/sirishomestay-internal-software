'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { formatVND } from '@/domain/money'
import { cn } from '@/lib/utils'
import { ASSET_CONDITION, ASSET_STATUS_LABELS } from '@/domain/asset-labels'
import { AssetForm } from './asset-form'
import { AssetTable, assetState, type AssetRow } from './asset-table'
import type { AssetCategoryRow } from './category-settings'
import type { TreeFacility } from './location-types'
import { ModelList, type AssetModelItem } from './model-list'
import { StockTable, type StockRow } from './stock-table'

const TABS = [
  { id: 'room_asset', label: 'Tài sản phòng' },
  { id: 'infrastructure', label: 'Hạ tầng' },
  { id: 'stock', label: 'Vật tư' },
  { id: 'models', label: 'Mẫu chuẩn' },
] as const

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

export function AssetsView({
  tree,
  assets,
  stock,
  categories = [],
  models = [],
  deletableAssetIds = [],
  deletableStockIds = [],
  onOpenPurchase,
}: {
  tree: TreeFacility[]
  assets: AssetRow[]
  stock: StockRow[]
  categories?: AssetCategoryRow[]
  models?: AssetModelItem[]
  deletableAssetIds?: string[]
  deletableStockIds?: string[]
  onOpenPurchase?: (asset: AssetRow) => void
}) {
  const [facilityId, setFacility] = useState('')
  const [location, setLocation] = useState('')
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('room_asset')

  const shownAssets = useMemo(() => {
    const match = (kind: string, id: string) => {
      if (!location) return true
      if (location === 'warehouse' || location === 'common' || location === 'unassigned') return kind === location
      return kind === 'room' && id === location
    }
    return assets.filter((a) => (!facilityId || a.facilityId === facilityId) && match(a.locationKind, a.locationId))
  }, [assets, facilityId, location])

  const roomAssets = useMemo(() => shownAssets.filter((a) => a.group === 'room_asset'), [shownAssets])
  const infraAssets = useMemo(() => shownAssets.filter((a) => a.group === 'infrastructure'), [shownAssets])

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
          <h1 className="text-xl font-semibold tracking-tight text-foreground">Tài sản &amp; Hạ tầng</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Quản lý tài sản phòng, hạ tầng toà nhà, vật tư dụng cụ và danh mục mẫu chuẩn.
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Button variant="outline" render={<Link href="/purchasing" />}>
            Mua hàng
          </Button>
          {(tab === 'room_asset' || tab === 'infrastructure') && (
            <AssetForm facilities={tree} categories={categories} models={models} defaultGroup={tab} />
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 overflow-hidden rounded-2xl border border-border/70 bg-card lg:grid-cols-4">
        <SummaryCell
          label="Tài sản / Hạ tầng"
          value={String(shownAssets.length)}
          suffix={`(${infraAssets.length} hạ tầng)`}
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

      <div className="flex flex-wrap gap-6 border-b border-border/70" role="tablist" aria-label="Nhóm tài sản">
        {TABS.map((t) => {
          const active = tab === t.id
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(t.id)}
              className={cn(
                '-mb-px flex items-baseline gap-2 border-b-2 px-0.5 pb-2.5 text-sm transition-colors',
                active
                  ? 'border-primary font-medium text-foreground'
                  : 'border-transparent text-muted-foreground hover:text-foreground',
              )}
            >
              {t.label}
            </button>
          )
        })}
      </div>

      {tab === 'room_asset' && (
        <AssetTable
          assets={roomAssets}
          facilities={tree}
          categories={categories}
          group="room_asset"
          facilityId={facilityId}
          location={location}
          onFacilityChange={(value) => {
            setFacility(value)
            setLocation('')
          }}
          onLocationChange={setLocation}
          deletableIds={deletableAssetIds}
          onOpenPurchase={onOpenPurchase}
        />
      )}
      {tab === 'infrastructure' && (
        <AssetTable
          assets={infraAssets}
          facilities={tree}
          categories={categories}
          group="infrastructure"
          facilityId={facilityId}
          location={location}
          onFacilityChange={(value) => {
            setFacility(value)
            setLocation('')
          }}
          onLocationChange={setLocation}
          deletableIds={deletableAssetIds}
          onOpenPurchase={onOpenPurchase}
        />
      )}
      {tab === 'stock' && (
        <StockTable
          facilities={tree}
          rows={shownStock}
          facilityId={facilityId}
          location={location}
          onFacilityChange={(value) => {
            setFacility(value)
            setLocation('')
          }}
          onLocationChange={setLocation}
          deletableItemIds={deletableStockIds}
        />
      )}
      {tab === 'models' && <ModelList models={models} categories={categories} />}
    </div>
  )
}
