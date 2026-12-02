'use client'
import Link from 'next/link'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { formatDateVN } from '@/domain/dates'
import type { EmployeeSummary } from '../index'
import { EmployeeForm } from './employee-form'

export function EmployeeList({ employees, canEdit }: { employees: EmployeeSummary[]; canEdit: boolean }) {
  const [adding, setAdding] = useState(false)
  return (
    <div className="space-y-4">
      {canEdit && <Button onClick={() => setAdding(true)}>Thêm nhân viên</Button>}
      <div className="overflow-x-auto rounded-xl border">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b">
              <th className="p-3">Họ tên</th>
              <th className="p-3">Nhóm</th>
              <th className="p-3">Ngày vào làm</th>
              <th className="p-3">Ngày nghỉ việc</th>
              <th className="p-3">Số tài khoản ngân hàng</th>
            </tr>
          </thead>
          <tbody>
            {employees.map((employee) => (
              <tr key={employee.id} className="border-b">
                <td className="p-3">
                  <Link className="underline" href={`/hr/${employee.id}`}>
                    {employee.fullName}
                  </Link>
                </td>
                <td className="p-3">{employee.group === 'housekeeping' ? 'Buồng phòng' : 'Chăm sóc khách hàng'}</td>
                <td className="p-3">{formatDateVN(employee.startDate)}</td>
                <td className="p-3">{formatDateVN(employee.endDate) || '—'}</td>
                <td className="p-3">{employee.bankAccountMasked || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {employees.length === 0 && <p className="p-4 text-muted-foreground">Chưa có nhân viên.</p>}
      </div>
      {adding && <EmployeeForm open={adding} onOpenChange={setAdding} />}
    </div>
  )
}
