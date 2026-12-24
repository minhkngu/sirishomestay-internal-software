'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { toast } from 'sonner'
import { CheckIcon as Check, PlusIcon as Plus, MagnifyingGlassIcon as Search } from '@phosphor-icons/react/ssr'
import { PickerField } from '@/components/picker-field'
import { RowRemoveButton } from '@/components/row-actions'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { FormDialog } from '@/components/form-dialog'
import { OptionSelect } from '@/components/option-select'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { MoneyInput } from '@/components/ui/money-input'
import { Popover, PopoverContent } from '@/components/ui/popover'
import type { AssetGroup } from '@/domain/asset-labels'
import { formatVND } from '@/domain/money'
import { removeDiacritics } from '@/domain/text'
import { cn } from '@/lib/utils'
import { createAssetModelAction } from '@/modules/assets/actions'
import { CategoryCombobox } from '@/modules/assets/ui'
import { ContactField, type ContactOption } from '@/modules/contacts/ui'
import { createPurchaseAction, revertPurchaseReceiveAction, updatePurchaseAction } from '../server/purchases/actions'

export type PurchaseModelOption = {
  id: string
  name: string
  brand: string
  model: string
  categoryName: string
  group: AssetGroup
  unit: string
  defaultPrice: number
}

export type PurchaseCategoryOption = {
  id: string
  name: string
  group: AssetGroup
}

export type PurchaseStockOption = {
  id: string
  name: string
  unit: string
  category: string
  facilityId: string
}

type PickedTarget = {
  pickerId: string
  kind: 'model' | 'stock'
  id: string
  label: string
  sub: string
  name: string
  brand: string
  model: string
  categoryId: string | null
  trackingGroup: AssetGroup
  defaultPrice: number
}

