'use client'

import { todayVN } from '@/domain/dates'
import type { EmployeeOption } from '@/modules/hr'
import { AdjustmentDialog } from './adjustment-dialog'

/** Lập phiếu chi ứng lương: khoản chờ chi, báo người chi; chi xong tự vào bảng lương. */
export function SalaryAdvanceDialog({
  employees,
  onSaved,
  onClose,
}: {
  employees: EmployeeOption[]
  onSaved: () => void
  onClose: () => void
}) {
  return (
    <AdjustmentDialog
      month={todayVN().slice(0, 7)}
      kind="advance"
      day={todayVN()}
      employees={employees}
      rules={[]}
      payNotice
      onSaved={onSaved}
      onClose={onClose}
    />
  )
}
