'use client'

import { useId, useState } from 'react'
import { DateField } from '@/components/date-field'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { MoneyInput } from '@/components/ui/money-input'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { Msg, useRun } from '@/components/use-run'
import { todayVN } from '@/domain/dates'
import { formatVND } from '@/domain/money'
import type { CashFundStatus, CashTransactionKind } from '../../domain/constants'
import {
  createCashTransactionAction,
  returnCashChangeAction,
  undoReturnCashChangeAction,
  updateCashTransactionAction,
} from '../../server/cash-fund/actions'
import { splitStaffRef, staffRef } from '../../domain/staff-ref'
import type { CashCategoryRow, CashFundStaffItem, CashTransactionItem } from '../../server/cash-fund/service'
import type { ActiveStayForHousekeeping } from '../../server/housekeeping/service'
import { LinkPickerField, type LinkPickerHistoryItem } from './link-picker-dialog'

export type CashDialogMode = 'in' | 'out' | 'fund'

/** Sự cố có thể gắn vào khoản chi Sửa chữa. */
export type CashIncidentOption = {
  id: string
  title: string
  facilityId: string
  roomId: string | null
  assigneeId: string | null
  /** Nhãn trạng thái đã dịch. */
  status: string
  /** Liên hệ (thợ, nhà cung cấp…) đã gắn vào sự cố. */
  contacts: { id: string; name: string }[]
}
/** Lô mua hàng đang mở có thể gắn vào khoản chi Mua sắm. */
export type CashPurchaseOption = {
  purchaseId: string
  label: string
  facilityId: string | null
  roomId: string | null
  remaining: number
}
/** Chi cho lô mua hàng: do trang ghép từ module Mua hàng (server action), vì quỹ không phụ thuộc module đó. */
export type SpendOnPurchaseFn = (input: {
  purchaseId: string
  purchaseKind: 'deposit' | 'payment'
  amount: number
  occurredOn: string
  note: string
  /** Chỉ có khi nhân viên ứng tiền trả trước. */
  advancedByUserId?: string | null
  advancedByEmployeeId?: string | null
}) => Promise<{ ok: boolean; error?: string }>

type FacilityOpt = { id: string; code: string; name: string }
type RoomOpt = { id: string; code: string; facilityId: string }

function defaultKindForMode(mode: CashDialogMode, editing?: CashTransactionItem | null): CashTransactionKind {
  if (editing) return editing.kind
  if (mode === 'in') return 'cash_in'
  if (mode === 'out') return 'cash_out'
  return 'fund_topup'
}

