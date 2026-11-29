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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { Msg, useRun } from '@/components/use-run'
import { todayVN } from '@/domain/dates'
import { formatVND } from '@/domain/money'
import type { CashFundStatus, CashTransactionKind } from '../../domain/constants'
import {
  createCashTransactionAction,
  returnCashChangeAction,
  updateCashTransactionAction,
} from '../../server/cash-fund/actions'
import type { CashCategoryRow, CashFundStaffItem, CashTransactionItem } from '../../server/cash-fund/service'
import type { ActiveStayForHousekeeping } from '../../server/housekeeping/service'

export type CashDialogMode = 'in' | 'out' | 'fund'

/** Sự cố có thể gắn vào khoản chi Sửa chữa. */
export type CashIncidentOption = { id: string; title: string; facilityId: string }
/** Món hàng đang mua có thể gắn vào khoản chi Mua sắm. */
export type CashPurchaseOption = { assetId: string; label: string; facilityId: string; remaining: number }
/** Chi cho món hàng: do trang ghép từ module Mua hàng (server action), vì quỹ không phụ thuộc module đó. */
export type SpendOnPurchaseFn = (input: {
  assetId: string
  purchaseKind: 'deposit' | 'payment'
  amount: number
  occurredOn: string
  note: string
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
}) {
  const { pending, error, ok, run } = useRun()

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
  const [advancedByUserId, setAdvancedByUserId] = useState<string>(() => editing?.advancedByUserId ?? currentUserId)
  const [fundStatus, setFundStatus] = useState<CashFundStatus>(() => editing?.fundStatus ?? 'in_fund')
  // Khách đưa 500, thực thu 440 → thối 60: nhập số thực thu, tiền thối tự tính.
  const [netAmount, setNetAmount] = useState<string>(() =>
    editing && editing.changeDueAmount > 0 ? String(editing.amount - editing.changeDueAmount) : '',
  )
  const [note, setNote] = useState(() => editing?.note ?? '')
  const [incidentId, setIncidentId] = useState<string>(() => editing?.incidentId ?? '')
  const [purchaseAssetId, setPurchaseAssetId] = useState<string>('')
  const [purchaseKind, setPurchaseKind] = useState<'deposit' | 'payment'>('deposit')
  // Khoản thu có tiền thối: ghi luôn đã thối, hoặc nhân viên ứng túi, hoặc để ghi sau.
  const [changeMode, setChangeMode] = useState<'done' | 'staff' | 'later'>('done')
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
  const wantsIncident = kind === 'cash_out' && linkType === 'incident'
  const wantsPurchase = kind === 'cash_out' && linkType === 'purchase' && !editing
  const facilityIncidents = incidents.filter((i) => !facilityId || i.facilityId === facilityId)
  const facilityPurchases = purchases.filter((p) => !facilityId || p.facilityId === facilityId)

  const facilityRooms = rooms.filter((r) => r.facilityId === facilityId)
  const facilityStays = stays.filter((s) => s.facilityId === null || s.facilityId === facilityId)

  const facilityItems = [
    ...(isFundOp ? [{ value: '__none__', label: 'Quỹ chung (không gắn toà)' }] : []),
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
  const categoryItems = availableCategories.map((c) => ({
    value: c.id,
    label: c.isActive ? c.name : `${c.name} (ngừng dùng)`,
  }))
  const staffItems = staff.map((u) => ({
    value: u.id,
    label: u.fullName,
  }))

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
      advancedByUserId: kind === 'staff_advance' ? advancedByUserId || currentUserId : null,
      fundStatus: kind === 'cash_in' ? fundStatus : 'in_fund',
      changeDueAmount: kind === 'cash_in' ? changeDue : 0,
      note,
    }
    if (wantsPurchase) {
      run(async () => {
        if (!onSpendPurchase || !purchaseAssetId) return { ok: false, error: 'Chọn món hàng cần chi' }
        const res = await onSpendPurchase({
          assetId: purchaseAssetId,
          purchaseKind,
          amount: payload.amount,
          occurredOn,
          note,
        })
        if (res.ok) onOpenChange(false)
        return res
      })
      return
    }
    if (overNet) return
    run(async () => {
      const res = editing
        ? await updateCashTransactionAction(editing.id, payload)
        : await createCashTransactionAction(payload)
      if (res.ok && !editing && kind === 'cash_in' && changeDue > 0 && changeMode !== 'later') {
        const ret = await returnCashChangeAction(
          res.data.id,
          changeMode === 'staff'
            ? { method: 'staff_advance', staffUserId: changeStaffId }
            : { method: fundStatus === 'in_box' ? 'from_box' : 'cash_fund' },
        )
        if (!ret.ok) return { ok: false, error: `Đã ghi khoản thu nhưng chưa ghi được khoản thối: ${ret.error}` }
      }
      if (res.ok) onOpenChange(false)
      return res
    })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {isFundOp
              ? 'Điều chỉnh tiền mặt thực tế trong quỹ chung.'
              : 'Ghi nhận theo toà và cập nhật vào quỹ tiền mặt chung.'}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {/* Khoản đã ghi ở form Chi chắc chắn là chi từ quỹ; chỉ khi sửa khoản ứng cũ mới còn chọn nguồn. */}
          {mode === 'out' && editing?.kind === 'staff_advance' && (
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
                  Rút / nộp quỹ (−)
                </Button>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="cash-amount">{kind === 'cash_in' ? 'Khách đưa (VND)' : 'Số tiền (VND)'}</Label>
              <MoneyInput id="cash-amount" placeholder="0" value={amount} onValueChange={setAmount} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cash-date">Ngày phát sinh</Label>
              <DateField id="cash-date" value={occurredOn} onValueChange={setOccurredOn} />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="cash-facility">{isFundOp ? 'Toà / cơ sở (tuỳ chọn)' : 'Toà / cơ sở'}</Label>
            <Select
              value={facilityId || (isFundOp ? '__none__' : '')}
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
            <>
              <div className="space-y-1.5">
                <Label htmlFor="cash-category">{kind === 'cash_in' ? 'Nội dung thu' : 'Nội dung chi'}</Label>
                <Select value={effectiveCategoryId} onValueChange={(v) => v && setCategoryId(v)} items={categoryItems}>
                  <SelectTrigger id="cash-category" className="w-full">
                    <SelectValue placeholder="Chọn nội dung" />
                  </SelectTrigger>
                  <SelectContent>
                    {categoryItems.map((it) => (
                      <SelectItem key={it.value} value={it.value}>
                        {it.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {wantsIncident && (
                <div className="space-y-1.5">
                  <Label htmlFor="cash-incident">Sự cố đang sửa (tuỳ chọn)</Label>
                  <Select
                    value={incidentId || '__none__'}
                    onValueChange={(v) => setIncidentId(!v || v === '__none__' ? '' : v)}
                    items={[
                      { value: '__none__', label: 'Không gắn sự cố' },
                      ...facilityIncidents.map((i) => ({ value: i.id, label: i.title })),
                    ]}
                  >
                    <SelectTrigger id="cash-incident" className="w-full">
                      <SelectValue placeholder="Chọn sự cố" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none__">Không gắn sự cố</SelectItem>
                      {facilityIncidents.map((i) => (
                        <SelectItem key={i.id} value={i.id}>
                          {i.title}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}

              {wantsPurchase && (
                <div className="space-y-3 rounded-xl border border-border/70 bg-muted/30 p-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="cash-purchase">Món hàng</Label>
                    {facilityPurchases.length === 0 ? (
                      <p className="text-xs text-muted-foreground">
                        Chưa có món cần mua ở toà này. Thêm món ở màn Mua hàng rồi chi tiền tại đây.
                      </p>
                    ) : (
                      <Select
                        value={purchaseAssetId}
                        onValueChange={(v) => v && setPurchaseAssetId(v)}
                        items={facilityPurchases.map((p) => ({ value: p.assetId, label: p.label }))}
                      >
                        <SelectTrigger id="cash-purchase" className="w-full">
                          <SelectValue placeholder="Chọn món hàng" />
                        </SelectTrigger>
                        <SelectContent>
                          {facilityPurchases.map((p) => (
                            <SelectItem key={p.assetId} value={p.assetId}>
                              {p.label}
                              {p.remaining > 0 ? ` · còn thiếu ${formatVND(p.remaining)}đ` : ''}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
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
                      <p className="text-sm tabular-nums">
                        Khách đưa <strong>{formatVND(Number(amount))}đ</strong> − thực thu{' '}
                        <strong>{formatVND(Number(netAmount))}đ</strong> = thối lại khách{' '}
                        <strong>{formatVND(changeDue)}đ</strong>
                      </p>
                      {editing ? (
                        <p className="text-xs text-muted-foreground">
                          {editing.changeReturnedAt
                            ? 'Đã thối cho khách. Muốn đổi số tiền thối thì huỷ thối tiền trước.'
                            : 'Chưa thối. Ghi thối ở danh sách Tiền thối chờ xử lý.'}
                        </p>
                      ) : (
                        <>
                          <div className="grid gap-2 sm:grid-cols-3" role="group" aria-label="Tình trạng thối tiền">
                            {(
                              [
                                ['done', 'Đã thối khách rồi'],
                                ['staff', 'Nhân viên ứng túi thối'],
                                ['later', 'Chưa thối, ghi sau'],
                              ] as const
                            ).map(([v, label]) => (
                              <Button
                                key={v}
                                type="button"
                                size="sm"
                                variant={changeMode === v ? 'default' : 'outline'}
                                aria-pressed={changeMode === v}
                                onClick={() => setChangeMode(v)}
                              >
                                {label}
                              </Button>
                            ))}
                          </div>
                          {changeMode === 'done' && (
                            <p className="text-xs text-muted-foreground">
                              Ghi luôn khoản thối {formatVND(changeDue)}đ{' '}
                              {fundStatus === 'in_box' ? 'trừ vào tiền trong hộp' : 'trừ vào quỹ'}, không phải ghi thêm
                              lần nữa.
                            </p>
                          )}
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

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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
