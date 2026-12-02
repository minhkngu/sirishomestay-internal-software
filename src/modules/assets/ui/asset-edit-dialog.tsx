'use client'

import Link from 'next/link'
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { MoneyInput } from '@/components/ui/money-input'
import { OptionSelect } from '@/components/option-select'
import { ASSET_CONDITIONS, ASSET_STATUS_LABELS } from '@/domain/asset-labels'
import type { AssetStatus } from '@/domain/statuses'
import { setAssetStatusAction, updateAssetAction } from '../server/assets/actions'
import type { AssetRow, PurchaseRef } from './asset-table'
import type { AssetCategoryRow } from './category-settings'

/** Sửa tài sản: mã, tên, loại, hãng, model, giá trị, tình trạng, vị trí chi tiết, lô mua và trạng thái. */
export function AssetEditDialog({
  asset,
  categories = [],
  purchases = [],
  onClose,
  onMove,
  onOpenPurchase,
}: {
  asset: AssetRow
  categories?: AssetCategoryRow[]
  purchases?: PurchaseRef[]
  onClose: () => void
  onMove?: (asset: AssetRow) => void
  onOpenPurchase?: (asset: AssetRow) => void
}) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const assetCategories = categories.filter((c) => c.isActive || c.id === asset.categoryId)
  const facPurchases = purchases.filter((p) => !p.facilityId || p.facilityId === asset.facilityId)
  const [v, setV] = useState({
    code: asset.code,
    name: asset.name,
    brand: asset.brand,
    model: asset.model,
    categoryId: asset.categoryId ?? '',
    category: asset.category,
    purchaseId: asset.purchaseId ?? '',
    locationNote: asset.locationNote,
    value: String(asset.value),
    condition: asset.condition,
    status: asset.status as AssetStatus,
  })
  const conditions = [...new Set<string>([...ASSET_CONDITIONS, asset.condition].filter(Boolean))]

  function submit() {
    setError(null)
    start(async () => {
      const r = await updateAssetAction(asset.id, {
        code: v.code,
        name: v.name,
        brand: v.brand,
        model: v.model,
        categoryId: v.categoryId || null,
        category: v.category,
        purchaseId: v.purchaseId || null,
        locationNote: v.locationNote,
        value: Number(v.value) || 0,
        condition: v.condition,
      })
      if (!r.ok) return void setError(r.fieldErrors?.code ?? r.error)
      if (v.status !== asset.status) {
        const s = await setAssetStatusAction(asset.id, v.status)
        if (!s.ok) return void setError(s.error)
      }
      onClose()
      router.refresh()
    })
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Sửa tài sản</DialogTitle>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="grid gap-1.5">
            <Label htmlFor="ae-code">Mã tài sản</Label>
            <Input id="ae-code" value={v.code} onChange={(e) => setV({ ...v, code: e.target.value })} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="ae-name">Tên tài sản</Label>
            <Input id="ae-name" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="ae-brand">Hãng</Label>
            <Input id="ae-brand" value={v.brand} onChange={(e) => setV({ ...v, brand: e.target.value })} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="ae-model">Model</Label>
            <Input id="ae-model" value={v.model} onChange={(e) => setV({ ...v, model: e.target.value })} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="ae-category">Loại tài sản</Label>
            <OptionSelect
              id="ae-category"
              ariaLabel="Loại tài sản"
              disabled={assetCategories.length === 0}
              value={assetCategories.length > 0 ? v.categoryId : ''}
              onValueChange={(next) => {
                const found = assetCategories.find((c) => c.id === next)
                setV({ ...v, categoryId: next, category: found?.name ?? v.category })
              }}
              options={
                assetCategories.length > 0
                  ? [
                      { value: '', label: v.category || 'Chọn loại…' },
                      ...assetCategories.map((c) => ({ value: c.id, label: c.name })),
                    ]
                  : [{ value: '', label: v.category || 'Chưa có loại tài sản' }]
              }
            />
            {assetCategories.length === 0 && (
              <Link href="/settings?tab=asset-categories" className="text-xs text-primary hover:underline">
                Thêm loại tài sản trong Cài đặt
              </Link>
            )}
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="ae-value">Giá trị</Label>
            <MoneyInput id="ae-value" value={v.value} onValueChange={(value) => setV({ ...v, value })} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="ae-condition">Tình trạng</Label>
            <OptionSelect
              id="ae-condition"
              ariaLabel="Tình trạng"
              value={v.condition}
              onValueChange={(next) => setV({ ...v, condition: next })}
              options={conditions.map((c) => ({ value: c, label: c }))}
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="ae-status">Trạng thái</Label>
            <OptionSelect
              id="ae-status"
              ariaLabel="Trạng thái"
              value={v.status}
              onValueChange={(next) => setV({ ...v, status: next as AssetStatus })}
              options={(Object.keys(ASSET_STATUS_LABELS) as AssetStatus[]).map((s) => ({
                value: s,
                label: ASSET_STATUS_LABELS[s],
              }))}
            />
          </div>
          {(asset.group === 'infrastructure' || asset.locationKind === 'common' || v.locationNote) && (
            <div className="grid gap-1.5 sm:col-span-2">
              <Label htmlFor="ae-loc-note">Vị trí chi tiết</Label>
              <Input
                id="ae-loc-note"
                placeholder="Ví dụ: Hầm xe, Hành lang tầng 3"
                value={v.locationNote}
                onChange={(e) => setV({ ...v, locationNote: e.target.value })}
              />
            </div>
          )}
          <div className="grid gap-1.5 sm:col-span-2">
            <Label htmlFor="ae-purchase">Lô mua hàng (gắn lô có sẵn)</Label>
            <OptionSelect
              id="ae-purchase"
              ariaLabel="Lô mua hàng"
              disabled={facPurchases.length === 0}
              value={facPurchases.length > 0 ? v.purchaseId : ''}
              onValueChange={(next) => setV({ ...v, purchaseId: next })}
              options={
                facPurchases.length > 0
                  ? [
                      { value: '', label: 'Chưa gắn lô mua' },
                      ...facPurchases.map((p) => ({ value: p.id, label: `${p.code} · ${p.name}` })),
                    ]
                  : [{ value: '', label: 'Chưa có lô mua ở cơ sở này' }]
              }
            />
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive sm:col-span-2">
              {error}
            </p>
          )}
        </div>
        <DialogFooter className="items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-3">
            {onMove && (
              <button
                type="button"
                onClick={() => onMove(asset)}
                className="text-sm font-medium text-primary hover:underline"
              >
                {asset.locationKind === 'unassigned' ? 'Phân bổ' : 'Đổi vị trí'}
              </button>
            )}
            {onOpenPurchase ? (
              <button
                type="button"
                onClick={() => onOpenPurchase({ ...asset, purchaseId: v.purchaseId || null })}
                className="text-sm font-medium text-primary hover:underline"
              >
                {v.purchaseId ? 'Xem chi tiết lô mua' : 'Tạo đơn mua hàng'}
              </button>
            ) : (
              <Link
                href={asset.purchaseId ? `/purchasing?open=${asset.purchaseId}` : `/purchasing?newAssetId=${asset.id}`}
                className="text-sm font-medium text-primary hover:underline"
              >
                {asset.purchaseId ? 'Xem đơn mua hàng' : 'Tạo đơn mua hàng'}
              </Link>
            )}
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={onClose}>
              Huỷ
            </Button>
            <Button disabled={pending || !v.code.trim() || !v.name.trim()} onClick={submit}>
              Lưu
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
