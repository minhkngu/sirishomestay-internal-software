'use client'
import { CardLabels } from '@/components/table-cards'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { useTableFilter } from '@/components/list/table-filter'
import { DeleteButton } from '@/components/delete-button'
import { DepartmentHeading } from '@/components/department-heading'
import { PageHeader } from '@/components/list/page-header'
import { RowActions, RowEditButton } from '@/components/row-actions'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from '@/components/ui/popover'
import { formatDateVN } from '@/domain/dates'
import { EMPLOYEE_GROUPS } from '@/domain/hr-labels'
import { formatVND } from '@/domain/money'
import { deleteEmployeeAction } from '../actions'
import type { EmployeeSalary } from '../domain/employee-salary'
import type { EmployeeSummary } from '../index'
import { EmployeeForm } from './employee-form'

const money = (value: string | null | undefined, unit = '') => (value ? `${formatVND(Number(value))} ₫${unit}` : '—')

function ShiftRates({ rates, unit }: { rates: { name: string; hourlyRate: string }[]; unit?: string }) {
  return rates.map((rate) => (
    <span key={rate.name} className="block">
      <span className="mr-2 text-xs font-normal text-muted-foreground">{rate.name}</span>
      {money(rate.hourlyRate, unit)}
    </span>
  ))
}

