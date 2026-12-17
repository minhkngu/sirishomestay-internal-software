'use client'

import { AddMenu } from '@/components/add-menu'
import { useMemo, useState, type ComponentType } from 'react'
import { useRouter } from 'next/navigation'
import {
  ArrowDownLeftIcon as ArrowDownLeft,
  ArrowUpRightIcon as ArrowUpRight,
  CaretRightIcon as ChevronRight,
  PaperPlaneTiltIcon as Send,
  WalletIcon as Wallet,
} from '@phosphor-icons/react/ssr'
import { useTableFilter } from '@/components/list/table-filter'
import { EmptyState } from '@/components/list/empty-state'
import { MonthField } from '@/components/month-field'
import { FacilityFilter } from '@/components/list/facility-filter'
import { RoomFilter } from '@/components/list/room-filter'
import { matchesPlace, useFacilitySelection, useRoomSelection } from '@/components/list/use-list-params'
import { StatusChip, type StatusTone } from '@/components/status-chip'
import { useTelegramEnabledEvents } from '@/components/telegram/telegram-share-button'
import { Badge } from '@/components/ui/badge'
import { RowMoreMenu, RowPrimaryButton, type RowMenuItem } from '@/components/row-actions'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useConfirm } from '@/components/use-confirm'
import { Msg, useRun } from '@/components/use-run'
import { formatDateVN } from '@/domain/dates'
import { formatVND } from '@/domain/money'
import {
  CASH_TRANSACTION_KIND_LABELS,
  CHANGE_RETURN_METHOD_LABELS,
  type CashTransactionKind,
} from '../../domain/constants'
import { fundDeltaForTransaction, mergeChangeAdvances } from '../../domain/cash-fund'
import { deleteCashTransactionAction, undoReimburseStaffAdvanceAction } from '../../server/cash-fund/actions'
import type {
  CashCategoryRow,
  CashFundOverview,
  CashFundStaffItem,
  CashTransactionItem,
  GuestCreditItem,
} from '../../server/cash-fund/service'
import type { ActiveStayForHousekeeping } from '../../server/housekeeping/service'
import { AdvancesList } from './advances-list'
import { CollectBoxDialog } from './collect-box-dialog'
import { ReimburseDialog } from './reimburse-dialog'
import { ReturnChangeDialog } from './return-change-dialog'
import { ShiftReportDialog } from './shift-report-dialog'
import {
  TransactionDialog,
  type CashDialogMode,
  type CashIncidentOption,
  type CashPurchaseOption,
  type SpendOnPurchaseFn,
} from './transaction-dialog'
import { GuestCreditsSection } from './guest-credits-section'

type FacilityOpt = { id: string; code: string; name: string; commonLocations?: string[] }
type RoomOpt = { id: string; code: string; facilityId: string }

/** Màu theo chiều tiền: vào quỹ xanh, ra quỹ đỏ; khoản ứng vàng tới khi hoàn xong. */
const KIND_TONES: Record<CashTransactionKind, StatusTone> = {
  cash_in: 'ok',
  fund_topup: 'ok',
  cash_out: 'danger',
  fund_withdraw: 'danger',
  staff_advance: 'warn',
}

