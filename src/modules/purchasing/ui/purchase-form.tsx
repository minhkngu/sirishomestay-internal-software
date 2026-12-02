'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { toast } from 'sonner'
import { FormDialog } from '@/components/form-dialog'
import { OptionSelect } from '@/components/option-select'
import { PickerDialog } from '@/components/picker-dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { MoneyInput } from '@/components/ui/money-input'
import type { AssetGroup } from '@/domain/asset-labels'
import { formatVND } from '@/domain/money'
import { createAssetModelAction } from '@/modules/assets/actions'
import { ContactField, type ContactOption } from '@/modules/contacts/ui'
import { createPurchaseAction, updatePurchaseAction } from '../server/purchases/actions'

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

export type PurchaseAssetOption = {
  id: string
  code: string
  name: string
  brand: string
  model: string
  category: string
  categoryId: string | null
  value: number
  facilityId: string
  purchaseId: string | null
}

export type PurchaseStockOption = {
  id: string
  name: string
  unit: string
  category: string
  facilityId: string
}

export type PurchaseLinkedAsset = {
  id: string
  code: string
  name: string
  brand: string
  model: string
  categoryId: string | null
  facilityId: string
  expectedPrice: number
}

type PickedTarget = {
  pickerId: string
  kind: 'model' | 'asset' | 'stock'
  id: string
  label: string
  sub: string
  name: string
  brand: string
  model: string
  categoryId: string | null
  trackingGroup: AssetGroup
  defaultPrice: number
  linkAssetId?: string
}

