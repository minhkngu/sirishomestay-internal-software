'use client'
import { useEffect, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { FormDialog } from '@/components/form-dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { listEmployeeAccountsAction, saveEmployeeAction } from '../actions'
import type { EmployeeDetail } from '../index'

export function EmployeeForm({
  employee,
  open,
  onOpenChange,
}: {
  employee?: EmployeeDetail
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [error, setError] = useState('')
  const [accounts, setAccounts] = useState<{ id: string; fullName: string; email: string }[]>([])
  useEffect(() => {
    void listEmployeeAccountsAction().then((result) => {
      if (result.ok) setAccounts(result.data)
      else setError(result.error)
    })
  }, [])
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
  const submit = () =>
    start(async () => {
      const result = await saveEmployeeAction({
        ...form,
        id: employee?.id,
        endDate: form.endDate || null,
        userProfileId: form.userProfileId || null,
      })
      if (!result.ok) {
        setError(result.error)
        return
      }
      onOpenChange(false)
      router.refresh()
    })
  return (
    <FormDialog
      title={employee ? 'Sửa hồ sơ nhân sự' : 'Thêm nhân viên'}
      open={open}
      onOpenChange={onOpenChange}
      size="sm"
    >
      <div className="space-y-3">
        {(
          [
            ['fullName', 'Họ tên', 'text'],
            ['startDate', 'Ngày vào làm', 'date'],
            ['endDate', 'Ngày nghỉ việc', 'date'],
            ['bankName', 'Ngân hàng', 'text'],
            ['bankAccount', 'Số tài khoản', 'text'],
            ['bankAccountName', 'Chủ tài khoản', 'text'],
          ] as const
        ).map(([key, label, type]) => (
          <div key={key} className="space-y-1">
            <Label htmlFor={`hr-${key}`}>{label}</Label>
            <Input id={`hr-${key}`} type={type} value={form[key]} onChange={(event) => set(key, event.target.value)} />
          </div>
        ))}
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
        {error && <p className="text-sm text-destructive">{error}</p>}
        <Button disabled={pending} onClick={submit}>
          Lưu
        </Button>
      </div>
    </FormDialog>
  )
}
