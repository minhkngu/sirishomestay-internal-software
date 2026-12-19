'use client'

import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ContactField } from '@/modules/contacts/ui'
import type { Payee } from '../domain/payment-request'
import { CustomerPicker } from './customer-picker'
import type { RequestFormData } from '../server/requests/sources'

export const BANK_LIST_ID = 'payment-banks'

/** Người được chi của cả phiếu. */
export function PayeeFields({
  payee,
  options,
  advance,
  customer = false,
  onChange,
  onPickContact,
}: {
  payee: Payee
  options: RequestFormData
  /** Phiếu có khoản hoàn ứng: người nhận là người đã ứng. */
  advance: boolean
  /** Phiếu hoàn tiền khách: người nhận là khách, không chọn từ Liên hệ (thợ, nhà cung cấp). */
  customer?: boolean
  onChange: (patch: Partial<Payee>) => void
  onPickContact: (contactId: string) => void
}) {
  /** Nhân viên tự đề nghị hoàn tiền: người nhận luôn là chính họ. */
  const self = !options.manages
  const contactId = options.contacts.find((c) => c.name === payee.name)?.id

  const text = (name: keyof Payee, label: string, extra?: React.ComponentProps<typeof Input>) => (
    <div className="space-y-1">
      <Label htmlFor={`payee-${name}`} className="text-xs">
        {label}
      </Label>
      <Input
        id={`payee-${name}`}
        value={payee[name]}
        onChange={(e) => onChange({ [name]: e.target.value })}
        {...extra}
      />
    </div>
  )

  return (
    <section className="space-y-2">
      <h3 className="text-sm font-semibold">{customer ? 'Khách được hoàn tiền' : 'Người được chi'}</h3>
      <div className="space-y-3 rounded-xl border border-border/80 p-3">
        {customer && options.customers.length > 0 && (
          <CustomerPicker
            options={options.customers}
            facilities={options.facilities}
            selectedName={payee.name}
            onPick={(c) => onChange({ name: c.name, phone: c.phone })}
          />
        )}
        {options.canPickContact && !advance && !self && !customer && (
          <ContactField
            options={options.contacts}
            value={contactId ? [contactId] : []}
            onChange={([picked]) => (picked ? onPickContact(picked) : onChange({ name: '' }))}
            facilities={options.facilities}
            multiple={false}
            label="Chọn người nhận từ Liên hệ"
          />
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          {text('name', customer ? 'Tên khách nhận tiền' : 'Người nhận tiền', {
            disabled: advance || self,
            placeholder: customer ? 'Họ tên khách' : 'Thợ, nhà cung cấp…',
          })}
          {text('phone', 'Số điện thoại', { inputMode: 'tel' })}
          {text('bankName', 'Ngân hàng', { list: BANK_LIST_ID, disabled: self })}
          {text('bankAccount', 'Số tài khoản', { inputMode: 'numeric', disabled: self })}
          {text('bankAccountName', 'Tên chủ tài khoản', { disabled: self })}
        </div>
        {advance && (
          <p className="text-xs text-muted-foreground">
            Hoàn cho người đã ứng. Hồ sơ nhân viên có số tài khoản thì phiếu dùng số đó.
          </p>
        )}
      </div>
    </section>
  )
}
