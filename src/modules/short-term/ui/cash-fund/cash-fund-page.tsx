'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  ArrowDownLeft,
  ArrowUpRight,
  Banknote,
  CheckCircle2,
  Inbox,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  Wallet,
} from 'lucide-react'
import { MonthField } from '@/components/month-field'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Msg, useRun } from '@/components/use-run'
import { formatDateVN } from '@/domain/dates'
import { formatVND } from '@/domain/money'
import {
  CASH_TRANSACTION_KINDS,
  CASH_TRANSACTION_KIND_LABELS,
  CHANGE_RETURN_METHOD_LABELS,
  GUEST_CREDIT_SOURCE_LABELS,
  GUEST_CREDIT_USAGE_KIND_LABELS,
  REIMBURSEMENT_METHOD_LABELS,
  type CashTransactionKind,
} from '../../domain/constants'
import { computeGuestCreditTotals, fundDeltaForTransaction } from '../../domain/cash-fund'
import {
  deleteCashTransactionAction,
  deleteGuestCreditAction,
  deleteGuestCreditUsageAction,
  undoReimburseStaffAdvanceAction,
  undoReturnCashChangeAction,
} from '../../server/cash-fund/actions'
import type {
  CashCategoryRow,
  CashFundOverview,
  CashFundStaffItem,
  CashTransactionItem,
  GuestCreditItem,
} from '../../server/cash-fund/service'
import type { ActiveStayForHousekeeping } from '../../server/housekeeping/service'
import { CollectBoxDialog } from './collect-box-dialog'
import { GuestCreditDialog } from './guest-credit-dialog'
import { ReimburseDialog } from './reimburse-dialog'
import { ReturnChangeDialog } from './return-change-dialog'
import { TransactionDialog, type CashDialogMode } from './transaction-dialog'
import { UseGuestCreditDialog } from './use-guest-credit-dialog'

type FacilityOpt = { id: string; code: string; name: string }
type RoomOpt = { id: string; code: string; facilityId: string }

function modeForKind(kind: CashTransactionKind): CashDialogMode {
  if (kind === 'cash_in') return 'in'
  if (kind === 'fund_topup' || kind === 'fund_withdraw') return 'fund'
  return 'out'
}