export function TransactionDialog({
  open,
  onOpenChange,
  mode,
  editing,
  facilities,
  rooms,
  stays,
  categories,
  staff,
  currentUserId,
  incidents = [],
  purchases = [],
  onSpendPurchase,
  linkHistory = {},
  fundBalance,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  mode: CashDialogMode
  editing: CashTransactionItem | null
  facilities: FacilityOpt[]
  rooms: RoomOpt[]
  stays: ActiveStayForHousekeeping[]
  categories: CashCategoryRow[]
  staff: CashFundStaffItem[]
  currentUserId: string
  incidents?: CashIncidentOption[]
  purchases?: CashPurchaseOption[]
  onSpendPurchase?: SpendOnPurchaseFn
  /** Các lần chi đã gắn, theo id sự cố hoặc id tài sản của món hàng. */
  linkHistory?: Record<string, LinkPickerHistoryItem[]>
  /** Số dư quỹ hiện tại: mức tối đa có thể rút. */
  fundBalance?: number
}) {
  const { pending, error, ok, run } = useRun()
  // Khoản thu đã ghi mà bước thối tiền lỗi: bấm lưu lại chỉ thử lại bước thối, không ghi thêm khoản thu
  const [savedTxId, setSavedTxId] = useState<string | null>(null)

  const initialKind = defaultKindForMode(mode, editing)
  const [kind, setKind] = useState<CashTransactionKind>(initialKind)
  const [amount, setAmount] = useState(() => (editing ? String(editing.amount) : ''))
  const [occurredOn, setOccurredOn] = useState(() => editing?.occurredOn ?? todayVN())
  const [facilityId, setFacilityId] = useState<string>(
    () =>
      editing?.facilityId ??
      (initialKind === 'fund_topup' || initialKind === 'fund_withdraw' ? '' : (facilities[0]?.id ?? '')),
  )
  const [roomId, setRoomId] = useState<string>(() => editing?.roomId ?? '')
  const [stayId, setStayId] = useState<string>(() => editing?.stayId ?? '')
  const [categoryId, setCategoryId] = useState<string>(() => editing?.categoryId ?? '')
  const [advancedByUserId, setAdvancedByUserId] = useState<string>(
    () => staffRef(editing?.advancedByUserId, editing?.advancedByEmployeeId) || currentUserId,
  )
  const [fundStatus, setFundStatus] = useState<CashFundStatus>(() => editing?.fundStatus ?? 'in_fund')
  // Khách đưa 500, thực thu 440 → thối 60: nhập số thực thu, tiền thối tự tính.
  const [netAmount, setNetAmount] = useState<string>(() =>
    editing && editing.changeDueAmount > 0 ? String(editing.amount - editing.changeDueAmount) : '',
  )
  const [note, setNote] = useState(() => editing?.note ?? '')
  const [incidentId, setIncidentId] = useState<string>(() => editing?.incidentId ?? '')
  const [purchaseId, setPurchaseId] = useState<string>('')
  const [purchaseKind, setPurchaseKind] = useState<'deposit' | 'payment'>('deposit')
  // Khoản thu có tiền thối: ghi luôn đã thối, hoặc nhân viên ứng túi, hoặc để ghi sau.
  const [changeMode, setChangeMode] = useState<'done' | 'staff' | 'later'>(editing ? 'later' : 'done')
  const [changeStaffId, setChangeStaffId] = useState<string>(currentUserId)

  const isFundOp = kind === 'fund_topup' || kind === 'fund_withdraw'
  const expectedDir = kind === 'cash_in' ? 'in' : 'out'
  const availableCategories = categories.filter(
    (c) => c.direction === expectedDir && (c.isActive || c.id === editing?.categoryId),
  )

  const effectiveCategoryId = availableCategories.some((c) => c.id === categoryId)
    ? categoryId
    : (availableCategories[0]?.id ?? '')

  const givenAmount = Number(amount)
  const netValue = netAmount === '' ? givenAmount : Number(netAmount)
  const overNet = kind === 'cash_in' && netAmount !== '' && netValue > givenAmount
  const changeDue = kind === 'cash_in' && netAmount !== '' && netValue < givenAmount ? givenAmount - netValue : 0
  const linkType = categories.find((c) => c.id === effectiveCategoryId)?.linkType ?? null
  const isSpend = kind === 'cash_out' || kind === 'staff_advance'
  const wantsIncident = isSpend && linkType === 'incident'
  const wantsPurchase = isSpend && linkType === 'purchase' && !editing

  const facilityRooms = rooms.filter((r) => r.facilityId === facilityId)
  const facilityStays = stays.filter((s) => s.facilityId === null || s.facilityId === facilityId)

  const facilityItems = [
    { value: '__none__', label: 'Quỹ chung (không gắn toà)' },
    ...facilities.map((f) => ({ value: f.id, label: `${f.code} — ${f.name}` })),
  ]
  const roomItems = [
    { value: '__none__', label: 'Không gắn phòng' },
    ...facilityRooms.map((r) => ({ value: r.id, label: `Phòng ${r.code}` })),
  ]
  const stayItems = [
    { value: '__none__', label: 'Không gắn khách' },
    ...facilityStays.map((s) => ({
      value: s.id,
      label: `${s.guestName}${s.guestContact ? ` · ${s.guestContact}` : ''}`,
    })),
  ]
  const linkedCategories = availableCategories.filter((c) => c.linkType !== null)
  const customCategories = availableCategories.filter((c) => c.linkType === null)
  const catLabel = (c: (typeof availableCategories)[number]) => (c.isActive ? c.name : `${c.name} (ngừng dùng)`)
  const categoryItems = availableCategories.map((c) => ({
    value: c.id,
    label: catLabel(c),
  }))
  const staffItems = staff.map((u) => ({
    value: u.id,
    label: u.fullName,
  }))
  // Người ứng đã nghỉ việc vẫn phải hiện tên khi sửa khoản cũ.
  const editingRef = staffRef(editing?.advancedByUserId, editing?.advancedByEmployeeId)
  if (editingRef && !staffItems.some((item) => item.value === editingRef))
    staffItems.push({ value: editingRef, label: editing?.advancedByName ?? 'Nhân viên' })

  // Đang sửa một khoản rút thì số dư hiện tại đã trừ khoản đó: cộng lại để ra mức tối đa.
  const maxWithdraw =
    fundBalance === undefined
      ? null
      : Math.max(0, fundBalance + (editing?.kind === 'fund_withdraw' ? Number(editing.amount) : 0))
  const title = editing
    ? 'Sửa giao dịch quỹ tiền mặt'
    : mode === 'in'
      ? 'Thu tiền mặt ngắn hạn'
      : mode === 'out'
        ? 'Chi tiền mặt ngắn hạn'
        : 'Nạp / Rút quỹ tiền mặt'

  function handleFacilityChange(nextId: string) {
    const resolved = nextId === '__none__' ? '' : nextId
    setFacilityId(resolved)
    setRoomId('')
    const currentStay = stays.find((s) => s.id === stayId)
    if (currentStay && currentStay.facilityId !== null && currentStay.facilityId !== resolved) {
      setStayId('')
    }
  }

  function handleStayChange(nextStayId: string) {
    const resolved = nextStayId === '__none__' ? '' : nextStayId
    setStayId(resolved)
    if (resolved) {
      const st = facilityStays.find((s) => s.id === resolved)
      if (st?.roomId && st.facilityId === facilityId) setRoomId(st.roomId)
    }
  }

  function handleSubmit() {
    const parsedAmount = Number(amount)
    const payload = {
      kind,
      amount: Number.isFinite(parsedAmount) ? parsedAmount : 0,
      occurredOn,
      facilityId: facilityId || null,
      roomId: isFundOp ? null : roomId || null,
      stayId: isFundOp ? null : stayId || null,
      categoryId: isFundOp ? null : effectiveCategoryId || null,
      incidentId: wantsIncident ? incidentId || null : null,
      advancedByUserId: kind === 'staff_advance' ? splitStaffRef(advancedByUserId || currentUserId).userId : null,
      advancedByEmployeeId: kind === 'staff_advance' ? splitStaffRef(advancedByUserId).employeeId : null,
      fundStatus: kind === 'cash_in' ? fundStatus : 'in_fund',
      changeDueAmount: kind === 'cash_in' ? changeDue : 0,
      note,
    }
    if (wantsPurchase) {
      run(async () => {
        if (!onSpendPurchase || !purchaseId) return { ok: false, error: 'Chọn lô mua hàng cần chi' }
        const res = await onSpendPurchase({
          purchaseId,
          purchaseKind,
          amount: payload.amount,
          occurredOn,
          note,
          advancedByUserId: payload.advancedByUserId,
          advancedByEmployeeId: payload.advancedByEmployeeId,
        })
        if (res.ok) onOpenChange(false)
        return res
      })
      return
    }
    if (overNet) return
    run(async () => {
      let txId = savedTxId
      if (!txId) {
        const res = editing
          ? await updateCashTransactionAction(editing.id, payload)
          : await createCashTransactionAction(payload)
        if (!res.ok) return res
        txId = editing ? editing.id : res.data.id
      }
      if (txId && !editing?.changeReturnedAt && kind === 'cash_in' && changeDue > 0 && changeMode !== 'later') {
        const ret = await returnCashChangeAction(
          txId,
          changeMode === 'staff'
            ? {
                method: 'staff_advance',
                staffUserId: splitStaffRef(changeStaffId).userId,
                staffEmployeeId: splitStaffRef(changeStaffId).employeeId,
              }
            : { method: fundStatus === 'in_box' ? 'from_box' : 'cash_fund' },
        )
        if (!ret.ok) {
          setSavedTxId(txId)
          return {
            ok: false,
            error: `Đã ghi khoản thu nhưng chưa ghi được khoản thối: ${ret.error}. Bấm Lưu lần nữa để thử lại riêng bước thối tiền, hoặc đóng và ghi thối ở danh sách.`,
          }
        }
      }
      onOpenChange(false)
      return { ok: true }
    })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {isFundOp
              ? 'Điều chỉnh tiền mặt thực tế trong quỹ chung.'
              : 'Ghi nhận theo toà và cập nhật vào quỹ tiền mặt chung.'}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {/* Khoản mới hoặc khoản ứng cũ chọn được nguồn; khoản đã chi từ quỹ thì giữ nguyên. */}
          {mode === 'out' && (!editing || editing.kind === 'staff_advance') && (
            <div className="space-y-1.5">
              <Label>Nguồn tiền chi</Label>
              <div className="grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  variant={kind === 'cash_out' ? 'default' : 'outline'}
                  size="sm"
                  disabled={!!editing?.reimbursedAt}
                  onClick={() => setKind('cash_out')}
                >
                  Chi từ quỹ tiền mặt
                </Button>
                <Button
                  type="button"
                  variant={kind === 'staff_advance' ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => setKind('staff_advance')}
                >
                  Nhân viên ứng tiền
                </Button>
              </div>
              {kind === 'staff_advance' && (
                <p className="text-xs text-muted-foreground">
                  Khoản ứng không trừ vào số dư quỹ lúc phát sinh và sẽ vào danh sách Chờ hoàn cho nhân viên.
                </p>
              )}
            </div>
          )}

          {mode === 'fund' && (
            <div className="space-y-1.5">
              <Label>Loại điều chỉnh quỹ</Label>
              <div className="grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  variant={kind === 'fund_topup' ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => setKind('fund_topup')}
                >
                  Nạp thêm vào quỹ (+)
                </Button>
                <Button
                  type="button"
                  variant={kind === 'fund_withdraw' ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => setKind('fund_withdraw')}
                >
                  Rút khỏi quỹ (−)
                </Button>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="cash-amount">{kind === 'cash_in' ? 'Khách đưa (VND)' : 'Số tiền (VND)'}</Label>
              <MoneyInput id="cash-amount" placeholder="0" value={amount} onValueChange={setAmount} />
              {kind === 'fund_withdraw' && maxWithdraw !== null && (
                <p className={`text-xs ${Number(amount) > maxWithdraw ? 'text-destructive' : 'text-muted-foreground'}`}>
                  Tối đa có thể rút: <span className="font-medium tabular-nums">{formatVND(maxWithdraw)}đ</span>
                </p>
              )}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cash-date">Ngày phát sinh</Label>
              <DateField id="cash-date" value={occurredOn} onValueChange={setOccurredOn} />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="cash-facility">Toà / cơ sở (tuỳ chọn)</Label>
            <Select
              value={facilityId || '__none__'}
              onValueChange={(v) => v && handleFacilityChange(v)}
              items={facilityItems}
            >
              <SelectTrigger id="cash-facility" className="w-full">
                <SelectValue placeholder="Chọn toà / cơ sở" />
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

          {!isFundOp && (
            <div className="space-y-1.5">
              <Label htmlFor="cash-room">Phòng (tuỳ chọn)</Label>
              <Select
                value={roomId || '__none__'}
                onValueChange={(v) => v && setRoomId(v === '__none__' ? '' : v)}
                items={roomItems}
              >
                <SelectTrigger id="cash-room" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {roomItems.map((it) => (
                    <SelectItem key={it.value} value={it.value}>
                      {it.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          {!isFundOp && (
            <>
              <div className="space-y-1.5">
                <Label htmlFor="cash-category">{kind === 'cash_in' ? 'Nội dung thu' : 'Nội dung chi'}</Label>
                <Select value={effectiveCategoryId} onValueChange={(v) => v && setCategoryId(v)} items={categoryItems}>
                  <SelectTrigger id="cash-category" className="w-full">
                    <SelectValue placeholder="Chọn nội dung" />
                  </SelectTrigger>
                  <SelectContent>
                    {linkedCategories.length > 0 && (
                      <SelectGroup>
                        <SelectLabel>Nội dung có liên kết</SelectLabel>
                        {linkedCategories.map((c) => (
                          <SelectItem key={c.id} value={c.id}>
                            {catLabel(c)}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    )}
                    {customCategories.length > 0 && (
                      <SelectGroup>
                        <SelectLabel>Nội dung tự thêm</SelectLabel>
                        {customCategories.map((c) => (
                          <SelectItem key={c.id} value={c.id}>
                            {catLabel(c)}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    )}
                  </SelectContent>
                </Select>
              </div>

              {wantsIncident && (
                <div className="space-y-1.5">
                  <Label htmlFor="cash-incident">Sự cố đang sửa (tuỳ chọn)</Label>
                  <LinkPickerField
                    id="cash-incident"
                    title="Chọn sự cố đang sửa"
                    placeholder="Không gắn sự cố"
                    options={incidents.map((i) => ({
                      id: i.id,
                      label: i.title,
                      facilityId: i.facilityId,
                      roomId: i.roomId,
                      assigneeId: i.assigneeId,
                      status: i.status,
                      contacts: i.contacts,
                    }))}
                    facilities={facilities.map((f) => ({ id: f.id, name: f.name }))}
                    rooms={rooms.map((r) => ({ id: r.id, name: `Phòng ${r.code}`, facilityId: r.facilityId }))}
                    people={staff.map((u) => ({ id: u.id, name: u.fullName }))}
                    history={linkHistory}
                    value={incidentId}
                    onChange={setIncidentId}
                    noneLabel="Không gắn sự cố"
                    emptyText="Chưa có sự cố nào."
                  />
                </div>
              )}

              {wantsPurchase && (
                <div className="space-y-3 rounded-xl border border-border/70 bg-muted/30 p-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="cash-purchase">Món hàng</Label>
                    {purchases.length === 0 ? (
                      <p className="text-xs text-muted-foreground">
                        Chưa có món hàng nào. Thêm món ở màn Mua hàng rồi chi tiền tại đây.
                      </p>
                    ) : (
                      <LinkPickerField
                        id="cash-purchase"
                        title="Chọn lô mua hàng"
                        placeholder="Chọn lô mua hàng"
                        options={purchases.map((p) => ({
                          id: p.purchaseId,
                          label: p.label,
                          facilityId: p.facilityId ?? '',
                          roomId: p.roomId,
                          hint: p.remaining > 0 ? `Còn thiếu ${formatVND(p.remaining)}đ` : undefined,
                        }))}
                        facilities={facilities.map((f) => ({ id: f.id, name: f.name }))}
                        rooms={rooms.map((r) => ({ id: r.id, name: `Phòng ${r.code}`, facilityId: r.facilityId }))}
                        history={linkHistory}
                        value={purchaseId}
                        onChange={setPurchaseId}
                        emptyText="Chưa có lô mua hàng nào."
                      />
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2" role="group" aria-label="Loại khoản chi">
                    {(
                      [
                        ['deposit', 'Đặt cọc'],
                        ['payment', 'Thanh toán'],
                      ] as const
                    ).map(([v, label]) => (
                      <Button
                        key={v}
                        type="button"
                        size="sm"
                        variant={purchaseKind === v ? 'default' : 'outline'}
                        aria-pressed={purchaseKind === v}
                        onClick={() => setPurchaseKind(v)}
                      >
                        {label}
                      </Button>
                    ))}
                  </div>
                </div>
              )}

              {kind === 'cash_in' && (
                <div className="space-y-3 rounded-xl border border-border/70 bg-muted/30 p-3">
                  <FundStatusTicks value={fundStatus} onChange={setFundStatus} />

                  <div className="space-y-1.5">
                    <Label htmlFor="cash-net">Thực thu (tiền phòng, phụ thu…)</Label>
                    <MoneyInput
                      id="cash-net"
                      placeholder="Để trống nếu khách đưa đúng số"
                      disabled={!!editing?.changeReturnedAt}
                      value={netAmount}
                      onValueChange={setNetAmount}
                    />
                    {overNet && (
                      <p className="text-xs text-destructive">Thực thu không được lớn hơn số tiền khách đưa.</p>
                    )}
                  </div>

                  {changeDue > 0 && (
                    <div className="space-y-2.5 rounded-lg border border-border/70 bg-background p-3">
                      <dl className="grid grid-cols-3 divide-x divide-border/70 text-center tabular-nums">
                        <div className="px-2">
                          <dt className="text-xs text-muted-foreground">Khách đưa</dt>
                          <dd className="text-sm font-medium">{formatVND(Number(amount))}đ</dd>
                        </div>
                        <div className="px-2">
                          <dt className="text-xs text-muted-foreground">Thực thu</dt>
                          <dd className="text-sm font-medium">{formatVND(Number(netAmount))}đ</dd>
                        </div>
                        <div className="px-2">
                          <dt className="text-xs text-muted-foreground">Thối lại khách</dt>
                          <dd className="text-sm font-semibold text-primary">{formatVND(changeDue)}đ</dd>
                        </div>
                      </dl>
                      {editing?.changeReturnedAt ? (
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-xs text-muted-foreground">
                            Đã thối cho khách. Muốn đổi số tiền hoặc người ứng thì huỷ thối trước.
                          </p>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={pending}
                            onClick={() =>
                              run(async () => {
                                const res = await undoReturnCashChangeAction(editing.id)
                                if (res.ok) onOpenChange(false)
                                return res
                              })
                            }
                          >
                            Huỷ thối
                          </Button>
                        </div>
                      ) : (
                        <>
                          <div className="space-y-1.5" role="radiogroup" aria-label="Tình trạng thối tiền">
                            {(
                              [
                                [
                                  'done',
                                  'Đã thối khách rồi',
                                  fundStatus === 'in_box'
                                    ? 'Trừ luôn vào tiền trong hộp.'
                                    : 'Trừ luôn vào quỹ, không ghi thêm lần nữa.',
                                ],
                                ['staff', 'Nhân viên ứng tiền', 'Ghi khoản ứng, hoàn lại cho nhân viên sau.'],
                                ['later', 'Chưa thối, ghi sau', 'Giữ ở Tiền thối chờ xử lý.'],
                              ] as const
                            ).map(([v, label, hint]) => (
                              <button
                                key={v}
                                type="button"
                                role="radio"
                                aria-checked={changeMode === v}
                                onClick={() => setChangeMode(v)}
                                className={`flex w-full items-start gap-2.5 rounded-lg border px-3 py-2 text-left transition-colors focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none ${
                                  changeMode === v
                                    ? 'border-primary bg-primary/5'
                                    : 'border-border/70 hover:bg-muted/50'
                                }`}
                              >
                                <span
                                  className={`mt-0.5 size-4 shrink-0 rounded-full border-2 ${
                                    changeMode === v
                                      ? 'border-primary bg-primary shadow-[inset_0_0_0_2px_var(--background)]'
                                      : 'border-muted-foreground/40'
                                  }`}
                                />
                                <span>
                                  <span className="block text-sm font-medium">{label}</span>
                                  <span className="block text-xs text-muted-foreground">{hint}</span>
                                </span>
                              </button>
                            ))}
                          </div>
                          {changeMode === 'staff' && (
                            <div className="space-y-1.5">
                              <Select
                                value={changeStaffId}
                                onValueChange={(v) => v && setChangeStaffId(v)}
                                items={staffItems}
                              >
                                <SelectTrigger aria-label="Nhân viên ứng" className="w-full">
                                  <SelectValue placeholder="Chọn nhân viên" />
                                </SelectTrigger>
                                <SelectContent>
                                  {staffItems.map((it) => (
                                    <SelectItem key={it.value} value={it.value}>
                                      {it.label}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                              <p className="text-xs text-muted-foreground">
                                Khoản ứng gắn với khoản thu này và vào danh sách Chờ hoàn của nhân viên.
                              </p>
                            </div>
                          )}
                          {changeMode === 'later' && (
                            <p className="text-xs text-muted-foreground">
                              Khoản thối vào danh sách Tiền thối chờ xử lý để xác nhận sau.
                            </p>
                          )}
                        </>
                      )}
                    </div>
                  )}
                  {changeDue <= 0 && !editing?.changeReturnedAt && (
                    <p className="text-xs text-muted-foreground">
                      Nếu phải thối tiền cho khách, nhập Thực thu nhỏ hơn số khách đưa. Form sẽ hiện chỗ chọn đã thối,
                      nhân viên ứng túi thối hoặc ghi sau.
                    </p>
                  )}
                </div>
              )}

              {kind === 'staff_advance' && (
                <div className="space-y-1.5">
                  <Label htmlFor="cash-staff">Nhân viên đã ứng tiền</Label>
                  <Select
                    value={advancedByUserId}
                    onValueChange={(v) => v && setAdvancedByUserId(v)}
                    items={staffItems}
                  >
                    <SelectTrigger id="cash-staff" className="w-full">
                      <SelectValue placeholder="Chọn nhân viên" />
                    </SelectTrigger>
                    <SelectContent>
                      {staffItems.map((it) => (
                        <SelectItem key={it.value} value={it.value}>
                          {it.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}

              <div className="space-y-3">
                <div className="space-y-1.5">
                  <Label htmlFor="cash-stay">Khách ngắn hạn (tuỳ chọn)</Label>
                  <Select
                    value={stayId || '__none__'}
                    onValueChange={(v) => v && handleStayChange(v)}
                    items={stayItems}
                  >
                    <SelectTrigger id="cash-stay" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {stayItems.map((it) => (
                        <SelectItem key={it.value} value={it.value}>
                          {it.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="cash-note">Ghi chú</Label>
            <Textarea
              id="cash-note"
              rows={2}
              placeholder="Mô tả chi tiết giao dịch (nếu có)"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>

          <Msg error={error} ok={ok} />
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>
            Huỷ
          </Button>
          <Button type="button" disabled={pending} onClick={handleSubmit}>
            {editing ? 'Lưu thay đổi' : 'Lưu giao dịch'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Tiền đang ở đâu: hai lựa chọn dạng tick (chọn một), kèm giải thích ngắn để nhân viên không chọn nhầm. */
function FundStatusTicks({ value, onChange }: { value: CashFundStatus; onChange: (v: CashFundStatus) => void }) {
  const name = useId()
  const options = [
    { value: 'in_fund', label: 'Đã bỏ vào quỹ', hint: 'Cộng ngay vào tồn quỹ.' },
    {
      value: 'in_box',
      label: 'Đang trong hộp',
      hint: 'Chưa cộng vào tồn quỹ cho đến khi nhân viên xác nhận Nộp vào quỹ.',
    },
  ] as const
  return (
    <fieldset className="space-y-1.5">
      <legend className="text-sm font-medium">Tiền đang ở đâu</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {options.map((o) => (
          <label
            key={o.value}
            className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-border/80 bg-card p-2.5 has-[:checked]:border-primary has-[:checked]:bg-primary/5"
          >
            <input
              type="radio"
              name={name}
              className="mt-0.5"
              checked={value === o.value}
              onChange={() => onChange(o.value)}
            />
            <span className="space-y-0.5">
              <span className="block text-sm font-medium">{o.label}</span>
              <span className="block text-xs text-muted-foreground">{o.hint}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}
