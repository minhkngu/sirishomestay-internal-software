'use client'

import { useMemo, useState } from 'react'
import { FormDialog } from '@/components/form-dialog'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { Msg, useRun } from '@/components/use-run'
import { formatDateVN } from '@/domain/dates'
import { generateAutoHousekeepingTasksAction } from '../../actions'
import { generateExtensionCleaningDates, generateInitialCleaningDates } from '../../domain/housekeeping-schedule'
import type { ActiveStayForHousekeeping } from '../../index'

export function AutoScheduleDialog({
  open,
  onOpenChange,
  activeStays,
  assignees,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  activeStays: ActiveStayForHousekeeping[]
  assignees: { id: string; fullName: string }[]
}) {
  const { pending, error, run } = useRun()
  const [stayId, setStayId] = useState(activeStays[0]?.id ?? '')
  const [assignedTo, setAssignedTo] = useState('unassigned')
  const [note, setNote] = useState('')

  const selectedStay = useMemo(() => activeStays.find((s) => s.id === stayId) ?? null, [activeStays, stayId])
  const previewDates = useMemo(() => {
    if (!selectedStay) return []
    return selectedStay.existingCleaningDates.length > 0
      ? generateExtensionCleaningDates(
          selectedStay.existingCleaningDates,
          selectedStay.checkInDate,
          selectedStay.checkOutDate,
        )
      : generateInitialCleaningDates(selectedStay.checkInDate, selectedStay.checkOutDate)
  }, [selectedStay])

  const stayLabel = (s: ActiveStayForHousekeeping) =>
    `Phòng ${s.roomCode} · ${s.facilityName} · ${s.guestName} (${formatDateVN(s.checkInDate)} → ${formatDateVN(s.checkOutDate)})`

  function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    run(async () => {
      const res = await generateAutoHousekeepingTasksAction({
        stayId,
        assignedTo: assignedTo === 'unassigned' ? null : assignedTo,
        note,
      })
      if (res.ok) {
        setNote('')
        onOpenChange(false)
      }
      return res
    })
  }

  return (
    <FormDialog title="Tạo lịch dọn tự động (4 ngày)" open={open} onOpenChange={onOpenChange} size="md">
      <form onSubmit={onSubmit} className="space-y-4">
        {activeStays.length === 0 ? (
          <p className="text-sm text-muted-foreground">Chưa có lượt khách ngắn hạn nào đang ở.</p>
        ) : (
          <>
            <div className="space-y-1.5">
              <Label>Lượt khách ngắn hạn</Label>
              <Select
                value={stayId}
                items={activeStays.map((s) => ({ value: s.id, label: stayLabel(s) }))}
                onValueChange={(v) => v && setStayId(v)}
              >
                <SelectTrigger className="h-9 w-full">
                  <SelectValue placeholder="Chọn lượt khách" />
                </SelectTrigger>
                <SelectContent>
                  {activeStays.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {stayLabel(s)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="rounded-xl border border-border/70 bg-muted/20 px-3 py-2 text-xs text-muted-foreground">
              {previewDates.length > 0 ? (
                <span>
                  Sẽ tạo {previewDates.length} lượt dọn:{' '}
                  <strong className="text-foreground">{previewDates.map((d) => formatDateVN(d)).join(', ')}</strong>
                </span>
              ) : (
                <span>Không có ngày dọn mới nào cần tạo (đã đủ lịch hoặc thời gian ở ≤ 4 ngày).</span>
              )}
            </div>

            <div className="space-y-1.5">
              <Label>Nhân viên phụ trách</Label>
              <Select
                value={assignedTo}
                items={[
                  { value: 'unassigned', label: 'Chưa phân công' },
                  ...assignees.map((u) => ({ value: u.id, label: u.fullName })),
                ]}
                onValueChange={(v) => setAssignedTo(v ?? 'unassigned')}
              >
                <SelectTrigger className="h-9 w-full">
                  <SelectValue placeholder="Chưa phân công" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="unassigned">Chưa phân công</SelectItem>
                  {assignees.map((u) => (
                    <SelectItem key={u.id} value={u.id}>
                      {u.fullName}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label>Ghi chú chung</Label>
              <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} />
            </div>
          </>
        )}

        <Msg error={error} ok={null} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Đóng
          </Button>
          <Button type="submit" disabled={pending || !stayId || previewDates.length === 0}>
            {pending ? 'Đang tạo…' : 'Tạo lịch dọn'}
          </Button>
        </div>
      </form>
    </FormDialog>
  )
}