function KindChip({ tx }: { tx: Pick<CashTransactionItem, 'kind' | 'reimbursedAt'> }) {
  const tone = tx.kind === 'staff_advance' && tx.reimbursedAt ? 'muted' : KIND_TONES[tx.kind]
  return (
    <StatusChip tone={tone} className="font-semibold">
      {CASH_TRANSACTION_KIND_LABELS[tx.kind]}
    </StatusChip>
  )
}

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
  deleteFacilityIds,
  canDeleteGlobal,
  canViewPurchases = false,
  incidents = [],
  purchases = [],
  linkHistory = {},
  onSpendPurchase,
  PurchaseLink,
  IncidentLink,
  canEditPurchases = false,
  canDeletePurchases = false,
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
  /** Cơ sở có quyền Xoá Quỹ tiền mặt. */
  deleteFacilityIds: string[]
  /** Quyền Xoá cho khoản không gắn cơ sở nào. */
  canDeleteGlobal: boolean
  /** Có quyền Tài sản: mở được món hàng ở màn Mua hàng. */
  canViewPurchases?: boolean
  /** Sự cố và món hàng có thể gắn vào khoản chi Sửa chữa, Mua sắm (trang nạp từ module sở hữu). */
  incidents?: CashIncidentOption[]
  purchases?: CashPurchaseOption[]
  /** Mọi lần chi đã gắn (mọi tháng), theo id sự cố hoặc id tài sản của món hàng. */
  linkHistory?: Record<string, { occurredOn: string; amount: number; note: string }[]>
  onSpendPurchase?: SpendOnPurchaseFn
  /** Nút mở popup chi tiết món hàng (ghép ở trang vì quỹ không phụ thuộc module Mua hàng). */
  PurchaseLink?: ComponentType<{
    purchaseId: string
    label: string
    facilities: { id: string; name: string; commonLocations?: string[] }[]
    rooms: { id: string; code: string; facilityId: string }[]
    canEdit: boolean
    canDelete: boolean
  }>
  /** Nút mở popup xem nhanh sự cố. */
  IncidentLink?: ComponentType<{ id: string; title: string; className?: string }>
  canEditPurchases?: boolean
  canDeletePurchases?: boolean
}) {
  const router = useRouter()
  const mayDelete = (facilityId: string | null) =>
    facilityId ? deleteFacilityIds.includes(facilityId) : canDeleteGlobal
  const { pending, error, ok, run } = useRun()
  const { ask, dialog: confirmDialog } = useConfirm()

  // Bộ lọc toà, phòng dùng chung cho cả bốn tab (tham số URL toa, phong)
  const facilityOptions = useMemo(() => facilities.map((f) => ({ id: f.id, name: f.name })), [facilities])
  const selectedToa = useFacilitySelection(useMemo(() => facilities.map((f) => f.id), [facilities]))
  const selectedPhong = useRoomSelection(useMemo(() => rooms.map((r) => r.id), [rooms]))
  const inPlace = (p: { facilityId: string | null; roomId: string | null }) =>
    matchesPlace(selectedToa, selectedPhong, p)
  const [advanceFilter, setAdvanceFilter] = useState<'pending' | 'reimbursed'>('pending')
  // Ô phòng chỉ hiện khi đã chọn toà; còn phòng đang chọn thì giữ để bộ lọc tự bỏ chọn.
  const showRoomFilter = selectedToa.length > 0 || selectedPhong.length > 0 || facilities.length <= 1

  const [txDialog, setTxDialog] = useState<{
    open: boolean
    mode: CashDialogMode
    editing: CashTransactionItem | null
    key: number
  }>({ open: false, mode: 'in', editing: null, key: 0 })

  const [reimburseTarget, setReimburseTarget] = useState<{
    open: boolean
    advances: CashTransactionItem[]
    key: number
  }>({ open: false, advances: [], key: 0 })

  const [collectTarget, setCollectTarget] = useState<{
    open: boolean
    tx: CashTransactionItem | null
    onlyCollect: boolean
    key: number
  }>({ open: false, tx: null, onlyCollect: false, key: 0 })

  const [changeTarget, setChangeTarget] = useState<{
    open: boolean
    tx: CashTransactionItem | null
    key: number
  }>({ open: false, tx: null, key: 0 })

  function openCreate(mode: CashDialogMode) {
    setTxDialog((prev) => ({ open: true, mode, editing: null, key: prev.key + 1 }))
  }

  function openEdit(tx: CashTransactionItem) {
    setTxDialog((prev) => ({ open: true, mode: modeForKind(tx.kind), editing: tx, key: prev.key + 1 }))
  }

  function openReimburse(advances: CashTransactionItem[]) {
    setReimburseTarget((prev) => ({ open: true, advances, key: prev.key + 1 }))
  }

  function openCollectBox(tx: CashTransactionItem, onlyCollect = false) {
    setCollectTarget((prev) => ({ open: true, tx, onlyCollect, key: prev.key + 1 }))
  }

  function openReturnChange(tx: CashTransactionItem) {
    setChangeTarget((prev) => ({ open: true, tx, key: prev.key + 1 }))
  }

  function handleMonthChange(nextMonth: string) {
    const param = nextMonth ? nextMonth : 'all'
    router.push(`/short-term-cash?month=${encodeURIComponent(param)}`)
  }

  const scopedTxs = overview.transactions.filter(inPlace)

  const scopedAdvances = overview.advances.filter((a) => {
    if (!inPlace(a)) return false
    return advanceFilter === 'pending' ? a.reimbursedAt === null : a.reimbursedAt !== null
  })

  const { summary } = overview
  const { data: enabledTelegramEvents = [] } = useTelegramEnabledEvents()
  const canReportShift = enabledTelegramEvents.includes('short_term_cash_report')
  const [shiftReportOpen, setShiftReportOpen] = useState(false)
  const scopedBox = overview.pendingBoxOrChange.filter(inPlace)
  const fields = [
    { id: 'date', label: 'Ngày', type: 'date' as const, value: (t: CashTransactionItem) => t.occurredOn },
    { id: 'kind', label: 'Loại giao dịch', value: (t: CashTransactionItem) => CASH_TRANSACTION_KIND_LABELS[t.kind] },
    { id: 'facility', label: 'Cơ sở', value: (t: CashTransactionItem) => t.facilityName },
    { id: 'room', label: 'Phòng', value: (t: CashTransactionItem) => t.roomCode },
    { id: 'person', label: 'Nhân viên', value: (t: CashTransactionItem) => t.advancedByName },
    { id: 'guest', label: 'Khách', value: (t: CashTransactionItem) => t.guestName },
    { id: 'note', label: 'Ghi chú', value: (t: CashTransactionItem) => t.note },
    { id: 'amount', label: 'Số tiền', type: 'number' as const, value: (t: CashTransactionItem) => t.amount },
  ]
  const { filtered: visibleTxs, controls: txControls, active: txActive } = useTableFilter(scopedTxs, fields)
  const { filtered: visibleAdvances, controls: advanceControls } = useTableFilter(scopedAdvances, fields)
  const { filtered: visibleBox, controls: boxControls } = useTableFilter(scopedBox, fields)
  const boxOrChangeCount = scopedBox.length

  const periodLabel = month === 'all' ? 'Toàn thời gian' : `Tháng ${month.slice(5)}/${month.slice(0, 4)}`

  const ledger = mergeChangeAdvances(visibleTxs)
  const advanceById = new Map(overview.advances.map((a) => [a.id, a]))
  /** Số tiền làm đổi tồn quỹ của một dòng sổ, tính cả khoản ứng đã gộp vào dòng. */
  const ledgerDelta = (t: CashTransactionItem) => {
    const advance = ledger.merged.get(t.id)
    return fundDeltaForTransaction(t) + (advance ? fundDeltaForTransaction(advance) : 0)
  }
  const advanceStatus = (a: CashTransactionItem) => {
    if (a.reimbursedAt) return `đã hoàn (${a.reimbursementMethod === 'cash_fund' ? 'từ quỹ' : 'ngoài quỹ'})`
    return a.payrollDisbursementId ? 'chờ chi lương' : 'chờ hoàn'
  }
  /** Dòng trạng thái của khoản ứng, hoặc của khoản thu đã thối. */
  const settlementNote = (t: CashTransactionItem) => {
    if (t.kind === 'staff_advance') {
      const status = advanceStatus(t)
      return `${status[0].toUpperCase()}${status.slice(1)}: ${t.advancedByName ?? 'NV'}`
    }
    if (t.kind !== 'cash_in' || t.changeDueAmount <= 0 || !t.changeReturnedAt) return null
    const amount = `${formatVND(t.changeDueAmount)}đ`
    const advance = t.changeReturnAdvanceTxId ? advanceById.get(t.changeReturnAdvanceTxId) : undefined
    if (advance) return `Thối ${amount}: ${advance.advancedByName ?? 'NV'} ứng, ${advanceStatus(advance)}`
    return `Đã thối ${amount} (${t.changeReturnMethod ? CHANGE_RETURN_METHOD_LABELS[t.changeReturnMethod] : ''})`
  }

  const placeFilters = (
    <>
      <FacilityFilter rooms={rooms} facilities={facilityOptions} />
      {showRoomFilter && <RoomFilter rooms={rooms} facilities={facilityOptions} />}
    </>
  )

  /**
   * `manage` (Sổ giao dịch): chỉ có "⋯" gồm Sửa, Xoá (Huỷ thối nằm trong hộp thoại Sửa).
   * Không `manage` (Chờ xử lý): một việc chính và "Chỉ nộp quỹ".
   */
  function renderRowActions(t: CashTransactionItem, manage: boolean) {
    const inBox = t.kind === 'cash_in' && t.fundStatus === 'in_box'
    const hasChange = t.kind === 'cash_in' && t.changeDueAmount > 0
    const owesChange = hasChange && !t.changeReturnedAt
    const items: RowMenuItem[] = []
    const add = (key: string, label: string, onSelect: () => void) =>
      items.push({ key, label, onSelect, disabled: pending })
    if (!manage && inBox && owesChange) add('collect', 'Chỉ nộp quỹ', () => openCollectBox(t, true))
    if (manage && !t.assetId && !t.purchaseId) {
      add('edit', 'Sửa', () => openEdit(t))
      if (mayDelete(t.facilityId))
        add('delete', 'Xoá', () => {
          ask({
            title: 'Xoá giao dịch này?',
            onConfirm: () => run(() => deleteCashTransactionAction(t.id), 'Đã xoá giao dịch'),
          })
        })
    }
    return (
      <div className="inline-flex items-center justify-end gap-1.5">
        {manage ? null : owesChange ? (
          <RowPrimaryButton onClick={() => openReturnChange(t)} disabled={pending}>
            {inBox ? 'Thối & nộp quỹ' : 'Thối tiền'}
          </RowPrimaryButton>
        ) : inBox ? (
          <RowPrimaryButton onClick={() => openCollectBox(t)} disabled={pending}>
            Nộp quỹ
          </RowPrimaryButton>
        ) : null}
        {items.length > 0 ? (
          <RowMoreMenu label={`Thao tác khác cho khoản ${formatVND(t.amount)}đ`} items={items} />
        ) : (
          // Giữ chỗ để nút chính các dòng thẳng hàng.
          <span className="size-8" />
        )}
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {confirmDialog}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-1">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-foreground">Quỹ tiền mặt</h1>
          <p className="text-sm text-muted-foreground max-md:hidden">
            Quỹ tiền mặt vận hành dùng chung cho cả dài hạn &amp; ngắn hạn — thu/chi theo toà, tiền trong hộp, nhân viên
            ứng và tiền dư khách.
          </p>
        </div>
        <AddMenu>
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
          {canReportShift && (
            <Button type="button" variant="outline" onClick={() => setShiftReportOpen(true)}>
              <Send className="mr-1.5 size-4" />
              Báo cuối ca
            </Button>
          )}
        </AddMenu>
      </div>

      {/* Dải tổng quan 1 khung */}
      <div
        data-stats
        className="grid grid-cols-2 divide-y divide-border/60 rounded-2xl border border-border/70 bg-card lg:grid-cols-4 lg:divide-x lg:divide-y-0"
      >
        <div className="p-4">
          <p className="text-[13px] text-muted-foreground">Tồn quỹ hiện tại</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums">{formatVND(summary.currentBalance)}đ</p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {summary.inBoxCount > 0
              ? `Đang trong hộp: ${formatVND(summary.inBoxTotal)}đ`
              : 'Tiền thực có trong quỹ chung'}
          </p>
        </div>
        <div className="p-4">
          <p className="text-[13px] text-muted-foreground">Thu đã vào quỹ</p>
          <p className="mt-1 text-2xl font-semibold text-emerald-700 tabular-nums">
            +{formatVND(summary.periodCashIn)}đ
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">{periodLabel}</p>
        </div>
        <div className="p-4">
          <p className="text-[13px] text-muted-foreground">Chi từ quỹ</p>
          <p className="mt-1 text-2xl font-semibold text-rose-700 tabular-nums">−{formatVND(summary.periodCashOut)}đ</p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {summary.pendingChangeCount > 0
              ? `Chưa thối khách: ${formatVND(summary.pendingChangeTotal)}đ`
              : periodLabel}
          </p>
        </div>
        <div className="p-4">
          <p className="text-[13px] text-muted-foreground">NV ứng chờ hoàn</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums">{formatVND(summary.pendingAdvanceTotal)}đ</p>
          <p className="mt-0.5 text-xs text-muted-foreground">{summary.pendingAdvanceCount} khoản chưa hoàn</p>
        </div>
      </div>

      <Msg error={error} ok={ok} />

      <Tabs defaultValue="ledger">
        <TabsList className="max-w-full justify-start overflow-x-auto">
          <TabsTrigger value="ledger">Sổ giao dịch</TabsTrigger>
          <TabsTrigger value="box-change">
            Chờ xử lý
            {boxOrChangeCount > 0 && (
              <Badge variant="secondary" className="ml-1.5">
                {boxOrChangeCount}
              </Badge>
            )}
          </TabsTrigger>
          <TabsTrigger value="advances">Nhân viên ứng</TabsTrigger>
          <TabsTrigger value="credits">Tiền dư khách</TabsTrigger>
        </TabsList>

        <TabsContent value="ledger" className="space-y-4 pt-2">
          <div data-filters className="flex flex-wrap items-center gap-2">
            <MonthField
              id="cash-month-filter"
              ariaLabel="Lọc theo tháng"
              value={month === 'all' ? '' : month}
              onValueChange={handleMonthChange}
              placeholder="Tất cả tháng"
              className="w-40"
            />
            {placeFilters}
            {txControls}
          </div>

          {summary.byFacility.length > 0 && (
            <details className="group overflow-hidden rounded-2xl border border-border/70 bg-card max-md:border-0 max-md:bg-transparent max-md:open:border max-md:open:bg-card">
              <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-2.5 text-[13px] font-medium text-muted-foreground group-open:border-b group-open:border-border/70 max-md:px-1 max-md:py-1 max-md:group-open:px-4 max-md:group-open:py-2.5 [&::-webkit-details-marker]:hidden">
                <ChevronRight className="size-4 transition-transform group-open:rotate-90" />
                Tổng hợp theo toà ({periodLabel})
              </summary>
              {txActive && (
                <p className="px-4 py-2 text-xs text-muted-foreground">
                  Tổng hợp theo toà phản ánh toàn bộ giao dịch của kỳ, không phụ thuộc bộ lọc bảng.
                </p>
              )}
              <div className="hidden lg:block">
                <table className="w-full text-sm">
                  <thead className="border-b border-border/70 bg-muted/20 text-left text-[13px] text-muted-foreground">
                    <tr>
                      <th className="px-4 py-2.5 font-medium">Toà / cơ sở</th>
                      <th className="px-4 py-2.5 text-right font-medium">Thu đã vào quỹ</th>
                      <th className="px-4 py-2.5 text-right font-medium">Chi từ quỹ</th>
                      <th className="px-4 py-2.5 text-right font-medium">NV ứng</th>
                      <th className="px-4 py-2.5 text-right font-medium">Chênh lệch quỹ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {summary.byFacility.map((f) => (
                      <tr key={f.facilityId} className="hover:bg-muted/20">
                        <td className="px-4 py-2.5 font-medium">
                          {f.facilityCode} — {f.facilityName}
                        </td>
                        <td className="px-4 py-2.5 text-right text-emerald-700 tabular-nums">
                          +{formatVND(f.cashIn)}đ
                        </td>
                        <td className="px-4 py-2.5 text-right text-rose-700 tabular-nums">−{formatVND(f.cashOut)}đ</td>
                        <td className="px-4 py-2.5 text-right text-muted-foreground tabular-nums">
                          {formatVND(f.staffAdvance)}đ
                        </td>
                        <td className="px-4 py-2.5 text-right font-semibold tabular-nums">
                          {f.netCash >= 0 ? '+' : ''}
                          {formatVND(f.netCash)}đ
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="divide-y divide-border/60 lg:hidden">
                {summary.byFacility.map((f) => (
                  <div key={f.facilityId} className="flex items-center justify-between gap-2 p-3.5 text-sm">
                    <div>
                      <div className="font-medium">
                        {f.facilityCode} — {f.facilityName}
                      </div>
                      <div className="text-xs text-muted-foreground tabular-nums">
                        Thu +{formatVND(f.cashIn)}đ · Chi −{formatVND(f.cashOut)}đ
                      </div>
                    </div>
                    <div className="font-semibold tabular-nums">
                      {f.netCash >= 0 ? '+' : ''}
                      {formatVND(f.netCash)}đ
                    </div>
                  </div>
                ))}
              </div>
            </details>
          )}

          {visibleTxs.length === 0 ? (
            <EmptyState title="Chưa có giao dịch nào phù hợp bộ lọc" />
          ) : (
            <div className="overflow-hidden rounded-2xl border border-border/70 bg-card">
              <div className="hidden overflow-x-auto lg:block">
                <table className="w-full min-w-[960px] text-sm">
                  <thead className="border-b border-border/70 bg-muted/30 text-left text-[13px] text-muted-foreground">
                    <tr>
                      <th className="w-px px-4 py-3 font-medium whitespace-nowrap">Ngày</th>
                      <th className="px-4 py-3 font-medium whitespace-nowrap">Loại</th>
                      <th className="min-w-[9.5rem] px-4 py-3 font-medium">Nội dung</th>
                      <th className="px-4 py-3 font-medium">Ghi chú</th>
                      <th className="px-4 py-3 font-medium whitespace-nowrap">Toà</th>
                      <th className="px-4 py-3 font-medium whitespace-nowrap">Phòng</th>
                      <th className="px-4 py-3 font-medium whitespace-nowrap">Người ghi</th>
                      <th className="px-4 py-3 text-right font-medium whitespace-nowrap">Số tiền</th>
                      <th className="px-4 py-3 text-right font-medium whitespace-nowrap">Biến động quỹ</th>
                      <th className="w-px px-4 py-3" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {ledger.rows.map((t) => {
                      const delta = ledgerDelta(t)
                      return (
                        <tr key={t.id} className="align-top hover:bg-muted/20">
                          <td className="px-4 py-3 whitespace-nowrap tabular-nums">{formatDateVN(t.occurredOn)}</td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <KindChip tx={t} />
                          </td>
                          <td className="min-w-[9.5rem] space-y-1 px-4 py-3">
                            <div className="font-medium">{t.categoryName ?? CASH_TRANSACTION_KIND_LABELS[t.kind]}</div>
                            {t.kind === 'cash_in' &&
                              (t.fundStatus === 'in_box' || (t.changeDueAmount > 0 && !t.changeReturnedAt)) && (
                                <div className="flex flex-wrap items-center gap-x-3 text-xs text-amber-800 tabular-nums">
                                  {t.fundStatus === 'in_box' && (
                                    <span className="flex items-center gap-1.5">
                                      <span className="size-1.5 rounded-full bg-amber-500" />
                                      Đang trong hộp
                                    </span>
                                  )}
                                  {t.changeDueAmount > 0 && !t.changeReturnedAt && (
                                    <span className="flex items-center gap-1.5">
                                      <span className="size-1.5 rounded-full bg-amber-500" />
                                      Chưa thối {formatVND(t.changeDueAmount)}đ
                                    </span>
                                  )}
                                </div>
                              )}
                            {settlementNote(t) && (
                              <div className="text-xs text-foreground/80 tabular-nums">{settlementNote(t)}</div>
                            )}
                          </td>
                          <td className="min-w-[11rem] max-w-[20rem] px-4 py-3 text-xs text-muted-foreground">
                            <div className="flex flex-wrap items-center gap-x-1.5">
                              {(t.purchaseId ?? t.assetId) && canViewPurchases && PurchaseLink ? (
                                <PurchaseLink
                                  purchaseId={(t.purchaseId ?? t.assetId)!}
                                  label={t.note || 'Xem lô mua hàng'}
                                  facilities={facilities.map((f) => ({
                                    id: f.id,
                                    name: f.name,
                                    commonLocations: f.commonLocations,
                                  }))}
                                  rooms={rooms}
                                  canEdit={canEditPurchases}
                                  canDelete={canDeletePurchases}
                                />
                              ) : t.note ? (
                                <span>{t.note}</span>
                              ) : !t.incidentId ? (
                                <span aria-hidden>—</span>
                              ) : null}
                              {t.incidentId && IncidentLink && (
                                <IncidentLink
                                  id={t.incidentId}
                                  title={incidents.find((i) => i.id === t.incidentId)?.title ?? 'Xem sự cố'}
                                  className="text-xs text-primary hover:underline"
                                />
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap font-medium">{t.facilityCode ?? 'Quỹ chung'}</td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            {t.roomCode ? `P.${t.roomCode}` : <span className="text-muted-foreground">—</span>}
                            {t.guestName && <div className="text-xs text-muted-foreground">{t.guestName}</div>}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap text-muted-foreground">{t.recordedByName}</td>
                          <td className="px-4 py-3 text-right font-medium whitespace-nowrap tabular-nums">
                            {formatVND(t.amount)}đ
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap tabular-nums">
                            {delta > 0 ? (
                              <span className="text-emerald-700">+{formatVND(delta)}đ</span>
                            ) : delta < 0 ? (
                              <span className="text-rose-700">−{formatVND(Math.abs(delta))}đ</span>
                            ) : (
                              <span className="text-muted-foreground">0đ</span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">{renderRowActions(t, true)}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>

              <div className="divide-y divide-border/60 lg:hidden">
                {ledger.rows.map((t) => {
                  const delta = ledgerDelta(t)
                  return (
                    <div key={t.id} className="space-y-2 p-4">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-medium">{t.categoryName ?? CASH_TRANSACTION_KIND_LABELS[t.kind]}</div>
                          {(t.purchaseId ?? t.assetId) && canViewPurchases && PurchaseLink ? (
                            <PurchaseLink
                              purchaseId={(t.purchaseId ?? t.assetId)!}
                              label={t.note || 'Xem lô mua hàng'}
                              facilities={facilities.map((f) => ({
                                id: f.id,
                                name: f.name,
                                commonLocations: f.commonLocations,
                              }))}
                              rooms={rooms}
                              canEdit={canEditPurchases}
                              canDelete={canDeletePurchases}
                            />
                          ) : (
                            t.note && <div className="text-xs text-muted-foreground">{t.note}</div>
                          )}
                          <div className="text-xs text-muted-foreground tabular-nums">
                            {formatDateVN(t.occurredOn)} ·{' '}
                            {t.facilityCode
                              ? `${t.facilityCode}${t.roomCode ? ` · P.${t.roomCode}` : ''}`
                              : 'Quỹ chung'}
                            {t.guestName ? ` · ${t.guestName}` : ''}
                          </div>
                          {settlementNote(t) && (
                            <div className="text-xs text-muted-foreground tabular-nums">{settlementNote(t)}</div>
                          )}
                        </div>
                        <div className="text-right tabular-nums">
                          <div className="font-semibold">{formatVND(t.amount)}đ</div>
                          <div className="text-xs text-muted-foreground">
                            Quỹ:{' '}
                            {delta > 0 ? `+${formatVND(delta)}đ` : delta < 0 ? `−${formatVND(Math.abs(delta))}đ` : '0đ'}
                          </div>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap gap-1">
                          <KindChip tx={t} />
                          {t.kind === 'cash_in' && t.fundStatus === 'in_box' && (
                            <StatusChip tone="warn">Đang trong hộp</StatusChip>
                          )}
                          {t.kind === 'cash_in' && t.changeDueAmount > 0 && !t.changeReturnedAt && (
                            <StatusChip tone="warn">Chưa thối {formatVND(t.changeDueAmount)}đ</StatusChip>
                          )}
                        </div>
                        {renderRowActions(t, true)}
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}
        </TabsContent>

        <TabsContent value="box-change" className="space-y-4 pt-2">
          <div data-filters className="flex flex-wrap items-center gap-2">
            {placeFilters}
            {boxControls}
          </div>
          {visibleBox.length === 0 ? (
            <EmptyState title="Không có khoản nào đang trong hộp hoặc chưa thối tiền" />
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-border/70 bg-card">
              <div className="hidden lg:block">
                <table className="w-full min-w-[960px] text-sm">
                  <thead className="border-b border-border/70 bg-muted/30 text-left text-[13px] text-muted-foreground">
                    <tr>
                      <th className="px-4 py-3 font-medium whitespace-nowrap">Ngày</th>
                      <th className="px-4 py-3 font-medium whitespace-nowrap">Toà</th>
                      <th className="px-4 py-3 font-medium whitespace-nowrap">Phòng</th>
                      <th className="px-4 py-3 font-medium whitespace-nowrap">Khách</th>
                      <th className="min-w-[9.5rem] px-4 py-3 font-medium">Nội dung</th>
                      <th className="px-4 py-3 font-medium">Ghi chú</th>
                      <th className="px-4 py-3 text-right font-medium whitespace-nowrap">Khách đưa</th>
                      <th className="px-4 py-3 text-right font-medium whitespace-nowrap">Cần thối</th>
                      <th className="px-4 py-3 font-medium whitespace-nowrap">Tình trạng</th>
                      <th className="px-4 py-3" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {visibleBox.map((t) => (
                      <tr key={t.id} className="align-top hover:bg-muted/20">
                        <td className="px-4 py-3 whitespace-nowrap tabular-nums">{formatDateVN(t.occurredOn)}</td>
                        <td className="px-4 py-3 whitespace-nowrap font-medium">{t.facilityCode ?? 'Quỹ chung'}</td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          {t.roomCode ? `P.${t.roomCode}` : <span className="text-muted-foreground">—</span>}
                        </td>
                        <td className="px-4 py-3">{t.guestName ?? <span className="text-muted-foreground">—</span>}</td>
                        <td className="min-w-[9.5rem] px-4 py-3 font-medium">{t.categoryName ?? 'Thu tiền mặt'}</td>
                        <td className="max-w-[20rem] px-4 py-3 text-xs text-muted-foreground">
                          {t.note || <span aria-hidden>—</span>}
                        </td>
                        <td className="px-4 py-3 text-right font-medium whitespace-nowrap tabular-nums">
                          {formatVND(t.amount)}đ
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap tabular-nums">
                          {t.changeDueAmount > 0 ? `${formatVND(t.changeDueAmount)}đ` : '—'}
                        </td>
                        <td className="space-y-1 px-4 py-3">
                          {t.fundStatus === 'in_box' ? (
                            <StatusChip tone="warn">Chưa nộp vào quỹ</StatusChip>
                          ) : (
                            <StatusChip tone="ok">Đã vào quỹ</StatusChip>
                          )}
                          {t.changeDueAmount > 0 && !t.changeReturnedAt && (
                            <div>
                              <StatusChip tone="danger">Chưa thối khách</StatusChip>
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">{renderRowActions(t, false)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="divide-y divide-border/60 lg:hidden">
                {visibleBox.map((t) => (
                  <div key={t.id} className="space-y-2 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-medium">{t.categoryName ?? 'Thu tiền mặt'}</div>
                        <div className="text-xs text-muted-foreground tabular-nums">
                          {formatDateVN(t.occurredOn)} ·{' '}
                          {t.facilityCode ? `${t.facilityCode}${t.roomCode ? ` · P.${t.roomCode}` : ''}` : 'Quỹ chung'}
                          {t.guestName ? ` · ${t.guestName}` : ''}
                        </div>
                      </div>
                      <div className="text-right tabular-nums">
                        <div className="font-semibold">{formatVND(t.amount)}đ</div>
                        {t.changeDueAmount > 0 && (
                          <div className="text-xs text-muted-foreground">Thối: {formatVND(t.changeDueAmount)}đ</div>
                        )}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap gap-1">
                        {t.fundStatus === 'in_box' && <StatusChip tone="warn">Chưa nộp quỹ</StatusChip>}
                        {t.changeDueAmount > 0 && !t.changeReturnedAt && (
                          <StatusChip tone="danger">Chưa thối khách</StatusChip>
                        )}
                      </div>
                      {renderRowActions(t, false)}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </TabsContent>

        <TabsContent value="advances" className="space-y-4 pt-2">
          <div data-filters className="flex flex-wrap items-center gap-2">
            {placeFilters}
            {advanceControls}
            <div role="group" aria-label="Trạng thái hoàn" className="flex gap-1">
              {(
                [
                  ['pending', 'Chờ hoàn'],
                  ['reimbursed', 'Đã hoàn'],
                ] as const
              ).map(([value, label]) => (
                <Button
                  key={value}
                  type="button"
                  size="sm"
                  className="h-9"
                  variant={advanceFilter === value ? 'default' : 'outline'}
                  aria-pressed={advanceFilter === value}
                  onClick={() => setAdvanceFilter(value)}
                >
                  {label}
                </Button>
              ))}
            </div>
          </div>

          {visibleAdvances.length === 0 ? (
            <EmptyState title="Không có khoản nhân viên ứng tiền nào trong mục này" />
          ) : (
            <AdvancesList
              advances={visibleAdvances}
              pending={pending}
              onReimburse={openReimburse}
              onUndo={(id) => run(() => undoReimburseStaffAdvanceAction(id), 'Đã huỷ hoàn tiền')}
            />
          )}
        </TabsContent>

        <TabsContent value="credits" className="space-y-4 pt-2">
          <GuestCreditsSection
            placeFilters={placeFilters}
            credits={credits}
            stays={stays}
            facilities={facilities}
            selectedToa={selectedToa}
            selectedPhong={selectedPhong}
            deleteFacilityIds={deleteFacilityIds}
            canDeleteGlobal={canDeleteGlobal}
          />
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
        incidents={incidents}
        purchases={purchases}
        onSpendPurchase={onSpendPurchase}
        linkHistory={linkHistory}
        fundBalance={summary.currentBalance}
      />

      <ReimburseDialog
        key={`reimburse-${reimburseTarget.key}`}
        open={reimburseTarget.open}
        onOpenChange={(open) => setReimburseTarget((prev) => ({ ...prev, open }))}
        advances={reimburseTarget.advances}
      />

      <CollectBoxDialog
        key={`collect-${collectTarget.key}`}
        open={collectTarget.open}
        onOpenChange={(open) => setCollectTarget((prev) => ({ ...prev, open }))}
        tx={collectTarget.tx}
        onlyCollect={collectTarget.onlyCollect}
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

      <ShiftReportDialog
        open={shiftReportOpen}
        onOpenChange={setShiftReportOpen}
        bookBalance={summary.currentBalance}
        inBoxTotal={summary.inBoxTotal}
      />
    </div>
  )
}
