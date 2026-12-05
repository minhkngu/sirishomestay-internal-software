'use client'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { useTableFilter } from '@/components/list/table-filter'
import { DeleteButton } from '@/components/delete-button'
import { DepartmentHeading } from '@/components/department-heading'
import { RowActions, RowEditButton } from '@/components/row-actions'
import { Button } from '@/components/ui/button'
import { formatDateVN } from '@/domain/dates'
import { EMPLOYEE_GROUPS } from '@/domain/hr-labels'
import { formatVND } from '@/domain/money'
import { deleteEmployeeAction } from '../actions'
import type { EmployeeSalary } from '../domain/employee-salary'
import type { EmployeeSummary } from '../index'
import { EmployeeForm } from './employee-form'

const money = (value: string | null | undefined, unit = '') => (value ? `${formatVND(Number(value))} ₫${unit}` : '—')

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
      {canEdit && <Button onClick={() => setAdding(true)}>Thêm nhân viên</Button>}
      <div>{controls}</div>
      {active && filtered.length === 0 && (
        <p className="text-sm text-muted-foreground">Không có nhân viên phù hợp bộ lọc.</p>
      )}
      <div className="overflow-x-auto rounded-xl border bg-card">
        <table className="w-full text-left text-sm whitespace-nowrap">
          <thead>
            <tr className="border-b text-[13px] text-muted-foreground [&>th]:font-medium">
              <th className="p-3 pl-7.5">Họ tên</th>
              <th className="p-3">Ngày vào làm</th>
              <th className="p-3 text-right">Lương cơ bản</th>
              <th className="p-3 text-right">Đơn giá tăng ca</th>
              <th className="p-3 text-right">Phụ cấp</th>
              <th className="p-3">Ngân hàng</th>
              {canEdit && <th className="p-3" aria-label="Thao tác" />}
            </tr>
          </thead>
          {sections.map((section) => (
            <tbody key={section.value} className="tabular-nums">
              <tr className="border-b bg-muted">
                <th scope="colgroup" colSpan={canEdit ? 7 : 6} className="px-3 py-2 text-left">
                  <DepartmentHeading group={section.value} label={section.label} count={section.members.length} />
                </th>
              </tr>
              {section.members.map((employee) => {
                const salary = salaries[employee.id]
                return (
                  <tr key={employee.id} className="border-b last:border-0 hover:bg-muted/40">
                    <td className="p-3 pl-7.5">
                      <Link
                        className="font-medium underline-offset-2 hover:text-primary hover:underline"
                        href={`/hr?employee=${employee.id}`}
                        scroll={false}
                      >
                        {employee.fullName}
                      </Link>
                    </td>
                    <td className="p-3">
                      {formatDateVN(employee.startDate)}
                      {employee.endDate && (
                        <span className="block text-xs text-muted-foreground">
                          Nghỉ {formatDateVN(employee.endDate)}
                        </span>
                      )}
                    </td>
                    <td className="p-3 text-right font-semibold">
                      {salary?.hourlyRate
                        ? money(salary.hourlyRate, '/giờ')
                        : salary?.monthlySalary
                          ? money(salary.monthlySalary, '/tháng')
                          : 'Chưa có mức lương'}
                      {salary && (
                        <span className="block text-xs font-normal text-muted-foreground">
                          từ {formatDateVN(salary.effectiveDate)}
                        </span>
                      )}
                    </td>
                    <td className="p-3 text-right">
                      {employee.group === 'housekeeping' ? 'Theo công chuẩn tháng' : money(salary?.hourlyRate)}
                    </td>
                    <td className="p-3 text-right">
                      {money(salary?.fixedAllowance)}
                      {salary?.fixedAllowance && salary.allowanceNote && (
                        <span className="block max-w-48 text-xs whitespace-normal text-muted-foreground">
                          {salary.allowanceNote}
                        </span>
                      )}
                    </td>
                    <td className="p-3">
                      {employee.bankAccountMasked || '—'}
                      {employee.bankName && (
                        <span className="block text-xs text-muted-foreground">{employee.bankName}</span>
                      )}
                    </td>
                    {canEdit && (
                      <td className="p-3">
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
        {employees.length === 0 && <p className="p-4 text-muted-foreground">Chưa có nhân viên.</p>}
      </div>
      {adding && <EmployeeForm open={adding} onOpenChange={setAdding} />}
    </div>
  )
}