export function PurchaseFormDialog({
  facilities,
  contactOptions,
  models = [],
  categories = [],
  stockOptions = [],
  open,
  onOpenChange,
  edit,
  onSaved,
}: {
  facilities: { id: string; name: string }[]
  /** null: người dùng không có quyền Liên hệ, ẩn ô nhà cung cấp. */
  contactOptions: ContactOption[] | null
  /** Danh mục mẫu chuẩn đang dùng để chọn khi tạo lô mua mới. */
  models?: PurchaseModelOption[]
  /** Loại tài sản dùng khi tạo mới mẫu. */
  categories?: PurchaseCategoryOption[]
  /** Vật tư hiện có ở tab Tài sản. */
  stockOptions?: PurchaseStockOption[]
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Có thì sửa lô hàng này (không đổi cơ sở; đã nhập kho không đổi sản phẩm). */
  edit?: {
    id: string
    modelId?: string | null
    name: string
    brand: string
    model: string
    facilityId: string
    quantity: number
    expectedPrice: number
    note: string
    state: 'ordered' | 'received'
    contactIds: string[]
  }
  onSaved?: (purchaseId?: string) => void
}) {
  const router = useRouter()
  const [extraModels, setExtraModels] = useState<PurchaseModelOption[]>([])
  const allModels = [...models, ...extraModels]
  const initialEditModel = edit?.modelId ? models.find((m) => m.id === edit.modelId) : undefined
  const [picked, setPicked] = useState<PickedTarget | undefined>(() => {
    if (!edit) return undefined
    if (initialEditModel) {
      return {
        pickerId: `model:${initialEditModel.id}`,
        kind: 'model',
        id: initialEditModel.id,
        label: `${initialEditModel.name}${initialEditModel.brand || initialEditModel.model ? ` (${[initialEditModel.brand, initialEditModel.model].filter(Boolean).join(' ')})` : ''}`,
        sub: `Loại: ${initialEditModel.categoryName} · Đơn vị: ${initialEditModel.unit}`,
        name: initialEditModel.name,
        brand: initialEditModel.brand,
        model: initialEditModel.model,
        categoryId: null,
        trackingGroup: initialEditModel.group,
        defaultPrice: initialEditModel.defaultPrice,
      }
    }
    return {
      pickerId: edit.modelId ? `model:${edit.modelId}` : '',
      kind: 'model',
      id: edit.modelId ?? '',
      label: `${edit.name}${edit.brand || edit.model ? ` (${[edit.brand, edit.model].filter(Boolean).join(' ')})` : ''}`,
      sub: 'Sản phẩm từ lô mua hàng',
      name: edit.name,
      brand: edit.brand,
      model: edit.model,
      categoryId: null,
      trackingGroup: 'asset',
      defaultPrice: 0,
    }
  })
  const [pickingModel, setPickingModel] = useState(false)
  const [productSearch, setProductSearch] = useState('')
  const [creatingModel, setCreatingModel] = useState(false)
  const [initialModelName, setInitialModelName] = useState('')
  const [name, setName] = useState(edit?.name ?? '')
  const [brand, setBrand] = useState(edit?.brand ?? '')
  const [model, setModel] = useState(edit?.model ?? '')
  const [facilityId, setFacilityId] = useState(edit?.facilityId ?? '')
  const [quantity, setQuantity] = useState(edit ? String(edit.quantity) : '1')
  const [priceMode, setPriceMode] = useState<'unit' | 'total'>(edit ? 'total' : 'unit')
  const [unitPrice, setUnitPrice] = useState(
    edit && edit.expectedPrice ? String(Math.round(edit.expectedPrice / Math.max(1, edit.quantity))) : '',
  )
  const [price, setPrice] = useState(edit ? String(edit.expectedPrice) : '')
  const [priceTouched, setPriceTouched] = useState(!!edit)
  const [note, setNote] = useState(edit?.note ?? '')
  const [contactIds, setContactIds] = useState<string[]>(edit?.contactIds ?? [])
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()
  // Lô đã nhận khoá số lượng và sản phẩm; chuyển về Đã đặt ngay trong form thì mở khoá.
  const [received, setReceived] = useState(edit?.state === 'received')
  const [confirmingRevert, setConfirmingRevert] = useState(false)

  function revertToOrdered() {
    if (!edit || pending) return
    start(async () => {
      const r = await revertPurchaseReceiveAction(edit.id)
      if (!r.ok) return void setError(r.error)
      setError(null)
      setReceived(false)
      toast.success('Đã chuyển lô về Đã đặt, sửa số lượng rồi bấm Hàng đã về lại')
      router.refresh()
    })
  }

  function selectModel(modelId: string, list: PurchaseModelOption[] = allModels) {
    const found = list.find((m) => m.id === modelId)
    if (!found) return
    setPicked({
      pickerId: `model:${found.id}`,
      kind: 'model',
      id: found.id,
      label: `${found.name}${found.brand || found.model ? ` (${[found.brand, found.model].filter(Boolean).join(' ')})` : ''}`,
      sub: `Loại: ${found.categoryName} · Đơn vị: ${found.unit}`,
      name: found.name,
      brand: found.brand,
      model: found.model,
      categoryId: null,
      trackingGroup: found.group,
      defaultPrice: found.defaultPrice,
    })
    setName(found.name)
    setBrand(found.brand)
    setModel(found.model)
    if (!priceTouched) {
      const qty = Math.max(1, Number(quantity || 1))
      setUnitPrice(found.defaultPrice ? String(found.defaultPrice) : '')
      setPrice(found.defaultPrice ? String(found.defaultPrice * qty) : '')
    }
  }

  function selectFromPicker(pickerId: string) {
    if (pickerId.startsWith('model:')) {
      selectModel(pickerId.slice('model:'.length))
      return
    }
    if (pickerId.startsWith('stock:')) {
      const s = stockOptions.find((x) => x.id === pickerId.slice('stock:'.length))
      if (!s) return
      setPicked({
        pickerId,
        kind: 'stock',
        id: s.id,
        label: s.name,
        sub: `${s.category || 'Vật tư'} · ${s.unit}`,
        name: s.name,
        brand: '',
        model: '',
        categoryId: null,
        trackingGroup: 'stock',
        defaultPrice: 0,
      })
      setName(s.name)
      setBrand('')
      setModel('')
      if (!facilityId) setFacilityId(s.facilityId)
    }
  }

  function clearPicked() {
    setPicked(undefined)
    setName('')
    setBrand('')
    setModel('')
    setUnitPrice('')
    setPrice('')
    setPriceTouched(false)
  }

  function changeQuantity(nextQty: string) {
    setQuantity(nextQty)
    const n = Math.max(1, Number(nextQty || 1))
    if (priceMode === 'unit') {
      const u = Number(unitPrice || 0)
      setPrice(u > 0 ? String(u * n) : '')
    } else {
      const t = Number(price || 0)
      setUnitPrice(t > 0 ? String(Math.round(t / n)) : '')
    }
  }

  function changeUnitPrice(nextUnit: string) {
    setPriceTouched(true)
    setUnitPrice(nextUnit)
    const n = Math.max(1, Number(quantity || 1))
    const u = Number(nextUnit || 0)
    setPrice(nextUnit ? String(u * n) : '')
  }

  function changeTotalPrice(nextTotal: string) {
    setPriceTouched(true)
    setPrice(nextTotal)
    const n = Math.max(1, Number(quantity || 1))
    const t = Number(nextTotal || 0)
    setUnitPrice(nextTotal ? String(Math.round(t / n)) : '')
  }

  const submit = () => {
    setError(null)
    start(async () => {
      if (edit) {
        const r = await updatePurchaseAction(edit.id, {
          ...(picked?.kind === 'model' && picked.id ? { modelId: picked.id } : {}),
          name,
          brand,
          model,
          quantity: Number(quantity || 1),
          expectedPrice: Number(price || 0),
          note,
          ...(contactOptions ? { contactIds } : {}),
        })
        if (!r.ok) return void setError(r.error)
        toast.success('Đã lưu lô mua hàng')
        onOpenChange(false)
        onSaved?.(edit.id)
        router.refresh()
        return
      }
      const r = await createPurchaseAction({
        ...(picked?.kind === 'model'
          ? { modelId: picked.id }
          : picked?.kind === 'stock'
            ? { trackingGroup: 'stock' }
            : {}),
        name,
        brand,
        model,
        facilityId: facilityId || null,
        quantity: Number(quantity || 1),
        expectedPrice: Number(price || 0),
        note,
        contactIds,
      })
      if (!r.ok) return void setError(r.error)
      toast.success('Đã tạo lô mua hàng')
      onOpenChange(false)
      onSaved?.(r.data.purchaseId)
      router.refresh()
    })
  }

  return (
    <FormDialog
      title={edit ? 'Sửa lô mua hàng' : 'Thêm lô mua hàng'}
      description={edit ? undefined : picked ? picked.sub : 'Chọn sản phẩm từ Danh mục hoặc tạo mới trực tiếp.'}
      open={open}
      onOpenChange={onOpenChange}
      size="sm"
    >
      <div className="space-y-4">
        {
          <div className="space-y-1.5">
            <Label>Sản phẩm cần mua</Label>
            <Popover
              open={pickingModel}
              onOpenChange={(next) => {
                if (received) return
                setPickingModel(next)
                if (!next) setProductSearch('')
              }}
            >
              <PickerField label="Chọn sản phẩm cần mua" open={pickingModel} disabled={received}>
                {picked ? (
                  <span className="inline-flex max-w-full items-center gap-0.5 rounded-md bg-muted py-0.5 pl-2 pr-0.5 text-xs font-medium text-foreground">
                    <span className="truncate">{picked.label}</span>
                    {!received && <RowRemoveButton label="Bỏ chọn sản phẩm" onClick={clearPicked} />}
                  </span>
                ) : (
                  <span className="truncate text-muted-foreground">Chọn hoặc tạo sản phẩm…</span>
                )}
              </PickerField>
              <PopoverContent align="start" className="w-80 gap-1.5 p-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    autoFocus
                    value={productSearch}
                    onChange={(e) => setProductSearch(e.target.value)}
                    placeholder="Tìm tên, hãng, model, loại…"
                    className="h-8 pl-8 text-xs"
                    autoComplete="off"
                  />
                </div>
                <div role="listbox" className="max-h-56 space-y-0.5 overflow-y-auto pt-0.5">
                  {[
                    ...allModels.map((m) => ({
                      id: `model:${m.id}`,
                      title: `${m.name}${m.brand || m.model ? ` · ${[m.brand, m.model].filter(Boolean).join(' ')}` : ''}`,
                      sub: `${m.categoryName} · ${m.unit}${m.defaultPrice ? ` · ~${formatVND(m.defaultPrice)} đ` : ''}`,
                      tag: m.group === 'stock' ? 'Vật tư' : 'Tài sản',
                    })),
                    ...stockOptions.map((s) => ({
                      id: `stock:${s.id}`,
                      title: s.name,
                      sub: `${s.category || 'Chưa phân loại'} · ${s.unit}`,
                      tag: 'Vật tư',
                    })),
                  ]
                    .filter((item) => {
                      const q = removeDiacritics(productSearch).trim().toLowerCase()
                      if (!q) return true
                      return removeDiacritics(`${item.title} ${item.sub} ${item.tag}`).toLowerCase().includes(q)
                    })
                    .map((item) => {
                      const selected = picked?.pickerId === item.id
                      return (
                        <button
                          key={item.id}
                          type="button"
                          role="option"
                          aria-selected={selected}
                          onClick={() => {
                            selectFromPicker(item.id)
                            setPickingModel(false)
                            setProductSearch('')
                          }}
                          className={cn(
                            'flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-xs transition-colors hover:bg-accent',
                            selected && 'bg-accent/70',
                          )}
                        >
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-medium text-foreground">{item.title}</span>
                            <span className="block truncate text-xs text-muted-foreground">{item.sub}</span>
                          </span>
                          <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">
                            {item.tag}
                          </span>
                          {selected && <Check className="size-3.5 shrink-0 text-primary" />}
                        </button>
                      )
                    })}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setInitialModelName(productSearch.trim())
                    setPickingModel(false)
                    setProductSearch('')
                    setCreatingModel(true)
                  }}
                  className="flex w-full items-center gap-1.5 rounded-md border-t border-border/60 px-2 pt-2 pb-1 text-left text-xs font-medium text-primary hover:bg-accent"
                >
                  <Plus className="size-3.5 shrink-0" />
                  <span>{productSearch.trim() ? `Tạo sản phẩm “${productSearch.trim()}”` : 'Tạo sản phẩm mới'}</span>
                </button>
              </PopoverContent>
            </Popover>
          </div>
        }
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13px] font-medium text-muted-foreground">Số lượng &amp; Giá dự kiến</span>
            <div className="inline-flex rounded-lg border border-border/80 bg-muted/50 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setPriceMode('unit')}
                className={
                  priceMode === 'unit'
                    ? 'rounded-md bg-background px-2 py-0.5 font-medium text-foreground shadow-xs'
                    : 'px-2 py-0.5 text-muted-foreground hover:text-foreground'
                }
              >
                Theo đơn giá
              </button>
              <button
                type="button"
                onClick={() => setPriceMode('total')}
                className={
                  priceMode === 'total'
                    ? 'rounded-md bg-background px-2 py-0.5 font-medium text-foreground shadow-xs'
                    : 'px-2 py-0.5 text-muted-foreground hover:text-foreground'
                }
              >
                Theo tổng giá
              </button>
            </div>
          </div>
          <div className="grid grid-cols-[4rem_1fr_1fr] gap-2 sm:grid-cols-3 sm:gap-2.5">
            <div className="space-y-1.5">
              <Label htmlFor="pur-qty">Số lượng</Label>
              <Input
                id="pur-qty"
                type="number"
                min={1}
                step={1}
                disabled={received}
                value={quantity}
                onChange={(e) => changeQuantity(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pur-unit-price">Đơn giá</Label>
              <MoneyInput
                id="pur-unit-price"
                className="px-2"
                disabled={priceMode !== 'unit'}
                value={unitPrice}
                onValueChange={changeUnitPrice}
                placeholder="0"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pur-price">Tổng giá</Label>
              <MoneyInput
                id="pur-price"
                className="px-2"
                disabled={priceMode !== 'total'}
                value={price}
                onValueChange={changeTotalPrice}
                placeholder="0"
              />
            </div>
          </div>
        </div>
        {received && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-amber-300/70 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            <p className="min-w-0 flex-1 basis-56">
              Lô đã nhận hàng nên khoá số lượng và sản phẩm (tài sản, kho đã sinh theo số này). Muốn đổi, chuyển lô về
              Đã đặt: tài sản chưa xếp bị xoá, tồn kho bị trừ lại, rồi nhận hàng lại sau khi sửa.
            </p>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={pending}
              onClick={() => setConfirmingRevert(true)}
            >
              Chuyển về Đã đặt để sửa
            </Button>
          </div>
        )}
        {contactOptions && (
          <div className="space-y-1.5">
            <span className="block text-[13px] font-medium">Nhà cung cấp</span>
            <ContactField
              options={contactOptions}
              value={contactIds}
              onChange={setContactIds}
              facilities={facilities}
              multiple={false}
              defaultGroup="supplier"
              label="Chọn nhà cung cấp"
            />
          </div>
        )}
        <div className="space-y-1.5">
          <Label htmlFor="pur-note">Ghi chú</Label>
          <Input id="pur-note" value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Huỷ
          </Button>
          <Button disabled={pending || (edit ? !name.trim() : !picked)} onClick={submit}>
            {edit ? 'Lưu' : 'Tạo lô'}
          </Button>
        </div>
      </div>

      {creatingModel && (
        <QuickCreateModelDialog
          categories={categories}
          initialName={initialModelName}
          open
          onOpenChange={setCreatingModel}
          onCreated={(created) => {
            const nextList = [...allModels, created]
            setExtraModels((prev) => [...prev, created])
            selectModel(created.id, nextList)
            setCreatingModel(false)
            router.refresh()
          }}
        />
      )}
      <ConfirmDialog
        open={confirmingRevert}
        onOpenChange={setConfirmingRevert}
        title="Chuyển lô về Đã đặt?"
        description="Hệ thống hoàn tác lần nhận hàng: xoá các tài sản chưa xếp hoặc trừ lại số lượng kho vật tư vừa cộng. Sau khi sửa, bấm Hàng đã về để nhận lại."
        confirmLabel="Chuyển về Đã đặt"
        destructive
        onConfirm={() => {
          setConfirmingRevert(false)
          revertToOrdered()
        }}
      />
    </FormDialog>
  )
}

