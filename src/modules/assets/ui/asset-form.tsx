'use client'

import Link from 'next/link'
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import {
  CheckIcon as Check,
  CaretDownIcon as ChevronDown,
  PlusIcon as Plus,
  MagnifyingGlassIcon as Search,
} from '@phosphor-icons/react/ssr'
import { toast } from 'sonner'
import { DateField } from '@/components/date-field'
import { RowRemoveButton } from '@/components/row-actions'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { ASSET_CONDITION, ASSET_CONDITIONS } from '@/domain/asset-labels'
import { todayVN } from '@/domain/dates'
import { commonAreaOptions, parseLocationValue } from '@/domain/location-areas'
import { formatVND } from '@/domain/money'
import { removeDiacritics } from '@/domain/text'
import { cn } from '@/lib/utils'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { MoneyInput } from '@/components/ui/money-input'
import { OptionSelect } from '@/components/option-select'
import { createExistingAssetsAction } from '../server/assets/actions'
import { createStockAction } from '../server/stock/actions'
import type { AssetCategoryRow } from './category-settings'
import type { TreeFacility } from './location-types'
import { ModelFormDialog, type AssetModelItem } from './model-list'

export type PendingPurchaseOption = {
  id: string
  code: string
  name: string
  categoryName: string
  trackingGroup?: string
  facilityId: string | null
  quantity: number
  assetCount: number
  unit: string
}

export type ReceivePurchaseFn = (input: unknown) => Promise<{ ok: true } | { ok: false; error: string }>