/** Một khoản thì ghi luôn tên; nhiều khoản thì ghi số khoản, bấm vào số tiền để xem từng khoản. */
function AllowanceCell({ salary }: { salary: EmployeeSalary | undefined }) {
  if (!salary?.fixedAllowance) return '—'
  const total = money(salary.fixedAllowance)
  const items = salary.fixedAllowances
  const note = items.length === 1 ? items[0].name : salary.allowanceNote
  if (items.length < 2)
    return (
      <>
        {total}
        {note && <span className="ml-auto block max-w-48 text-xs whitespace-normal text-muted-foreground">{note}</span>}
      </>
    )
  return (
    <Popover>
      <PopoverTrigger
        openOnHover
        delay={150}
        aria-label={`Phụ cấp: ${total}, ${items.length} khoản`}
        className="cursor-pointer text-right tabular-nums"
      >
        <span className="underline decoration-muted-foreground decoration-dotted underline-offset-4">{total}</span>
        <span className="block text-xs text-muted-foreground">{items.length} khoản</span>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 gap-0 rounded-lg p-0 text-xs">
        <PopoverTitle className="sr-only">Phụ cấp cố định</PopoverTitle>
        <ul className="max-h-72 divide-y divide-border/60 overflow-y-auto px-3">
          {items.map((item, index) => (
            <li key={index} className="flex items-start justify-between gap-4 py-2">
              <span className="min-w-0 break-words whitespace-normal">{item.name}</span>
              <span className="shrink-0 font-medium tabular-nums">{money(item.amount)}</span>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  )
}

export function EmployeeList({
  employees,
  salaries,
  canEdit,
}: {
  employees: EmployeeSummary[]
  salaries: Record<string, EmployeeSalary | undefined>
  canEdit: boolean
}) {
  const [adding, setAdding] = useState(false)
  const router = useRouter()
  const { filtered, controls, active } = useTableFilter(employees, [
    { id: 'name', label: 'Họ tên', value: (row) => row.fullName },
    { id: 'group', label: 'Bộ phận', value: (row) => EMPLOYEE_GROUPS.find((g) => g.value === row.group)?.label },
    { id: 'start', label: 'Ngày vào làm', type: 'date', value: (row) => row.startDate },
    { id: 'end', label: 'Ngày nghỉ việc', type: 'date', value: (row) => row.endDate },
    { id: 'bank', label: 'Ngân hàng', value: (row) => row.bankName },
    {
      id: 'salary',
      label: 'Lương cơ bản',
      type: 'number',
      value: (row) => salaries[row.id]?.monthlySalary ?? salaries[row.id]?.hourlyRate,
    },
  ])
  const sections = EMPLOYEE_GROUPS.map((group) => ({
    ...group,
    members: filtered.filter((employee) => employee.group === group.value),
  })).filter((section) => section.members.length > 0)
  return (
    <div className="space-y-4">
      <PageHeader
        title="Nhân viên"
        action={
          canEdit && (
            <Button data-add onClick={() => setAdding(true)}>
              Thêm nhân viên
            </Button>
          )
        }
      />
      <div>{controls}</div>
      {active && filtered.length === 0 && (
        <p className="text-sm text-muted-foreground">Không có nhân viên phù hợp bộ lọc.</p>
      )}
      <div className="overflow-x-auto rounded-xl border bg-card">
        <table data-cards className="w-full text-left text-sm whitespace-nowrap">
          <thead>
            <tr className="border-b text-[13px] text-muted-foreground [&>th]:font-medium">
              <th className="px-2 py-3 pl-7.5">Họ tên</th>
              <th className="px-2 py-3">Ngày vào làm</th>
              <th className="px-2 py-3">Ngày nghỉ</th>
              <th className="px-2 py-3 text-right">Lương cơ bản</th>
              <th className="px-2 py-3">Áp dụng từ</th>
              <th className="px-2 py-3 text-right">Đơn giá tăng ca</th>
              <th className="px-2 py-3 text-right">Phụ cấp</th>
              <th className="px-2 py-3 pl-6">Ngân hàng</th>
              <th className="px-2 py-3">Số tài khoản</th>
              {canEdit && <th className="px-2 py-3" aria-label="Thao tác" />}
            </tr>
          </thead>
          {sections.map((section) => (
            <tbody key={section.value} className="tabular-nums">
              <tr className="border-b bg-muted">
                <th scope="colgroup" colSpan={canEdit ? 10 : 9} className="px-3 py-2 text-left">
                  <DepartmentHeading group={section.value} label={section.label} count={section.members.length} />
                </th>
              </tr>
              {section.members.map((employee) => {
                const salary = salaries[employee.id]
                return (
                  <tr key={employee.id} className="border-b last:border-0 hover:bg-muted/40">
                    <td data-m="title" className="px-2 py-3 pl-7.5">
                      <Link
                        prefetch={false}
                        className="font-medium underline-offset-2 hover:text-primary hover:underline"
                        href={`/hr?employee=${employee.id}`}
                        scroll={false}
                      >
                        {employee.fullName}
                      </Link>
                    </td>
                    <td data-m="meta" className="px-2 py-3">
                      <span className="lg:hidden">Vào làm </span>
                      {formatDateVN(employee.startDate)}
                    </td>
                    <td data-m={employee.endDate ? 'meta' : 'hide'} className="px-2 py-3">
                      {employee.endDate ? (
                        <>
                          <span className="lg:hidden">Nghỉ </span>
                          {formatDateVN(employee.endDate)}
                        </>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                    <td data-m="line" className="px-2 py-3 text-right font-semibold">
                      {salary?.shiftRates?.length ? (
                        <ShiftRates rates={salary.shiftRates} unit="/giờ" />
                      ) : salary?.hourlyRate ? (
                        money(salary.hourlyRate, '/giờ')
                      ) : salary?.monthlySalary ? (
                        money(salary.monthlySalary, '/tháng')
                      ) : (
                        'Chưa có mức lương'
                      )}
                    </td>
                    <td data-m="hide" className="px-2 py-3 text-muted-foreground">
                      {salary ? formatDateVN(salary.effectiveDate) : '—'}
                    </td>
                    <td data-m="hide" className="px-2 py-3 text-right">
                      {employee.group === 'housekeeping' ? (
                        <span className="text-muted-foreground">Theo công chuẩn tháng</span>
                      ) : salary?.shiftRates?.length ? (
                        <ShiftRates rates={salary.shiftRates} />
                      ) : (
                        money(salary?.hourlyRate)
                      )}
                    </td>
                    <td data-m="hide" className="px-2 py-3 text-right">
                      <AllowanceCell salary={salary} />
                    </td>
                    <td data-m="meta" className="px-2 py-3 pl-6">
                      {employee.bankName || '—'}
                    </td>
                    <td data-m="meta" className="px-2 py-3">
                      {employee.bankAccountMasked || '—'}
                    </td>
                    {canEdit && (
                      <td data-m="aside" className="px-2 py-3">
                        <RowActions>
                          <RowEditButton
                            label={`Sửa ${employee.fullName}`}
                            onClick={() => router.push(`/hr?employee=${employee.id}&edit=1`, { scroll: false })}
                          />
                          <DeleteButton
                            label={`Xoá ${employee.fullName}`}
                            title={`Xoá hồ sơ ${employee.fullName}?`}
                            description="Chỉ xoá được hồ sơ chưa có mức lương, ca, công, khoản ứng hay khoản trừ."
                            action={() => deleteEmployeeAction(employee.id)}
                          />
                        </RowActions>
                      </td>
                    )}
                  </tr>
                )
              })}
            </tbody>
          ))}
        </table>
        <CardLabels />
        {employees.length === 0 && <p className="p-4 text-muted-foreground">Chưa có nhân viên.</p>}
      </div>
      {adding && <EmployeeForm open={adding} onOpenChange={setAdding} />}
    </div>
  )
}