function QuickCreateModelDialog({
  categories,
  initialName = '',
  open,
  onOpenChange,
  onCreated,
}: {
  categories: PurchaseCategoryOption[]
  initialName?: string
  open: boolean
  onOpenChange: (open: boolean) => void
  onCreated: (model: PurchaseModelOption) => void
}) {
  const [categoryName, setCategoryName] = useState('')
  const [group, setGroup] = useState<AssetGroup>('asset')
  const [name, setName] = useState(initialName)
  const [brand, setBrand] = useState('')
  const [model, setModel] = useState('')
  const [unit, setUnit] = useState('cái')
  const [defaultPrice, setDefaultPrice] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()

  function submit() {
    setError(null)
    start(async () => {
      const matched = categories.find((c) => c.name.trim().toLowerCase() === categoryName.trim().toLowerCase())
      if (!matched && !categoryName.trim()) return void setError('Nhập hoặc chọn loại sản phẩm')
      const r = await createAssetModelAction({
        categoryId: matched?.id,
        categoryName: matched ? undefined : categoryName.trim(),
        group,
        name,
        brand,
        model,
        unit: unit.trim() || 'cái',
        defaultPrice: Number(defaultPrice || 0),
      })
      if (!r.ok) return void setError(r.error)
      toast.success('Đã thêm sản phẩm vào Danh mục')
      onCreated({
        id: r.data.id,
        name: name.trim(),
        brand: brand.trim(),
        model: model.trim(),
        categoryName: matched?.name ?? categoryName.trim(),
        group: matched?.group ?? group,
        unit: unit.trim() || 'cái',
        defaultPrice: Number(defaultPrice || 0),
      })
    })
  }

  return (
    <FormDialog
      title="Tạo sản phẩm mới"
      description="Sản phẩm sẽ lưu vào Danh mục để tái sử dụng khi mua hàng."
      open={open}
      onOpenChange={onOpenChange}
      size="sm"
    >
      <div className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="qm-cat">Loại</Label>
            <CategoryCombobox
              id="qm-cat"
              categories={categories}
              value={categoryName}
              onChange={(next, matchedId) => {
                setCategoryName(next)
                if (matchedId) {
                  const matched = categories.find((c) => c.id === matchedId)
                  if (matched) setGroup(matched.group)
                }
              }}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="qm-group">Kiểu quản lý</Label>
            <OptionSelect
              id="qm-group"
              ariaLabel="Kiểu quản lý"
              value={group}
              onValueChange={(next) => setGroup(next as AssetGroup)}
              options={[
                { value: 'asset', label: 'Tài sản (từng chiếc)' },
                { value: 'stock', label: 'Vật tư (số lượng)' },
              ]}
            />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="qm-name">Tên tài sản / mẫu</Label>
          <Input
            id="qm-name"
            placeholder="Máy lạnh Daikin 1HP"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="qm-brand">Hãng</Label>
            <Input id="qm-brand" placeholder="Daikin" value={brand} onChange={(e) => setBrand(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="qm-model">Model</Label>
            <Input id="qm-model" placeholder="FTKB25" value={model} onChange={(e) => setModel(e.target.value)} />
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="qm-unit">Đơn vị tính</Label>
            <Input id="qm-unit" placeholder="cái" value={unit} onChange={(e) => setUnit(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="qm-price">Giá tham khảo</Label>
            <MoneyInput id="qm-price" value={defaultPrice} onValueChange={setDefaultPrice} placeholder="0" />
          </div>
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Huỷ
          </Button>
          <Button type="button" disabled={pending || !categoryName.trim() || !name.trim()} onClick={submit}>
            Lưu &amp; Chọn
          </Button>
        </div>
      </div>
    </FormDialog>
  )
}