export function PurchaseFormDialog({
  facilities,
  contactOptions,
  models = [],
  categories = [],
  assetOptions = [],
  stockOptions = [],
  open,
  onOpenChange,
  linkedAsset,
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
  /** Toàn bộ tài sản hiện có ở tab Tài sản. */
  assetOptions?: PurchaseAssetOption[]
  /** Toàn bộ vật tư hiện có ở tab Tài sản. */
  stockOptions?: PurchaseStockOption[]
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Có thì tạo lô mua gắn với tài sản sẵn có này. */
  linkedAsset?: PurchaseLinkedAsset
  /** Có thì sửa lô hàng này (không đổi cơ sở / mẫu). */
  edit?: {
    id: string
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
  const [picked, setPicked] = useState<PickedTarget | undefined>(undefined)
  const [pickingModel, setPickingModel] = useState(false)
  const [creatingModel, setCreatingModel] = useState(false)
  const [name, setName] = useState(edit?.name ?? linkedAsset?.name ?? '')
  const [brand, setBrand] = useState(edit?.brand ?? linkedAsset?.brand ?? '')
  const [model, setModel] = useState(edit?.model ?? linkedAsset?.model ?? '')
  const [facilityId, setFacilityId] = useState(edit?.facilityId ?? linkedAsset?.facilityId ?? '')
  const [quantity, setQuantity] = useState(edit ? String(edit.quantity) : '1')
  const [price, setPrice] = useState(
    edit ? String(edit.expectedPrice) : linkedAsset ? String(linkedAsset.expectedPrice) : '',
  )
  const [priceTouched, setPriceTouched] = useState(!!edit || !!linkedAsset)
  const [note, setNote] = useState(edit?.note ?? '')
  const [contactIds, setContactIds] = useState<string[]>(edit?.contactIds ?? [])
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()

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
      setPrice(found.defaultPrice ? String(found.defaultPrice * qty) : '')
    }
  }

  function selectFromPicker(pickerId: string) {
    if (pickerId.startsWith('model:')) {
      selectModel(pickerId.slice('model:'.length))
      return
    }
    if (pickerId.startsWith('asset:')) {
      const a = assetOptions.find((x) => x.id === pickerId.slice('asset:'.length))
      if (!a) return
      setPicked({
        pickerId,
        kind: 'asset',
        id: a.id,
        label: `${a.code} · ${a.name}${a.brand || a.model ? ` (${[a.brand, a.model].filter(Boolean).join(' ')})` : ''}`,
        sub: a.category ? `Loại: ${a.category}` : 'Tài sản',
        name: a.name,
        brand: a.brand,
        model: a.model,
        categoryId: a.categoryId,
        trackingGroup: 'room_asset',
        defaultPrice: a.value,
        linkAssetId: a.purchaseId ? undefined : a.id,
      })
      setName(a.name)
      setBrand(a.brand)
      setModel(a.model)
      if (!facilityId) setFacilityId(a.facilityId)
      if (!priceTouched) {
        const qty = Math.max(1, Number(quantity || 1))
        setPrice(a.value ? String(a.value * qty) : '')
      }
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
    setPrice('')
    setPriceTouched(false)
  }

  function changeQuantity(nextQty: string) {
    setQuantity(nextQty)
    if (!priceTouched && picked?.defaultPrice) {
      const n = Math.max(1, Number(nextQty || 1))
      setPrice(String(picked.defaultPrice * n))
    }
  }

  const submit = () => {
    setError(null)
    start(async () => {
      if (edit) {
        const r = await updatePurchaseAction(edit.id, {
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
      const qtyNum = Number(quantity || 1)
      const r = await createPurchaseAction({
        ...(picked?.kind === 'model'
          ? { modelId: picked.id }
          : picked?.kind === 'asset'
            ? {
                ...(picked.linkAssetId && qtyNum === 1 ? { assetId: picked.linkAssetId } : {}),
                ...(picked.categoryId ? { categoryId: picked.categoryId } : {}),
                trackingGroup: picked.trackingGroup,
              }
            : picked?.kind === 'stock'
              ? { trackingGroup: 'stock' }
              : linkedAsset
                ? { assetId: linkedAsset.id, categoryId: linkedAsset.categoryId ?? undefined }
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
      description={
        edit
          ? undefined
          : linkedAsset
            ? `Gắn với tài sản ${linkedAsset.code} · ${linkedAsset.name}.`
            : picked
              ? picked.sub
              : 'Chọn tài sản / vật tư / mẫu từ tab Tài sản hoặc tạo mới trực tiếp.'
      }
      open={open}
      onOpenChange={onOpenChange}
      size="sm"
    >
      <div className="space-y-4">
        {!edit && !linkedAsset && (
          <div className="space-y-1.5">
            <Label>Tài sản cần mua (lấy từ Tài sản)</Label>
            <div className="flex flex-wrap items-center gap-2">
              <div className="min-w-0 flex-1 truncate rounded-md border border-border/80 bg-muted/40 px-3 py-1.5 text-sm">
                {picked ? picked.label : 'Chưa chọn — bấm Chọn hoặc Tạo mới'}
              </div>
              <Button type="button" variant="outline" size="sm" onClick={() => setPickingModel(true)}>
                Chọn từ Tài sản
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={() => setCreatingModel(true)}>
                + Tạo mới
              </Button>
              {picked && (
                <Button type="button" variant="ghost" size="sm" onClick={clearPicked}>
                  Bỏ chọn
                </Button>
              )}
            </div>
          </div>
        )}
        {edit && (
          <>
            <div className="space-y-1.5">
              <Label htmlFor="pur-name">Tên hàng</Label>
              <Input id="pur-name" value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="pur-brand">Hãng</Label>
                <Input id="pur-brand" value={brand} onChange={(e) => setBrand(e.target.value)} placeholder="Daikin" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="pur-model">Model</Label>
                <Input id="pur-model" value={model} onChange={(e) => setModel(e.target.value)} placeholder="FTKB25" />
              </div>
            </div>
          </>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="pur-qty">Số lượng</Label>
            <Input
              id="pur-qty"
              type="number"
              min={1}
              step={1}
              disabled={edit?.state === 'received'}
              value={quantity}
              onChange={(e) => changeQuantity(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pur-price">Tổng giá dự kiến</Label>
            <MoneyInput
              id="pur-price"
              value={price}
              onValueChange={(v) => {
                setPriceTouched(true)
                setPrice(v)
              }}
              placeholder="0"
            />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="pur-facility">Cơ sở (tuỳ chọn)</Label>
          <OptionSelect
            id="pur-facility"
            value={facilityId || '__none__'}
            onValueChange={(v) => setFacilityId(v === '__none__' ? '' : v)}
            disabled={!!edit || !!linkedAsset}
            options={[
              { value: '__none__', label: 'Mua chung (chưa gắn cơ sở)' },
              ...facilities.map((f) => ({ value: f.id, label: f.name })),
            ]}
          />
        </div>
        {contactOptions && (
          <div className="space-y-1.5">
            <span className="text-[13px] font-medium">Nhà cung cấp</span>
            <ContactField
              options={contactOptions}
              value={contactIds}
              onChange={setContactIds}
              facilities={facilities}
              multiple={false}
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
          <Button disabled={pending || (edit || linkedAsset ? !name.trim() : !picked)} onClick={submit}>
            {edit ? 'Lưu' : 'Tạo lô'}
          </Button>
        </div>
      </div>

      {!edit && !linkedAsset && (
        <>
          <PickerDialog
            open={pickingModel}
            onOpenChange={setPickingModel}
            title="Chọn từ Tài sản"
            description="Toàn bộ tài sản, vật tư và mẫu chuẩn hiện có bên tab Tài sản."
            items={[
              ...assetOptions.map((a) => ({
                id: `asset:${a.id}`,
                title: `${a.code} · ${a.name}${a.brand || a.model ? ` (${[a.brand, a.model].filter(Boolean).join(' ')})` : ''}`,
                sub: `${a.category || 'Tài sản'}${a.value ? ` · ~${formatVND(a.value)} đ` : ''}`,
                tag: a.category || 'Tài sản',
              })),
              ...allModels.map((m) => ({
                id: `model:${m.id}`,
                title: `${m.name}${m.brand || m.model ? ` · ${[m.brand, m.model].filter(Boolean).join(' ')}` : ''}`,
                sub: `Mẫu · ${m.categoryName} · ${m.unit}${m.defaultPrice ? ` · ~${formatVND(m.defaultPrice)} đ` : ''}`,
                tag: m.categoryName,
              })),
              ...stockOptions.map((s) => ({
                id: `stock:${s.id}`,
                title: s.name,
                sub: `Vật tư · ${s.category || 'Chưa phân loại'} · ${s.unit}`,
                tag: s.category || 'Vật tư',
              })),
            ]}
            selected={picked ? [picked.pickerId] : []}
            searchPlaceholder="Tìm mã, tên, hãng, model…"
            tagPlaceholder="Mọi loại"
            emptyText="Chưa có mục nào bên Tài sản. Đóng popup và bấm + Tạo mới."
            onConfirm={(ids) => {
              if (ids[0]) selectFromPicker(ids[0])
            }}
          />
          {creatingModel && (
            <QuickCreateModelDialog
              categories={categories}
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
        </>
      )}
    </FormDialog>
  )
}

function QuickCreateModelDialog({
  categories,
  open,
  onOpenChange,
  onCreated,
}: {
  categories: PurchaseCategoryOption[]
  open: boolean
  onOpenChange: (open: boolean) => void
  onCreated: (model: PurchaseModelOption) => void
}) {
  const [categoryId, setCategoryId] = useState(categories[0]?.id ?? '')
  const [name, setName] = useState('')
  const [brand, setBrand] = useState('')
  const [model, setModel] = useState('')
  const [unit, setUnit] = useState('cái')
  const [defaultPrice, setDefaultPrice] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()

  function submit() {
    setError(null)
    start(async () => {
      const cat = categories.find((c) => c.id === categoryId)
      if (!cat) return void setError('Chọn loại tài sản')
      const r = await createAssetModelAction({
        categoryId: cat.id,
        name,
        brand,
        model,
        unit: unit.trim() || 'cái',
        defaultPrice: Number(defaultPrice || 0),
      })
      if (!r.ok) return void setError(r.error)
      toast.success('Đã thêm mẫu mới vào Tài sản')
      onCreated({
        id: r.data.id,
        name: name.trim(),
        brand: brand.trim(),
        model: model.trim(),
        categoryName: cat.name,
        group: cat.group,
        unit: unit.trim() || 'cái',
        defaultPrice: Number(defaultPrice || 0),
      })
    })
  }

  return (
    <FormDialog
      title="Tạo mới bên Tài sản"
      description="Mẫu này sẽ lưu trực tiếp vào danh mục Tài sản để tái sử dụng khi mua hàng."
      open={open}
      onOpenChange={onOpenChange}
      size="sm"
    >
      <div className="space-y-3">
        <div className="space-y-1.5">
          <Label htmlFor="qm-cat">Loại tài sản</Label>
          <OptionSelect
            id="qm-cat"
            disabled={categories.length === 0}
            value={categories.length > 0 ? categoryId : ''}
            onValueChange={setCategoryId}
            options={
              categories.length > 0
                ? categories.map((c) => ({ value: c.id, label: c.name }))
                : [{ value: '', label: 'Chưa có loại tài sản' }]
            }
          />
          {categories.length === 0 && (
            <Link href="/settings?tab=asset-categories" className="text-xs text-primary hover:underline">
              Thêm loại tài sản trong Cài đặt
            </Link>
          )}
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
          <Button type="button" disabled={pending || !categoryId || !name.trim()} onClick={submit}>
            Lưu &amp; Chọn
          </Button>
        </div>
      </div>
    </FormDialog>
  )
}
