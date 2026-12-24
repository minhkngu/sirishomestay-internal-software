'use client'

import Link from 'next/link'
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'
import { createStockAction, stockMoveAction, updateStockAction } from '../server/stock/actions'
import type { Location } from '../server/assets/service'
import { CategoryCombobox } from './category-combobox'
import type { AssetCategoryRow } from './category-settings'
import type { TreeFacility } from './location-types'
import type { AssetModelItem } from './model-list'
import type { StockRow } from './stock-table'
import { OptionSelect } from '@/components/option-select'

const locationOptions = (facility: TreeFacility | undefined) =>
  facility
    ? [
        { value: `warehouse:${facility.id}`, label: 'Kho' },
        { value: `common:${facility.id}`, label: 'Khu chung' },
        ...facility.rooms.map((r) => ({ value: `room:${r.id}`, label: `Phòng ${r.code}` })),
      ]
    : []

const toLocation = (value: string): Location => {
  const [kind, id] = value.split(':')
  return { kind: kind as Location['kind'], id }
}

export function AddStockItemDialog({
  facilities,
  models = [],
  open,
  onOpenChange,
}: {
  facilities: TreeFacility[]
  models?: AssetModelItem[]
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {open && <AddStockItemBody facilities={facilities} models={models} onClose={() => onOpenChange(false)} />}
    </Dialog>
  )
}

function AddStockItemBody({
  facilities,
  models,
  onClose,
}: {
  facilities: TreeFacility[]
  models: AssetModelItem[]
  onClose: () => void
}) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const stockModels = models.filter((m) => m.isActive && m.group === 'stock')
  const firstFacId = facilities[0]?.id ?? ''
  const [facilityId, setFacility] = useState(firstFacId)
  const [where, setWhere] = useState(`warehouse:${firstFacId}`)
  const [modelId, setModelId] = useState('')
  const [initialQuantity, setInitialQuantity] = useState('1')
  const [error, setError] = useState<string | null>(null)
  const fac = facilities.find((f) => f.id === facilityId)
  const chosenModel = stockModels.find((x) => x.id === modelId)

  const submit = () => {
    if (!chosenModel) return
    start(async () => {
      setError(null)
      const qty = Math.max(0, Math.floor(Number(initialQuantity) || 0))
      const result = await createStockAction({
        facilityId,
        name: chosenModel.name,
        unit: chosenModel.unit,
        category: chosenModel.categoryName,
        categoryId: chosenModel.categoryId,
        modelId: chosenModel.id,
        initialQuantity: qty,
        location: where ? toLocation(where) : undefined,
      })
      if (!result.ok) {
        setError(result.error)
        return
      }
      onClose()
      router.refresh()
    })
  }

  return (
    <DialogContent className="sm:max-w-lg">
      <DialogHeader>
        <DialogTitle>Nhập vật tư có sẵn</DialogTitle>
      </DialogHeader>
      <div className="grid gap-3">
        <div className="grid gap-1.5">
          <Label htmlFor="stock-model">Vật tư trong Danh mục</Label>
          <OptionSelect
            id="stock-model"
            ariaLabel="Vật tư trong Danh mục"
            disabled={stockModels.length === 0}
            value={modelId}
            onValueChange={setModelId}
            options={
              stockModels.length > 0
                ? [
                    { value: '', label: 'Chọn vật tư…' },
                    ...stockModels.map((m) => ({
                      value: m.id,
                      label: `${m.name} (${m.categoryName} · ${m.unit})`,
                    })),
                  ]
                : [{ value: '', label: 'Chưa có vật tư nào trong Danh mục' }]
            }
          />
          {stockModels.length === 0 && (
            <Link prefetch={false} href="/catalog" className="text-xs text-primary hover:underline">
              Mở Danh mục để tạo vật tư trước
            </Link>
          )}
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="stock-facility">Cơ sở</Label>
          <OptionSelect
            id="stock-facility"
            ariaLabel="Cơ sở"
            value={facilityId}
            onValueChange={(next) => {
              setFacility(next)
              setWhere(`warehouse:${next}`)
            }}
            options={facilities.map((f) => ({ value: f.id, label: f.name }))}
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="stock-loc">Vị trí</Label>
            <OptionSelect
              id="stock-loc"
              ariaLabel="Vị trí"
              value={where}
              onValueChange={setWhere}
              options={[
                { value: `warehouse:${facilityId}`, label: 'Kho' },
                { value: `common:${facilityId}`, label: 'Khu chung' },
                ...(fac?.rooms ?? []).map((r) => ({ value: `room:${r.id}`, label: `Phòng ${r.code}` })),
              ]}
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="stock-qty">Số lượng ({chosenModel?.unit ?? 'đơn vị'})</Label>
            <Input
              id="stock-qty"
              type="number"
              min={0}
              value={initialQuantity}
              onChange={(e) => setInitialQuantity(e.target.value)}
            />
          </div>
        </div>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          Huỷ
        </Button>
        <Button disabled={pending || !facilityId || !chosenModel} onClick={submit}>
          Lưu vật tư
        </Button>
      </DialogFooter>
    </DialogContent>
  )
}

