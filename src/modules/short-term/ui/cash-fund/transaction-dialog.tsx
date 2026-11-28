'use client'

import { useState } from 'react'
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
import { createCashTransactionAction, updateCashTransactionAction } from '../../server/cash-fund/actions'
import type { CashCategoryRow, CashFundStaffItem, CashTransactionItem } from '../../server/cash-fund/service'
import type { ActiveStayForHousekeeping } from '../../server/housekeeping/service'

export type CashDialogMode = 'in' | 'out' | 'fund'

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
  const [changeDueAmount, setChangeDueAmount] = useState<string>(() =>
    editing && editing.changeDueAmount > 0 ? String(editing.changeDueAmount) : '',
  )
  const [note, setNote] = useState(() => editing?.note ?? '')

  const isFundOp = kind === 'fund_topup' || kind === 'fund_withdraw'
  const expectedDir = kind === 'cash_in' ? 'in' : 'out'
  const availableCategories = categories.filter(
    (c) => c.direction === expectedDir && (c.isActive || c.id === editing?.categoryId),
  )

  const effectiveCategoryId = availableCategories.some((c) => c.id === categoryId)
    ? categoryId
    : (availableCategories[0]?.id ?? '')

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
    const parsedChange = Number(changeDueAmount)
    const payload = {
      kind,
      amount: Number.isFinite(parsedAmount) ? parsedAmount : 0,
      occurredOn,
      facilityId: facilityId || null,
      roomId: isFundOp ? null : roomId || null,
      stayId: isFundOp ? null : stayId || null,
      categoryId: isFundOp ? null : effectiveCategoryId || null,
      advancedByUserId: kind === 'staff_advance' ? advancedByUserId || currentUserId : null,
      fundStatus: kind === 'cash_in' ? fundStatus : 'in_fund',
      changeDueAmount: kind === 'cash_in' && Number.isFinite(parsedChange) ? parsedChange : 0,
      note,
    }
    run(async () => {
      const res = editing
        ? await updateCashTransactionAction(editing.id, payload)
        : await createCashTransactionAction(payload)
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
          {mode === 'out' && (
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
              {kind === 'cash_in' && (
                <div className="space-y-3 rounded-xl border border-border/70 bg-muted/30 p-3">
                  <div className="space-y-1.5">
                    <Label>Tiền đang ở đâu</Label>
                    <div className="grid grid-cols-2 gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant={fundStatus === 'in_fund' ? 'default' : 'outline'}
                        onClick={() => setFundStatus('in_fund')}
                      >
                        Đã bỏ vào quỹ
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant={fundStatus === 'in_box' ? 'default' : 'outline'}
                        onClick={() => setFundStatus('in_box')}
                      >
                        Đang trong hộp
                      </Button>
                    </div>
                    {fundStatus === 'in_box' && (
                      <p className="text-xs text-muted-foreground">
                        Khách đã thanh toán nhưng chưa cộng vào tồn quỹ cho đến khi nhân viên xác nhận Nộp vào quỹ.
                      </p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="cash-change-due">Tiền cần thối lại khách (tuỳ chọn)</Label>
                    <MoneyInput
                      id="cash-change-due"
                      placeholder="0 (để trống nếu khách đưa đủ)"
                      disabled={!!editing?.changeReturnedAt}
                      value={changeDueAmount}
                      onValueChange={setChangeDueAmount}
                    />
                    {Number(changeDueAmount) > 0 && Number(amount) > Number(changeDueAmount) && (
                      <p className="text-xs text-muted-foreground">
                        Thực thu dự kiến sau khi thối: {formatVND(Number(amount) - Number(changeDueAmount))}đ
                      </p>
                    )}
                  </div>
                </div>
              )}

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
              <Label htmlFor="cash-amount">Số tiền (VND)</Label>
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

              {kind === 'cash_in' && (
                <div className="space-y-3 rounded-xl border border-border/70 bg-muted/30 p-3">
                  <div className="space-y-1.5">
                    <Label>Tiền đang ở đâu</Label>
                    <div className="grid grid-cols-2 gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant={fundStatus === 'in_fund' ? 'default' : 'outline'}
                        onClick={() => setFundStatus('in_fund')}
                      >
                        Đã bỏ vào quỹ
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant={fundStatus === 'in_box' ? 'default' : 'outline'}
                        onClick={() => setFundStatus('in_box')}
                      >
                        Đang trong hộp
                      </Button>
                    </div>
                    {fundStatus === 'in_box' && (
                      <p className="text-xs text-muted-foreground">
                        Khách đã thanh toán nhưng chưa cộng vào tồn quỹ cho đến khi nhân viên xác nhận Nộp vào quỹ.
                      </p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="cash-change-due">Tiền cần thối lại khách (tuỳ chọn)</Label>
                    <MoneyInput
                      id="cash-change-due"
                      placeholder="0 (để trống nếu khách đưa đủ)"
                      disabled={!!editing?.changeReturnedAt}
                      value={changeDueAmount}
                      onValueChange={setChangeDueAmount}
                    />
                    {Number(changeDueAmount) > 0 && Number(amount) > Number(changeDueAmount) && (
                      <p className="text-xs text-muted-foreground">
                        Thực thu dự kiến sau khi thối: {formatVND(Number(amount) - Number(changeDueAmount))}đ
                      </p>
                    )}
                  </div>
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
