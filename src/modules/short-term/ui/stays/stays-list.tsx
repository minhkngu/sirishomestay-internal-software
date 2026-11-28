'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { EmptyState } from '@/components/list/empty-state'
import { Pager } from '@/components/list/pager'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { formatDateVN, todayVN } from '@/domain/dates'
import {
  CONTACT_CHANNEL_LABELS,
  STAY_STATUS_LABELS,
  type ContactChannel,
  type StayStatus,
} from '../../domain/constants'
import type { ShortTermStayListItem } from '../../index'

const STATUS_BADGE: Record<StayStatus, string> = {
  checked_in: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  checked_out: 'bg-slate-100 text-slate-700 border-slate-200',
  cancelled: 'bg-rose-50 text-rose-700 border-rose-200',
}

export function StaysList({
  stays,
  facilities,
}: {
  stays: ShortTermStayListItem[]
  facilities: { id: string; name: string }[]
}) {
  const [facilityId, setFacilityId] = useState('all')
  const [status, setStatus] = useState<'all' | StayStatus>('all')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(20)

  const today = todayVN()

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return stays.filter((s) => {
      if (facilityId !== 'all' && s.facilityId !== facilityId) return false
      if (status !== 'all' && s.status !== status) return false
      if (!q) return true
      return (
        s.primaryGuestName.toLowerCase().includes(q) ||
        (s.roomCode ?? '').toLowerCase().includes(q) ||
        (s.facilityName ?? '').toLowerCase().includes(q) ||
        s.contactHandle.toLowerCase().includes(q)
      )
    })
  }, [stays, facilityId, status, query])

  const stats = useMemo(() => {
    const active = filtered.filter((s) => s.status === 'checked_in')
    const checkoutToday = active.filter((s) => s.checkOutDate === today)
    const totalGuests = active.reduce((sum, s) => sum + s.guestCount, 0)
    return {
      activeCount: active.length,
      checkoutTodayCount: checkoutToday.length,
      totalGuests,
    }
  }, [filtered, today])

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize))
  const currentPage = Math.min(page, totalPages)
  const start = (currentPage - 1) * pageSize
  const paged = filtered.slice(start, start + pageSize)
  const end = start + paged.length

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 rounded-2xl border border-border/70 bg-card p-4 lg:grid-cols-3">
        <div>
          <p className="text-[13px] text-muted-foreground">Đang lưu trú</p>
          <p className="text-2xl font-semibold tabular-nums">{stats.activeCount}</p>
        </div>
        <div>
          <p className="text-[13px] text-muted-foreground">Trả phòng hôm nay</p>
          <p className="text-2xl font-semibold tabular-nums">{stats.checkoutTodayCount}</p>
        </div>
        <div className="col-span-2 lg:col-span-1">
          <p className="text-[13px] text-muted-foreground">Tổng khách đang ở</p>
          <p className="text-2xl font-semibold tabular-nums">{stats.totalGuests}</p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Input
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setPage(1)
          }}
          placeholder="Tìm tên khách, phòng, liên hệ..."
          className="h-9 w-full sm:w-64"
        />
        <Select
          value={facilityId}
          items={[{ value: 'all', label: 'Tất cả cơ sở' }, ...facilities.map((f) => ({ value: f.id, label: f.name }))]}
          onValueChange={(v) => {
            setFacilityId(v ?? 'all')
            setPage(1)
          }}
        >
          <SelectTrigger className="h-9 w-48">
            <SelectValue placeholder="Tất cả cơ sở" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Tất cả cơ sở</SelectItem>
            {facilities.map((f) => (
              <SelectItem key={f.id} value={f.id}>
                {f.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={status}
          items={[
            { value: 'all', label: 'Tất cả trạng thái' },
            ...(['checked_in', 'checked_out', 'cancelled'] as const).map((k) => ({
              value: k,
              label: STAY_STATUS_LABELS[k],
            })),
          ]}
          onValueChange={(v) => {
            setStatus((v ?? 'all') as 'all' | StayStatus)
            setPage(1)
          }}
        >
          <SelectTrigger className="h-9 w-44">
            <SelectValue placeholder="Tất cả trạng thái" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Tất cả trạng thái</SelectItem>
            {(['checked_in', 'checked_out', 'cancelled'] as const).map((k) => (
              <SelectItem key={k} value={k}>
                {STAY_STATUS_LABELS[k]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {paged.length === 0 ? (
        <EmptyState title="Chưa có lượt khách ngắn hạn nào" />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-border/70 bg-card">
          <div className="hidden lg:block">
            <table className="w-full text-sm">
              <thead className="border-b border-border/70 bg-muted/30 text-left text-[13px] text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-medium">Khách lưu trú</th>
                  <th className="px-4 py-3 font-medium">Phòng · Cơ sở</th>
                  <th className="px-4 py-3 font-medium">Nhận – Trả phòng</th>
                  <th className="px-4 py-3 font-medium">Kênh nhắn tin</th>
                  <th className="px-4 py-3 font-medium">Trạng thái</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {paged.map((s) => (
                  <tr key={s.id} className="hover:bg-muted/20">
                    <td className="px-4 py-3">
                      <Link href={`/short-term-guests/${s.id}`} className="font-medium hover:underline">
                        {s.primaryGuestName}
                      </Link>
                      {s.guestCount > 1 && (
                        <span className="ml-2 text-xs text-muted-foreground">({s.guestCount} khách)</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">
                      <Link href={`/short-term-guests/${s.id}`} className="hover:underline">
                        {s.roomCode && s.facilityName ? `Phòng ${s.roomCode} · ${s.facilityName}` : '—'}
                      </Link>
                    </td>
                    <td className="px-4 py-3 tabular-nums text-muted-foreground">
                      {s.checkInDate && s.checkOutDate
                        ? `${formatDateVN(s.checkInDate)} → ${formatDateVN(s.checkOutDate)}`
                        : '—'}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {CONTACT_CHANNEL_LABELS[s.contactChannel as ContactChannel] ?? s.contactChannel}
                      {s.contactHandle ? ` · ${s.contactHandle}` : ''}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${STATUS_BADGE[s.status]}`}
                      >
                        {STAY_STATUS_LABELS[s.status]}
                      </span>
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
                  <span className="font-medium">
                    {s.primaryGuestName}
                    {s.guestCount > 1 ? ` (${s.guestCount} khách)` : ''}
                  </span>
                  <span
                    className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${STATUS_BADGE[s.status]}`}
                  >
                    {STAY_STATUS_LABELS[s.status]}
                  </span>
                </div>
                {s.roomCode && s.facilityName && (
                  <div className="text-sm text-muted-foreground">
                    Phòng {s.roomCode} · {s.facilityName}
                  </div>
                )}
                <div className="text-xs text-muted-foreground tabular-nums">
                  {s.checkInDate && s.checkOutDate
                    ? `${formatDateVN(s.checkInDate)} → ${formatDateVN(s.checkOutDate)} · `
                    : ''}
                  {CONTACT_CHANNEL_LABELS[s.contactChannel as ContactChannel] ?? s.contactChannel}
                  {s.contactHandle ? ` (${s.contactHandle})` : ''}
                </div>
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
    </div>
  )
}
