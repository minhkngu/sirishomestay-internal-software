'use client'

import { useMemo, useState } from 'react'
import { DateField } from '@/components/date-field'
import { FormDialog } from '@/components/form-dialog'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { Msg, useRun } from '@/components/use-run'
import { addDays, formatDateVN, todayVN } from '@/domain/dates'
import type { CustomerPick } from '@/modules/tenants'
import { CustomerPicker } from '@/modules/tenants/ui'
import { generateAutoHousekeepingTasksAction } from '../../actions'
import { generateInitialCleaningDates } from '../../domain/housekeeping-schedule'

export function AutoScheduleDialog({
  open,
  onOpenChange,
  facilities,
  rooms,
  canPickCustomer,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  facilities: { id: string; name: string }[]
  rooms: { id: string; facilityId: string; code: string }[]
  canPickCustomer: boolean
}) {
  const { pending, error, run } = useRun()
  const today = todayVN()

  const [customer, setCustomer] = useState<CustomerPick | null>(null)
  const [facilityId, setFacilityId] = useState(facilities[0]?.id ?? '')
  const facRooms = useMemo(() => rooms.filter((r) => r.facilityId === facilityId), [rooms, facilityId])
  const [roomId, setRoomId] = useState(facRooms[0]?.id ?? '')
  const [checkInDate, setCheckInDate] = useState(today)
  const [checkOutDate, setCheckOutDate] = useState(addDays(today, 9))
  const [note, setNote] = useState('')

  const previewDates = useMemo(
    () =>
      checkInDate && checkOutDate && checkOutDate > checkInDate
        ? generateInitialCleaningDates(checkInDate, checkOutDate)
        : [],
    [checkInDate, checkOutDate],
  )

  function handleFacilityChange(fid: string) {
    setFacilityId(fid)
    const first = rooms.find((r) => r.facilityId === fid)
    setRoomId(first?.id ?? '')
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    run(async () => {
      const res = await generateAutoHousekeepingTasksAction({
        tenantId: customer?.id ?? null,
        facilityId,
        roomId,
        checkInDate,
        checkOutDate,
        note,
      })
      if (res.ok) {
        setNote('')
        setCustomer(null)
        onOpenChange(false)
      }
      return res
    })
  }

  return (
    <FormDialog title="Tạo lịch dọn tự động (4 ngày)" open={open} onOpenChange={onOpenChange} size="md">
      <form onSubmit={onSubmit} className="space-y-4">
        {canPickCustomer && (
          <div className="space-y-1.5">
            <Label>Khách (tuỳ chọn)</Label>
            <CustomerPicker
              purpose="stay"
              facilityId={facilityId || undefined}
              value={customer}
              onChange={setCustomer}
            />
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>Cơ sở</Label>
            <Select
              value={facilityId}
              items={facilities.map((f) => ({ value: f.id, label: f.name }))}
              onValueChange={(v) => v && handleFacilityChange(v)}
            >
              <SelectTrigger className="h-9 w-full">
                <SelectValue placeholder="Chọn cơ sở" />
              </SelectTrigger>
              <SelectContent>
                {facilities.map((f) => (
                  <SelectItem key={f.id} value={f.id}>
                    {f.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label>Phòng</Label>
            <Select
              value={roomId}
              items={facRooms.map((r) => ({ value: r.id, label: `Phòng ${r.code}` }))}
              onValueChange={(v) => {
                if (!v) return
                setRoomId(v)
              }}
            >
              <SelectTrigger className="h-9 w-full">
                <SelectValue placeholder="Chọn phòng" />
              </SelectTrigger>
              <SelectContent>
                {facRooms.map((r) => (
                  <SelectItem key={r.id} value={r.id}>
                    Phòng {r.code}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <DateField id="auto-checkin" label="Từ ngày" value={checkInDate} onValueChange={setCheckInDate} />
          <DateField id="auto-checkout" label="Đến ngày" value={checkOutDate} onValueChange={setCheckOutDate} />
        </div>

        <div className="rounded-xl border border-border/70 bg-muted/20 px-3 py-2 text-xs text-muted-foreground">
          {previewDates.length > 0 ? (
            <span>
              Sẽ tạo {previewDates.length} lượt dọn (chu kỳ 4 ngày):{' '}
              <strong className="text-foreground">{previewDates.map((d) => formatDateVN(d)).join(', ')}</strong>
              {customer ? '. Ngày đã có lịch cho khách này sẽ không tạo lại.' : ''}
            </span>
          ) : (
            <span>Chưa có ngày dọn nào: khoảng ngày phải dài hơn 4 ngày.</span>
          )}
        </div>

        <div className="space-y-1.5">
          <Label>Ghi chú chung</Label>
          <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} />
        </div>

        <Msg error={error} ok={null} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Đóng
          </Button>
          <Button type="submit" disabled={pending || !facilityId || !roomId || previewDates.length === 0}>
            {pending ? 'Đang tạo…' : 'Tạo lịch dọn'}
          </Button>
        </div>
      </form>
    </FormDialog>
  )
}
