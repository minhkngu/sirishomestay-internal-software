'use client'

import {} from '@/components/list/toolbar-style'
import { useMemo, useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { useTableFilter } from '@/components/list/table-filter'
import { EmptyState } from '@/components/list/empty-state'
import { FacilityFilter } from '@/components/list/facility-filter'
import { RoomFilter, type RoomFilterRoom } from '@/components/list/room-filter'
import { matchesPlace, useFacilitySelection, useRoomSelection } from '@/components/list/use-list-params'
import { Pager } from '@/components/list/pager'
import { RowActions, RowDeleteButton, RowEditLink } from '@/components/row-actions'
import { Input } from '@/components/ui/input'
import { deleteShortTermStayAction } from '../../actions'
import { CONTACT_CHANNEL_LABELS, type ContactChannel } from '../../domain/constants'
import type { ShortTermStayListItem } from '../../index'

export function StaysList({
  stays,
  facilities = [],
  rooms = [],
  deletableIds = [],
}: {
  stays: ShortTermStayListItem[]
  facilities?: { id: string; name: string }[]
  rooms?: RoomFilterRoom[]
  /** Hồ sơ người dùng có quyền Xoá (theo cơ sở của từng hồ sơ). */
  deletableIds?: string[]
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [deleting, setDeleting] = useState<ShortTermStayListItem | null>(null)
  const canDeleteIt = (id: string) => deletableIds.includes(id)
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(20)

  const allowed = useMemo(() => facilities.map((f) => f.id), [facilities])
  const selectedFacilities = useFacilitySelection(allowed)
  const roomIds = useMemo(() => rooms.map((r) => r.id), [rooms])
  const selectedRooms = useRoomSelection(roomIds)

  const scoped = useMemo(() => {
    const q = query.trim().toLowerCase()
    return stays.filter(
      (s) =>
        matchesPlace(selectedFacilities, selectedRooms, { facilityId: s.facilityId, roomId: s.roomId }) &&
        (!q ||
          s.primaryGuestName.toLowerCase().includes(q) ||
          s.contactHandle.toLowerCase().includes(q) ||
          s.note.toLowerCase().includes(q)),
    )
  }, [stays, query, selectedFacilities, selectedRooms])

  const { filtered, controls, active } = useTableFilter(scoped, [
    { id: 'name', label: 'Khách ngắn hạn', value: (row) => row.primaryGuestName },
    {
      id: 'channel',
      label: 'Kênh liên hệ',
      value: (row) => CONTACT_CHANNEL_LABELS[row.contactChannel as ContactChannel] ?? row.contactChannel,
    },
    { id: 'contact', label: 'Liên hệ', value: (row) => row.contactHandle },
    { id: 'note', label: 'Ghi chú', value: (row) => row.note },
  ])
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize))
  const currentPage = Math.min(page, totalPages)
  const start = (currentPage - 1) * pageSize
  const paged = filtered.slice(start, start + pageSize)
  const end = start + paged.length

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setPage(1)
          }}
          placeholder="Tìm theo tên khách, SĐT, liên hệ, ghi chú..."
          className="h-9 w-full text-[13px] sm:w-80"
        />
        <div data-filters className="contents">
          {facilities.length > 0 && <FacilityFilter rooms={rooms} facilities={facilities} />}
          {rooms.length > 0 && <RoomFilter rooms={rooms} facilities={facilities} />}
          {controls}
          <span className="ml-auto text-sm text-muted-foreground tabular-nums">{filtered.length} hồ sơ</span>
        </div>
      </div>

      {paged.length === 0 ? (
        <EmptyState title={active ? 'Không có kết quả phù hợp bộ lọc' : 'Chưa có hồ sơ khách ngắn hạn nào'} />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-border/70 bg-card">
          <div className="hidden lg:block">
            <table className="w-full text-sm">
              <thead className="border-b border-border/70 bg-muted/30 text-left text-[13px] text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-medium">Khách ngắn hạn</th>
                  <th className="px-4 py-3 font-medium">Kênh nhắn tin</th>
                  <th className="px-4 py-3 font-medium">Liên hệ</th>
                  <th className="px-4 py-3 font-medium">Ghi chú</th>
                  <th className="px-4 py-3 text-right font-medium">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {paged.map((s) => (
                  <tr key={s.id} className="hover:bg-muted/20">
                    <td className="px-4 py-3">
                      <Link href={`/short-term-guests/${s.id}`} className="font-medium hover:underline">
                        {s.primaryGuestName}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {CONTACT_CHANNEL_LABELS[s.contactChannel as ContactChannel] ?? s.contactChannel}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">{s.contactHandle || '—'}</td>
                    <td className="px-4 py-3 text-muted-foreground">{s.note || '—'}</td>
                    <td className="px-4 py-3 text-right">
                      <RowActions>
                        <RowEditLink label={`Sửa ${s.primaryGuestName}`} href={`/short-term-guests/${s.id}/edit`} />
                        {canDeleteIt(s.id) && (
                          <RowDeleteButton label={`Xoá ${s.primaryGuestName}`} onClick={() => setDeleting(s)} />
                        )}
                      </RowActions>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="divide-y divide-border/60 lg:hidden">
            {paged.map((s) => (
              <Link key={s.id} href={`/short-term-guests/${s.id}`} className="block space-y-1 p-4 hover:bg-muted/20">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium">{s.primaryGuestName}</span>
                </div>
                <div className="text-xs text-muted-foreground">
                  {CONTACT_CHANNEL_LABELS[s.contactChannel as ContactChannel] ?? s.contactChannel}
                  {s.contactHandle ? ` · ${s.contactHandle}` : ''}
                </div>
                {s.note && <div className="text-xs text-muted-foreground">{s.note}</div>}
              </Link>
            ))}
          </div>
        </div>
      )}

      <Pager
        page={currentPage}
        pageCount={totalPages}
        size={pageSize}
        total={filtered.length}
        start={start}
        end={end}
        onPage={setPage}
        onSize={(n) => {
          setPageSize(n)
          setPage(1)
        }}
      />
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={`Xoá hồ sơ ${deleting?.primaryGuestName ?? ''}?`}
        description="Hồ sơ khách và các lịch dọn phòng chưa làm của lượt ở này bị xoá. Không hoàn tác được."
        confirmLabel="Xoá"
        destructive
        onConfirm={() =>
          startTransition(async () => {
            if (!deleting) return
            const r = await deleteShortTermStayAction({ stayId: deleting.id })
            if (!r.ok) return void toast.error(r.error)
            toast.success('Đã xoá hồ sơ')
            setDeleting(null)
            router.refresh()
          })
        }
      />
      {pending && <span className="sr-only">Đang xử lý</span>}
    </div>
  )
}
