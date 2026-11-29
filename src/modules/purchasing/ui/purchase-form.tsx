'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { toast } from 'sonner'
import { FormDialog } from '@/components/form-dialog'
import { OptionSelect } from '@/components/option-select'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { MoneyInput } from '@/components/ui/money-input'
import { ContactField, type ContactOption } from '@/modules/contacts/ui'
import { createPurchaseAction } from '../server/purchases/actions'

export function PurchaseFormDialog({
  facilities,
  contactOptions,
  open,
  onOpenChange,
}: {
  facilities: { id: string; name: string }[]
  /** null: người dùng không có quyền Liên hệ, ẩn ô nhà cung cấp. */
  contactOptions: ContactOption[] | null
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const router = useRouter()
  const [name, setName] = useState('')
  const [category, setCategory] = useState('')
  const [facilityId, setFacilityId] = useState(facilities[0]?.id ?? '')
  const [price, setPrice] = useState('')
  const [contactIds, setContactIds] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()
  const submit = () =>
    start(async () => {
      const r = await createPurchaseAction({
        name,
        category,
        facilityId,
        expectedPrice: Number(price || 0),
        contactIds,
      })
      if (!r.ok) return void setError(r.error)
      toast.success('Đã thêm món cần mua')
      onOpenChange(false)
      router.refresh()
    })
  return (
    <FormDialog
      title="Thêm món cần mua"
      description="Món hàng được tạo trong Tài sản ở vị trí chưa xếp."
      open={open}
      onOpenChange={onOpenChange}
      size="sm"
    >
      <div className="space-y-4">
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
              options={facilities.map((f) => ({ value: f.id, label: f.name }))}
            />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="pur-price">Giá dự kiến</Label>
          <MoneyInput id="pur-price" value={price} onValueChange={setPrice} placeholder="0" />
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
            Thêm món
          </Button>
        </div>
      </div>
    </FormDialog>
  )
}
