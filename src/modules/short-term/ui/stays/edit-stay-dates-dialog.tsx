'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { DateField } from '@/components/date-field'
import { FormDialog } from '@/components/form-dialog'
import { Button } from '@/components/ui/button'
import { Msg, useRun } from '@/components/use-run'
import { formatDateVN } from '@/domain/dates'
import { updateShortTermStayDatesAction } from '../../actions'
import { generateExtensionCleaningDates } from '../../domain/housekeeping-schedule'

export function EditStayDatesDialog({
  open,
  onOpenChange,
  stayId,
  checkInDate,
  checkOutDate,
  existingCleaningDates,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  stayId: string
  checkInDate: string
  checkOutDate: string
  existingCleaningDates: string[]
}) {
  const router = useRouter()
  const { pending, error, run } = useRun()
  const [newCheckIn, setNewCheckIn] = useState(checkInDate)
  const [newCheckOut, setNewCheckOut] = useState(checkOutDate)

  const addedDates = useMemo(() => {
    if (!newCheckOut || newCheckOut <= checkOutDate) return []
    return generateExtensionCleaningDates(existingCleaningDates, newCheckIn, newCheckOut)
  }, [existingCleaningDates, newCheckIn, newCheckOut, checkOutDate])

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    const res = await run(() =>
      updateShortTermStayDatesAction({ stayId, checkInDate: newCheckIn, checkOutDate: newCheckOut }),
    )
    if (res.ok) {
      onOpenChange(false)
      router.refresh()
    }
  }

  return (
    <FormDialog title="Sửa ngày ở / Gia hạn" open={open} onOpenChange={onOpenChange} size="sm">
      <form onSubmit={onSubmit} className="space-y-4">
        <DateField id="edit-checkin" label="Ngày nhận phòng" value={newCheckIn} onValueChange={setNewCheckIn} />
        <DateField id="edit-checkout" label="Ngày trả phòng" value={newCheckOut} onValueChange={setNewCheckOut} />

        {addedDates.length > 0 && (
          <div className="rounded-xl border border-border/70 bg-muted/20 px-3 py-2 text-xs text-muted-foreground">
            Gia hạn sẽ tự sinh thêm lịch dọn:{' '}
            <strong className="text-foreground">{addedDates.map((d) => formatDateVN(d)).join(', ')}</strong>
          </div>
        )}
        {newCheckOut && newCheckOut < checkOutDate && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
            Rút ngắn ngày trả phòng sẽ xoá các lượt dọn tự động chưa thực hiện từ {formatDateVN(newCheckOut)} trở đi.
          </div>
        )}

        <Msg error={error} ok={false} />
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
