'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { OptionSelect } from '@/components/option-select'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { MoneyInput } from '@/components/ui/money-input'
import { Textarea } from '@/components/ui/textarea'
import { ASSET_STATE_OPTIONS, getAssetUnifiedState, type AssetUnifiedState } from '@/domain/asset-labels'
import type { AssetStatus } from '@/domain/statuses'
import { updateAssetAction } from '../server/assets/actions'
import type { AssetRow } from './asset-table'
import { CategoryCombobox } from './category-combobox'
import type { AssetCategoryRow } from './category-settings'
import { PurchaseHoverBadge, type PurchaseHoverInfo } from './purchase-hover-badge'

/** Popup sửa thông tin tài sản (vị trí & thay thế nằm trong Cập nhật kho). */
export function AssetEditDialog({
  asset,
  categories = [],
  purchaseInfo,
  onClose,
}: {
  asset: AssetRow
  categories?: AssetCategoryRow[]
  purchaseInfo?: PurchaseHoverInfo
  onClose: () => void
}) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)

  const [v, setV] = useState({
    code: asset.code,
    name: asset.name,
    brand: asset.brand,
    model: asset.model,
    categoryId: asset.categoryId ?? '',
    categoryName: asset.category,
    value: String(asset.value),
    note: asset.note,
    state: getAssetUnifiedState(asset.condition, asset.status as AssetStatus) as AssetUnifiedState,
  })

  function submitInfo() {
    setError(null)
    start(async () => {
      const r = await updateAssetAction(asset.id, {
        code: v.code,
        name: v.name,
        brand: v.brand,
        model: v.model,
        categoryId: v.categoryId || null,
        categoryName: v.categoryId ? undefined : v.categoryName,
        category: v.categoryName,
        value: Number(v.value) || 0,
        note: v.note,
        state: v.state,
      })
      if (!r.ok) return void setError(r.fieldErrors?.code ?? r.error)
      toast.success('Đã lưu tài sản')
      onClose()
      router.refresh()
    })
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Sửa tài sản · {asset.code}</DialogTitle>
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
            <Label htmlFor="ae-category">Loại</Label>
            <CategoryCombobox
              id="ae-category"
              categories={categories}
              value={v.categoryName}
              onChange={(name, matchedId) => setV({ ...v, categoryName: name, categoryId: matchedId ?? '' })}
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="ae-value">Giá trị</Label>
            <MoneyInput id="ae-value" value={v.value} onValueChange={(value) => setV({ ...v, value })} />
          </div>
          <div className="grid gap-1.5 sm:col-span-2">
            <Label htmlFor="ae-state">Trạng thái</Label>
            <OptionSelect
              id="ae-state"
              ariaLabel="Trạng thái"
              value={v.state}
              onValueChange={(next) => setV({ ...v, state: next as AssetUnifiedState })}
              options={ASSET_STATE_OPTIONS.map((s) => ({ value: s, label: s }))}
            />
          </div>
          <div className="grid gap-1.5 sm:col-span-2">
            <Label htmlFor="ae-note">Ghi chú</Label>
            <Textarea
              id="ae-note"
              rows={3}
              maxLength={2000}
              placeholder="Ví dụ: Đã thay gas tháng 10, bảo hành đến 12/2027"
              value={v.note}
              onChange={(e) => setV({ ...v, note: e.target.value })}
            />
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive sm:col-span-2">
              {error}
            </p>
          )}
        </div>
        <DialogFooter className="items-center sm:justify-between">
          <div>
            {asset.purchaseId && (
              <PurchaseHoverBadge
                purchaseId={asset.purchaseId}
                info={purchaseInfo}
                variant="button"
                label={purchaseInfo ? `Lô mua ${purchaseInfo.code}` : 'Xem lô mua hàng'}
              />
            )}
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={onClose}>
              Huỷ
            </Button>
            <Button disabled={pending || !v.code.trim() || !v.name.trim()} onClick={submitInfo}>
              Lưu
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
