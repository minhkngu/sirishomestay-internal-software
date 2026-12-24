'use client'

import { useState, type ReactNode } from 'react'
import { CaretRightIcon as ChevronRight, PlusIcon as Plus } from '@phosphor-icons/react/ssr'
import { EmptyState } from '@/components/list/empty-state'
import { matchesPlace } from '@/components/list/use-list-params'
import { RowDeleteButton, RowMoreMenu, RowPrimaryButton, type RowMenuItem } from '@/components/row-actions'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { useConfirm } from '@/components/use-confirm'
import { Msg, useRun } from '@/components/use-run'
import { formatDateVN } from '@/domain/dates'
import { formatVND } from '@/domain/money'
import { GUEST_CREDIT_SOURCE_LABELS } from '../../domain/constants'
import { computeGuestCreditTotals } from '../../domain/cash-fund'
import { deleteGuestCreditAction, deleteGuestCreditUsageAction } from '../../server/cash-fund/actions'
import type { GuestCreditItem } from '../../server/cash-fund/guest-credits'
import type { ActiveStayForHousekeeping } from '../../server/housekeeping/service'
import { EditGuestCreditDialog } from './edit-guest-credit-dialog'
import { GuestCreditDialog } from './guest-credit-dialog'
import { UseGuestCreditDialog } from './use-guest-credit-dialog'

