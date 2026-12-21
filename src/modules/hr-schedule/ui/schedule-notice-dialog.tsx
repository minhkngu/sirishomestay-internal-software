'use client'

import { PaperPlaneTiltIcon as Send } from '@phosphor-icons/react/ssr'
import { useState, useTransition } from 'react'
import { toast } from 'sonner'
import { FormDialog } from '@/components/form-dialog'
import { useTelegramEnabledEvents } from '@/components/telegram/use-telegram-enabled-events'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { notifySchedulePublishedAction } from '../actions'

/**
 * Nút "Báo lịch" ở Lịch & chấm công: báo vào nhóm Telegram rằng lịch làm việc của tháng đang xem đã xếp xong.
 * Nhóm nhận và mẫu tin chỉnh ở Cài đặt → Thông báo Telegram; chưa có quy tắc nào bật thì nút không hiện.
 */
export function ScheduleNoticeButton({
  month,
  employeeCount,
  shiftCount,
}: {
  month: string
  employeeCount: number
  shiftCount: number
}) {
  const { data: enabledEvents = [] } = useTelegramEnabledEvents()
  const [open, setOpen] = useState(false)
  const [note, setNote] = useState('')
  const [sending, startSending] = useTransition()
  if (!enabledEvents.includes('schedule_published')) return null
  const label = `${month.slice(5)}/${month.slice(0, 4)}`
  const send = () =>
    startSending(async () => {
      const res = await notifySchedulePublishedAction({ month, note: note.trim() || undefined })
      if (!res.ok) {
        toast.error(res.error)
        return
      }
      toast.success(`Đã gửi báo lịch tới ${res.data.sent} nhóm Telegram`)
      setOpen(false)
      setNote('')
    })
  return (
    <>
      <Button type="button" variant="outline" onClick={() => setOpen(true)}>
        <Send className="mr-1.5 size-4" />
        Báo lịch
      </Button>
      <FormDialog
        open={open}
        onOpenChange={setOpen}
        size="sm"
        title={`Báo lịch làm việc tháng ${label}`}
        description="Báo vào nhóm Telegram đã cấu hình rằng lịch làm việc của tháng đã xếp xong."
      >
        <div className="space-y-4">
          <div className="space-y-1 rounded-xl border border-border/70 bg-muted/30 p-3 text-sm">
            <p>
              Nhân sự có ca: <strong>{employeeCount}</strong> người
            </p>
            <p>
              Tổng số ca: <strong>{shiftCount}</strong> ca
            </p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="schedule-notice-note">Ghi chú (tuỳ chọn)</Label>
            <Textarea
              id="schedule-notice-note"
              rows={2}
              placeholder="Ví dụ: Cần đổi ca thì báo quản lý trước ngày 25"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Huỷ
            </Button>
            <Button type="button" disabled={sending} onClick={send}>
              Gửi vào nhóm Telegram
            </Button>
          </div>
        </div>
      </FormDialog>
    </>
  )
}
