'use client'
import { useEffect, useState } from 'react'
import { DateField } from '@/components/date-field'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { VN_BANKS } from '@/domain/banks'
import { listEmployeeAccountsAction } from '../actions'
import type { EmployeeDetail } from '../index'

export function useEmployeeFields(employee?: EmployeeDetail) {
  const [form, setForm] = useState({
    fullName: employee?.fullName ?? '',
    group: employee?.group ?? 'housekeeping',
    startDate: employee?.startDate ?? '',
    endDate: employee?.endDate ?? '',
    bankName: employee?.bankName ?? '',
    bankAccount: employee?.bankAccount ?? '',
    bankAccountName: employee?.bankAccountName ?? '',
    userProfileId: employee?.userProfileId ?? '',
  })
  const set = (key: keyof typeof form, value: string) => setForm((old) => ({ ...old, [key]: value }))
  /** Dữ liệu gửi cho `saveEmployeeAction`. */
  const input = {
    ...form,
    id: employee?.id,
    endDate: form.endDate || null,
    userProfileId: form.userProfileId || null,
  }
  return { form, set, input }
}

/** Các ô hồ sơ, dùng cho form thêm và popup sửa toàn bộ. */
export function EmployeeFields({
  employee,
  fields: { form, set },
  twoColumns = false,
  grouped = false,
}: {
  employee?: EmployeeDetail
  fields: ReturnType<typeof useEmployeeFields>
  twoColumns?: boolean
  grouped?: boolean
}) {
  const [accounts, setAccounts] = useState<{ id: string; fullName: string; email: string }[]>([])
  const [error, setError] = useState('')
  useEffect(() => {
    void listEmployeeAccountsAction().then((result) => {
      if (result.ok) setAccounts(result.data)
      else setError(result.error)
    })
  }, [])
  const bankItems = [
    { value: '', label: 'Chọn ngân hàng' },
    // Tên đã nhập tay trước đây không có trong danh sách thì vẫn giữ để không mất khi lưu.
    ...(employee?.bankName && !VN_BANKS.some((bank) => bank.shortName === employee.bankName)
      ? [{ value: employee.bankName, label: employee.bankName }]
      : []),
    ...VN_BANKS.map((bank) => ({ value: bank.shortName, label: `${bank.shortName} — ${bank.name}` })),
  ]
  return (
    <div className={twoColumns ? 'grid gap-x-4 gap-y-3 sm:grid-cols-2' : 'space-y-3'}>
      {(
        [
          ['fullName', 'Họ tên', 'text'],
          ['startDate', 'Ngày vào làm', 'date'],
          ['endDate', 'Ngày nghỉ việc', 'date'],
        ] as const
      ).map(([key, label, type]) => (
        <div key={key} className={key === 'fullName' && twoColumns ? 'space-y-1 sm:col-span-2' : 'space-y-1'}>
          <Label htmlFor={`hr-${key}`}>{label}</Label>
          {type === 'date' ? (
            <DateField
              id={`hr-${key}`}
              ariaLabel={label}
              value={form[key]}
              clearable={key === 'endDate'}
              onValueChange={(next) => set(key, next)}
            />
          ) : (
            <Input id={`hr-${key}`} type={type} value={form[key]} onChange={(event) => set(key, event.target.value)} />
          )}
        </div>
      ))}
      <div className="space-y-1">
        <Label htmlFor="hr-group">Nhóm công việc</Label>
        <select
          id="hr-group"
          className="w-full rounded-md border p-2"
          value={form.group}
          onChange={(event) => set('group', event.target.value)}
        >
          <option value="housekeeping">Buồng phòng</option>
          <option value="customer_service">Chăm sóc khách hàng</option>
        </select>
      </div>
      <div className="space-y-1">
        <Label htmlFor="hr-user">Tài khoản đăng nhập</Label>
        <select
          id="hr-user"
          className="w-full rounded-md border p-2"
          value={form.userProfileId}
          onChange={(event) => set('userProfileId', event.target.value)}
        >
          <option value="">Chưa liên kết</option>
          {accounts.map((account) => (
            <option key={account.id} value={account.id}>
              {account.fullName} — {account.email}
            </option>
          ))}
        </select>
      </div>
      {grouped && (
        <div className="border-t border-border/70 pt-4 sm:col-span-2">
          <h4 className="text-sm font-semibold">Thông tin nhận lương</h4>
          <p className="mt-1 text-xs text-muted-foreground">Tài khoản ngân hàng của nhân viên</p>
        </div>
      )}
      <div className="space-y-1">
        <Label htmlFor="hr-bankName">Ngân hàng</Label>
        <Select value={form.bankName} onValueChange={(value) => set('bankName', String(value ?? ''))} items={bankItems}>
          <SelectTrigger id="hr-bankName" aria-label="Ngân hàng" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {bankItems.map((bank) => (
              <SelectItem key={bank.value || '__empty__'} value={bank.value}>
                {bank.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {(
        [
          ['bankAccount', 'Số tài khoản', 'text'],
          ['bankAccountName', 'Chủ tài khoản', 'text'],
        ] as const
      ).map(([key, label, type]) => (
        <div key={key} className="space-y-1">
          <Label htmlFor={`hr-${key}`}>{label}</Label>
          <Input id={`hr-${key}`} type={type} value={form[key]} onChange={(event) => set(key, event.target.value)} />
        </div>
      ))}
      {error && <p className="text-sm text-destructive sm:col-span-2">{error}</p>}
    </div>
  )
}
