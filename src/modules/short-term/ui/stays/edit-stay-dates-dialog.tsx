'use client'

import { useState } from 'react'
import { DateField } from '@/components/date-field'
import { FormDialog } from '@/components/form-dialog'
import { Button } from '@/components/ui/button'
import { Msg, useRun } from '@/components/use-run'
import { updateShortTermStayDatesAction } from '../../actions'

export function EditStayDatesDialog({
  open,
  onOpenChange,
  stayId,
  checkInDate,
  checkOutDate,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  stayId: string
  checkInDate: string
  checkOutDate: string
}) {
  const { pending, error, run } = useRun()
  const [newCheckIn, setNewCheckIn] = useState(checkInDate)
  const [newCheckOut, setNewCheckOut] = useState(checkOutDate)

  function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    run(async () => {
      const res = await updateShortTermStayDatesAction({ stayId, checkInDate: newCheckIn, checkOutDate: newCheckOut })
      if (res.ok) onOpenChange(false)
      return res
    })
  }

  return (
    <FormDialog title="Sửa ngày ở / Gia hạn" open={open} onOpenChange={onOpenChange} size="sm">
      <form onSubmit={onSubmit} className="space-y-4">
        <DateField id="edit-checkin" label="Ngày nhận phòng" value={newCheckIn} onValueChange={setNewCheckIn} />
        <DateField id="edit-checkout" label="Ngày trả phòng" value={newCheckOut} onValueChange={setNewCheckOut} />

        <Msg error={error} ok={null} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Đóng
          </Button>
          <Button type="submit" disabled={pending || !newCheckIn || !newCheckOut}>
            {pending ? 'Đang lưu…' : 'Lưu thay đổi'}
          </Button>
        </div>
      </form>
    </FormDialog>
  )
}