const MODES = [
  { value: 'receive', label: 'Nhập kho' },
  { value: 'move', label: 'Chuyển' },
  { value: 'consume', label: 'Xuất dùng' },
] as const

export function StockMoveDialog({
  rows,
  facilities,
  initialRow,
  open,
  onOpenChange,
}: {
  rows: StockRow[]
  facilities: TreeFacility[]
  initialRow?: StockRow
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {open && (
        <StockMoveBody
          rows={rows}
          facilities={facilities}
          initialRow={initialRow}
          onClose={() => onOpenChange(false)}
        />
      )}
    </Dialog>
  )
}

function StockMoveBody({
  rows,
  facilities,
  initialRow,
  onClose,
}: {
  rows: StockRow[]
  facilities: TreeFacility[]
  initialRow?: StockRow
  onClose: () => void
}) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const initialLoc =
    initialRow?.locationKind && initialRow?.locationId ? `${initialRow.locationKind}:${initialRow.locationId}` : ''
  const [mode, setMode] = useState<'receive' | 'move' | 'consume'>('receive')
  const [itemId, setItemId] = useState(initialRow?.itemId ?? '')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState(initialLoc)
  // Toà đến khi chuyển; rỗng = cùng toà với vật tư
  const [toFacilityId, setToFacilityId] = useState('')
  const [quantity, setQuantity] = useState('1')
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)

  const items = Array.from(new Map(rows.map((r) => [r.itemId, r])).values())
  const selected = items.find((r) => r.itemId === itemId)
  const facility = facilities.find((f) => f.id === selected?.facilityId)
  const locations = locationOptions(facility)
  const toFacility = mode === 'move' ? (facilities.find((f) => f.id === toFacilityId) ?? facility) : facility
  const toLocations = locationOptions(toFacility)

  const validQuantity = Number.isSafeInteger(Number(quantity)) && Number(quantity) > 0
  const canSubmit =
    Boolean(itemId) && validQuantity && (mode === 'receive' || Boolean(from)) && (mode === 'consume' || Boolean(to))

  const submit = () => {
    if (!selected || !facility) return
    start(async () => {
      setError(null)
      const fallback = { kind: 'warehouse' as const, id: facility.id }
      const result = await stockMoveAction(
        mode,
        itemId,
        from ? toLocation(from) : fallback,
        to ? toLocation(to) : fallback,
        Number(quantity),
        reason,
      )
      if (!result.ok) {
        setError(result.error)
        return
      }
      onClose()
      router.refresh()
    })
  }

  return (
    <DialogContent className="sm:max-w-2xl">
      <DialogHeader>
        <DialogTitle>Cập nhật kho</DialogTitle>
      </DialogHeader>
      <div className="space-y-3">
        <div className="grid grid-cols-3 gap-1 rounded-xl bg-muted p-1" role="group" aria-label="Thao tác kho">
          {MODES.map((m) => (
            <button
              key={m.value}
              type="button"
              onClick={() => {
                setMode(m.value)
                setFrom(m.value === 'receive' ? '' : initialLoc)
                setTo(m.value === 'receive' ? initialLoc : '')
                setToFacilityId('')
              }}
              className={cn(
                'h-8 rounded-lg text-xs font-medium transition-colors',
                mode === m.value
                  ? 'border border-border/80 bg-card text-foreground'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {m.label}
            </button>
          ))}
        </div>

        <div className="grid gap-1.5">
          <Label htmlFor="stock-item">Vật tư</Label>
          <OptionSelect
            id="stock-item"
            ariaLabel="Vật tư"
            value={itemId}
            onValueChange={(next) => {
              setItemId(next)
              setFrom('')
              setTo('')
              setToFacilityId('')
            }}
            options={[
              { value: '', label: '— chọn vật tư —' },
              ...items.map((r) => ({
                value: r.itemId,
                label: `${r.name} — ${facilities.find((f) => f.id === r.facilityId)?.name}`,
              })),
            ]}
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          {mode !== 'receive' && (
            <div className="grid gap-1.5">
              <Label htmlFor="stock-from">Từ vị trí</Label>
              <OptionSelect
                id="stock-from"
                ariaLabel="Từ vị trí"
                value={from}
                onValueChange={setFrom}
                options={[{ value: '', label: '— chọn nguồn —' }, ...locations]}
              />
            </div>
          )}
          {mode === 'move' && (
            <div className="grid gap-1.5">
              <Label htmlFor="stock-to-facility">Đến toà</Label>
              <OptionSelect
                id="stock-to-facility"
                ariaLabel="Đến toà"
                value={toFacility?.id ?? ''}
                onValueChange={(next) => {
                  setToFacilityId(next)
                  setTo('')
                }}
                options={facilities.map((f) => ({ value: f.id, label: f.name }))}
              />
            </div>
          )}
          {mode !== 'consume' && (
            <div className="grid gap-1.5">
              <Label htmlFor="stock-to">Đến vị trí</Label>
              <OptionSelect
                id="stock-to"
                ariaLabel="Đến vị trí"
                value={to}
                onValueChange={setTo}
                options={[{ value: '', label: '— chọn đích —' }, ...(mode === 'move' ? toLocations : locations)]}
              />
            </div>
          )}
          <div className="grid gap-1.5">
            <Label htmlFor="stock-qty">Số lượng</Label>
            <Input
              id="stock-qty"
              type="number"
              min="1"
              step="1"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              className="tabular-nums"
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="stock-reason">Lý do</Label>
            <Input
              id="stock-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Lắp cho khách mới…"
            />
          </div>
        </div>

        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          Huỷ
        </Button>
        <Button disabled={pending || !canSubmit} onClick={submit}>
          Lưu thay đổi
        </Button>
      </DialogFooter>
    </DialogContent>
  )
}

/** Sửa vật tư: tên, đơn vị, loại. Cơ sở và số lượng không đổi ở đây (số lượng đổi bằng "Cập nhật kho"). */
export function EditStockItemDialog({
  item,
  categories = [],
  onClose,
}: {
  item: Pick<StockRow, 'itemId' | 'name' | 'unit' | 'category'>
  categories?: AssetCategoryRow[]
  onClose: () => void
}) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [name, setName] = useState(item.name)
  const [unit, setUnit] = useState(item.unit)
  const [category, setCategory] = useState(item.category)
  const [categoryId, setCategoryId] = useState(
    () => categories.find((c) => c.name.trim().toLowerCase() === item.category.trim().toLowerCase())?.id ?? '',
  )
  const [error, setError] = useState<string | null>(null)

  const submit = () =>
    start(async () => {
      setError(null)
      const result = await updateStockAction(item.itemId, {
        name,
        unit,
        category,
        categoryId: categoryId || null,
        categoryName: categoryId ? undefined : category || undefined,
      })
      if (!result.ok) return void setError(result.error)
      onClose()
      router.refresh()
    })

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Sửa vật tư</DialogTitle>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="se-name">Tên vật tư</Label>
            <Input id="se-name" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="se-unit">Đơn vị</Label>
              <Input id="se-unit" value={unit} onChange={(e) => setUnit(e.target.value)} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="se-category">Loại</Label>
              <CategoryCombobox
                id="se-category"
                categories={categories}
                value={category}
                onChange={(nextName, matchedId) => {
                  setCategory(nextName)
                  setCategoryId(matchedId ?? '')
                }}
              />
            </div>
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Huỷ
          </Button>
          <Button disabled={pending || !name.trim() || !unit.trim()} onClick={submit}>
            Lưu
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
