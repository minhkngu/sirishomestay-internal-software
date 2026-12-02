'use client'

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
import { ASSET_GROUP_LABELS, type AssetGroup } from '@/domain/asset-labels'
import { formatVND } from '@/domain/money'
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

export function PurchaseFormDialog({
  facilities,
  contactOptions,
  models = [],
  categories = [],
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
  /** Loại tài sản dùng khi không chọn mẫu chuẩn. */
  categories?: PurchaseCategoryOption[]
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
  const [pickedModel, setPickedModel] = useState<PurchaseModelOption | undefined>(undefined)
  const [pickingModel, setPickingModel] = useState(false)
  const [trackingGroup, setTrackingGroup] = useState<AssetGroup>('room_asset')
  const [categoryId, setCategoryId] = useState('')
  const [name, setName] = useState(edit?.name ?? linkedAsset?.name ?? '')
  const [brand, setBrand] = useState(edit?.brand ?? linkedAsset?.brand ?? '')
  const [model, setModel] = useState(edit?.model ?? linkedAsset?.model ?? '')
  const [facilityId, setFacilityId] = useState(edit?.facilityId ?? linkedAsset?.facilityId ?? facilities[0]?.id ?? '')
  const [quantity, setQuantity] = useState(edit ? String(edit.quantity) : '1')
  const [price, setPrice] = useState(
    edit ? String(edit.expectedPrice) : linkedAsset ? String(linkedAsset.expectedPrice) : '',
  )
  const [priceTouched, setPriceTouched] = useState(!!edit || !!linkedAsset)
  const [note, setNote] = useState(edit?.note ?? '')
  const [contactIds, setContactIds] = useState<string[]>(edit?.contactIds ?? [])
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()

  function selectModel(modelId: string) {
    const found = models.find((m) => m.id === modelId)
    if (!found) return
    setPickedModel(found)
    setTrackingGroup(found.group)
    setCategoryId('')
    setName(found.name)
    setBrand(found.brand)
    setModel(found.model)
    if (!priceTouched) {
      const qty = Math.max(1, Number(quantity || 1))
      setPrice(found.defaultPrice ? String(found.defaultPrice * qty) : '')
    }
  }

  function clearPickedModel() {
    setPickedModel(undefined)
    setTrackingGroup('room_asset')
    setCategoryId('')
    setName('')
    setBrand('')
    setModel('')
    setPrice('')
    setPriceTouched(false)
  }

  function changeQuantity(nextQty: string) {
    setQuantity(nextQty)
    if (!priceTouched && pickedModel?.defaultPrice) {
      const n = Math.max(1, Number(nextQty || 1))
      setPrice(String(pickedModel.defaultPrice * n))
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
      const r = await createPurchaseAction({
        ...(pickedModel
          ? { modelId: pickedModel.id }
          : linkedAsset
            ? { assetId: linkedAsset.id, categoryId: linkedAsset.categoryId ?? undefined }
            : { trackingGroup, ...(categoryId ? { categoryId } : {}) }),
        name,
        brand,
        model,
        facilityId,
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
            : pickedModel
              ? `${ASSET_GROUP_LABELS[pickedModel.group]} · ${pickedModel.categoryName}`
              : 'Chọn mẫu chuẩn (hãng/model) rồi nhập số lượng, tổng giá và nhà cung cấp.'
      }
      open={open}
      onOpenChange={onOpenChange}
      size="sm"
    >
      <div className="space-y-4">
        {!edit && !linkedAsset && models.length > 0 && (
          <div className="space-y-1.5">
            <Label>Mẫu chuẩn</Label>
            <div className="flex items-center gap-2">
              <div className="min-w-0 flex-1 truncate rounded-md border border-border/80 bg-muted/40 px-3 py-1.5 text-sm">
                {pickedModel
                  ? `${pickedModel.name}${pickedModel.brand || pickedModel.model ? ` (${[pickedModel.brand, pickedModel.model].filter(Boolean).join(' ')})` : ''}`
                  : 'Chưa chọn mẫu chuẩn'}
              </div>
              <Button type="button" variant="outline" size="sm" onClick={() => setPickingModel(true)}>
                Chọn mẫu
              </Button>
              {pickedModel && (
                <Button type="button" variant="ghost" size="sm" onClick={clearPickedModel}>
                  Bỏ chọn
                </Button>
              )}
            </div>
          </div>
        )}
        {!edit && !linkedAsset && !pickedModel && (
          <div className={categories.length > 0 ? 'grid gap-3 sm:grid-cols-2' : 'space-y-1.5'}>
            <div className="space-y-1.5">
              <Label htmlFor="pur-group">Nhóm theo dõi</Label>
              <OptionSelect
                id="pur-group"
                value={trackingGroup}
                onValueChange={(v) => {
                  const next = v as AssetGroup
                  setTrackingGroup(next)
                  setCategoryId('')
                }}
                options={(Object.keys(ASSET_GROUP_LABELS) as AssetGroup[]).map((g) => ({
                  value: g,
                  label: ASSET_GROUP_LABELS[g],
                }))}
              />
            </div>
            {categories.length > 0 && (
              <div className="space-y-1.5">
                <Label htmlFor="pur-cat">Loại (tuỳ chọn)</Label>
                <OptionSelect
                  id="pur-cat"
                  value={categoryId}
                  onValueChange={setCategoryId}
                  options={[
                    { value: '', label: 'Không chọn loại' },
                    ...categories.filter((c) => c.group === trackingGroup).map((c) => ({ value: c.id, label: c.name })),
                  ]}
                />
              </div>
            )}
          </div>
        )}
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
          <Label htmlFor="pur-facility">Cơ sở</Label>
          <OptionSelect
            id="pur-facility"
            value={facilityId}
            onValueChange={setFacilityId}
            disabled={!!edit || !!linkedAsset}
            options={facilities.map((f) => ({ value: f.id, label: f.name }))}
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
          <Button disabled={pending || !name.trim() || !facilityId} onClick={submit}>
            {edit ? 'Lưu' : 'Tạo lô'}
          </Button>
        </div>
      </div>

      {!edit && !linkedAsset && (
        <PickerDialog
          open={pickingModel}
          onOpenChange={setPickingModel}
          title="Chọn mẫu chuẩn"
          description="Mẫu chuẩn đã chốt hãng và model dùng trong Tài sản."
          items={models.map((m) => ({
            id: m.id,
            title: `${m.name}${m.brand || m.model ? ` · ${[m.brand, m.model].filter(Boolean).join(' ')}` : ''}`,
            sub: `${m.categoryName} · ${m.unit}${m.defaultPrice ? ` · ~${formatVND(m.defaultPrice)} đ` : ''}`,
            tag: ASSET_GROUP_LABELS[m.group],
          }))}
          selected={pickedModel ? [pickedModel.id] : []}
          searchPlaceholder="Tìm tên, hãng, model…"
          tagPlaceholder="Mọi nhóm"
          emptyText="Chưa có mẫu chuẩn nào."
          onConfirm={(ids) => {
            if (ids[0]) selectModel(ids[0])
          }}
        />
      )}
    </FormDialog>
  )
}
