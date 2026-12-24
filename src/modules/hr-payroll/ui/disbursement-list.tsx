'use client'
import { CardLabels } from '@/components/table-cards'
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { CalculatorIcon as Calculator } from '@phosphor-icons/react/ssr'
import { FormDialog } from '@/components/form-dialog'
import { useTableFilter } from '@/components/list/table-filter'
import { YearMonthAccordion } from '@/components/list/year-month-accordion'
import { PageHeader } from '@/components/list/page-header'
import { SummaryStrip } from '@/components/list/summary-strip'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { MoneyInput } from '@/components/ui/money-input'
import { formatVND, toMoneyInputValue } from '@/domain/money'
import { saveDisbursementAction } from '../actions'
import type { PayrollDraft } from '../domain/payroll'
import { RetainedSummary, type RetainedTotal } from './retained-summary'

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
  year,
  collapsed,
  payroll,
  records,
  held,
  finalized = {},
  initialEmployeeId,
  canEdit,
}: {
  month: string
  /** Năm đang lọc khi thu gọn hết các tháng. */
  year?: number
  /** Đang thu gọn hết: chỉ hiện bộ lọc năm và các dòng tháng. */
  collapsed?: boolean
  payroll: PayrollDraft
  records: RecordItem[]
  /** Tiền đang giữ cộng mọi tháng, không phụ thuộc tháng đang xem. */
  held: RetainedTotal[]
  canEdit: boolean
  /** Số còn trả theo bản đã chốt của kỳ cũ, theo nhân viên; kỳ không chốt thì rỗng. */
  finalized?: Record<string, number>
  /** Mở sẵn hộp thực chi của một người (đường dẫn từ bảng lương). */
  initialEmployeeId?: string
}) {
  const router = useRouter()
  const linked = records.find((item) => item.employeeId === initialEmployeeId)
  const [selected, setSelected] = useState<string | null>(initialEmployeeId ?? null)
  const [paid, setPaid] = useState(() => toMoneyInputValue(linked?.paidAmount))
  const [retained, setRetained] = useState(() => toMoneyInputValue(linked?.retainedAmount) || '0')
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [pending, start] = useTransition()
  const { filtered, controls, active } = useTableFilter(payroll.employees, [
    { id: 'employee', label: 'Nhân viên', value: (item) => item.fullName },
    { id: 'payroll', label: 'Còn trả theo bảng lương', type: 'number', value: (item) => item.payable },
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
    setPaid(toMoneyInputValue(current?.paidAmount))
    setRetained(toMoneyInputValue(current?.retainedAmount) || '0')
    setNote('')
    setError('')
  }
  // Chưa ghi chi thì đã chi bằng 0, toàn bộ số theo bảng lương còn phải chi.
  const rows = filtered.map((item) => {
    const saved = records.find((entry) => entry.employeeId === item.employeeId)
    const paidAmount = Number(saved?.paidAmount ?? 0)
    return {
      item,
      saved,
      paidAmount,
      retainedAmount: Number(saved?.retainedAmount ?? 0),
      unpaid: item.payable - paidAmount,
      // Số giữ lại vẫn là tiền chưa trả nhưng chưa cần chi lúc này.
      remaining: item.payable - paidAmount - Number(saved?.retainedAmount ?? 0),
      changed: saved ? item.payable - Number(saved.payrollAmount) : 0,
    }
  })
  const total = (value: (row: (typeof rows)[number]) => number) =>
    formatVND(rows.reduce((sum, row) => sum + value(row), 0))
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
      <RetainedSummary items={held} />
      <YearMonthAccordion basePath="/hr/payments" month={collapsed ? null : month} year={year}>
        <SummaryStrip
          items={[
            { label: 'Theo bảng lương', value: total((row) => row.item.payable), unit: '₫' },
            { label: 'Đã chi', value: total((row) => row.paidAmount), unit: '₫' },
            { label: 'Cần chi ngay', value: total((row) => row.remaining), unit: '₫' },
            { label: 'Giữ lại', value: total((row) => row.retainedAmount), unit: '₫' },
            { label: 'Tổng chưa trả', value: total((row) => row.unpaid), unit: '₫' },
          ]}
        />
        <div className="flex flex-wrap items-center gap-2">{controls}</div>
        {active && filtered.length === 0 && (
          <p className="text-sm text-muted-foreground">Không có kết quả phù hợp bộ lọc.</p>
        )}
        <div className="overflow-x-auto rounded-xl border">
          <table data-cards className="w-full text-left text-sm">
            <thead>
              <tr className="border-b bg-muted text-muted-foreground [&>th]:p-3">
                <th>Nhân viên</th>
                <th className="text-right">Theo bảng lương</th>
                <th className="text-right">Đã chi</th>
                <th className="text-right">Cần chi ngay</th>
                <th className="text-right">Giữ lại</th>
                <th className="text-right">Tổng chưa trả</th>
                <th />
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {rows.map(({ item, saved, paidAmount, retainedAmount, remaining, unpaid, changed }) => (
                <tr key={item.employeeId} className="border-b last:border-0 [&>td]:p-3">
                  <td data-m="title" className="font-medium">
                    {item.fullName}
                  </td>
                  <td data-m="meta" className="text-right">
                    <span className="lg:hidden">Bảng lương </span>
                    {formatVND(item.payable)}
                    {changed !== 0 && (
                      <span className="block text-xs text-destructive">
                        {changed > 0 ? 'Tăng' : 'Giảm'} {formatVND(Math.abs(changed))} sau khi ghi chi
                      </span>
                    )}
                  </td>
                  <td data-m="meta" className="text-right">
                    <span className="lg:hidden">Đã chi </span>
                    {saved ? formatVND(paidAmount) : 'Chưa ghi'}
                  </td>
                  <td data-m="value" className="text-right font-semibold">
                    <span className="text-xs font-normal text-muted-foreground lg:hidden">Cần chi </span>
                    {formatVND(remaining)}
                  </td>
                  <td data-m="meta" className="text-right">
                    {retainedAmount ? <span className="lg:hidden">Giữ lại </span> : null}
                    {retainedAmount ? formatVND(retainedAmount) : '—'}
                  </td>
                  <td data-m="meta" className="text-right">
                    <span className="lg:hidden">Chưa trả </span>
                    {formatVND(unpaid)}
                  </td>
                  <td data-m="tools" className="text-right">
                    <Button variant="outline" size="sm" onClick={() => open(item.employeeId)}>
                      {canEdit ? 'Ghi thực chi' : 'Xem'}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <CardLabels />
        </div>
      </YearMonthAccordion>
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
              Theo bảng lương: <strong>{formatVND(employee.payable)} ₫</strong>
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
            {finalized[employee.employeeId] !== undefined && (
              <p>
                Theo bản đã chốt: <strong>{formatVND(finalized[employee.employeeId])} ₫</strong>
              </p>
            )}
            {record && (
              <p>
                Lương khi ghi chi: <strong>{formatVND(due)} ₫</strong> · Chênh lệch: {formatVND(employee.payable - due)}{' '}
                ₫
              </p>
            )}
            {record?.events[0] && (
              <p>
                Đã trả lần đầu: <strong>{formatVND(Number(record.events[0].paidAmount))} ₫</strong> · Tổng chưa trả{' '}
                {formatVND(employee.payable - Number(record.paidAmount))} ₫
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
            <div className="space-y-1.5">
              <Label htmlFor="payment-retained">Giữ lại chưa chi (đồng)</Label>
              <MoneyInput id="payment-retained" value={retained} disabled={!canEdit} onValueChange={setRetained} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="payment-paid">Tổng đã chi thực tế (đồng)</Label>
              <div className="flex gap-2">
                <MoneyInput id="payment-paid" value={paid} disabled={!canEdit} onValueChange={setPaid} />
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
              <div className="space-y-1.5">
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