export function AssetForm({
  facilities,
  categories = [],
  models = [],
  pendingPurchases = [],
  onReceivePurchase,
}: {
  facilities: TreeFacility[]
  categories?: AssetCategoryRow[]
  models?: AssetModelItem[]
  pendingPurchases?: PendingPurchaseOption[]
  onReceivePurchase?: ReceivePurchaseFn
}) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button data-add size="sm" variant="outline" className="h-9 shrink-0" onClick={() => setOpen(true)}>
        <Plus className="size-4" />
        Thêm tài sản
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        {open && (
          <AssetDialogForm
            facilities={facilities}
            categories={categories}
            models={models}
            pendingPurchases={pendingPurchases}
            onReceivePurchase={onReceivePurchase}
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
  pendingPurchases,
  onReceivePurchase,
  onClose,
}: {
  facilities: TreeFacility[]
  categories: AssetCategoryRow[]
  models: AssetModelItem[]
  pendingPurchases: PendingPurchaseOption[]
  onReceivePurchase?: ReceivePurchaseFn
  onClose: () => void
}) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [extraModels, setExtraModels] = useState<AssetModelItem[]>([])
  const [pickingModel, setPickingModel] = useState(false)
  const [modelSearch, setModelSearch] = useState('')
  const [creatingModel, setCreatingModel] = useState(false)
  const [initialModelName, setInitialModelName] = useState('')
  const assetModels = [...models, ...extraModels].filter((m) => m.isActive)
  const assetCategories = categories.filter((c) => c.isActive)
  const catalogOptions = [
    ...assetModels.map((m) => ({
      value: `model:${m.id}`,
      label: `${m.name}${m.brand || m.model ? ` (${[m.brand, m.model].filter(Boolean).join(' ')})` : ''} · ${m.categoryName}`,
      name: m.name,
      brand: m.brand,
      model: m.model,
      categoryId: m.categoryId,
      categoryName: m.categoryName,
      modelId: m.id as string | null,
      codePrefix: m.codePrefix,
      unit: m.unit,
      group: m.group,
      defaultPrice: m.defaultPrice,
    })),
    ...assetCategories
      .filter((c) => !assetModels.some((m) => m.categoryId === c.id))
      .map((c) => ({
        value: `cat:${c.id}`,
        label: c.name,
        name: c.name,
        brand: '',
        model: '',
        categoryId: c.id,
        categoryName: c.name,
        modelId: null as string | null,
        codePrefix: c.codePrefix,
        unit: 'cái',
        group: c.group,
        defaultPrice: 0,
      })),
  ]
  const firstFacId = facilities[0]?.id ?? ''
  const [source, setSource] = useState<'purchase' | 'existing'>(pendingPurchases.length > 0 ? 'purchase' : 'existing')
  const firstPurchase = pendingPurchases[0]
  const [purchaseId, setPurchaseId] = useState(firstPurchase?.id ?? '')
  const [recvFacId, setRecvFacId] = useState(firstPurchase?.facilityId ?? firstFacId)
  const [recvWhere, setRecvWhere] = useState(
    (firstPurchase?.facilityId ?? firstFacId) ? `warehouse:${firstPurchase?.facilityId ?? firstFacId}` : '',
  )
  const [recvLocNote, setRecvLocNote] = useState('')
  const [receivedOn, setReceivedOn] = useState(todayVN())
  const [v, setV] = useState({
    modelId: '',
    quantity: '1',
    code: '',
    value: '',
    condition: ASSET_CONDITION.good as string,
    facilityId: firstFacId,
    where: `warehouse:${firstFacId}`,
    locationNote: '',
  })
  const [error, setError] = useState<string | null>(null)
  const fac = facilities.find((f) => f.id === v.facilityId)
  const chosenModel = catalogOptions.find((m) => m.value === v.modelId)
  const isStockModel = chosenModel?.group === 'stock'
  const qty = Math.floor(Number(v.quantity) || 0)
  const codePrefix = (chosenModel?.codePrefix?.trim() || 'TS').toUpperCase()
  const isInfra = v.where.startsWith('common:')
  const chosenPurchase = pendingPurchases.find((p) => p.id === purchaseId)
  const isStockPurchase = chosenPurchase?.trackingGroup === 'stock'
  const remainingCount = chosenPurchase
    ? isStockPurchase
      ? chosenPurchase.quantity
      : Math.max(0, chosenPurchase.quantity - chosenPurchase.assetCount)
    : 0
  const activeRecvFacId = chosenPurchase?.facilityId ?? recvFacId
  const recvFac = facilities.find((f) => f.id === activeRecvFacId)

  function pickPurchase(nextId: string) {
    setPurchaseId(nextId)
    const p = pendingPurchases.find((x) => x.id === nextId)
    const fId = p?.facilityId ?? firstFacId
    setRecvFacId(fId)
    setRecvWhere(fId ? `warehouse:${fId}` : '')
    setRecvLocNote('')
  }

  function submitPurchase() {
    if (!chosenPurchase || !onReceivePurchase) return
    setError(null)
    start(async () => {
      const { kind, id, area } = parseLocationValue(recvWhere)
      const to = kind && id && kind !== 'unassigned' ? { kind: kind as 'warehouse' | 'common' | 'room', id } : undefined
      const r = await onReceivePurchase({
        purchaseId: chosenPurchase.id,
        ...(chosenPurchase.facilityId ? {} : { facilityId: recvFacId }),
        receivedOn,
        to,
        locationNote: area || recvLocNote,
      })
      if (!r.ok) {
        setError(r.error)
        return
      }
      toast.success(
        isStockPurchase
          ? `Đã nhập ${remainingCount} ${chosenPurchase.unit} từ ${chosenPurchase.code}`
          : `Đã sinh ${remainingCount} tài sản từ ${chosenPurchase.code}`,
      )
      onClose()
      router.refresh()
    })
  }

  function pickModel(value: string) {
    const m = catalogOptions.find((x) => x.value === value)
    setV((prev) => ({
      ...prev,
      modelId: value,
      value: m?.defaultPrice ? String(m.defaultPrice) : prev.value,
      where: m?.group === 'stock' && prev.where.startsWith('unassigned:') ? `warehouse:${prev.facilityId}` : prev.where,
    }))
  }

  function submit() {
    if (!chosenModel || qty < 1) return
    setError(null)
    start(async () => {
      const { kind, id, area } = parseLocationValue(v.where)
      if (isStockModel) {
        const locKind = kind === 'room' || kind === 'common' || kind === 'warehouse' ? kind : 'warehouse'
        const r = await createStockAction({
          facilityId: v.facilityId,
          modelId: chosenModel.modelId,
          categoryId: chosenModel.categoryId,
          name: chosenModel.name,
          unit: chosenModel.unit,
          category: chosenModel.categoryName,
          initialQuantity: qty,
          location: { kind: locKind, id: id || v.facilityId },
        })
        if (!r.ok) {
          setError(r.error)
          return
        }
        toast.success(`Đã nhập ${qty} ${chosenModel.unit} ${chosenModel.name}`)
        onClose()
        router.refresh()
        return
      }
      const r = await createExistingAssetsAction({
        quantity: qty,
        code: qty === 1 ? v.code : undefined,
        codePrefix: chosenModel.codePrefix,
        name: chosenModel.name,
        brand: chosenModel.brand,
        model: chosenModel.model,
        category: chosenModel.categoryName,
        categoryId: chosenModel.categoryId,
        modelId: chosenModel.modelId,
        locationNote: area || v.locationNote,
        value: Number(v.value) || 0,
        condition: v.condition,
        facilityId: v.facilityId,
        location: { kind, id },
      })
      if (!r.ok) {
        setError(r.fieldErrors?.code ?? r.fieldErrors?.quantity ?? r.error)
        return
      }
      toast.success(
        r.data.count > 1
          ? `Đã sinh ${r.data.count} tài sản (${r.data.codes[0]}…${r.data.codes[r.data.codes.length - 1]})`
          : `Đã thêm tài sản ${r.data.codes[0]}`,
      )
      onClose()
      router.refresh()
    })
  }

  return (
    <DialogContent className="sm:max-w-2xl">
      <DialogHeader>
        <DialogTitle>Thêm tài sản</DialogTitle>
      </DialogHeader>
      <div className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1">
        {(
          [
            ['purchase', 'Từ lô mua hàng'],
            ['existing', 'Từ danh mục'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => {
              setError(null)
              setSource(key)
            }}
            className={cn(
              'rounded-md px-3 py-1.5 text-xs font-medium transition-colors',
              source === key
                ? 'bg-background text-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {source === 'purchase' ? (
        <div className="space-y-3">
          {pendingPurchases.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border/80 px-4 py-6 text-center text-sm text-muted-foreground">
              <p>Không có lô mua hàng nào đang chờ sinh tài sản.</p>
              <Link
                prefetch={false}
                href="/purchasing"
                className="mt-1.5 inline-block text-xs text-primary hover:underline"
              >
                Mở trang Mua hàng
              </Link>
            </div>
          ) : (
            <>
              <div className="grid gap-1.5">
                <Label htmlFor="asset-purchase-pick">Lô mua hàng</Label>
                <OptionSelect
                  id="asset-purchase-pick"
                  ariaLabel="Lô mua hàng"
                  value={purchaseId}
                  onValueChange={pickPurchase}
                  options={pendingPurchases.map((p) => {
                    const sl = p.trackingGroup === 'stock' ? p.quantity : Math.max(0, p.quantity - p.assetCount)
                    const tag = p.trackingGroup === 'stock' ? 'Số lượng' : 'Từng chiếc'
                    return {
                      value: p.id,
                      label: `[${tag}] ${p.code} · ${p.categoryName || p.name} (SL ${sl} ${p.unit})`,
                    }
                  })}
                />
              </div>
              {chosenPurchase && (
                <>
                  <p className="rounded-md bg-muted/60 px-2.5 py-2 text-xs text-foreground">
                    {isStockPurchase ? (
                      <>
                        Lô <strong>vật tư (số lượng)</strong> — hệ thống sẽ ghi nhận đủ{' '}
                        <strong>
                          {remainingCount} {chosenPurchase.unit}
                        </strong>{' '}
                        trong 1 dòng tại vị trí đã chọn.
                      </>
                    ) : (
                      <>
                        Lô <strong>tài sản (từng chiếc)</strong> — hệ thống sẽ tự động sinh{' '}
                        <strong>{remainingCount}</strong> dòng tài sản riêng lẻ theo SL mua ({chosenPurchase.quantity}{' '}
                        {chosenPurchase.unit}) và xếp vào vị trí đã chọn.
                      </>
                    )}
                  </p>
                  {!chosenPurchase.facilityId && (
                    <div className="grid gap-1.5">
                      <Label htmlFor="asset-recv-facility">Về toà nào?</Label>
                      <OptionSelect
                        id="asset-recv-facility"
                        ariaLabel="Về toà nào"
                        value={recvFacId}
                        onValueChange={(next) => {
                          setRecvFacId(next)
                          setRecvWhere(`warehouse:${next}`)
                        }}
                        options={facilities.map((f) => ({ value: f.id, label: f.name }))}
                      />
                    </div>
                  )}
                  {activeRecvFacId && (
                    <div className="grid gap-1.5">
                      <Label htmlFor="asset-recv-location">Vị trí nhận</Label>
                      <OptionSelect
                        id="asset-recv-location"
                        ariaLabel="Vị trí nhận"
                        value={recvWhere}
                        onValueChange={setRecvWhere}
                        options={[
                          { value: `warehouse:${activeRecvFacId}`, label: 'Kho' },
                          ...commonAreaOptions(activeRecvFacId, recvFac?.commonLocations, 'Khu chung (Hạ tầng)'),
                          ...(recvFac?.rooms ?? []).map((r) => ({ value: `room:${r.id}`, label: `Phòng ${r.code}` })),
                          ...(isStockPurchase
                            ? []
                            : [{ value: `unassigned:${activeRecvFacId}`, label: 'Chưa xếp (phân bổ sau)' }]),
                        ]}
                      />
                    </div>
                  )}
                  {recvWhere.startsWith('common:') && (
                    <div className="grid gap-1.5">
                      <Label htmlFor="asset-recv-loc-note">Vị trí chi tiết</Label>
                      <Input
                        id="asset-recv-loc-note"
                        placeholder="Ví dụ: Hầm xe, Hành lang tầng 3…"
                        value={recvLocNote}
                        onChange={(e) => setRecvLocNote(e.target.value)}
                      />
                    </div>
                  )}
                  <DateField
                    id="asset-recv-date"
                    label="Ngày hàng về"
                    value={receivedOn}
                    onValueChange={setReceivedOn}
                  />
                </>
              )}
              {error && (
                <p role="alert" className="text-sm text-destructive">
                  {error}
                </p>
              )}
            </>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={onClose}>
              Huỷ
            </Button>
            {pendingPurchases.length > 0 && (
              <Button
                disabled={pending || !chosenPurchase || remainingCount < 1 || !activeRecvFacId || !onReceivePurchase}
                onClick={submitPurchase}
              >
                {chosenPurchase && isStockPurchase
                  ? `Nhập ${remainingCount} ${chosenPurchase.unit}`
                  : `Sinh ${remainingCount} tài sản`}
              </Button>
            )}
          </DialogFooter>
        </div>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5 sm:col-span-2">
              <Label>Sản phẩm trong Danh mục</Label>
              <Popover
                open={pickingModel}
                onOpenChange={(next) => {
                  setPickingModel(next)
                  if (!next) setModelSearch('')
                }}
              >
                <div className="relative">
                  <PopoverTrigger
                    type="button"
                    aria-label="Chọn hoặc tạo sản phẩm"
                    className={cn(
                      'flex min-h-9 w-full items-center justify-between gap-2 rounded-md border border-input bg-transparent px-2.5 py-1 text-left text-sm shadow-xs transition-colors hover:bg-muted/30 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none',
                      !chosenModel && 'text-muted-foreground',
                    )}
                  >
                    <span className={cn('min-w-0 flex-1 truncate', chosenModel && 'pr-7')}>
                      {chosenModel ? (
                        <span className="inline-flex max-w-full items-center rounded-md bg-muted px-2 py-0.5 text-xs font-medium text-foreground">
                          <span className="truncate">{chosenModel.label}</span>
                        </span>
                      ) : (
                        'Chọn hoặc tạo sản phẩm…'
                      )}
                    </span>
                    <ChevronDown
                      className={cn(
                        'size-4 shrink-0 text-muted-foreground transition-transform',
                        pickingModel && 'rotate-180',
                      )}
                    />
                  </PopoverTrigger>
                  {chosenModel && (
                    <span className="absolute right-8 top-1/2 -translate-y-1/2">
                      <RowRemoveButton
                        label="Bỏ chọn sản phẩm"
                        onClick={() => setV((prev) => ({ ...prev, modelId: '' }))}
                      />
                    </span>
                  )}
                </div>
                <PopoverContent align="start" className="w-80 gap-1.5 p-2">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      autoFocus
                      value={modelSearch}
                      onChange={(e) => setModelSearch(e.target.value)}
                      placeholder="Tìm tên, hãng, model, loại…"
                      className="h-8 pl-8 text-xs"
                      autoComplete="off"
                    />
                  </div>
                  <div role="listbox" className="max-h-56 space-y-0.5 overflow-y-auto pt-0.5">
                    {catalogOptions
                      .filter((item) => {
                        const q = removeDiacritics(modelSearch).trim().toLowerCase()
                        if (!q) return true
                        return removeDiacritics(`${item.label} ${item.categoryName}`).toLowerCase().includes(q)
                      })
                      .map((item) => {
                        const selected = v.modelId === item.value
                        return (
                          <button
                            key={item.value}
                            type="button"
                            role="option"
                            aria-selected={selected}
                            onClick={() => {
                              pickModel(item.value)
                              setPickingModel(false)
                              setModelSearch('')
                            }}
                            className={cn(
                              'flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-xs transition-colors hover:bg-accent',
                              selected && 'bg-accent/70',
                            )}
                          >
                            <span className="min-w-0 flex-1">
                              <span className="flex items-center gap-1.5">
                                <span className="truncate font-medium text-foreground">{item.name}</span>
                                <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-xs font-medium text-muted-foreground">
                                  {item.group === 'stock' ? 'Số lượng' : 'Từng chiếc'}
                                </span>
                              </span>
                              <span className="block truncate text-xs text-muted-foreground">
                                {item.categoryName}
                                {item.brand || item.model
                                  ? ` · ${[item.brand, item.model].filter(Boolean).join(' ')}`
                                  : ''}
                                {item.defaultPrice ? ` · ~${formatVND(item.defaultPrice)} đ` : ''}
                              </span>
                            </span>
                            {selected && <Check className="size-3.5 shrink-0 text-primary" />}
                          </button>
                        )
                      })}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setInitialModelName(modelSearch.trim())
                      setPickingModel(false)
                      setModelSearch('')
                      setCreatingModel(true)
                    }}
                    className="flex w-full items-center gap-1.5 border-t border-border/60 px-2 pt-2 pb-1 text-left text-xs font-medium text-primary hover:underline"
                  >
                    <Plus className="size-3.5" />
                    Tạo sản phẩm mới
                    {modelSearch.trim() ? ` "${modelSearch.trim()}"` : ''}
                  </button>
                </PopoverContent>
              </Popover>
              {creatingModel && (
                <ModelFormDialog
                  categories={assetCategories}
                  initialName={initialModelName}
                  onCreated={(m) => {
                    setExtraModels((prev) => [...prev, m])
                    setV((prev) => ({
                      ...prev,
                      modelId: `model:${m.id}`,
                      value: m.defaultPrice ? String(m.defaultPrice) : prev.value,
                      where:
                        m.group === 'stock' && prev.where.startsWith('unassigned:')
                          ? `warehouse:${prev.facilityId}`
                          : prev.where,
                    }))
                    setCreatingModel(false)
                  }}
                  onClose={() => setCreatingModel(false)}
                />
              )}
            </div>
            {chosenModel && (
              <>
                <p className="rounded-md bg-muted/60 px-2.5 py-2 text-xs text-foreground sm:col-span-2">
                  {isStockModel ? (
                    <>
                      Nhóm <strong>vật tư (số lượng)</strong> — hệ thống sẽ ghi nhận đủ{' '}
                      <strong>
                        {Math.max(1, qty)} {chosenModel.unit}
                      </strong>{' '}
                      trong 1 dòng tại vị trí đã chọn.
                    </>
                  ) : (
                    <>
                      Nhóm <strong>tài sản (từng chiếc)</strong> — hệ thống sẽ sinh <strong>{Math.max(1, qty)}</strong>{' '}
                      dòng tài sản có mã riêng ({codePrefix}-0001…).
                    </>
                  )}
                </p>
                <div className={cn('grid gap-1.5', isStockModel && 'sm:col-span-2')}>
                  <Label htmlFor="asset-qty">Số lượng</Label>
                  <Input
                    id="asset-qty"
                    aria-label="Số lượng"
                    type="number"
                    min={1}
                    max={500}
                    value={v.quantity}
                    onChange={(e) => setV({ ...v, quantity: e.target.value })}
                  />
                </div>
                {!isStockModel && (
                  <>
                    <div className="grid gap-1.5">
                      <Label htmlFor="asset-code">Mã tài sản</Label>
                      <Input
                        id="asset-code"
                        aria-label="Mã tài sản"
                        disabled={qty > 1}
                        value={qty > 1 ? '' : v.code}
                        onChange={(e) => setV({ ...v, code: e.target.value })}
                        placeholder={
                          qty > 1
                            ? `Tự động sinh ${qty} mã (${codePrefix}-0001…)`
                            : `Để trống để tự sinh (${codePrefix}-0001)`
                        }
                      />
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
                  </>
                )}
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
                        where: `warehouse:${next}`,
                      })
                    }
                    options={facilities.map((f) => ({ value: f.id, label: f.name }))}
                  />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="asset-location">Vị trí</Label>
                  <OptionSelect
                    id="asset-location"
                    ariaLabel="Vị trí"
                    value={v.where}
                    onValueChange={(next) => setV({ ...v, where: next })}
                    options={[
                      { value: `warehouse:${v.facilityId}`, label: 'Kho' },
                      ...commonAreaOptions(v.facilityId, fac?.commonLocations, 'Khu chung (Hạ tầng)'),
                      ...(fac?.rooms ?? []).map((r) => ({ value: `room:${r.id}`, label: `Phòng ${r.code}` })),
                      ...(isStockModel
                        ? []
                        : [{ value: `unassigned:${v.facilityId}`, label: 'Chưa xếp (phân bổ sau)' }]),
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
              </>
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
            {chosenModel && (
              <Button disabled={pending || qty < 1 || qty > 500} onClick={submit}>
                {isStockModel
                  ? `Nhập ${Math.max(1, qty)} ${chosenModel.unit || 'cái'}`
                  : qty > 1
                    ? `Sinh ${qty} tài sản`
                    : 'Thêm tài sản'}
              </Button>
            )}
          </DialogFooter>
        </>
      )}
    </DialogContent>
  )
}
