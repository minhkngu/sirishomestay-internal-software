'use client'

import Link from 'next/link'
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ASSET_CONDITION, ASSET_CONDITIONS } from '@/domain/asset-labels'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { MoneyInput } from '@/components/ui/money-input'
import { OptionSelect } from '@/components/option-select'
import { createAssetAction } from '../server/assets/actions'
import type { AssetCategoryRow } from './category-settings'
import type { TreeFacility } from './location-types'
import type { AssetModelItem } from './model-list'

export function AssetForm({
  facilities,
  categories = [],
  models = [],
  defaultGroup = 'room_asset',
}: {
  facilities: TreeFacility[]
  categories?: AssetCategoryRow[]
  models?: AssetModelItem[]
  defaultGroup?: 'room_asset' | 'infrastructure'
}) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button size="sm" className="h-9 shrink-0" onClick={() => setOpen(true)}>
        <Plus className="size-4" />
        Thêm tài sản
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        {open && (
          <AssetDialogForm
            facilities={facilities}
            categories={categories}
            models={models}
            defaultGroup={defaultGroup}
            onClose={() => setOpen(false)}
          />
        )}
      </Dialog>
    </>
  )
}

function AssetDialogForm({
  facilities,
  categories,
  models,
  defaultGroup,
  onClose,
}: {
  facilities: TreeFacility[]
  categories: AssetCategoryRow[]
  models: AssetModelItem[]
  defaultGroup: 'room_asset' | 'infrastructure'
  onClose: () => void
}) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const assetCategories = categories.filter((c) => c.isActive && c.group !== 'stock')
  const assetModels = models.filter((m) => m.isActive && m.group !== 'stock')
  const defaultCat =
    defaultGroup === 'infrastructure'
      ? assetCategories.find((c) => c.group === 'infrastructure')
      : (assetCategories.find((c) => c.group === defaultGroup) ?? assetCategories[0])
  const firstFacId = facilities[0]?.id ?? ''
  const [v, setV] = useState({
    code: '',
    modelId: '',
    categoryId: defaultCat?.id ?? '',
    name: '',
    brand: '',
    model: '',
    category: defaultCat?.name ?? '',
    value: '',
    condition: ASSET_CONDITION.good as string,
    facilityId: firstFacId,
    where: `${defaultGroup === 'infrastructure' ? 'common' : 'warehouse'}:${firstFacId}`,
    locationNote: '',
  })
  const [error, setError] = useState<string | null>(null)
  const fac = facilities.find((f) => f.id === v.facilityId)
  const chosenCat = categories.find((c) => c.id === v.categoryId)
  const isInfra = chosenCat?.group === 'infrastructure' || v.where.startsWith('common:')

  function pickModel(modelId: string) {
    if (!modelId) {
      setV((prev) => ({ ...prev, modelId: '' }))
      return
    }
    const m = assetModels.find((x) => x.id === modelId)
    if (!m) return
    setV((prev) => ({
      ...prev,
      modelId: m.id,
      categoryId: m.categoryId,
      category: m.categoryName,
      name: m.name,
      brand: m.brand,
      model: m.model,
      value: m.defaultPrice ? String(m.defaultPrice) : prev.value,
      where:
        m.group === 'infrastructure'
          ? `common:${prev.facilityId}`
          : prev.where.startsWith('common:')
            ? `warehouse:${prev.facilityId}`
            : prev.where,
    }))
  }

  function pickCategory(categoryId: string) {
    const c = assetCategories.find((x) => x.id === categoryId)
    setV((prev) => ({
      ...prev,
      categoryId,
      category: c?.name ?? '',
      modelId:
        prev.modelId && assetModels.find((m) => m.id === prev.modelId)?.categoryId === categoryId ? prev.modelId : '',
      where:
        c?.group === 'infrastructure'
          ? `common:${prev.facilityId}`
          : c?.group === 'room_asset' && prev.where.startsWith('common:')
            ? `warehouse:${prev.facilityId}`
            : prev.where,
    }))
  }

  function submit() {
    setError(null)
    start(async () => {
      const [kind, id] = v.where.split(':')
      const r = await createAssetAction({
        code: v.code,
        name: v.name,
        brand: v.brand,
        model: v.model,
        category: v.category,
        categoryId: v.categoryId || null,
        modelId: v.modelId || null,
        locationNote: v.locationNote,
        value: Number(v.value) || 0,
        condition: v.condition,
        facilityId: v.facilityId,
        location: { kind, id },
      })
      if (!r.ok) {
        setError(r.fieldErrors?.code ?? r.error)
        return
      }
      onClose()
      router.refresh()
    })
  }

  return (
    <DialogContent className="sm:max-w-lg">
      <DialogHeader>
        <DialogTitle>Thêm tài sản</DialogTitle>
      </DialogHeader>
      <div className="grid gap-3 sm:grid-cols-2">
        {assetModels.length > 0 && (
          <div className="grid gap-1.5 sm:col-span-2">
            <Label htmlFor="asset-model-pick">Mẫu chuẩn (tuỳ chọn)</Label>
            <OptionSelect
              id="asset-model-pick"
              ariaLabel="Mẫu chuẩn"
              value={v.modelId}
              onValueChange={pickModel}
              options={[
                { value: '', label: 'Tự nhập hoặc chọn loại…' },
                ...assetModels.map((m) => ({
                  value: m.id,
                  label: `${m.name}${m.brand || m.model ? ` (${[m.brand, m.model].filter(Boolean).join(' ')})` : ''}`,
                })),
              ]}
            />
          </div>
        )}
        <div className="grid gap-1.5">
          <Label htmlFor="asset-code">Mã tài sản</Label>
          <Input
            id="asset-code"
            aria-label="Mã tài sản"
            value={v.code}
            onChange={(e) => setV({ ...v, code: e.target.value })}
            placeholder="ML-0001"
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="asset-name">Tên tài sản</Label>
          <Input
            id="asset-name"
            aria-label="Tên tài sản"
            value={v.name}
            onChange={(e) => setV({ ...v, name: e.target.value })}
            placeholder="Máy lạnh Daikin 1HP"
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="asset-brand">Hãng</Label>
          <Input
            id="asset-brand"
            aria-label="Hãng"
            value={v.brand}
            onChange={(e) => setV({ ...v, brand: e.target.value })}
            placeholder="Daikin"
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="asset-model">Model</Label>
          <Input
            id="asset-model"
            aria-label="Model"
            value={v.model}
            onChange={(e) => setV({ ...v, model: e.target.value })}
            placeholder="FTKB25"
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="asset-category">Loại tài sản</Label>
          <OptionSelect
            id="asset-category"
            ariaLabel="Loại tài sản"
            disabled={assetCategories.length === 0}
            value={assetCategories.length > 0 ? v.categoryId : ''}
            onValueChange={pickCategory}
            options={
              assetCategories.length > 0
                ? [{ value: '', label: 'Chọn loại…' }, ...assetCategories.map((c) => ({ value: c.id, label: c.name }))]
                : [{ value: '', label: 'Chưa có loại tài sản' }]
            }
          />
          {assetCategories.length === 0 && (
            <Link href="/settings?tab=asset-categories" className="text-xs text-primary hover:underline">
              Thêm loại tài sản trong Cài đặt
            </Link>
          )}
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="asset-value">Giá trị</Label>
          <MoneyInput
            id="asset-value"
            aria-label="Giá trị"
            placeholder="4,500,000"
            value={v.value}
            onValueChange={(value) => setV({ ...v, value })}
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="asset-condition">Tình trạng</Label>
          <OptionSelect
            id="asset-condition"
            ariaLabel="Tình trạng"
            value={v.condition}
            onValueChange={(next) => setV({ ...v, condition: next })}
            options={ASSET_CONDITIONS.map((c) => ({ value: c, label: c }))}
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="asset-facility">Cơ sở</Label>
          <OptionSelect
            id="asset-facility"
            ariaLabel="Cơ sở"
            value={v.facilityId}
            onValueChange={(next) =>
              setV({
                ...v,
                facilityId: next,
                where: `${chosenCat?.group === 'infrastructure' ? 'common' : 'warehouse'}:${next}`,
              })
            }
            options={facilities.map((f) => ({ value: f.id, label: f.name }))}
          />
        </div>
        <div className="grid gap-1.5 sm:col-span-2">
          <Label htmlFor="asset-location">Vị trí</Label>
          <OptionSelect
            id="asset-location"
            ariaLabel="Vị trí"
            value={v.where}
            onValueChange={(next) => setV({ ...v, where: next })}
            options={[
              { value: `warehouse:${v.facilityId}`, label: 'Kho' },
              { value: `common:${v.facilityId}`, label: 'Khu chung (Hạ tầng)' },
              ...(fac?.rooms ?? []).map((r) => ({ value: `room:${r.id}`, label: `Phòng ${r.code}` })),
            ]}
          />
        </div>
        {isInfra && (
          <div className="grid gap-1.5 sm:col-span-2">
            <Label htmlFor="asset-loc-note">Vị trí chi tiết</Label>
            <Input
              id="asset-loc-note"
              placeholder="Ví dụ: Hầm xe, Hành lang tầng 3, Phòng kỹ thuật mái"
              value={v.locationNote}
              onChange={(e) => setV({ ...v, locationNote: e.target.value })}
            />
          </div>
        )}
        {error && (
          <p role="alert" className="text-sm text-destructive sm:col-span-2">
            {error}
          </p>
        )}
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          Huỷ
        </Button>
        <Button disabled={pending || !v.code.trim() || !v.name.trim()} onClick={submit}>
          Lưu
        </Button>
      </DialogFooter>
    </DialogContent>
  )
}
