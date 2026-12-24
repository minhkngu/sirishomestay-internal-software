'use client'

import {} from '@/components/list/toolbar-style'
import { useRouter } from 'next/navigation'
import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { MonthField } from '@/components/month-field'
import { FacilityFilter } from '@/components/list/facility-filter'
import { RoomFilter, roomIdLookup } from '@/components/list/room-filter'
import { PageHeader } from '@/components/list/page-header'
import { useTableFilter } from '@/components/list/table-filter'
import { RoomPlate } from '@/components/room-plate'
import { Pager } from '@/components/list/pager'
import { ParamChips } from '@/components/list/param-chips'
import {
  matchesPlace,
  useFacilitySelection,
  useListParam,
  usePager,
  useRoomSelection,
} from '@/components/list/use-list-params'
import { RowDeleteButton, RowEditButton, RowExtrasMenu } from '@/components/row-actions'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { summarize, type FacilityLedgerRow } from '@/domain/cashbook'
import { formatDateVN } from '@/domain/dates'
import { formatVND } from '@/domain/money'
import { PAYMENT_METHOD_DISPLAY_LABELS } from '@/domain/payment-labels'
import { cn } from '@/lib/utils'
import { deleteDepositEntryAction } from '@/modules/leasing/actions'
import { RemovePaymentDialog } from './remove-payment-dialog'
import { DepositDialog, CollectRentDialog, type LeaseTarget } from './lease-dialogs'
import { EditEntryDialog } from './edit-entry-dialog'

type RoomOption = { id: string; code: string; facilityId: string }

type Facility = { id: string; name: string }

const KINDS = [
  ['all', 'Tất cả'],
  ['rent', 'Tiền thuê'],
  ['deposit', 'Cọc'],
] as const
function Stat({ label, value, tone }: { label: string; value: number; tone?: 'in' | 'out' }) {
  return (
    <div className="p-4">
      <p className="text-[13px] font-medium text-muted-foreground">{label}</p>
      <p
        className={cn(
          'mt-1 text-2xl font-semibold tabular-nums',
          tone === 'in' && value > 0 && 'text-emerald-700',
          tone === 'out' && value > 0 && 'text-rose-700',
        )}
      >
        {value.toLocaleString('vi-VN')} <span className="text-base font-medium text-muted-foreground">đ</span>
      </p>
    </div>
  )
}

