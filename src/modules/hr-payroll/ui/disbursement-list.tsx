'use client'
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Calculator } from 'lucide-react'
import { FormDialog } from '@/components/form-dialog'
import { useTableFilter } from '@/components/list/table-filter'
import { MonthSwitcher } from '@/components/list/month-switcher'
import { PageHeader } from '@/components/list/page-header'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { formatVND } from '@/domain/money'
import { saveDisbursementAction } from '../actions'
import type { PayrollDraft } from '../domain/payroll'

type Event = { id: string; paidAmount: string; retainedAmount: string; note: string; createdAt: string }
type RecordItem = {
  id: string
  employeeId: string
  payrollAmount: string
  paidAmount: string
  retainedAmount: string
  payrollSnapshot: { kind: string; description: string; amount: number }[]
  updatedAt: string
  events: Event[]
}

export function DisbursementList({
  month,
  payroll,
  records,
  canEdit,
}: {
  month: string
  payroll: PayrollDraft
  records: RecordItem[]
  canEdit: boolean
}) {
  const router = useRouter()
  const [selected, setSelected] = useState<string | null>(null)
  const [paid, setPaid] = useState('')
  const [retained, setRetained] = useState('0')
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [pending, start] = useTransition()
  const { filtered, controls, active } = useTableFilter(payroll.employees, [
    { id: 'employee', label: 'Nhân viên', value: (item) => item.fullName },
    { id: 'payroll', label: 'Lương hiện tại', type: 'number', value: (item) => item.payable },
    {
      id: 'paid',
      label: 'Đã chi',
      type: 'number',
      value: (item) => records.find((r) => r.employeeId === item.employeeId)?.paidAmount,
    },
    {
      id: 'retained',
      label: 'Giữ lại',
      type: 'number',
      value: (item) => records.find((r) => r.employeeId === item.employeeId)?.retainedAmount,
    },
  ])
  const employee = payroll.employees.find((item) => item.employeeId === selected)
  const record = records.find((item) => item.employeeId === selected)
  const due = record ? Number(record.payrollAmount) : (employee?.payable ?? 0)
  const open = (id: string) => {
    const current = records.find((item) => item.employeeId === id)
    setSelected(id)
    setPaid(current?.paidAmount ?? '')
    setRetained(current?.retainedAmount ?? '0')
    setNote('')
    setError('')
  }
  const save = () =>
    start(async () => {
      if (!employee || paid.trim() === '' || retained.trim() === '') {
        setError('Nhập số tiền đã chi và giữ lại')
        return
      }
      const result = await saveDisbursementAction({
        employeeId: employee.employeeId,
        month,
        expectedPayrollAmount: employee.payable,
        expectedUpdatedAt: record?.updatedAt ?? null,
        paidAmount: Number(paid),
        retainedAmount: Number(retained),
        note,
      })
      if (!result.ok) {
        setError(result.error)
        return
      }
      setSelected(null)
      router.refresh()
    })
  return (
    <div className="space-y-4">
      <PageHeader title="Thực chi lương" />
      <div className="flex flex-wrap items-center gap-2">
        <MonthSwitcher month={month} basePath="/hr/payments" />
        {controls}
      </div>
      {active && filtered.length === 0 && (
        <p className="text-sm text-muted-foreground">Không có kết quả phù hợp bộ lọc.</p>
      )}
      <div className="overflow-x-auto rounded-xl border">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b bg-muted text-muted-foreground [&>th]:p-3">
              <th>Nhân viên</th>
              <th>Lương hiện tại</th>
              <th>Lương khi ghi chi</th>
              <th>Giữ lại</th>
              <th>Đã chi</th>
              <th>Còn phải chi</th>
              <th>Chênh lệch lương</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {filtered.map((item) => {
              const saved = records.find((entry) => entry.employeeId === item.employeeId)
              const amount = (value: number) => `${formatVND(value)} ₫`
              return (
                <tr key={item.employeeId} className="border-b last:border-0 [&>td]:p-3">
                  <td>{item.fullName}</td>
                  <td>{amount(item.payable)}</td>
                  <td>{saved ? amount(Number(saved.payrollAmount)) : '—'}</td>
                  <td>{saved ? amount(Number(saved.retainedAmount)) : '—'}</td>
                  <td>{saved ? amount(Number(saved.paidAmount)) : '—'}</td>
                  <td>{saved ? amount(item.payable - Number(saved.paidAmount)) : '—'}</td>
                  <td>{saved ? amount(item.payable - Number(saved.payrollAmount)) : '—'}</td>
                  <td>
                    <Button variant="outline" size="sm" onClick={() => open(item.employeeId)}>
                      {canEdit ? 'Ghi thực chi' : 'Xem'}
                    </Button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {employee && (
        <FormDialog
          open
          title={`Thực chi · ${employee.fullName}`}
          onOpenChange={(value) => {
            if (!value) setSelected(null)
          }}
        >
          <div className="space-y-3">
            <p>
              Lương hiện tại: <strong>{formatVND(employee.payable)} ₫</strong>
            </p>
            {!record && (
              <p className="text-sm text-muted-foreground">
                Lần đầu lưu sẽ ghi lại mức lương và khoản ứng được trừ để đối chiếu về sau.
              </p>
            )}
            {employee.missing.length > 0 && (
              <div className="rounded-md border border-amber-500/50 p-2 text-sm">
                <p className="font-medium">Lương còn thiếu dữ liệu</p>
                <ul className="list-disc pl-5">
                  {employee.missing.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
            )}
            {record && (
              <p>
                Lương khi ghi chi: <strong>{formatVND(due)} ₫</strong> · Chênh lệch: {formatVND(employee.payable - due)}{' '}
                ₫
              </p>
            )}
            {record && (
              <details className="rounded-md border p-3 text-sm">
                <summary className="cursor-pointer font-medium">Đối chiếu các khoản lương</summary>
                <div className="mt-2 grid gap-4 sm:grid-cols-2">
                  <div>
                    <p className="font-medium">Khi ghi thực chi</p>
                    <ul>
                      {record.payrollSnapshot.map((line, index) => (
                        <li key={index} className="flex justify-between gap-2">
                          <span>{line.description}</span>
                          <span className="tabular-nums">{formatVND(line.amount)} ₫</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <p className="font-medium">Tính hiện tại</p>
                    <ul>
                      {employee.lines.map((line, index) => (
                        <li key={index} className="flex justify-between gap-2">
                          <span>{line.description}</span>
                          <span className="tabular-nums">{formatVND(line.amount)} ₫</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </details>
            )}
            <div>
              <Label htmlFor="payment-retained">Giữ lại chưa chi (đồng)</Label>
              <Input
                id="payment-retained"
                type="number"
                min="0"
                step="1"
                value={retained}
                disabled={!canEdit}
                onChange={(event) => setRetained(event.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="payment-paid">Tổng đã chi thực tế (đồng)</Label>
              <div className="flex gap-2">
                <Input
                  id="payment-paid"
                  type="number"
                  min="0"
                  step="1"
                  value={paid}
                  disabled={!canEdit}
                  onChange={(event) => setPaid(event.target.value)}
                />
                {canEdit && (
                  <Button
                    type="button"
                    variant="outline"
                    aria-label="Điền tiền chi theo lương sau giữ lại"
                    title="Điền tiền chi theo lương sau giữ lại"
                    onClick={() => setPaid(String(Math.max(0, due - Number(retained || 0))))}
                  >
                    <Calculator className="size-4" />
                  </Button>
                )}
              </div>
            </div>
            {canEdit && (
              <div>
                <Label htmlFor="payment-note">Ghi chú</Label>
                <Input id="payment-note" value={note} onChange={(event) => setNote(event.target.value)} />
              </div>
            )}
            {record && (
              <div>
                <p className="font-medium">Lịch sử ghi nhận</p>
                <ul className="space-y-1 text-sm text-muted-foreground">
                  {record.events.map((event) => (
                    <li key={event.id}>
                      {new Date(event.createdAt).toLocaleString('vi-VN')} · Đã chi {formatVND(Number(event.paidAmount))}{' '}
                      ₫ · Giữ lại {formatVND(Number(event.retainedAmount))} ₫{event.note && ` · ${event.note}`}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            {canEdit && (
              <Button disabled={pending} onClick={save}>
                Lưu thực chi
              </Button>
            )}
          </div>
        </FormDialog>
      )}
    </div>
  )
}
