'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { AlertTriangle, Check, Copy, ExternalLink } from 'lucide-react'
import { EmptyState } from '@/components/list/empty-state'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Msg, useRun } from '@/components/use-run'
import { formatDateVN } from '@/domain/dates'
import { deleteHousekeepingTaskAction, updateHousekeepingTaskAction } from '../../actions'
import { CONTACT_CHANNEL_LABELS, type ContactChannel } from '../../domain/constants'
import { renderHousekeepingMessage } from '../../domain/housekeeping-schedule'
import type { HousekeepingTaskItem } from '../../index'

export function TomorrowTab({
  date,
  template,
  items,
  canClean,
}: {
  date: string
  template: string
  items: HousekeepingTaskItem[]
  canClean: boolean
}) {
  const router = useRouter()
  const { pending, error, run } = useRun()
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [notes, setNotes] = useState<Record<string, string>>({})

  async function copyMessage(item: HousekeepingTaskItem) {
    const text = renderHousekeepingMessage(template, {
      roomCode: item.roomCode,
      guestName: item.guestName ?? '',
      cleaningDate: date,
    })
    await navigator.clipboard.writeText(text)
    setCopiedId(item.id)
    setTimeout(() => setCopiedId((cur) => (cur === item.id ? null : cur)), 2000)
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
        <span>
          Danh sách phòng có lịch dọn ngày mai (<strong className="text-foreground">{formatDateVN(date)}</strong>)
        </span>
        <span>{items.length} phòng</span>
      </div>

      <Msg error={error} ok={false} />

      {items.length === 0 ? (
        <EmptyState title="Không có lịch dọn ngày mai" description="Các phòng có lịch dọn vào ngày mai sẽ tự động hiện tại đây." />
      ) : (
        <div className="space-y-3">
          {items.map((item) => {
            const noteValue = notes[item.id] ?? item.note
            return (
              <div key={item.id} className="space-y-3 rounded-2xl border border-border/70 bg-card p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold">
                        Phòng {item.roomCode} · {item.facilityName}
                      </span>
                      {item.guestName && (
                        <span className="text-sm text-muted-foreground">
                          ·{' '}
                          {item.canViewGuest && item.stayId ? (
                            <Link href={`/short-term-guests/${item.stayId}`} className="inline-flex items-center gap-1 text-primary hover:underline">
                              {item.guestName} <ExternalLink className="size-3" />
                            </Link>
                          ) : (
                            item.guestName
                          )}
                        </span>
                      )}
                    </div>
                    {item.contactChannel && (
                      <div className="mt-0.5 text-xs text-muted-foreground">
                        {CONTACT_CHANNEL_LABELS[item.contactChannel as ContactChannel] ?? item.contactChannel}
                        {item.contactHandle ? `: ${item.contactHandle}` : ''}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button type="button" size="sm" variant="outline" onClick={() => copyMessage(item)}>
                      {copiedId === item.id ? <Check className="mr-1 size-4" /> : <Copy className="mr-1 size-4" />}
                      {copiedId === item.id ? 'Đã copy' : 'Copy tin nhắn'}
                    </Button>
                    {item.staleRoomChangeWarning && canClean && (
                      <Button
                        type="button"
                        size="sm"
                        variant="destructive"
                        disabled={pending}
                        onClick={async () => {
                          const res = await run(() => deleteHousekeepingTaskAction({ taskId: item.id }))
                          if (res.ok) router.refresh()
                        }}
                      >
                        <AlertTriangle className="mr-1 size-3.5" />
                        Đổi sang P.{item.staleRoomChangeWarning.newRoomCode} · Xoá lịch cũ
                      </Button>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-4">
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={Boolean(item.guestNotifiedAt)}
                      disabled={pending}
                      onChange={async (e) => {
                        const res = await run(() =>
                          updateHousekeepingTaskAction({ taskId: item.id, guestNotified: e.target.checked }),
                        )
                        if (res.ok) router.refresh()
                      }}
                    />
                    Đã thông báo khách
                  </label>
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={item.status === 'declined'}
                      disabled={pending}
                      onChange={async (e) => {
                        const res = await run(() =>
                          updateHousekeepingTaskAction({
                            taskId: item.id,
                            status: e.target.checked ? 'declined' : 'pending',
                          }),
                        )
                        if (res.ok) router.refresh()
                      }}
                    />
                    Khách báo không dọn
                  </label>
                </div>

                <div className="flex items-center gap-2">
                  <Input
                    value={noteValue}
                    onChange={(e) => setNotes((prev) => ({ ...prev, [item.id]: e.target.value }))}
                    placeholder="Ghi chú cho bộ phận buồng phòng (vd: dọn sau 14h, thêm khăn...)"
                    className="h-9"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={pending || noteValue === item.note}
                    onClick={async () => {
                      const res = await run(() => updateHousekeepingTaskAction({ taskId: item.id, note: noteValue }))
                      if (res.ok) router.refresh()
                    }}
                  >
                    Lưu ghi chú
                  </Button>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