export function CashbookList({
  rows,
  depositHeld,
  facilities,
  rooms,
  leases,
  month,
  deleteDepositFacilityIds,
  canEdit = true,
}: {
  rows: FacilityLedgerRow[]
  depositHeld: number
  facilities: Facility[]
  rooms: RoomOption[]
  leases: LeaseTarget[]
  month: string
  /** Cơ sở có quyền Xoá Hoá đơn (xoá dòng sổ cọc). */
  deleteDepositFacilityIds: string[]
  canEdit?: boolean
}) {
  const router = useRouter()
  const kind = useListParam('loai') ?? 'all'
  const allowed = useMemo(() => facilities.map((f) => f.id), [facilities])
  const selected = useFacilitySelection(allowed)
  const roomIds = useMemo(() => rooms.map((r) => r.id), [rooms])
  const selectedRooms = useRoomSelection(roomIds)
  const roomOf = useMemo(() => roomIdLookup(rooms), [rooms])
  const [q, setQ] = useState('')
  const [dialog, setDialog] = useState<null | 'rent' | 'deposit'>(null)
  const [editingEntry, setEditingEntry] = useState<FacilityLedgerRow | null>(null)
  const [removing, setRemoving] = useState<FacilityLedgerRow | null>(null)
  const names = useMemo(() => Object.fromEntries(facilities.map((f) => [f.id, f.name])), [facilities])

  const scoped = useMemo(
    () =>
      rows.filter((r) =>
        matchesPlace(selected, selectedRooms, { facilityId: r.facilityId, roomId: roomOf(r.facilityId, r.roomCode) }),
      ),
    [rows, selected, selectedRooms, roomOf],
  )
  const text = q.trim().toLowerCase()
  const searched = useMemo(
    () =>
      scoped.filter(
        (r) =>
          (kind === 'all' || r.kind === kind) &&
          (!text || [r.party, r.roomCode ?? '', r.note, r.label].some((s) => s.toLowerCase().includes(text))),
      ),
    [scoped, kind, text],
  )
  const { filtered, controls, filterKey } = useTableFilter(searched, [
    { id: 'date', label: 'Ngày', type: 'date', value: (row) => row.date },
    { id: 'label', label: 'Nội dung', value: (row) => row.label },
    { id: 'party', label: 'Khách thuê', value: (row) => row.party },
    {
      id: 'method',
      label: 'Phương thức',
      value: (row) => (row.method ? (PAYMENT_METHOD_DISPLAY_LABELS[row.method] ?? row.method) : null),
    },
    { id: 'room', label: 'Phòng', value: (row) => row.roomCode },
    { id: 'note', label: 'Ghi chú', value: (row) => row.note },
    { id: 'amount', label: 'Số tiền', type: 'number', value: (row) => row.amount },
  ])
  const { income, expense, net } = summarize(filtered)
  const { pageRows, pager } = usePager(
    filtered,
    'cashbook',
    `${kind}|${month}|${text}|${selected.join(',')}|${selectedRooms.join(',')}|${filterKey}`,
  )

  const remove = async (row: FacilityLedgerRow) => {
    const r = await deleteDepositEntryAction(row.id)
    if (!r.ok) {
      toast.error(r.error)
      return
    }
    toast.success('Đã xoá khoản cọc')
    router.refresh()
  }

  const actions = (r: FacilityLedgerRow) =>
    r.source === 'wallet' || r.source === 'expense' ? (
      <div className="flex justify-start gap-1">
        <RowExtrasMenu mode="inline" />
      </div>
    ) : (
      <div className="flex justify-start gap-1">
        {canEdit && (
          <RowEditButton
            label={r.source === 'payment' ? 'Sửa khoản thu' : 'Sửa khoản cọc'}
            onClick={() => setEditingEntry(r)}
          />
        )}
        {/* Gỡ khoản thu luôn được (chuyển vào ví, trả lại khách); riêng "nhập nhầm" popup tự kiểm quyền Xoá. */}
        {canEdit && (r.source === 'payment' || deleteDepositFacilityIds.includes(r.facilityId)) && (
          <RowDeleteButton
            label={r.source === 'payment' ? 'Xoá khoản thu' : 'Xoá khoản cọc'}
            onClick={() => setRemoving(r)}
          />
        )}
        <RowExtrasMenu mode="inline" />
      </div>
    )
  const amountCell = (r: FacilityLedgerRow) => (
    <span
      className={cn(
        'font-semibold tabular-nums',
        !r.counted ? 'text-muted-foreground' : r.direction === 'in' ? 'text-emerald-700' : 'text-rose-700',
      )}
    >
      {r.direction === 'in' ? '+' : '−'}
      {formatVND(r.amount)} đ
    </span>
  )
  const showFacility = facilities.length > 1

  return (
    <>
      <div>
        <PageHeader
          addMenu
          title="Giao dịch khách dài hạn"
          action={
            canEdit && (
              <>
                <Button type="button" variant="outline" onClick={() => setDialog('deposit')}>
                  Thu/hoàn cọc
                </Button>
                <Button type="button" onClick={() => setDialog('rent')}>
                  Thu tiền thuê
                </Button>
              </>
            )
          }
        />
        <p className="text-sm text-muted-foreground max-md:hidden">
          Giao dịch khách dài hạn: thu tiền thuê, thu/hoàn cọc và ví khách thuê. Khoản chi lập và tra cứu tại Đề nghị
          chi.
        </p>
      </div>
      <div
        data-stats
        className="grid grid-cols-2 divide-x divide-y divide-border/60 overflow-hidden rounded-2xl border border-border/70 bg-card lg:grid-cols-4 lg:divide-y-0"
      >
        <Stat label="Thu" value={income} tone="in" />
        <Stat label="Hoàn trả" value={expense} tone="out" />
        <Stat label="Chênh lệch" value={net} />
        <Stat label="Cọc đang giữ" value={depositHeld} />
      </div>

      <div className="space-y-3">
        <ParamChips
          param="loai"
          defaultValue="all"
          items={KINDS.map(([value, label]) => ({
            value,
            label,
            count: scoped.filter((r) => value === 'all' || r.kind === value).length,
          }))}
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Tìm theo tên, phòng…"
            aria-label="Tìm kiếm"
            className="h-9 w-full text-[13px] sm:w-64"
          />
          <div data-filters className="flex flex-wrap items-center gap-2">
            <FacilityFilter rooms={rooms} facilities={facilities} align="right" />
            <RoomFilter rooms={rooms} facilities={facilities} align="right" />
            <MonthField
              ariaLabel="Tháng"
              value={month === 'all' ? '' : month}
              onValueChange={(next) =>
                router.replace(
                  next
                    ? `?month=${next}${kind !== 'all' ? `&loai=${kind}` : ''}`
                    : `?month=all${kind !== 'all' ? `&loai=${kind}` : ''}`,
                )
              }
              placeholder="Tất cả tháng"
              className="w-40"
            />
            {controls}
          </div>
        </div>
      </div>

      <div className="hidden overflow-x-auto rounded-2xl border border-border/70 bg-card lg:block">
        <table className="w-full min-w-[760px] text-sm">
          <thead className="border-b border-border/60 text-left text-[13px] text-muted-foreground">
            <tr>
              <th className="w-px p-3">
                <span className="sr-only">Thao tác</span>
              </th>
              <th className="p-3 font-medium">Ngày</th>
              <th className="p-3 font-medium">Loại</th>
              {showFacility && <th className="p-3 font-medium">Cơ sở</th>}
              <th className="p-3 font-medium">Phòng</th>
              <th className="p-3 font-medium">Khách thuê</th>
              <th className="p-3 font-medium">Phương thức</th>
              <th className="p-3 font-medium">Ghi chú</th>
              <th className="p-3 text-right font-medium">Số tiền</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/50">
            {pageRows.map((r) => (
              <tr key={r.key} data-record-id={r.id} className="hover:bg-muted/30">
                <td className="p-3 whitespace-nowrap">{actions(r)}</td>
                <td className="p-3 whitespace-nowrap text-muted-foreground">
                  {formatDateVN(r.date)}
                  {r.time && <span className="ml-1.5 text-xs tabular-nums text-muted-foreground">{r.time}</span>}
                </td>
                <td className="p-3 whitespace-nowrap">
                  <span className="font-medium">{r.label}</span>
                </td>
                {showFacility && (
                  <td
                    className="max-w-[160px] truncate p-3 whitespace-nowrap text-muted-foreground"
                    title={names[r.facilityId]}
                  >
                    {names[r.facilityId] || '—'}
                  </td>
                )}
                <td className="p-3 whitespace-nowrap text-muted-foreground">
                  {r.roomCode ? `Phòng ${r.roomCode}` : '—'}
                </td>
                <td className="p-3">
                  <div className="max-w-[200px] truncate" title={r.party}>
                    {r.party || '—'}
                  </div>
                </td>
                <td className="p-3 whitespace-nowrap text-muted-foreground">
                  {r.method ? (PAYMENT_METHOD_DISPLAY_LABELS[r.method] ?? r.method) : '—'}
                </td>
                <td className="max-w-[240px] truncate p-3 text-muted-foreground" title={r.note}>
                  {r.note || '—'}
                </td>
                <td className="p-3 text-right whitespace-nowrap">{amountCell(r)}</td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={showFacility ? 9 : 8} className="p-8 text-center text-sm text-muted-foreground">
                  Không có khoản nào
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <ul className="divide-y divide-border/50 rounded-2xl border border-border/70 bg-card lg:hidden">
        {pageRows.map((r) => (
          <li key={r.key} className="flex items-center gap-3 p-3">
            <RoomPlate code={r.roomCode} place={names[r.facilityId]} tone={r.roomCode ? 'plain' : 'none'} />
            <div className="min-w-0 flex-1">
              <p className="line-clamp-2 text-sm font-medium break-words">{r.party || r.label}</p>
              {r.party && <p className="text-xs text-muted-foreground">{r.label}</p>}
              <p className="text-xs text-muted-foreground tabular-nums">
                {formatDateVN(r.date)}
                {r.time ? ` ${r.time}` : ''}
              </p>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1">
              {amountCell(r)}
              {actions(r)}
            </div>
          </li>
        ))}
        {filtered.length === 0 && (
          <li data-empty="" className="p-8 text-center text-sm text-muted-foreground">
            Không có khoản nào
          </li>
        )}
      </ul>
      <Pager {...pager} />

      {dialog === 'rent' && <CollectRentDialog open onOpenChange={(o) => !o && setDialog(null)} leases={leases} />}
      {dialog === 'deposit' && <DepositDialog open onOpenChange={(o) => !o && setDialog(null)} leases={leases} />}
      {editingEntry && <EditEntryDialog row={editingEntry} open onOpenChange={(o) => !o && setEditingEntry(null)} />}
      {removing?.source === 'payment' && (
        <RemovePaymentDialog paymentId={removing.id} open onOpenChange={(o) => !o && setRemoving(null)} />
      )}
      <ConfirmDialog
        open={!!removing && removing.source !== 'payment'}
        onOpenChange={(o) => !o && setRemoving(null)}
        title="Xoá khoản cọc?"
        description="Dòng sổ cọc bị gỡ, cọc đang giữ được tính lại. Có ghi nhật ký."
        confirmLabel="Xoá"
        destructive
        onConfirm={() => removing && remove(removing)}
      />
    </>
  )
}
