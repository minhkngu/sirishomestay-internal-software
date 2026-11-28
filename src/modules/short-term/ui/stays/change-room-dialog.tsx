'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { FormDialog } from '@/components/form-dialog'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Msg, useRun } from '@/components/use-run'
import { changeShortTermStayRoomAction } from '../../actions'

export function ChangeRoomDialog({
  open,
  onOpenChange,
  stayId,
  currentRoomId,
  rooms,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  stayId: string
  currentRoomId: string
  rooms: { id: string; code: string }[]
}) {
  const router = useRouter()
  const { pending, error, run } = useRun()
  const otherRooms = rooms.filter((r) => r.id !== currentRoomId)
  const [newRoomId, setNewRoomId] = useState(otherRooms[0]?.id ?? '')
  const [pendingTaskAction, setPendingTaskAction] = useState<'move' | 'delete' | 'keep'>('move')

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    const res = await run(() => changeShortTermStayRoomAction({ stayId, newRoomId, pendingTaskAction }))
    if (res.ok) {
      onOpenChange(false)
      router.refresh()
    }
  }

  return (
    <FormDialog title="Đổi phòng" open={open} onOpenChange={onOpenChange} size="sm">
      <form onSubmit={onSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <Label>Phòng mới</Label>
          <Select value={newRoomId} onValueChange={(v) => v && setNewRoomId(v)}>
            <SelectTrigger className="h-9 w-full">
              <SelectValue placeholder="Chọn phòng mới" />
            </SelectTrigger>
            <SelectContent>
              {otherRooms.map((r) => (
                <SelectItem key={r.id} value={r.id}>
                  Phòng {r.code}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <fieldset className="space-y-2 text-sm">
          <legend className="font-medium">Xử lý lịch dọn chưa làm của phòng cũ</legend>
          <label className="flex items-center gap-2">
            <input
              type="radio"
              checked={pendingTaskAction === 'move'}
              onChange={() => setPendingTaskAction('move')}
            />
            Chuyển các lượt dọn chưa làm sang phòng mới
          </label>
          <label className="flex items-center gap-2">
            <input
              type="radio"
              checked={pendingTaskAction === 'delete'}
              onChange={() => setPendingTaskAction('delete')}
            />
            Xoá các lượt dọn chưa làm của phòng cũ
          </label>
          <label className="flex items-center gap-2">
            <input
              type="radio"
              checked={pendingTaskAction === 'keep'}
              onChange={() => setPendingTaskAction('keep')}
            />
            Giữ nguyên (hệ thống sẽ hiện cảnh báo ở Lịch dọn phòng)
          </label>
        </fieldset>

        <Msg error={error} ok={false} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Đóng
          </Button>
          <Button type="submit" disabled={pending || !newRoomId}>
            {pending ? 'Đang lưu…' : 'Xác nhận đổi phòng'}
          </Button>
        </div>
      </form>
    </FormDialog>
  )
}
