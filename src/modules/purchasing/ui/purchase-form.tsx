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
import { ContactField, type ContactOption } from '@/modules/contacts/ui'
import { createPurchaseAction, updatePurchaseAction } from '../server/purchases/actions'

export type PurchaseAssetOption = {
  id: string
  code: string
  name: string
  category: string
  facilityId: string
  expectedPrice: number
}

export function PurchaseFormDialog({
  facilities,
  contactOptions,
  assetOptions = [],
  open,
  onOpenChange,
  linkedAsset,
  edit,
  onSaved,
}: {
  facilities: { id: string; name: string }[]
  /** null: người dùng không có quyền Liên hệ, ẩn ô nhà cung cấp. */
  contactOptions: ContactOption[] | null
  /** Danh sách tài sản chưa gắn đơn mua để chọn khi tạo mới. */
  assetOptions?: PurchaseAssetOption[]
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Có thì tạo đơn mua gắn với tài sản có sẵn này. */
  linkedAsset?: PurchaseAssetOption
  /** Có thì là sửa món hàng này (không đổi cơ sở). */
  edit?: {
    assetId: string
    name: string
    category: string
    facilityId: string
    quantity: number
    expectedPrice: number
    contactIds: string[]
  }
  onSaved?: () => void
}) {
  const router = useRouter()
  const [pickedAsset, setPickedAsset] = useState<PurchaseAssetOption | undefined>(linkedAsset)
  const [pickingAsset, setPickingAsset] = useState(false)
  const [name, setName] = useState(edit?.name ?? linkedAsset?.name ?? '')
  const [category, setCategory] = useState(edit?.category ?? linkedAsset?.category ?? '')
  const [facilityId, setFacilityId] = useState(edit?.facilityId ?? linkedAsset?.facilityId ?? facilities[0]?.id ?? '')
  const [quantity, setQuantity] = useState(edit ? String(edit.quantity) : '1')
  const [price, setPrice] = useState(
    edit ? String(edit.expectedPrice) : linkedAsset ? String(linkedAsset.expectedPrice) : '',
  )
  const [contactIds, setContactIds] = useState<string[]>(edit?.contactIds ?? [])
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()
  const facName = (id: string) => facilities.find((f) => f.id === id)?.name ?? ''

  function selectAsset(id: string) {
    const found = assetOptions.find((a) => a.id === id)
    if (!found) return
    setPickedAsset(found)
    setName(found.name)
    setCategory(found.category)
    setFacilityId(found.facilityId)
    setPrice(String(found.expectedPrice))
  }

  function clearAsset() {
    setPickedAsset(undefined)
  }
  const submit = () =>
    start(async () => {
      if (edit) {
        const r = await updatePurchaseAction(edit.assetId, {
          name,
          category,
          quantity: Number(quantity || 1),
          expectedPrice: Number(price || 0),
          ...(contactOptions ? { contactIds } : {}),
        })
        if (!r.ok) return void setError(r.error)
        toast.success('Đã lưu món hàng')
        onOpenChange(false)
        onSaved?.()
        router.refresh()
        return
      }
      const r = await createPurchaseAction({
        ...(pickedAsset ? { assetId: pickedAsset.id } : {}),
        name,
        category,
        facilityId,
        quantity: Number(quantity || 1),
        expectedPrice: Number(price || 0),
        contactIds,
      })
      if (!r.ok) return void setError(r.error)
      toast.success('Đã thêm món cần mua')
      onOpenChange(false)
      onSaved?.()
      router.refresh()
    })
  return (
    <FormDialog
      title={edit ? 'Sửa món hàng' : 'Thêm món cần mua'}
      description={
        edit
          ? undefined
          : pickedAsset
            ? `Gắn với tài sản ${pickedAsset.code} · ${pickedAsset.name}.`
            : 'Món hàng được tạo trong Tài sản ở vị trí chưa xếp.'
      }
      open={open}
      onOpenChange={onOpenChange}
      size="sm"
    >
      <div className="space-y-4">
        {!edit && assetOptions.length > 0 && (
          <div className="space-y-1.5">
            <Label>Tài sản liên kết (tuỳ chọn)</Label>
            <div className="flex items-center gap-2">
              <div className="min-w-0 flex-1 truncate rounded-md border border-border/80 bg-muted/40 px-3 py-1.5 text-sm">
                {pickedAsset ? `${pickedAsset.code} · ${pickedAsset.name}` : 'Tạo tài sản mới'}
              </div>
              <Button type="button" variant="outline" size="sm" onClick={() => setPickingAsset(true)}>
                Chọn tài sản
              </Button>
              {pickedAsset && (
                <Button type="button" variant="ghost" size="sm" onClick={clearAsset}>
                  Bỏ chọn
                </Button>
              )}
            </div>
          </div>
        )}
        <div className="space-y-1.5">
          <Label htmlFor="pur-name">Tên món hàng</Label>
          <Input id="pur-name" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="pur-category">Loại</Label>
            <Input id="pur-category" value={category} onChange={(e) => setCategory(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pur-facility">Cơ sở</Label>
            <OptionSelect
              id="pur-facility"
              value={facilityId}
              onValueChange={setFacilityId}
              disabled={!!edit || !!pickedAsset}
              options={facilities.map((f) => ({ value: f.id, label: f.name }))}
            />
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
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pur-price">Giá dự kiến</Label>
            <MoneyInput id="pur-price" value={price} onValueChange={setPrice} placeholder="0" />
          </div>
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
        {error && <p className="text-sm text-destructive">{error}</p>}
        <div className="flex justify-end">
          <Button onClick={submit} disabled={pending || name.trim() === '' || !facilityId}>
            {edit ? 'Lưu' : 'Thêm món'}
          </Button>
        </div>
      </div>
      {!edit && (
        <PickerDialog
          open={pickingAsset}
          onOpenChange={setPickingAsset}
          title="Chọn tài sản cần mua"
          description="Chỉ hiện tài sản chưa gắn đơn mua hàng."
          items={assetOptions.map((a) => ({
            id: a.id,
            title: `${a.code} · ${a.name}`,
            sub: facName(a.facilityId),
            tag: a.category || undefined,
          }))}
          selected={pickedAsset ? [pickedAsset.id] : []}
          searchPlaceholder="Tìm mã hoặc tên tài sản…"
          tagPlaceholder="Mọi loại"
          emptyText="Không có tài sản nào chưa gắn mua hàng."
          onConfirm={(ids) => {
            if (ids[0]) selectAsset(ids[0])
          }}
        />
      )}
    </FormDialog>
  )
}
