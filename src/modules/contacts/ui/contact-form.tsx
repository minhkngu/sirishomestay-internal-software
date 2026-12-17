'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { toast } from 'sonner'
import { FormDialog } from '@/components/form-dialog'
import { OptionSelect } from '@/components/option-select'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { VN_BANKS } from '@/domain/banks'
import { createContactAction, updateContactAction } from '../server/contacts/actions'
import { CONTACT_GROUPS } from '../domain/groups'

export type ContactFormValue = {
  id: string
  name: string
  phone: string
  phone2: string
  group: string
  note: string
  bankName: string
  bankAccount: string
  bankAccountName: string
  facilityId: string | null
}

/** Thêm hoặc sửa liên hệ trong popup. `onSaved` nhận id liên hệ để nơi gọi (ô chọn liên hệ) tự chọn người vừa tạo. */
export function ContactFormDialog({
  contact,
  defaultGroup,
  facilities,
  open,
  onOpenChange,
  onSaved,
}: {
  contact?: ContactFormValue
  defaultGroup?: string
  facilities: { id: string; name: string }[]
  open: boolean
  onOpenChange: (open: boolean) => void
  onSaved?: (id: string) => void
}) {
  const router = useRouter()
  const [form, setForm] = useState({
    name: contact?.name ?? '',
    phone: contact?.phone ?? '',
    phone2: contact?.phone2 ?? '',
    group: contact?.group ?? defaultGroup ?? 'other',
    note: contact?.note ?? '',
    bankName: contact?.bankName ?? '',
    bankAccount: contact?.bankAccount ?? '',
    bankAccountName: contact?.bankAccountName ?? '',
    facilityId: contact?.facilityId ?? '',
  })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [pending, start] = useTransition()
  const set = (k: keyof typeof form) => (v: string) => setForm((f) => ({ ...f, [k]: v }))

  const submit = () =>
    start(async () => {
      const input = { ...form, facilityId: form.facilityId || null }
      const r = contact ? await updateContactAction(contact.id, input) : await createContactAction(input)
      if (!r.ok) {
        setErrors({ ...(r.fieldErrors ?? {}), _: r.error })
        return
      }
      toast.success(contact ? 'Đã sửa liên hệ' : 'Đã thêm liên hệ')
      onOpenChange(false)
      onSaved?.(r.data.id)
      router.refresh()
    })

  return (
    <FormDialog title={contact ? 'Sửa liên hệ' : 'Thêm liên hệ'} open={open} onOpenChange={onOpenChange} size="sm">
      <div className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="contact-name">Tên</Label>
          <Input id="contact-name" value={form.name} onChange={(e) => set('name')(e.target.value)} />
          {errors.name && <p className="text-sm text-destructive">{errors.name}</p>}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="contact-phone">Số điện thoại</Label>
            <Input
              id="contact-phone"
              inputMode="tel"
              value={form.phone}
              onChange={(e) => set('phone')(e.target.value)}
            />
            {errors.phone && <p className="text-sm text-destructive">{errors.phone}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="contact-phone2">Số phụ</Label>
            <Input
              id="contact-phone2"
              inputMode="tel"
              value={form.phone2}
              onChange={(e) => set('phone2')(e.target.value)}
            />
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="contact-group">Nhóm</Label>
            <OptionSelect
              id="contact-group"
              value={form.group}
              onValueChange={set('group')}
              options={CONTACT_GROUPS.map((g) => ({ value: g.value, label: g.label }))}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="contact-facility">Phục vụ cơ sở</Label>
            <OptionSelect
              id="contact-facility"
              value={form.facilityId}
              onValueChange={set('facilityId')}
              options={[
                { value: '', label: 'Tất cả cơ sở' },
                ...facilities.map((f) => ({ value: f.id, label: f.name })),
              ]}
            />
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="contact-bank">Ngân hàng</Label>
            <Input
              id="contact-bank"
              list="contact-bank-list"
              value={form.bankName}
              onChange={(e) => set('bankName')(e.target.value)}
            />
            <datalist id="contact-bank-list">
              {VN_BANKS.map((b) => (
                <option key={b.bin} value={b.shortName} />
              ))}
            </datalist>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="contact-account">Số tài khoản</Label>
            <Input
              id="contact-account"
              inputMode="numeric"
              value={form.bankAccount}
              onChange={(e) => set('bankAccount')(e.target.value)}
            />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="contact-account-name">Tên chủ tài khoản</Label>
          <Input
            id="contact-account-name"
            value={form.bankAccountName}
            onChange={(e) => set('bankAccountName')(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="contact-note">Ghi chú</Label>
          <Input id="contact-note" value={form.note} onChange={(e) => set('note')(e.target.value)} />
        </div>
        {errors._ && !errors.name && !errors.phone && <p className="text-sm text-destructive">{errors._}</p>}
        <div className="flex justify-end">
          <Button onClick={submit} disabled={pending}>
            {contact ? 'Lưu' : 'Thêm liên hệ'}
          </Button>
        </div>
      </div>
    </FormDialog>
  )
}