export function CashFundPage({
  month,
  overview,
  credits,
  categories,
  facilities,
  rooms,
  stays,
  staff,
  currentUserId,
}: {
  month: string
  overview: CashFundOverview
  credits: GuestCreditItem[]
  categories: CashCategoryRow[]
  facilities: FacilityOpt[]
  rooms: RoomOpt[]
  stays: ActiveStayForHousekeeping[]
  staff: CashFundStaffItem[]
  currentUserId: string
}) {
  const router = useRouter()
  const { pending, error, ok, run } = useRun()

  const [facilityFilter, setFacilityFilter] = useState<string>('all')
  const [kindFilter, setKindFilter] = useState<string>('all')
  const [advanceFilter, setAdvanceFilter] = useState<'pending' | 'reimbursed' | 'all'>('pending')
  const [creditFilter, setCreditFilter] = useState<'active' | 'used' | 'all'>('active')
  const [creditSearch, setCreditSearch] = useState('')

  const [txDialog, setTxDialog] = useState<{
    open: boolean
    mode: CashDialogMode
    editing: CashTransactionItem | null
    key: number
  }>({ open: false, mode: 'in', editing: null, key: 0 })

  const [reimburseTarget, setReimburseTarget] = useState<{
    open: boolean
    advance: CashTransactionItem | null
    key: number
  }>({ open: false, advance: null, key: 0 })

  const [collectTarget, setCollectTarget] = useState<{
    open: boolean
    tx: CashTransactionItem | null
    key: number
  }>({ open: false, tx: null, key: 0 })

  const [changeTarget, setChangeTarget] = useState<{
    open: boolean
    tx: CashTransactionItem | null
    key: number
  }>({ open: false, tx: null, key: 0 })

  const [creditDialog, setCreditDialog] = useState<{ open: boolean; key: number }>({ open: false, key: 0 })
  const [useCreditTarget, setUseCreditTarget] = useState<{
    open: boolean
    credit: GuestCreditItem | null
    key: number
  }>({ open: false, credit: null, key: 0 })

  function openCreate(mode: CashDialogMode) {
    setTxDialog((prev) => ({ open: true, mode, editing: null, key: prev.key + 1 }))
  }

  function openEdit(tx: CashTransactionItem) {
    setTxDialog((prev) => ({ open: true, mode: modeForKind(tx.kind), editing: tx, key: prev.key + 1 }))
  }

  function openReimburse(tx: CashTransactionItem) {
    setReimburseTarget((prev) => ({ open: true, advance: tx, key: prev.key + 1 }))
  }

  function openCollectBox(tx: CashTransactionItem) {
    setCollectTarget((prev) => ({ open: true, tx, key: prev.key + 1 }))
  }

  function openReturnChange(tx: CashTransactionItem) {
    setChangeTarget((prev) => ({ open: true, tx, key: prev.key + 1 }))
  }

  function handleMonthChange(nextMonth: string) {
    const param = nextMonth ? nextMonth : 'all'
    router.push(`/short-term-cash?month=${encodeURIComponent(param)}`)
  }

  const visibleTxs = overview.transactions.filter((t) => {
    if (facilityFilter !== 'all' && t.facilityId !== facilityFilter) return false
    if (kindFilter !== 'all' && t.kind !== kindFilter) return false
    return true
  })

  const visibleAdvances = overview.advances.filter((a) => {
    if (advanceFilter === 'pending') return a.reimbursedAt === null
    if (advanceFilter === 'reimbursed') return a.reimbursedAt !== null
    return true
  })

  const facilityItems = [
    { value: 'all', label: 'Tất cả toà' },
    ...facilities.map((f) => ({ value: f.id, label: `${f.code} — ${f.name}` })),
  ]
  const kindItems = [
    { value: 'all', label: 'Tất cả loại giao dịch' },
    ...CASH_TRANSACTION_KINDS.map((k) => ({ value: k, label: CASH_TRANSACTION_KIND_LABELS[k] })),
  ]

  const { summary } = overview
  const boxOrChangeCount = overview.pendingBoxOrChange.length
  const creditTotals = computeGuestCreditTotals(credits)

  const creditQuery = creditSearch.trim().toLowerCase()
  const visibleCredits = credits.filter((c) => {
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

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold">Quỹ tiền mặt ngắn hạn</h1>
          <p className="text-sm text-muted-foreground">
            Quỹ chung mảng ngắn hạn — ghi nhận thu/chi theo từng toà, tiền trong hộp và nhân viên ứng tiền.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" onClick={() => openCreate('in')}>
            <ArrowDownLeft className="mr-1.5 size-4" />
            Thu tiền mặt
          </Button>
          <Button type="button" variant="outline" onClick={() => openCreate('out')}>
            <ArrowUpRight className="mr-1.5 size-4" />
            Chi tiền mặt
          </Button>
          <Button type="button" variant="outline" onClick={() => openCreate('fund')}>
            <Wallet className="mr-1.5 size-4" />
            Nạp / Rút quỹ
          </Button>
        </div>
      </div>

      {/* 4 thẻ tóm tắt */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-border/80 bg-card p-4">
          <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
            <span>Tồn quỹ hiện tại</span>
            <Banknote className="size-4" />
          </div>
          <div className="mt-1.5 text-2xl font-semibold tabular-nums">{formatVND(summary.currentBalance)}đ</div>
          <div className="mt-1 text-xs text-muted-foreground">Tiền thực có trong quỹ chung</div>
        </div>

        <div className="rounded-2xl border border-border/80 bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">Thu đã vào quỹ</div>
          <div className="mt-1.5 text-2xl font-semibold text-emerald-600 tabular-nums dark:text-emerald-400">
            +{formatVND(summary.periodCashIn)}đ
          </div>
          <div className="mt-1 text-xs text-muted-foreground">
            {month === 'all' ? 'Toàn thời gian' : `Tháng ${month.slice(5)}/${month.slice(0, 4)}`}
          </div>
        </div>

        <div className="rounded-2xl border border-border/80 bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">Chi từ quỹ</div>
          <div className="mt-1.5 text-2xl font-semibold text-rose-600 tabular-nums dark:text-rose-400">
            −{formatVND(summary.periodCashOut)}đ
          </div>
          <div className="mt-1 text-xs text-muted-foreground">
            {month === 'all' ? 'Toàn thời gian' : `Tháng ${month.slice(5)}/${month.slice(0, 4)}`}
          </div>
        </div>

        <div
          className={`rounded-2xl border p-4 ${
            summary.pendingAdvanceTotal > 0
              ? 'border-amber-300 bg-amber-50/70 dark:border-amber-800 dark:bg-amber-950/30'
              : 'border-border/80 bg-card'
          }`}
        >
          <div className="text-xs font-medium text-muted-foreground">NV ứng chờ hoàn</div>
          <div className="mt-1.5 text-2xl font-semibold tabular-nums">{formatVND(summary.pendingAdvanceTotal)}đ</div>
          <div className="mt-1 text-xs text-muted-foreground">{summary.pendingAdvanceCount} khoản chưa hoàn</div>
        </div>
      </div>

      {/* Nhắc tiền trong hộp & tiền thối khách */}
      {(summary.inBoxCount > 0 || summary.pendingChangeCount > 0) && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-sky-300/80 bg-sky-50/70 px-4 py-2.5 text-sm dark:border-sky-800 dark:bg-sky-950/30">
          <Inbox className="size-4 shrink-0 text-sky-600 dark:text-sky-400" />
          {summary.inBoxCount > 0 && (
            <span>
              Đang trong hộp (chưa vào quỹ): <strong className="tabular-nums">{formatVND(summary.inBoxTotal)}đ</strong>{' '}
              ({summary.inBoxCount} khoản)
            </span>
          )}
          {summary.inBoxCount > 0 && summary.pendingChangeCount > 0 && <span className="text-muted-foreground">·</span>}
          {summary.pendingChangeCount > 0 && (
            <span>
              Chưa thối lại khách:{' '}
              <strong className="text-amber-700 tabular-nums dark:text-amber-400">
                {formatVND(summary.pendingChangeTotal)}đ
              </strong>{' '}
              ({summary.pendingChangeCount} khoản)
            </span>
          )}
        </div>
      )}

      <Msg error={error} ok={ok} />

      <Tabs defaultValue="ledger">
        <TabsList>
          <TabsTrigger value="ledger">Sổ giao dịch</TabsTrigger>
          <TabsTrigger value="box-change">
            Hộp tiền &amp; Tiền thối
            {boxOrChangeCount > 0 && (
              <Badge variant="secondary" className="ml-1.5">
                {boxOrChangeCount}
              </Badge>
            )}
          </TabsTrigger>
          <TabsTrigger value="advances">
            Nhân viên ứng tiền
            {summary.pendingAdvanceCount > 0 && (
              <Badge variant="secondary" className="ml-1.5">
                {summary.pendingAdvanceCount}
              </Badge>
            )}
          </TabsTrigger>
          <TabsTrigger value="credits">
            Tiền dư của khách
            {creditTotals.activeCreditCount > 0 && (
              <Badge variant="secondary" className="ml-1.5">
                {creditTotals.activeCreditCount}
              </Badge>
            )}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="ledger" className="space-y-4">
          {/* Bộ lọc */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="w-44">
              <MonthField
                id="cash-month-filter"
                ariaLabel="Lọc theo tháng"
                value={month === 'all' ? '' : month}
                onValueChange={handleMonthChange}
                placeholder="Tất cả tháng"
              />
            </div>
            <div className="w-52">
              <Select value={facilityFilter} onValueChange={(v) => v && setFacilityFilter(v)} items={facilityItems}>
                <SelectTrigger aria-label="Lọc theo toà" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {facilityItems.map((it) => (
                    <SelectItem key={it.value} value={it.value}>
                      {it.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="w-52">
              <Select value={kindFilter} onValueChange={(v) => v && setKindFilter(v)} items={kindItems}>
                <SelectTrigger aria-label="Lọc theo loại giao dịch" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {kindItems.map((it) => (
                    <SelectItem key={it.value} value={it.value}>
                      {it.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Tổng hợp theo toà */}
          {summary.byFacility.length > 0 && (
            <div className="overflow-x-auto rounded-2xl border border-border/80 bg-card">
              <div className="border-b border-border/70 px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Tổng hợp theo toà ({month === 'all' ? 'Toàn thời gian' : `Tháng ${month.slice(5)}/${month.slice(0, 4)}`}
                )
              </div>
              <table className="w-full text-[13px]">
                <thead className="border-b border-border/70 text-left">
                  <tr>
                    <th className="px-4 py-2 font-medium text-muted-foreground">Toà / cơ sở</th>
                    <th className="px-4 py-2 text-right font-medium text-muted-foreground">Thu đã vào quỹ</th>
                    <th className="px-4 py-2 text-right font-medium text-muted-foreground">Chi từ quỹ</th>
                    <th className="px-4 py-2 text-right font-medium text-muted-foreground">NV ứng</th>
                    <th className="px-4 py-2 text-right font-medium text-muted-foreground">Chênh lệch quỹ</th>
                  </tr>
                </thead>
                <tbody>
                  {summary.byFacility.map((f) => (
                    <tr key={f.facilityId} className="border-t">
                      <td className="px-4 py-2 font-medium">
                        {f.facilityCode} — {f.facilityName}
                      </td>
                      <td className="px-4 py-2 text-right text-emerald-600 tabular-nums dark:text-emerald-400">
                        +{formatVND(f.cashIn)}đ
                      </td>
                      <td className="px-4 py-2 text-right text-rose-600 tabular-nums dark:text-rose-400">
                        −{formatVND(f.cashOut)}đ
                      </td>
                      <td className="px-4 py-2 text-right text-amber-600 tabular-nums dark:text-amber-400">
                        {formatVND(f.staffAdvance)}đ
                      </td>
                      <td className="px-4 py-2 text-right font-medium tabular-nums">
                        {f.netCash >= 0 ? '+' : ''}
                        {formatVND(f.netCash)}đ
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Bảng sổ giao dịch */}
          <div className="overflow-x-auto rounded-2xl border border-border/80 bg-card">
            <table className="w-full text-[13px]">
              <thead className="border-b border-border/70 text-left">
                <tr>
                  <th className="px-3 py-2.5 font-medium text-muted-foreground">Ngày</th>
                  <th className="px-3 py-2.5 font-medium text-muted-foreground">Loại &amp; trạng thái</th>
                  <th className="px-3 py-2.5 font-medium text-muted-foreground">Toà / Phòng / Khách</th>
                  <th className="px-3 py-2.5 font-medium text-muted-foreground">Nội dung &amp; ghi chú</th>
                  <th className="px-3 py-2.5 text-right font-medium text-muted-foreground">Số tiền</th>
                  <th className="px-3 py-2.5 text-right font-medium text-muted-foreground">Tác động quỹ</th>
                  <th className="px-3 py-2.5" />
                </tr>
              </thead>
              <tbody>
                {visibleTxs.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-muted-foreground">
                      Chưa có giao dịch nào phù hợp bộ lọc.
                    </td>
                  </tr>
                ) : (
                  visibleTxs.map((t) => {
                    const delta = fundDeltaForTransaction(t)
                    return (
                      <tr key={t.id} className="border-t align-top">
                        <td className="px-3 py-2.5 whitespace-nowrap tabular-nums">{formatDateVN(t.occurredOn)}</td>
                        <td className="px-3 py-2.5 space-y-1">
                          <div className="flex flex-wrap gap-1">
                            <Badge variant={t.kind === 'staff_advance' && !t.reimbursedAt ? 'secondary' : 'outline'}>
                              {CASH_TRANSACTION_KIND_LABELS[t.kind]}
                            </Badge>
                            {t.kind === 'cash_in' && t.fundStatus === 'in_box' && (
                              <Badge variant="secondary">Đang trong hộp</Badge>
                            )}
                            {t.kind === 'cash_in' && t.changeDueAmount > 0 && !t.changeReturnedAt && (
                              <Badge variant="secondary">Chưa thối {formatVND(t.changeDueAmount)}đ</Badge>
                            )}
                          </div>
                          {t.kind === 'cash_in' && t.changeDueAmount > 0 && t.changeReturnedAt && (
                            <div className="text-xs text-muted-foreground">
                              Đã thối {formatVND(t.changeDueAmount)}đ (
                              {t.changeReturnMethod ? CHANGE_RETURN_METHOD_LABELS[t.changeReturnMethod] : ''})
                            </div>
                          )}
                          {t.kind === 'staff_advance' && (
                            <div className="text-xs text-muted-foreground">
                              {t.reimbursedAt
                                ? `Đã hoàn (${t.reimbursementMethod === 'cash_fund' ? 'Từ quỹ' : 'Ngoài quỹ'})`
                                : `Chờ hoàn: ${t.advancedByName ?? 'NV'}`}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="font-medium">
                            {t.facilityCode
                              ? `${t.facilityCode}${t.roomCode ? ` · P.${t.roomCode}` : ''}`
                              : 'Quỹ chung'}
                          </div>
                          {t.guestName && <div className="text-xs text-muted-foreground">{t.guestName}</div>}
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="font-medium">{t.categoryName ?? CASH_TRANSACTION_KIND_LABELS[t.kind]}</div>
                          {t.note && <div className="text-xs text-muted-foreground">{t.note}</div>}
                          <div className="text-[11px] text-muted-foreground">Ghi bởi: {t.recordedByName}</div>
                        </td>
                        <td className="px-3 py-2.5 text-right font-medium whitespace-nowrap tabular-nums">
                          {formatVND(t.amount)}đ
                        </td>
                        <td className="px-3 py-2.5 text-right whitespace-nowrap tabular-nums">
                          {delta > 0 ? (
                            <span className="text-emerald-600 dark:text-emerald-400">+{formatVND(delta)}đ</span>
                          ) : delta < 0 ? (
                            <span className="text-rose-600 dark:text-rose-400">−{formatVND(Math.abs(delta))}đ</span>
                          ) : (
                            <span className="text-muted-foreground">0đ</span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            {t.kind === 'cash_in' && t.fundStatus === 'in_box' && (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={pending}
                                onClick={() => openCollectBox(t)}
                              >
                                Nộp quỹ
                              </Button>
                            )}
                            {t.kind === 'cash_in' && t.changeDueAmount > 0 && !t.changeReturnedAt && (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={pending}
                                onClick={() => openReturnChange(t)}
                              >
                                Thối tiền
                              </Button>
                            )}
                            {t.kind === 'cash_in' && t.changeDueAmount > 0 && t.changeReturnedAt && (
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                disabled={pending}
                                onClick={() => run(() => undoReturnCashChangeAction(t.id), 'Đã huỷ trạng thái đã thối')}
                              >
                                Huỷ thối
                              </Button>
                            )}
                            {t.kind === 'staff_advance' && !t.reimbursedAt && (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={pending}
                                onClick={() => openReimburse(t)}
                              >
                                Hoàn tiền
                              </Button>
                            )}
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              aria-label="Sửa giao dịch"
                              disabled={pending}
                              onClick={() => openEdit(t)}
                            >
                              <Pencil className="size-3.5" />
                            </Button>
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              aria-label="Xoá giao dịch"
                              disabled={pending}
                              onClick={() => {
                                if (!window.confirm('Xoá giao dịch này?')) return
                                run(() => deleteCashTransactionAction(t.id), 'Đã xoá giao dịch')
                              }}
                            >
                              <Trash2 className="size-3.5 text-destructive" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>
        </TabsContent>

        <TabsContent value="box-change" className="space-y-4">
          <div className="overflow-x-auto rounded-2xl border border-border/80 bg-card">
            <table className="w-full text-[13px]">
              <thead className="border-b border-border/70 text-left">
                <tr>
                  <th className="px-3 py-2.5 font-medium text-muted-foreground">Ngày</th>
                  <th className="px-3 py-2.5 font-medium text-muted-foreground">Toà / Phòng / Khách</th>
                  <th className="px-3 py-2.5 font-medium text-muted-foreground">Nội dung</th>
                  <th className="px-3 py-2.5 text-right font-medium text-muted-foreground">Khách đưa</th>
                  <th className="px-3 py-2.5 text-right font-medium text-muted-foreground">Cần thối</th>
                  <th className="px-3 py-2.5 font-medium text-muted-foreground">Tình trạng</th>
                  <th className="px-3 py-2.5" />
                </tr>
              </thead>
              <tbody>
                {overview.pendingBoxOrChange.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-muted-foreground">
                      Không có khoản nào đang trong hộp hoặc chưa thối tiền.
                    </td>
                  </tr>
                ) : (
                  overview.pendingBoxOrChange.map((t) => (
                    <tr key={t.id} className="border-t align-top">
                      <td className="px-3 py-2.5 whitespace-nowrap tabular-nums">{formatDateVN(t.occurredOn)}</td>
                      <td className="px-3 py-2.5">
                        <div className="font-medium">
                          {t.facilityCode ? `${t.facilityCode}${t.roomCode ? ` · P.${t.roomCode}` : ''}` : 'Quỹ chung'}
                        </div>
                        {t.guestName && <div className="text-xs text-muted-foreground">{t.guestName}</div>}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="font-medium">{t.categoryName ?? 'Thu tiền mặt'}</div>
                        {t.note && <div className="text-xs text-muted-foreground">{t.note}</div>}
                      </td>
                      <td className="px-3 py-2.5 text-right font-medium whitespace-nowrap tabular-nums">
                        {formatVND(t.amount)}đ
                      </td>
                      <td className="px-3 py-2.5 text-right whitespace-nowrap tabular-nums">
                        {t.changeDueAmount > 0 ? `${formatVND(t.changeDueAmount)}đ` : '—'}
                      </td>
                      <td className="px-3 py-2.5 space-y-1">
                        {t.fundStatus === 'in_box' ? (
                          <Badge variant="secondary">Chưa nộp vào quỹ</Badge>
                        ) : (
                          <Badge variant="outline">Đã vào quỹ</Badge>
                        )}
                        {t.changeDueAmount > 0 && !t.changeReturnedAt && (
                          <div>
                            <Badge variant="secondary">Chưa thối khách</Badge>
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex gap-1.5">
                          {t.fundStatus === 'in_box' && (
                            <Button type="button" size="sm" disabled={pending} onClick={() => openCollectBox(t)}>
                              Nộp vào quỹ
                            </Button>
                          )}
                          {t.changeDueAmount > 0 && !t.changeReturnedAt && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={pending}
                              onClick={() => openReturnChange(t)}
                            >
                              Thối tiền
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </TabsContent>

        <TabsContent value="advances" className="space-y-4">
          {/* Tổng hợp chờ hoàn theo từng nhân viên */}
          {summary.pendingByStaff.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {summary.pendingByStaff.map((s) => (
                <div
                  key={s.userId}
                  className="rounded-xl border border-amber-300 bg-amber-50/70 px-3.5 py-2 text-sm dark:border-amber-800 dark:bg-amber-950/30"
                >
                  <span className="font-medium">{s.fullName}:</span>{' '}
                  <span className="font-semibold tabular-nums">{formatVND(s.amount)}đ</span>{' '}
                  <span className="text-xs text-muted-foreground">({s.count} khoản)</span>
                </div>
              ))}
            </div>
          )}

          <div className="flex gap-2">
            <Button
              type="button"
              size="sm"
              variant={advanceFilter === 'pending' ? 'default' : 'outline'}
              onClick={() => setAdvanceFilter('pending')}
            >
              Chờ hoàn ({overview.advances.filter((a) => !a.reimbursedAt).length})
            </Button>
            <Button
              type="button"
              size="sm"
              variant={advanceFilter === 'reimbursed' ? 'default' : 'outline'}
              onClick={() => setAdvanceFilter('reimbursed')}
            >
              Đã hoàn ({overview.advances.filter((a) => !!a.reimbursedAt).length})
            </Button>
            <Button
              type="button"
              size="sm"
              variant={advanceFilter === 'all' ? 'default' : 'outline'}
              onClick={() => setAdvanceFilter('all')}
            >
              Tất cả ({overview.advances.length})
            </Button>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-border/80 bg-card">
            <table className="w-full text-[13px]">
              <thead className="border-b border-border/70 text-left">
                <tr>
                  <th className="px-3 py-2.5 font-medium text-muted-foreground">Ngày ứng</th>
                  <th className="px-3 py-2.5 font-medium text-muted-foreground">Nhân viên</th>
                  <th className="px-3 py-2.5 font-medium text-muted-foreground">Toà / Phòng</th>
                  <th className="px-3 py-2.5 font-medium text-muted-foreground">Nội dung &amp; ghi chú</th>
                  <th className="px-3 py-2.5 text-right font-medium text-muted-foreground">Số tiền</th>
                  <th className="px-3 py-2.5 font-medium text-muted-foreground">Trạng thái</th>
                  <th className="px-3 py-2.5" />
                </tr>
              </thead>
              <tbody>
                {visibleAdvances.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-muted-foreground">
                      Không có khoản nhân viên ứng tiền nào trong mục này.
                    </td>
                  </tr>
                ) : (
                  visibleAdvances.map((a) => (
                    <tr key={a.id} className="border-t align-top">
                      <td className="px-3 py-2.5 whitespace-nowrap tabular-nums">{formatDateVN(a.occurredOn)}</td>
                      <td className="px-3 py-2.5 font-medium">{a.advancedByName ?? 'Nhân viên'}</td>
                      <td className="px-3 py-2.5">
                        {a.facilityCode ? `${a.facilityCode}${a.roomCode ? ` · P.${a.roomCode}` : ''}` : '—'}
                        {a.guestName && <div className="text-xs text-muted-foreground">{a.guestName}</div>}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="font-medium">{a.categoryName ?? 'Chi tiền'}</div>
                        {a.note && <div className="text-xs text-muted-foreground">{a.note}</div>}
                      </td>
                      <td className="px-3 py-2.5 text-right font-medium whitespace-nowrap tabular-nums">
                        {formatVND(a.amount)}đ
                      </td>
                      <td className="px-3 py-2.5">
                        {a.reimbursedAt ? (
                          <div className="space-y-0.5">
                            <div className="inline-flex items-center gap-1 font-medium text-emerald-600 dark:text-emerald-400">
                              <CheckCircle2 className="size-3.5" />
                              Đã hoàn {a.reimbursedOn ? formatDateVN(a.reimbursedOn) : ''}
                            </div>
                            <div className="text-xs text-muted-foreground">
                              {a.reimbursementMethod ? REIMBURSEMENT_METHOD_LABELS[a.reimbursementMethod] : ''}
                            </div>
                            {a.reimbursementNote && (
                              <div className="text-xs text-muted-foreground">{a.reimbursementNote}</div>
                            )}
                          </div>
                        ) : (
                          <Badge variant="secondary">Chờ hoàn</Badge>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right whitespace-nowrap">
                        {a.reimbursedAt ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={pending}
                            onClick={() => run(() => undoReimburseStaffAdvanceAction(a.id), 'Đã huỷ hoàn tiền')}
                          >
                            <RotateCcw className="mr-1 size-3.5" />
                            Huỷ hoàn
                          </Button>
                        ) : (
                          <Button type="button" size="sm" disabled={pending} onClick={() => openReimburse(a)}>
                            Hoàn tiền
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </TabsContent>

        <TabsContent value="credits" className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="text-sm text-muted-foreground">
              Tổng tiền dư khách đang gửi:{' '}
              <strong className="text-foreground tabular-nums">{formatVND(creditTotals.activeCreditTotal)}đ</strong> (
              {creditTotals.activeCreditCount} khách) · Không tính vào tồn quỹ tiền mặt.
            </div>
            <Button
              type="button"
              size="sm"
              onClick={() => setCreditDialog((prev) => ({ open: true, key: prev.key + 1 }))}
            >
              <Plus className="mr-1.5 size-4" />
              Ghi nhận tiền dư
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant={creditFilter === 'active' ? 'default' : 'outline'}
              onClick={() => setCreditFilter('active')}
            >
              Còn dư ({credits.filter((c) => c.remainingAmount > 0).length})
            </Button>
            <Button
              type="button"
              size="sm"
              variant={creditFilter === 'used' ? 'default' : 'outline'}
              onClick={() => setCreditFilter('used')}
            >
              Đã dùng hết ({credits.filter((c) => c.remainingAmount === 0).length})
            </Button>
            <Button
              type="button"
              size="sm"
              variant={creditFilter === 'all' ? 'default' : 'outline'}
              onClick={() => setCreditFilter('all')}
            >
              Tất cả ({credits.length})
            </Button>
            <Input
              aria-label="Tìm khách có tiền dư"
              className="w-56"
              placeholder="Tìm tên khách / SĐT..."
              value={creditSearch}
              onChange={(e) => setCreditSearch(e.target.value)}
            />
          </div>

          <div className="overflow-x-auto rounded-2xl border border-border/80 bg-card">
            <table className="w-full text-[13px]">
              <thead className="border-b border-border/70 text-left">
                <tr>
                  <th className="px-3 py-2.5 font-medium text-muted-foreground">Ngày</th>
                  <th className="px-3 py-2.5 font-medium text-muted-foreground">Khách &amp; liên hệ</th>
                  <th className="px-3 py-2.5 font-medium text-muted-foreground">Toà &amp; nguồn</th>
                  <th className="px-3 py-2.5 text-right font-medium text-muted-foreground">Ban đầu</th>
                  <th className="px-3 py-2.5 text-right font-medium text-muted-foreground">Còn lại</th>
                  <th className="px-3 py-2.5 font-medium text-muted-foreground">Lịch sử sử dụng</th>
                  <th className="px-3 py-2.5" />
                </tr>
              </thead>
              <tbody>
                {visibleCredits.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-muted-foreground">
                      Chưa có khoản tiền dư nào phù hợp.
                    </td>
                  </tr>
                ) : (
                  visibleCredits.map((c) => (
                    <tr key={c.id} className="border-t align-top">
                      <td className="px-3 py-2.5 whitespace-nowrap tabular-nums">{formatDateVN(c.occurredOn)}</td>
                      <td className="px-3 py-2.5">
                        <div className="font-medium">{c.guestName}</div>
                        {c.guestContact && <div className="text-xs text-muted-foreground">{c.guestContact}</div>}
                        {c.note && <div className="text-xs text-muted-foreground">{c.note}</div>}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="font-medium">{c.facilityCode}</div>
                        <Badge variant="outline" className="mt-1">
                          {GUEST_CREDIT_SOURCE_LABELS[c.source]}
                        </Badge>
                      </td>
                      <td className="px-3 py-2.5 text-right whitespace-nowrap tabular-nums">
                        {formatVND(c.originalAmount)}đ
                      </td>
                      <td className="px-3 py-2.5 text-right font-semibold whitespace-nowrap tabular-nums">
                        {c.remainingAmount > 0 ? (
                          <span className="text-emerald-600 dark:text-emerald-400">
                            {formatVND(c.remainingAmount)}đ
                          </span>
                        ) : (
                          <span className="text-muted-foreground">0đ</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        {c.usages.length === 0 ? (
                          <span className="text-xs text-muted-foreground">Chưa sử dụng</span>
                        ) : (
                          <div className="space-y-1">
                            {c.usages.map((u) => (
                              <div key={u.id} className="flex items-center justify-between gap-2 text-xs">
                                <span>
                                  {formatDateVN(u.usedOn)} · {GUEST_CREDIT_USAGE_KIND_LABELS[u.kind]}:{' '}
                                  <strong className="tabular-nums">{formatVND(u.amount)}đ</strong>
                                  {u.note ? ` (${u.note})` : ''}
                                </span>
                                <Button
                                  type="button"
                                  size="icon"
                                  variant="ghost"
                                  className="size-6"
                                  aria-label="Xoá lần sử dụng"
                                  disabled={pending}
                                  onClick={() => {
                                    if (!window.confirm('Xoá lần sử dụng / hoàn tiền dư này?')) return
                                    run(() => deleteGuestCreditUsageAction(u.id), 'Đã xoá lịch sử sử dụng')
                                  }}
                                >
                                  <Trash2 className="size-3 text-destructive" />
                                </Button>
                              </div>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {c.remainingAmount > 0 && (
                            <Button
                              type="button"
                              size="sm"
                              disabled={pending}
                              onClick={() =>
                                setUseCreditTarget((prev) => ({ open: true, credit: c, key: prev.key + 1 }))
                              }
                            >
                              Dùng / Hoàn
                            </Button>
                          )}
                          {c.usages.length === 0 && !c.sourceTransactionId && (
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              aria-label="Xoá khoản tiền dư"
                              disabled={pending}
                              onClick={() => {
                                if (!window.confirm('Xoá khoản tiền dư này?')) return
                                run(() => deleteGuestCreditAction(c.id), 'Đã xoá khoản tiền dư')
                              }}
                            >
                              <Trash2 className="size-3.5 text-destructive" />
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </TabsContent>
      </Tabs>

      <TransactionDialog
        key={`tx-${txDialog.key}`}
        open={txDialog.open}
        onOpenChange={(open) => setTxDialog((prev) => ({ ...prev, open }))}
        mode={txDialog.mode}
        editing={txDialog.editing}
        facilities={facilities}
        rooms={rooms}
        stays={stays}
        categories={categories}
        staff={staff}
        currentUserId={currentUserId}
      />

      <ReimburseDialog
        key={`reimburse-${reimburseTarget.key}`}
        open={reimburseTarget.open}
        onOpenChange={(open) => setReimburseTarget((prev) => ({ ...prev, open }))}
        advance={reimburseTarget.advance}
      />

      <CollectBoxDialog
        key={`collect-${collectTarget.key}`}
        open={collectTarget.open}
        onOpenChange={(open) => setCollectTarget((prev) => ({ ...prev, open }))}
        tx={collectTarget.tx}
      />

      <ReturnChangeDialog
        key={`change-${changeTarget.key}`}
        open={changeTarget.open}
        onOpenChange={(open) => setChangeTarget((prev) => ({ ...prev, open }))}
        tx={changeTarget.tx}
        staff={staff}
        stays={stays}
        currentUserId={currentUserId}
      />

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
      />
    </div>
  )
}
