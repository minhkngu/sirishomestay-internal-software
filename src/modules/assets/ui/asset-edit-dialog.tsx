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
import type { AssetRow } from './asset-table'

/** Sửa tài sản: mã, tên, loại, giá trị, tình trạng và trạng thái (đang dùng, hỏng, đã thanh lý). Vị trí đổi bằng "Chuyển". */
export function AssetEditDialog({
  asset,
  onClose,
  onOpenPurchase,
}: {
  asset: AssetRow
  onClose: () => void
  onOpenPurchase?: (asset: AssetRow) => void
}) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [v, setV] = useState({
    code: asset.code,
    name: asset.name,
    category: asset.category,
    value: String(asset.value),
    condition: asset.condition,
    status: asset.status as AssetStatus,
  })
  // Tình trạng nhập tay có thể là giá trị ngoài danh sách chọn (như khi bàn giao đánh dấu mất): vẫn giữ để không mất dữ liệu
  const conditions = [...new Set<string>([...ASSET_CONDITIONS, asset.condition].filter(Boolean))]

  function submit() {
    setError(null)
    start(async () => {
      const r = await updateAssetAction(asset.id, {
        code: v.code,
        name: v.name,
        category: v.category,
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
            <Label htmlFor="ae-category">Loại</Label>
            <Input id="ae-category" value={v.category} onChange={(e) => setV({ ...v, category: e.target.value })} />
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
          {error && (
            <p role="alert" className="text-sm text-destructive sm:col-span-2">
              {error}
            </p>
          )}
        </div>
        <DialogFooter className="items-center sm:justify-between">
          {onOpenPurchase ? (
            <button
              type="button"
              onClick={() => onOpenPurchase(asset)}
              className="text-sm font-medium text-primary hover:underline"
            >
              {asset.hasPurchase ? 'Xem lịch sử mua hàng' : 'Tạo đơn mua hàng'}
            </button>
          ) : (
            <Link
              href={asset.hasPurchase ? `/purchasing?open=${asset.id}` : `/purchasing?newAssetId=${asset.id}`}
              className="text-sm font-medium text-primary hover:underline"
            >
              {asset.hasPurchase ? 'Xem đơn mua hàng' : 'Tạo đơn mua hàng'}
            </Link>
          )}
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
