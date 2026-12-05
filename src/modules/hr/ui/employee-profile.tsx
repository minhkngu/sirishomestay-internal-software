'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { DeleteButton } from '@/components/delete-button'
import { Button } from '@/components/ui/button'
import { formatDateVN } from '@/domain/dates'
import { deleteEmployeeAction, getEmployeeAction } from '../actions'
import type { EmployeeDetail, EmployeeSummary } from '../index'
import { EmployeeForm } from './employee-form'

export function EmployeeProfile({ employee, canEdit }: { employee: EmployeeSummary; canEdit: boolean }) {
  const [details, setDetails] = useState<EmployeeDetail | null>(null)
  const [error, setError] = useState('')
  const load = async () => {
    if (details) return details
    const result = await getEmployeeAction(employee.id)
    if (!result.ok) {
      setError(result.error)
      return null
    }
    setDetails(result.data)
    return result.data
  }
  const [editing, setEditing] = useState(false)
  const router = useRouter()
  return (
    <div className="space-y-4">
      <dl className="grid gap-3 sm:grid-cols-2">
        <div>
          <dt>Nhóm công việc</dt>
          <dd>{employee.group === 'housekeeping' ? 'Buồng phòng' : 'Chăm sóc khách hàng'}</dd>
        </div>
        <div>
          <dt>Ngày vào làm</dt>
          <dd>{formatDateVN(employee.startDate)}</dd>
        </div>
        <div>
          <dt>Ngày nghỉ việc</dt>
          <dd>{formatDateVN(employee.endDate) || 'Chưa nghỉ'}</dd>
        </div>
        <div>
          <dt>Ngân hàng</dt>
          <dd>{employee.bankName || '—'}</dd>
        </div>
        <div>
          <dt>Chủ tài khoản</dt>
          <dd>{employee.bankAccountName || '—'}</dd>
        </div>
        <div>
          <dt>Số tài khoản</dt>
          <dd>{details ? details.bankAccount || '—' : employee.bankAccountMasked || '—'}</dd>
        </div>
      </dl>
      <Button
        variant="outline"
        onClick={() => {
          if (details) setDetails(null)
          else void load()
        }}
      >
        {details ? 'Ẩn số tài khoản' : 'Xem số tài khoản'}
      </Button>
      {canEdit && (
        <Button
          className="ml-2"
          onClick={async () => {
            if (await load()) setEditing(true)
          }}
        >
          Sửa hồ sơ
        </Button>
      )}
      {canEdit && (
        <span className="ml-2 inline-block align-middle">
          <DeleteButton
            detail
            label="Xoá hồ sơ"
            title={`Xoá hồ sơ ${employee.fullName}?`}
            description="Chỉ xoá được hồ sơ chưa có mức lương, ca, công, khoản ứng hay khoản trừ."
            action={() => deleteEmployeeAction(employee.id)}
            onDeleted={() => router.push('/hr')}
          />
        </span>
      )}
      {error && <p className="text-destructive">{error}</p>}
      {editing && details && (
        <EmployeeForm
          employee={details}
          open={editing}
          onOpenChange={(open) => {
            setEditing(open)
            if (!open) setDetails(null)
          }}
        />
      )}
    </div>
  )
}
