'use client'

import { useState } from 'react'
import { Plus } from 'lucide-react'
import { useTableFilter } from '@/components/list/table-filter'
import { EmptyState } from '@/components/list/empty-state'
import { matchesPlace } from '@/components/list/use-list-params'
import { RowDeleteButton, RowEditButton, RowPrimaryButton } from '@/components/row-actions'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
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
  credits,
  stays,
  facilities,
  selectedToa,
  selectedPhong,
  deleteFacilityIds,
  canDeleteGlobal,
}: {
  credits: GuestCreditItem[]
  stays: ActiveStayForHousekeeping[]
  facilities: { id: string; code: string; name: string }[]
  selectedToa: string[]
  selectedPhong: string[]
  deleteFacilityIds: string[]
  canDeleteGlobal: boolean
}) {
  const { pending, error, ok, run } = useRun()
  const mayDelete = (facilityId: string | null) =>
    facilityId ? deleteFacilityIds.includes(facilityId) : canDeleteGlobal
  const inPlace = (place: { facilityId: string | null; roomId: string | null }) =>
    matchesPlace(selectedToa, selectedPhong, place)
  const [creditFilter, setCreditFilter] = useState<'active' | 'used' | 'all'>('active')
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
  const scopedCredits = credits.filter((c) => {
    if (!inPlace({ facilityId: c.facilityId, roomId: c.stayId ? (stayRoom.get(c.stayId) ?? null) : null })) return false
    if (creditFilter === 'active' && c.remainingAmount <= 0) return false
    if (creditFilter === 'used' && c.remainingAmount > 0) return false
    if (
      creditQuery &&
      !c.guestName.toLowerCase().includes(creditQuery) &&
      !c.guestContact.toLowerCase().includes(creditQuery)
    ) {
      return false
    }
    return true
  })

  const { filtered: visibleCredits, controls } = useTableFilter(scopedCredits, [
    { id: 'date', label: 'Ngày', type: 'date', value: (row) => row.occurredOn },
    { id: 'guest', label: 'Khách', value: (row) => row.guestName },
    { id: 'contact', label: 'Liên hệ', value: (row) => row.guestContact },
    { id: 'source', label: 'Nguồn', value: (row) => GUEST_CREDIT_SOURCE_LABELS[row.source] },
    { id: 'original', label: 'Ban đầu', type: 'number', value: (row) => row.originalAmount },
    { id: 'remaining', label: 'Còn lại', type: 'number', value: (row) => row.remainingAmount },
  ])
  const creditTotals = computeGuestCreditTotals(visibleCredits)
  return (
    <>
      <Msg error={error} ok={ok} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            className="h-9"
            variant={creditFilter === 'active' ? 'default' : 'outline'}
            onClick={() => setCreditFilter('active')}
          >
            Còn dư ({credits.filter((c) => c.remainingAmount > 0).length})
          </Button>
          <Button
            type="button"
            size="sm"
            className="h-9"
            variant={creditFilter === 'used' ? 'default' : 'outline'}
            onClick={() => setCreditFilter('used')}
          >
            Đã dùng hết ({credits.filter((c) => c.remainingAmount === 0).length})
          </Button>
          <Button
            type="button"
            size="sm"
            className="h-9"
            variant={creditFilter === 'all' ? 'default' : 'outline'}
            onClick={() => setCreditFilter('all')}
          >
            Tất cả ({credits.length})
          </Button>
          {controls}
          <Input
            aria-label="Tìm khách có tiền dư"
            className="h-9 w-56"
            placeholder="Tìm tên khách / SĐT..."
            value={creditSearch}
            onChange={(e) => setCreditSearch(e.target.value)}
          />
        </div>
        <div className="flex items-center gap-3">
          <span className="text-sm text-muted-foreground tabular-nums">
            Tổng còn dư: <strong className="text-foreground">{formatVND(creditTotals.activeCreditTotal)}đ</strong>
          </span>
          <Button type="button" onClick={() => setCreditDialog((prev) => ({ open: true, key: prev.key + 1 }))}>
            <Plus className="mr-1.5 size-4" />
            Ghi nhận tiền dư
          </Button>
        </div>
      </div>
      {visibleCredits.length === 0 ? (
        <EmptyState title="Chưa có khoản tiền dư nào phù hợp" />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-border/70 bg-card">
          <div className="hidden lg:block">
            <table className="w-full text-sm">
              <thead className="border-b border-border/70 bg-muted/30 text-left text-[13px] text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-medium">Ngày</th>
                  <th className="px-4 py-3 font-medium">Khách &amp; liên hệ</th>
                  <th className="px-4 py-3 font-medium">Nguồn</th>
                  <th className="px-4 py-3 text-right font-medium">Ban đầu</th>
                  <th className="px-4 py-3 text-right font-medium">Còn lại</th>
                  <th className="px-4 py-3 font-medium">Lịch sử sử dụng</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {visibleCredits.map((c) => (
                  <tr key={c.id} className="align-top hover:bg-muted/20">
                    <td className="px-4 py-3 whitespace-nowrap tabular-nums">{formatDateVN(c.occurredOn)}</td>
                    <td className="px-4 py-3">
                      <div className="font-medium">{c.guestName}</div>
                      {c.guestContact && <div className="text-xs text-muted-foreground">{c.guestContact}</div>}
                      {c.note && <div className="text-xs text-muted-foreground">{c.note}</div>}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant="outline">{GUEST_CREDIT_SOURCE_LABELS[c.source]}</Badge>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap tabular-nums">
                      {formatVND(c.originalAmount)}đ
                    </td>
                    <td className="px-4 py-3 text-right font-semibold whitespace-nowrap tabular-nums">
                      {c.remainingAmount > 0 ? (
                        <span className="text-emerald-700 dark:text-emerald-400">{formatVND(c.remainingAmount)}đ</span>
                      ) : (
                        <span className="text-muted-foreground">0đ</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {c.usages.length === 0 ? (
                        <span className="text-xs text-muted-foreground">Chưa sử dụng</span>
                      ) : (
                        <div className="space-y-1">
                          {c.usages.map((u) => (
                            <div key={u.id} className="flex items-center justify-between gap-2 text-xs">
                              <span>
                                {formatDateVN(u.usedOn)} · Trừ{' '}
                                <strong className="tabular-nums">{formatVND(u.amount)}đ</strong>
                                {u.note ? ` (${u.note})` : ''}
                              </span>
                              {mayDelete(c.facilityId) && (
                                <RowDeleteButton
                                  label="Xoá lần sử dụng"
                                  onClick={() => {
                                    if (!window.confirm('Xoá lần sử dụng tiền dư này?')) return
                                    run(() => deleteGuestCreditUsageAction(u.id), 'Đã xoá lịch sử sử dụng')
                                  }}
                                  disabled={pending}
                                />
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        {c.remainingAmount > 0 && (
                          <RowPrimaryButton
                            onClick={() => setUseCreditTarget((prev) => ({ open: true, credit: c, key: prev.key + 1 }))}
                            disabled={pending}
                          >
                            Sử dụng
                          </RowPrimaryButton>
                        )}
                        <RowEditButton
                          label="Sửa khoản tiền dư"
                          onClick={() => setEditingCredit(c)}
                          disabled={pending}
                        />
                        {c.usages.length === 0 && !c.sourceTransactionId && mayDelete(c.facilityId) && (
                          <RowDeleteButton
                            label="Xoá khoản tiền dư"
                            onClick={() => {
                              if (!window.confirm('Xoá khoản tiền dư này?')) return
                              run(() => deleteGuestCreditAction(c.id), 'Đã xoá khoản tiền dư')
                            }}
                            disabled={pending}
                          />
                        )}
                      </div>
                    </td>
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
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-muted-foreground">
                    {c.usages.length > 0 ? `${c.usages.length} lần sử dụng` : 'Chưa sử dụng'}
                  </span>
                  {c.remainingAmount > 0 && (
                    <RowPrimaryButton
                      onClick={() => setUseCreditTarget((prev) => ({ open: true, credit: c, key: prev.key + 1 }))}
                      disabled={pending}
                    >
                      Sử dụng
                    </RowPrimaryButton>
                  )}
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
        stays={stays}
      />
      <UseGuestCreditDialog
        key={`use-credit-${useCreditTarget.key}`}
        open={useCreditTarget.open}
        onOpenChange={(open) => setUseCreditTarget((prev) => ({ ...prev, open }))}
        credit={useCreditTarget.credit}
        stays={stays}
      />{' '}
    </>
  )
}
