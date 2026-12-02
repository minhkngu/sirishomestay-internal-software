'use client'
import { FormDialog } from '@/components/form-dialog'
import type { ShiftView } from '../index'
import { ShiftForm } from './shift-form'

export function ShiftDialog({
  shift,
  day,
  employees,
  onClose,
}: {
  shift?: ShiftView
  day: string
  employees: { id: string; fullName: string }[]
  onClose: () => void
}) {
  return (
    <FormDialog
      title={shift ? 'Sửa ca' : 'Thêm ca'}
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      size="sm"
    >
      <ShiftForm shift={shift} day={day} employees={employees} onDone={onClose} />
    </FormDialog>
  )
}