export function GuestCreditsSection({
  placeFilters,
  credits,
  stays,
  facilities,
  selectedToa,
  selectedPhong,
  deleteFacilityIds,
  canDeleteGlobal,
  editFacilityIds,
  canEditGlobal,
  canPickCustomer,
}: {
  /** Bộ lọc toà, phòng dùng chung của trang. */
  placeFilters: ReactNode
  credits: GuestCreditItem[]
  stays: ActiveStayForHousekeeping[]
  facilities: { id: string; code: string; name: string }[]
  selectedToa: string[]
  selectedPhong: string[]
  deleteFacilityIds: string[]
  canDeleteGlobal: boolean
  editFacilityIds: string[]
  canEditGlobal: boolean
  canPickCustomer: boolean
}) {
  const { pending, error, ok, run } = useRun()
  const { ask, dialog: confirmDialog } = useConfirm()
  const mayDelete = (facilityId: string | null) =>
    facilityId ? deleteFacilityIds.includes(facilityId) : canDeleteGlobal
  const inPlace = (place: { facilityId: string | null; roomId: string | null }) =>
    matchesPlace(selectedToa, selectedPhong, place)
  const [showUsedUp, setShowUsedUp] = useState(false)
  const [creditSearch, setCreditSearch] = useState('')
  const [creditDialog, setCreditDialog] = useState<{ open: boolean; key: number }>({ open: false, key: 0 })
  const [editingCredit, setEditingCredit] = useState<GuestCreditItem | null>(null)
  const [useCreditTarget, setUseCreditTarget] = useState<{
    open: boolean
    credit: GuestCreditItem | null
    key: number
  }>({ open: false, credit: null, key: 0 })
  const creditQuery = creditSearch.trim().toLowerCase()
  const stayRoom = new Map(stays.map((st) => [st.id, st.roomId]))
  const visibleCredits = credits.filter((c) => {
    if (!inPlace({ facilityId: c.facilityId, roomId: c.stayId ? (stayRoom.get(c.stayId) ?? null) : null })) return false
    if (!showUsedUp && c.remainingAmount <= 0) return false
    if (
      creditQuery &&
      !c.guestName.toLowerCase().includes(creditQuery) &&
      !c.guestContact.toLowerCase().includes(creditQuery)
    ) {
      return false
    }
    return true
  })

  const creditTotals = computeGuestCreditTotals(visibleCredits)
  function creditActions(c: GuestCreditItem) {
    if (!(c.facilityId ? editFacilityIds.includes(c.facilityId) : canEditGlobal)) return null
    const items: RowMenuItem[] = [{ key: 'edit', label: 'Sửa', disabled: pending, onSelect: () => setEditingCredit(c) }]
    if (c.usages.length === 0 && !c.sourceTransactionId && mayDelete(c.facilityId))
      items.push({
        key: 'delete',
        label: 'Xoá',
        disabled: pending,
        onSelect: () => {
          ask({
            title: 'Xoá khoản tiền dư này?',
            onConfirm: () => run(() => deleteGuestCreditAction(c.id), 'Đã xoá khoản tiền dư'),
          })
        },
      })
    return (
      <div className="inline-flex items-center justify-end gap-1.5">
        {c.remainingAmount > 0 && (
          <RowPrimaryButton
            onClick={() => setUseCreditTarget((prev) => ({ open: true, credit: c, key: prev.key + 1 }))}
            disabled={pending}
          >
            Sử dụng
          </RowPrimaryButton>
        )}
        <RowMoreMenu label={`Thao tác khác cho tiền dư của ${c.guestName}`} items={items} />
      </div>
    )
  }

  function usageHistory(c: GuestCreditItem) {
    if (c.usages.length === 0) return <span className="text-xs text-muted-foreground">Chưa sử dụng</span>
    return (
      <details className="group text-xs">
        <summary className="inline-flex cursor-pointer list-none items-center gap-1 text-primary [&::-webkit-details-marker]:hidden">
          <ChevronRight className="size-3.5 transition-transform group-open:rotate-90" />
          {c.usages.length} lần dùng
        </summary>
        <div className="mt-1 space-y-1">
          {c.usages.map((u) => (
            <div key={u.id} className="flex items-center justify-between gap-2">
              <span>
                {formatDateVN(u.usedOn)} · Trừ <strong className="tabular-nums">{formatVND(u.amount)}đ</strong>
                {u.note ? ` (${u.note})` : ''}
              </span>
              {mayDelete(c.facilityId) && (
                <RowDeleteButton
                  label="Xoá lần sử dụng"
                  onClick={() => {
                    ask({
                      title: 'Xoá lần sử dụng tiền dư này?',
                      onConfirm: () => run(() => deleteGuestCreditUsageAction(u.id), 'Đã xoá lịch sử sử dụng'),
                    })
                  }}
                  disabled={pending}
                />
              )}
            </div>
          ))}
        </div>
      </details>
    )
  }

  return (
    <>
      {confirmDialog}
      <Msg error={error} ok={ok} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {placeFilters}
          <Input
            aria-label="Tìm khách có tiền dư"
            className="h-9 w-56"
            placeholder="Tìm tên khách / SĐT..."
            value={creditSearch}
            onChange={(e) => setCreditSearch(e.target.value)}
          />
          <label className="flex h-9 cursor-pointer items-center gap-2 text-[13px]">
            <Checkbox checked={showUsedUp} onCheckedChange={(next) => setShowUsedUp(next === true)} />
            Hiện cả khoản đã dùng hết
          </label>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-sm text-muted-foreground tabular-nums">
            Tổng còn dư: <strong className="text-foreground">{formatVND(creditTotals.activeCreditTotal)}đ</strong>
          </span>
          {editFacilityIds.length > 0 && (
            <Button type="button" onClick={() => setCreditDialog((prev) => ({ open: true, key: prev.key + 1 }))}>
              <Plus className="mr-1.5 size-4" />
              Ghi nhận tiền dư
            </Button>
          )}
        </div>
      </div>
      {visibleCredits.length === 0 ? (
        <EmptyState title="Chưa có khoản tiền dư nào phù hợp" />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-border/70 bg-card">
          <div className="hidden lg:block">
            <table className="w-full min-w-[960px] text-sm">
              <thead className="border-b border-border/70 bg-muted/30 text-left text-[13px] text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-medium whitespace-nowrap">Ngày</th>
                  <th className="px-4 py-3 font-medium whitespace-nowrap">Khách</th>
                  <th className="px-4 py-3 font-medium whitespace-nowrap">Liên hệ</th>
                  <th className="px-4 py-3 font-medium">Ghi chú</th>
                  <th className="px-4 py-3 font-medium whitespace-nowrap">Nguồn</th>
                  <th className="px-4 py-3 text-right font-medium whitespace-nowrap">Ban đầu</th>
                  <th className="px-4 py-3 text-right font-medium whitespace-nowrap">Còn lại</th>
                  <th className="px-4 py-3 font-medium">Lịch sử dùng</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {visibleCredits.map((c) => (
                  <tr key={c.id} className="align-top hover:bg-muted/20">
                    <td className="px-4 py-3 whitespace-nowrap tabular-nums">{formatDateVN(c.occurredOn)}</td>
                    <td className="px-4 py-3 font-medium">{c.guestName}</td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {c.guestContact || <span className="text-muted-foreground">—</span>}
                    </td>
                    <td className="max-w-[20rem] px-4 py-3 text-xs text-muted-foreground">
                      {c.note || <span aria-hidden>—</span>}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <Badge variant="outline">{GUEST_CREDIT_SOURCE_LABELS[c.source]}</Badge>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap tabular-nums">
                      {formatVND(c.originalAmount)}đ
                    </td>
                    <td className="px-4 py-3 text-right font-semibold whitespace-nowrap tabular-nums">
                      {c.remainingAmount > 0 ? (
                        <span className="text-emerald-700">{formatVND(c.remainingAmount)}đ</span>
                      ) : (
                        <span className="text-muted-foreground">0đ</span>
                      )}
                    </td>
                    <td className="px-4 py-3">{usageHistory(c)}</td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">{creditActions(c)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="divide-y divide-border/60 lg:hidden">
            {visibleCredits.map((c) => (
              <div key={c.id} className="space-y-2 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-medium">{c.guestName}</div>
                    <div className="text-xs text-muted-foreground tabular-nums">
                      {formatDateVN(c.occurredOn)} · {GUEST_CREDIT_SOURCE_LABELS[c.source]}
                    </div>
                  </div>
                  <div className="text-right tabular-nums">
                    <div className="font-semibold">{formatVND(c.remainingAmount)}đ</div>
                    <div className="text-xs text-muted-foreground">Gốc: {formatVND(c.originalAmount)}đ</div>
                  </div>
                </div>
                <div className="flex items-start justify-between gap-2">
                  {usageHistory(c)}
                  {creditActions(c)}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
      {editingCredit && <EditGuestCreditDialog credit={editingCredit} onClose={() => setEditingCredit(null)} />}
      <GuestCreditDialog
        key={`credit-${creditDialog.key}`}
        open={creditDialog.open}
        onOpenChange={(open) => setCreditDialog((prev) => ({ ...prev, open }))}
        facilities={facilities}
        canPickCustomer={canPickCustomer}
      />
      <UseGuestCreditDialog
        key={`use-credit-${useCreditTarget.key}`}
        open={useCreditTarget.open}
        onOpenChange={(open) => setUseCreditTarget((prev) => ({ ...prev, open }))}
        credit={useCreditTarget.credit}
        stays={stays}
      />
    </>
  )
}
