'use client'

import { RowDeleteButton } from '@/components/row-actions'
import { DateField } from '@/components/date-field'
import { useRouter } from 'next/navigation'
import { useId, useRef, useState, useTransition } from 'react'
import { toast } from 'sonner'
import {
  CheckIcon as Check,
  CheckCircleIcon as CheckCircle2,
  StackSimpleIcon as Layers,
  PlusIcon as Plus,
} from '@phosphor-icons/react/ssr'
import { useTableFilter } from '@/components/list/table-filter'
import { Button } from '@/components/ui/button'
import { formatDateVN } from '@/domain/dates'
import { formatVND } from '@/domain/money'
import { MoneyInput } from '@/components/ui/money-input'
import { FeePickerDialog, type FeeOption } from '../contracts/fee-picker-dialog'
import { MeterReadingsPanel, type MeterPanel } from './meter-readings-panel'
import { feeLineFromType } from '../../domain/invoice-fee-line'
import { fullMonthCoefficient, monthsCoefficient } from '../../domain/proration'
import type { Proration } from '@/domain/types'
import {
  approveInvoiceAction,
  setInvoiceDueDateAction,
  setInvoiceNoteAction,
  updateInvoiceMeterReadingAction,
  updateInvoiceOpeningReadingAction,
  createInvoiceFromEditorAction,
  savePreviewMeterReadingAction,
  savePreviewOpeningReadingAction,
  updateLinesAction,
} from '../../server/invoices/actions'

type Line = {
  id?: string
  /** Thành tiền đã lưu; dòng hợp đồng giữ số này (đã nhân hệ số), dòng khác tính lại từ SL × đơn giá. */
  amount?: number
  type: string
  description: string
  quantity: number
  unitPrice: number
  meta: Record<string, unknown> | null
}

type EditorLine = Line & { unitPriceText: string }
/** Lưới một dòng hoá đơn: khoản | SL | đơn giá | thành tiền | xoá; dưới lg xếp thành hai tầng, không tràn ngang */
const LINE_GRID =
  'grid grid-cols-3 items-start gap-x-3 gap-y-2.5 px-4 lg:grid-cols-[minmax(0,1fr)_5.5rem_8.5rem_8rem_2rem]'
/** Dòng tiền phòng và phí hợp đồng lấy từ hợp đồng nên không sửa mô tả, SL, đơn giá và không xoá ở đây. */
/** Dòng "Tiền cọc còn thiếu" tính từ hợp đồng: không sửa mô tả, đơn giá, số lượng (xoá được nếu đã thu cọc riêng). */
const isDepositLine = (l: Line) => l.type === 'deposit'
/** Khoản chuyển từ hợp đồng cũ (chuyển phòng): số đã chốt, không sửa hoặc xoá trong hoá đơn */
const isTransferIn = (l: Line) =>
  (typeof l.meta?.sourceKey === 'string' && l.meta.sourceKey.startsWith('transfer:')) ||
  // Dòng "Chuyển sang hợp đồng mới" của hoá đơn thanh lý chuyển phòng: số cân bằng, tự tính
  l.meta?.transfer === true
const isLocked = (l: Line) => l.type === 'rent' || typeof l.meta?.leaseFeeId === 'string'
/** Phí ngoài hợp đồng thêm vào hoá đơn từ loại phí trong Cài đặt: mô tả cố định theo tên phí, có thời gian và hệ số riêng. */
const isAddedFee = (l: Line) =>
  l.type === 'one_off' && typeof l.meta?.feeTypeId === 'string' && typeof l.meta?.leaseFeeId !== 'string'
/** Dòng nhập tay ở bảng "Chi phí phát sinh" / "Giảm giá": loại adjustment có meta.kind. Giảm giá lưu số âm. */
const extraKind = (l: Line): 'surcharge' | 'discount' | null =>
  l.type === 'adjustment' && (l.meta?.kind === 'surcharge' || l.meta?.kind === 'discount')
    ? (l.meta.kind as 'surcharge' | 'discount')
    : null
const lineAmount = (l: Line) =>
  isLocked(l) && l.amount != null
    ? l.amount
    : Math.round(
        l.quantity * l.unitPrice * (isAddedFee(l) && typeof l.meta?.coefficient === 'number' ? l.meta.coefficient : 1),
      )

type AddFee = {
  feeTypes: FeeOption[]
  usedTypeIds: string[]
  facilityId: string
  /** Số người ở của hợp đồng: phí theo số người ở thêm vào hoá đơn lấy số này làm số lượng. */
  occupantsCount?: number
  renderCreateFee?: (p: { onCreated: (fee: FeeOption) => void }) => React.ReactNode
}

type Props = {
  /** Thông tin hoá đơn (mã, bên thuê, kỳ, các ô tổng); nút lưu, duyệt, xoá và hạn thanh toán nằm gọn ngay dưới. */
  header?: React.ReactNode
  /** Khối hiện giữa thông tin hoá đơn và bảng dòng (số lượng theo kỳ). */
  beforeLines?: React.ReactNode
  meterPanels?: MeterPanel[]
  addFee?: AddFee
  /** Có id: hoá đơn đã lưu. Không có id (newInvoice): bản xem trước, bấm Lưu thay đổi mới tạo hoá đơn. */
  id?: string
  newInvoice?: {
    leaseId: string
    period: string
    /** Phí hợp đồng tính theo đồng hồ hoặc nhập theo kỳ: chưa sửa số lượng ở bản xem trước. */ fixedQtyFeeIds?: string[]
  }
  status: string
  start: string
  end: string
  coefficient: number | null
  fullMonth: boolean
  /** Cách tính lẻ ngày đang áp dụng, để tự tính hệ số khi đổi từ–đến của phí thêm. */
  proration: Proration
  dueDate: string | null
  /** Hạn dạng YYYY-MM-DD để sửa trực tiếp; null khi chưa có. */
  dueDateIso: string | null
  /** Quy tắc hạn mặc định trong Cài đặt, viết thành câu. */
  dueDefaultLabel: string
  /** Hạn mặc định theo Cài đặt, tính sẵn thành ngày cụ thể (YYYY-MM-DD). */
  dueDefaultIso: string
  /** Ghi chú cho khách, in trên hoá đơn. */
  note: string
  lines: Line[]
}

/** Dòng tính theo thời gian: tiền phòng, phí cố định của hợp đồng, phí thêm từ Cài đặt. Điện nước (có chỉ số) và phí nhập theo kỳ thì không. */
const isTimeBased = (l: Line) =>
  l.type === 'rent' ||
  isAddedFee(l) ||
  (l.type === 'fee' &&
    typeof l.meta?.leaseFeeId === 'string' &&
    !Array.isArray(l.meta?.segments) &&
    typeof l.meta?.period !== 'string')

/** Đổi thời gian, hệ số của dòng thì tiền phòng đổi số lượng, thành tiền các dòng hợp đồng tính lại ngay trên màn hình (server tính lại khi lưu). */
const timePatch = (l: Line, meta: Record<string, unknown>): Partial<EditorLine> => {
  const coef = typeof meta.coefficient === 'number' ? meta.coefficient : 1
  if (l.type === 'rent') return { meta, quantity: coef, amount: Math.round(l.unitPrice * coef) }
  if (isLocked(l)) return { meta, amount: Math.round(l.quantity * l.unitPrice * coef) }
  return { meta }
}

/** Đổi số lượng: tiền phòng thì số lượng chính là hệ số; phí hợp đồng tính lại thành tiền theo hệ số đang có. */
const qtyPatch = (l: Line, q: number): Partial<EditorLine> => {
  if (l.type === 'rent')
    return {
      quantity: q,
      amount: Math.round(l.unitPrice * q),
      meta: { ...(l.meta ?? {}), coefficient: q, coefficientOverride: true },
    }
  if (isLocked(l)) {
    const coef =
      typeof l.meta?.coefficient === 'number'
        ? l.meta.coefficient
        : l.amount != null && l.quantity * l.unitPrice !== 0
          ? l.amount / (l.quantity * l.unitPrice)
          : 1
    return { quantity: q, amount: Math.round(q * l.unitPrice * coef) }
  }
  return { quantity: q }
}

/** Thời gian của một dòng: chọn từ–đến ngay trên dòng, hệ số tự tính theo tháng tròn từ ngày bắt đầu; lưu cùng mọi thay đổi khác của hoá đơn. */
function LineTime({
  line,
  defaultFrom,
  defaultTo,
  fullMonth,
  proration,
  editable,
  onChange,
}: {
  line: Line
  defaultFrom: string
  defaultTo: string
  fullMonth: boolean
  proration: Proration
  editable: boolean
  onChange: (meta: Record<string, unknown>) => void
}) {
  const uid = useId()
  const meta = line.meta ?? {}
  const from = typeof meta.from === 'string' ? meta.from : defaultFrom
  const to = typeof meta.to === 'string' ? meta.to : defaultTo
  if (!editable)
    return (
      <p className="text-xs tabular-nums text-muted-foreground">
        {formatDateVN(from)} – {formatDateVN(to)}
      </p>
    )
  const setDates = (nextFrom: string, nextTo: string) => {
    if (!nextFrom || !nextTo || nextTo < nextFrom) {
      onChange({ ...meta, from: nextFrom, to: nextTo })
      return
    }
    const next =
      Math.round(
        (fullMonth ? fullMonthCoefficient(nextFrom, nextTo) : monthsCoefficient(nextFrom, nextTo, proration)) * 10000,
      ) / 10000
    onChange({ ...meta, from: nextFrom, to: nextTo, coefficient: next, coefficientOverride: false })
  }
  return (
    <div className="flex items-center gap-1 text-xs text-muted-foreground">
      <DateField
        id={`line-from-${uid}`}
        ariaLabel="Từ ngày"
        value={from}
        onValueChange={(v) => setDates(v, to)}
        className="w-full min-w-0"
      />
      <span>–</span>
      <DateField
        id={`line-to-${uid}`}
        ariaLabel="Đến ngày"
        value={to}
        onValueChange={(v) => setDates(from, v)}
        className="w-full min-w-0"
      />
    </div>
  )
}
export function InvoiceEditor(p: Props) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [rawLines, setLines] = useState<EditorLine[]>(
    p.lines.filter((l) => l.type !== 'tax').map((l) => ({ ...l, unitPriceText: String(l.unitPrice) })),
  )
  const [staged, setStaged] = useState<Record<string, string>>({})
  const [stagedOpening, setStagedOpening] = useState<Record<string, string>>({})
  const stagedOpeningFor = (leaseFeeId: string) =>
    Object.fromEntries(
      Object.entries(stagedOpening)
        .filter(([key]) => key.startsWith(`${leaseFeeId}|`))
        .map(([key, value]) => [key.split('|')[1], value]),
    )
  const stagedFor = (leaseFeeId: string) =>
    Object.fromEntries(
      Object.entries(staged)
        .filter(([key]) => key.startsWith(`${leaseFeeId}|`))
        .map(([key, value]) => [key.split('|')[1], value]),
    )
  // Chỉ số điền xong thì số tiêu thụ và thành tiền dòng điện nước tính ngay (không đợi lưu hoá đơn): số cuối kỳ trừ số đầu kỳ của tháng liền trước tháng hoá đơn
  const lines = rawLines.map((l) => {
    const panel = p.meterPanels?.find((x) => x.leaseFeeId === l.meta?.leaseFeeId)
    const last = panel?.rows[panel.rows.length - 1]
    if (!panel || !last) return l
    const st = stagedFor(panel.leaseFeeId),
      so = stagedOpeningFor(panel.leaseFeeId)
    if (!Object.keys(st).length && !Object.keys(so).length) return l
    const prev = panel.rows[panel.rows.length - 2]
    const closing = st[last.period] !== undefined ? Number(st[last.period]) : last.value
    const opening =
      so[last.period] !== undefined
        ? Number(so[last.period])
        : !last.openingStored && prev && st[prev.period] !== undefined
          ? Number(st[prev.period])
          : last.opening
    if (closing == null || opening == null || closing < opening) return l
    const quantity = closing - opening
    return { ...l, quantity, amount: Math.round(quantity * l.unitPrice) }
  })
  const extraLines = lines.map((line, index) => ({ line, index })).filter(({ line }) => extraKind(line))
  const {
    filtered: visibleExtraLines,
    controls: extraControls,
    active: extraFilterActive,
  } = useTableFilter(extraLines, [
    { id: 'description', label: 'Mô tả', value: (row) => row.line.description },
    { id: 'amount', label: 'Số tiền', type: 'number', value: (row) => row.line.unitPrice },
    {
      id: 'kind',
      label: 'Loại',
      value: (row) => (extraKind(row.line) === 'discount' ? 'Giảm giá' : 'Chi phí phát sinh'),
    },
  ])
  const taxLine = p.lines.find((l) => l.type === 'tax')
  const [taxRate, setTaxRate] = useState(typeof taxLine?.meta?.rate === 'number' ? String(taxLine.meta.rate) : '')
  const [due, setDue] = useState(p.dueDateIso ?? p.dueDefaultIso)
  const [note, setNote] = useState(p.note)
  const [pickingFee, setPickingFee] = useState(false)
  const [createdFees, setCreatedFees] = useState<FeeOption[]>([])
  // Ô chi tiết: thành tiền các dòng phí, phát sinh, giảm giá, thuế (theo % trên phần còn lại) rồi tổng
  const subtotal = lines.filter((l) => !extraKind(l)).reduce((n, l) => n + lineAmount(l), 0)
  const surcharge = lines.filter((l) => extraKind(l) === 'surcharge').reduce((n, l) => n + lineAmount(l), 0)
  const discount = lines.filter((l) => extraKind(l) === 'discount').reduce((n, l) => n + lineAmount(l), 0)
  const rate = Number(taxRate.replace(',', '.'))
  const validRate = Number.isFinite(rate) && rate > 0 && rate <= 100 ? rate : 0
  const tax = Math.round(((subtotal + surcharge + discount) * validRate) / 100)
  const total = subtotal + surcharge + discount + tax

  const set = (i: number, patch: Partial<EditorLine>) =>
    setLines(lines.map((l, j) => (j === i ? { ...l, ...patch } : l)))

  /** Hoá đơn mới chưa lưu: chỉ số ghi thẳng vào bảng chỉ số ngay khi điền xong (hoá đơn không cần có trước). */
  const savePreviewReadings = (
    leaseFeeId: string,
    readings: Record<string, string>,
    openings: Record<string, string>,
  ) =>
    start(async () => {
      const n = p.newInvoice
      if (!n) return
      for (const [period, value] of Object.entries(readings)) {
        const opening = openings[period]
        const r = await savePreviewMeterReadingAction({
          leaseId: n.leaseId,
          invoicePeriod: n.period,
          leaseFeeId,
          period,
          value: Number(value),
          ...(opening !== undefined ? { opening: Number(opening) } : {}),
        })
        if (!r.ok) {
          toast.error(r.error ?? 'Không lưu được chỉ số')
          return
        }
      }
      for (const [period, value] of Object.entries(openings)) {
        if (readings[period] !== undefined) continue
        const r = await savePreviewOpeningReadingAction({
          leaseId: n.leaseId,
          invoicePeriod: n.period,
          leaseFeeId,
          period,
          value: Number(value),
        })
        if (!r.ok) {
          toast.error(r.error ?? 'Không lưu được số đầu kỳ')
          return
        }
      }
      toast.success('Đã lưu chỉ số')
    })
  /** Lưu một lượt mọi thông tin của hoá đơn: chỉ số đã điền, các dòng (kể cả thời gian, số lượng) và hạn thanh toán. */
  const persist = async (extra?: {
    staged: Record<string, string>
    opening: Record<string, string>
  }): Promise<string | null> => {
    const taxLine =
      validRate > 0
        ? [{ type: 'tax', description: `Thuế ${validRate}%`, quantity: 1, unitPrice: tax, meta: { rate: validRate } }]
        : []
    // Hoá đơn mới: lúc bấm Lưu mới thật sự tạo, rồi mở hoá đơn vừa lưu
    if (!p.id) {
      if (!p.newInvoice) return 'Thiếu thông tin hợp đồng và tháng'
      const created = await createInvoiceFromEditorAction({
        leaseId: p.newInvoice.leaseId,
        period: p.newInvoice.period,
        lines: [
          ...lines.map((l) => ({
            type: l.type,
            description: l.description,
            quantity: l.quantity,
            unitPrice: l.unitPrice,
            meta: l.meta,
          })),
          ...taxLine,
        ],
        dueDate: due || undefined,
        note: note.trim() || undefined,
      })
      if (!created.ok) return created.error ?? 'Không tạo được hoá đơn'
      createdId.current = created.data.id
      return null
    }
    const id = p.id
    const readings = { ...staged, ...(extra?.staged ?? {}) }
    const openings = { ...stagedOpening, ...(extra?.opening ?? {}) }
    // Các dòng lưu trước, chỉ số lưu sau để tiền điện nước tính lại từ chỉ số mới nhất
    const r = await updateLinesAction(id, [
      ...lines.map((l) => ({
        id: l.id,
        type: l.type,
        description: l.description,
        quantity: l.quantity,
        unitPrice: l.unitPrice,
        meta: l.meta,
      })),
      ...taxLine,
    ])
    if (!r.ok) return r.error ?? 'Không lưu được các dòng'
    if (due && due !== (p.dueDateIso ?? '')) {
      const d = await setInvoiceDueDateAction(id, due)
      if (!d.ok) return d.error ?? 'Không lưu được hạn thanh toán'
    }
    if (note.trim() !== p.note) {
      const n = await setInvoiceNoteAction(id, note)
      if (!n.ok) return n.error ?? 'Không lưu được ghi chú'
    }
    // Số đầu gửi cùng số cuối của tháng đó; số đầu sửa riêng chỉ áp dụng được cho tháng đã có số cuối
    for (const [key, value] of Object.entries(readings)) {
      const [leaseFeeId, period] = key.split('|')
      const opening = openings[key]
      const m = await updateInvoiceMeterReadingAction(id, {
        leaseFeeId,
        period,
        value: Number(value),
        ...(opening !== undefined ? { opening: Number(opening) } : {}),
      })
      if (!m.ok) return m.error ?? 'Không lưu được chỉ số'
      setStaged((cur) => {
        const next = { ...cur }
        delete next[key]
        return next
      })
      setStagedOpening((cur) => {
        const next = { ...cur }
        delete next[key]
        return next
      })
    }
    for (const [key, value] of Object.entries(openings)) {
      if (readings[key] !== undefined) continue
      const [leaseFeeId, period] = key.split('|')
      const o = await updateInvoiceOpeningReadingAction(id, { leaseFeeId, period, value: Number(value) })
      if (!o.ok) return o.error ?? 'Không lưu được số đầu kỳ'
      setStagedOpening((cur) => {
        const next = { ...cur }
        delete next[key]
        return next
      })
    }
    return null
  }
  const createdId = useRef<string | null>(null)
  const saveAll = (extra?: { staged: Record<string, string>; opening: Record<string, string> }) =>
    start(async () => {
      const error = await persist(extra)
      if (error) {
        toast.error(error)
        router.refresh()
        return
      }
      if (createdId.current) {
        toast.success('Đã tạo hoá đơn')
        router.replace('/invoices')
        router.refresh()
        return
      }
      toast.success('Đã lưu hoá đơn')
      router.refresh()
    })

  const isMeterLine = (l: Line) =>
    !!p.meterPanels?.some((x) => x.leaseFeeId === l.meta?.leaseFeeId) ||
    !!p.newInvoice?.fixedQtyFeeIds?.includes(String(l.meta?.leaseFeeId))
  const approved = p.status === 'approved'
  // Hoá đơn thanh lý của chuyển phòng (có dòng chuyển sang hợp đồng mới): dòng hệ thống khoá mô tả, đơn giá
  const roomChangeLocked = !!p.id && p.lines.some((l) => l.meta?.transfer === true)
  // Dòng hệ thống của hoá đơn chuyển phòng: khoá mô tả, đơn giá, xoá; phạt, phát sinh, giảm giá nhập tay thì tự do
  const sysRC = (l: Line) => roomChangeLocked && !(l.type === 'penalty' || l.type === 'one_off' || extraKind(l))
  // Số lượng của dòng chuyển, ví, cọc không đổi được
  const qtyFixed = (l: Line) =>
    sysRC(l) &&
    (l.meta?.transfer === true ||
      typeof l.meta?.wallet === 'number' ||
      typeof l.meta?.pendingId === 'string' ||
      l.type === 'deposit' ||
      l.type === 'deposit_offset')

  return (
    <div className="space-y-4">
      <section className="space-y-4 rounded-2xl border border-border/80 bg-card p-5">
        {p.header}
        <div className="flex flex-wrap items-end justify-between gap-3 border-t border-border/60 pt-4">
          <div className="space-y-1.5">
            <label htmlFor="invoice-due" className="block text-xs font-medium text-muted-foreground">
              Hạn thanh toán
            </label>
            <div className="flex flex-wrap items-center gap-2.5">
              <DateField
                id="invoice-due"
                value={due}
                onValueChange={setDue}
                className="w-40"
                ariaLabel="Hạn thanh toán"
              />
              <span className="text-xs text-muted-foreground" title={`Theo Cài đặt: ${p.dueDefaultLabel}`}>
                Mặc định {formatDateVN(p.dueDefaultIso)}
              </span>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <Button size="sm" disabled={pending} onClick={() => saveAll()} className="gap-1.5">
              <Check className="size-3.5" />
              <span>Lưu thay đổi</span>
            </Button>
            {!approved && p.id && (
              <Button
                size="sm"
                variant="outline"
                disabled={pending}
                onClick={() =>
                  start(async () => {
                    const error = await persist()
                    if (error) {
                      toast.error(error)
                      router.refresh()
                      return
                    }
                    const r = await approveInvoiceAction(p.id!, due ? { dueDate: due } : {})
                    if (!r.ok) {
                      toast.error(r.error)
                      router.refresh()
                      return
                    }
                    toast.success('Đã duyệt hoá đơn')
                    router.refresh()
                  })
                }
                className="gap-1.5 rounded-xl text-xs font-medium"
              >
                <CheckCircle2 className="size-3.5" />
                <span>Duyệt hoá đơn</span>
              </Button>
            )}
          </div>
        </div>
      </section>
      {p.beforeLines}

      {roomChangeLocked && (
        <p
          role="note"
          className="rounded-xl border border-border/80 bg-muted/40 px-4 py-3 text-xs text-muted-foreground"
        >
          Hoá đơn thanh lý của chuyển phòng: mô tả và đơn giá các dòng hệ thống đã khoá, vẫn sửa được số lượng và thêm,
          sửa, xoá các khoản phạt, phát sinh, giảm giá. Muốn đổi dòng khác thì hoàn tác chuyển phòng (nút Khôi phục hợp
          đồng ở hợp đồng cũ) rồi chuyển lại.
        </p>
      )}
      {/* 2. Các dòng */}
      <section className="space-y-4 rounded-2xl border border-border/80 bg-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Layers className="size-4 text-primary" />
            <h2 className="text-sm font-semibold tracking-tight text-foreground">Các dòng</h2>
            <span className="inline-flex items-center whitespace-nowrap rounded-full border border-border/70 bg-muted/50 h-5.5 px-2 text-xs leading-none font-medium text-muted-foreground">
              {lines.filter((l) => !extraKind(l)).length} mục
            </span>
          </div>
        </div>

        <div className="overflow-hidden rounded-xl border border-border/80 bg-card">
          <div
            className={`${LINE_GRID} hidden border-b border-border/70 py-2.5 text-[13px] font-medium text-muted-foreground lg:grid`}
          >
            <span>Khoản</span>
            <span className="text-right">SL</span>
            <span className="text-right">Đơn giá</span>
            <span className="text-right">Thành tiền</span>
            <span />
          </div>
          <div className="divide-y divide-border/60">
            {lines.map((l, i) => {
              if (extraKind(l)) return null
              const frozen = isLocked(l) || isAddedFee(l) || isDepositLine(l) || isTransferIn(l) || sysRC(l)
              const text = isMeterLine(l)
                ? (p.meterPanels?.find((x) => x.leaseFeeId === l.meta?.leaseFeeId)?.name ?? l.description)
                : isLocked(l)
                  ? l.description.replace(/ — phòng [0-9a-f-]{36}$/i, '')
                  : l.description
              return (
                <div key={i} className={`${LINE_GRID} py-3 transition-colors hover:bg-muted/20`}>
                  {/* Khoản: tên, bên dưới là thời gian tính tiền và chỉ số điện nước của chính dòng đó */}
                  <div className="col-span-3 min-w-0 space-y-1 lg:col-span-1">
                    {frozen ? (
                      <p className="flex min-h-9 items-center break-words text-sm font-medium leading-snug text-foreground">
                        {text}
                      </p>
                    ) : (
                      <input
                        value={text}
                        aria-label="Mô tả"
                        onChange={(e) => set(i, { description: e.target.value })}
                        className="h-9 w-full rounded-lg border border-border/80 bg-background px-2.5 text-sm text-foreground transition-colors focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary/30"
                      />
                    )}
                    {isTimeBased(l) && !isMeterLine(l) && (
                      <LineTime
                        line={l}
                        defaultFrom={p.start}
                        defaultTo={p.end}
                        fullMonth={p.fullMonth}
                        proration={p.proration}
                        editable={p.status === 'draft'}
                        onChange={(meta) => set(i, timePatch(l, meta))}
                      />
                    )}
                    {(() => {
                      const panel = p.meterPanels?.find((x) => x.leaseFeeId === l.meta?.leaseFeeId)
                      return panel ? (
                        <MeterReadingsPanel
                          panel={panel}
                          editable={p.status === 'draft'}
                          consumption={l.quantity}
                          snapshot={
                            typeof l.meta?.opening === 'number' && typeof l.meta?.closing === 'number'
                              ? { opening: l.meta.opening, closing: l.meta.closing }
                              : null
                          }
                          onSnapshot={(opening, closing) =>
                            set(i, {
                              meta: { ...l.meta, opening, closing },
                              quantity: closing - opening,
                              amount: Math.round((closing - opening) * l.unitPrice),
                            })
                          }
                          staged={stagedFor(panel.leaseFeeId)}
                          onStage={(period, value) =>
                            setStaged((cur) => ({ ...cur, [`${panel.leaseFeeId}|${period}`]: value }))
                          }
                          onApply={(readings, openings) => {
                            if (!p.id) savePreviewReadings(panel.leaseFeeId, readings, openings)
                            else
                              saveAll({
                                staged: Object.fromEntries(
                                  Object.entries(readings).map(([k, v]) => [`${panel.leaseFeeId}|${k}`, v]),
                                ),
                                opening: Object.fromEntries(
                                  Object.entries(openings).map(([k, v]) => [`${panel.leaseFeeId}|${k}`, v]),
                                ),
                              })
                          }}
                          stagedOpening={stagedOpeningFor(panel.leaseFeeId)}
                          onStageOpening={(period, value) =>
                            setStagedOpening((cur) => ({ ...cur, [`${panel.leaseFeeId}|${period}`]: value }))
                          }
                        />
                      ) : (
                        (() => {
                          // Hoá đơn thanh lý không có bảng chốt theo tháng: hiện chỉ số đầu, cuối đã lưu trên dòng
                          const segs = Array.isArray(l.meta?.segments)
                            ? (l.meta.segments as { start?: unknown; end?: unknown }[]).filter(
                                (x) => typeof x.start === 'number' && typeof x.end === 'number',
                              )
                            : []
                          const unit = typeof l.meta?.unit === 'string' ? l.meta.unit : ''
                          const fmt = (n: number) => n.toLocaleString('vi-VN')
                          // Dòng đã lưu chỉ số đầu, cuối (kỳ ký hợp đồng, đã sửa tay) cũng hiện như đoạn đơn
                          const ranges = segs.length
                            ? segs.map((x) => `${fmt(x.start as number)} → ${fmt(x.end as number)}`)
                            : typeof l.meta?.opening === 'number' && typeof l.meta?.closing === 'number'
                              ? [`${fmt(l.meta.opening)} → ${fmt(l.meta.closing)}`]
                              : []
                          return ranges.length ? (
                            <p className="text-xs tabular-nums text-muted-foreground">
                              Chỉ số <span className="text-foreground">{ranges.join('; ')}</span> · Tiêu thụ{' '}
                              <span className="font-medium text-foreground">{fmt(l.quantity)}</span>
                              {unit ? ` ${unit}` : ''}
                            </p>
                          ) : null
                        })()
                      )
                    })()}
                  </div>
                  <label className="space-y-1 lg:space-y-0">
                    <span className="block text-xs text-muted-foreground lg:hidden">Số lượng</span>
                    {isMeterLine(l) ? (
                      <span className="hidden h-9 items-center justify-end text-muted-foreground/60 lg:flex">—</span>
                    ) : (
                      <input
                        type="number"
                        step="any"
                        min={0}
                        aria-label="Số lượng"
                        disabled={isDepositLine(l) || isTransferIn(l) || qtyFixed(l)}
                        value={l.quantity}
                        onChange={(e) => set(i, qtyPatch(l, Number(e.target.value)))}
                        className="h-9 w-full rounded-lg border border-border/80 bg-background px-2 text-right text-sm tabular-nums text-foreground transition-colors focus:border-primary focus:outline-none disabled:border-transparent disabled:bg-muted/40"
                      />
                    )}
                  </label>
                  <div className="space-y-1 lg:space-y-0">
                    <span className="block text-xs text-muted-foreground lg:hidden">Đơn giá</span>
                    {frozen ? (
                      <span className="flex h-9 items-center justify-end text-sm tabular-nums text-foreground">
                        {formatVND(l.unitPrice)}
                      </span>
                    ) : (
                      <MoneyInput
                        allowNegative
                        aria-label="Đơn giá"
                        value={l.unitPriceText}
                        onValueChange={(value) =>
                          set(i, {
                            unitPriceText: value,
                            unitPrice: value === '' || value === '-' ? 0 : Number(value),
                          })
                        }
                        className="h-9 w-full rounded-lg border border-border/80 bg-background px-2 text-right text-sm tabular-nums text-foreground transition-colors focus:border-primary focus:outline-none"
                      />
                    )}
                  </div>
                  <div className="space-y-1 lg:space-y-0">
                    <span className="block text-xs text-muted-foreground lg:hidden">Thành tiền</span>
                    <span className="flex h-9 items-center justify-end text-sm font-semibold tabular-nums text-foreground">
                      {formatVND(lineAmount(l))}
                    </span>
                  </div>
                  <div className="col-span-3 flex h-9 items-center justify-end lg:col-span-1">
                    <RowDeleteButton
                      label="Xoá dòng"
                      tooltip={
                        isTransferIn(l) || sysRC(l)
                          ? 'Dòng này không xoá được; hoàn tác chuyển phòng ở hợp đồng cũ để đổi'
                          : 'Xoá dòng'
                      }
                      disabled={(isLocked(l) && lines.some((x) => x.type === 'rent')) || isTransferIn(l) || sysRC(l)}
                      onClick={() => setLines(lines.filter((_, j) => j !== i))}
                    />
                  </div>
                </div>
              )
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          {p.addFee && !approved && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => setPickingFee(true)}
              className="gap-1.5 rounded-xl border-border/80 font-medium text-xs"
            >
              <Plus className="size-3.5" />
              <span>Thêm phí</span>
            </Button>
          )}
        </div>
        {p.addFee && (
          <FeePickerDialog
            open={pickingFee}
            onOpenChange={setPickingFee}
            feeTypes={[...p.addFee.feeTypes, ...createdFees]}
            usedTypeIds={
              new Set(lines.flatMap((l) => (typeof l.meta?.feeTypeId === 'string' ? [l.meta.feeTypeId] : [])))
            }
            facilityId={p.addFee.facilityId}
            description="Các loại phí đã tạo trong Cài đặt. Phí thêm vào hoá đơn dùng giá theo toà, chọn thời gian và hệ số ngay trên dòng."
            onPick={(feeId) => {
              const fee = [...p.addFee!.feeTypes, ...createdFees].find((f) => f.id === feeId)
              if (!fee) return
              const line = feeLineFromType(fee, p.addFee!.facilityId, p.addFee!.occupantsCount)
              setLines((cur) => [...cur, { ...line, unitPriceText: String(line.unitPrice) }])
            }}
            renderCreateFee={
              p.addFee.renderCreateFee
                ? ({ onDone }) =>
                    p.addFee!.renderCreateFee!({
                      onCreated: (fee) => {
                        setCreatedFees((cur) => [...cur, fee])
                        onDone()
                      },
                    })
                : undefined
            }
          />
        )}
      </section>

      {/* Chi phí phát sinh và giảm giá: nhập tay, có mô tả */}
      <section className="space-y-4 rounded-2xl border border-border/80 bg-card p-5">
        <h2 className="text-sm font-semibold tracking-tight text-foreground">Chi phí phát sinh & giảm giá</h2>
        {extraControls}
        {extraFilterActive && (
          <p className="text-xs text-muted-foreground">Các khoản đang ẩn vẫn được tính và lưu trong hóa đơn.</p>
        )}
        <div className="grid gap-4 lg:grid-cols-2">
          {(['surcharge', 'discount'] as const).map((kind) => {
            const rows = visibleExtraLines
              .filter(({ line }) => extraKind(line) === kind)
              .map(({ line: l, index: i }) => ({ l, i }))
            const label = kind === 'surcharge' ? 'Chi phí phát sinh' : 'Giảm giá'
            return (
              <div key={kind} className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-[13px] font-medium text-foreground">{label}</h3>
                  <Button
                    variant="outline"
                    onClick={() =>
                      setLines([
                        ...lines,
                        {
                          type: 'adjustment',
                          description: '',
                          quantity: 1,
                          unitPrice: 0,
                          unitPriceText: '',
                          meta: { kind },
                        },
                      ])
                    }
                    className="gap-1.5 border-border/80"
                  >
                    <Plus className="size-3.5" />
                    <span>Thêm</span>
                  </Button>
                </div>
                <div className="overflow-hidden rounded-xl border border-border/80">
                  <table className="w-full text-[13px]">
                    <thead className="border-b border-border/70 text-[13px] font-medium text-muted-foreground">
                      <tr>
                        <th className="px-3 py-2.5 text-left">Mô tả</th>
                        <th className="w-40 px-3 py-2.5 text-right">Số tiền</th>
                        <th className="w-10" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60">
                      {rows.map(({ l, i }) => (
                        <tr key={i}>
                          <td className="p-2">
                            <input
                              aria-label={`Mô tả ${label.toLowerCase()}`}
                              placeholder="Nhập mô tả"
                              value={l.description}
                              onChange={(e) => set(i, { description: e.target.value })}
                              className="h-9 w-full rounded-lg border border-border/80 bg-background px-2.5 text-sm text-foreground transition-colors focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary/30"
                            />
                          </td>
                          <td className="p-2">
                            <MoneyInput
                              aria-label={`Số tiền ${label.toLowerCase()}`}
                              value={l.unitPriceText.replace('-', '')}
                              onValueChange={(value) => {
                                const n = value === '' ? 0 : Math.abs(Number(value))
                                set(i, {
                                  unitPriceText: value === '' ? '' : String(kind === 'discount' ? -n : n),
                                  unitPrice: kind === 'discount' ? -n : n,
                                })
                              }}
                              className="h-9 w-full rounded-lg border border-border/80 bg-background px-2 text-right text-sm tabular-nums text-foreground transition-colors focus:border-primary focus:outline-none"
                            />
                          </td>
                          <td className="p-2 text-center">
                            <RowDeleteButton
                              label="Xoá dòng"
                              onClick={() => setLines(lines.filter((_, j) => j !== i))}
                            />
                          </td>
                        </tr>
                      ))}
                      {rows.length === 0 && (
                        <tr>
                          <td colSpan={3} className="p-4 text-center text-[13px] text-muted-foreground">
                            Chưa có
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )
          })}
        </div>
      </section>

      {/* Chi tiết: thành tiền, giảm giá, phát sinh, thuế, tổng */}
      <section className="space-y-2 rounded-2xl border border-border/80 bg-card p-5">
        <h2 className="text-sm font-semibold tracking-tight text-foreground">Chi tiết hoá đơn</h2>
        <dl className="space-y-1.5 text-sm">
          <div className="flex justify-between gap-3">
            <dt className="text-muted-foreground">Thành tiền</dt>
            <dd className="font-medium tabular-nums">{formatVND(subtotal)}</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-muted-foreground">Giảm giá</dt>
            <dd className="font-medium tabular-nums">{formatVND(discount)}</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-muted-foreground">Phát sinh</dt>
            <dd className="font-medium tabular-nums">{formatVND(surcharge)}</dd>
          </div>
          <div className="flex items-center justify-between gap-3">
            <dt className="flex items-center gap-2 text-muted-foreground">
              <label htmlFor="invoice-tax-rate">Thuế (%)</label>
              <input
                id="invoice-tax-rate"
                inputMode="decimal"
                placeholder="0"
                value={taxRate}
                onChange={(e) => setTaxRate(e.target.value)}
                className="h-8 w-20 rounded-lg border border-border/80 bg-background px-2 text-right text-xs tabular-nums text-foreground focus:border-primary focus:outline-none"
              />
            </dt>
            <dd className="font-medium tabular-nums">{formatVND(tax)}</dd>
          </div>
          <div className="flex justify-between gap-3 border-t border-border/70 pt-2">
            <dt className="font-semibold text-foreground">
              {total < 0 ? 'Siris hoàn trả khách' : total > 0 ? 'Khách phải thanh toán' : 'Tổng tiền'}
            </dt>
            <dd className="text-base font-bold tabular-nums text-primary">{formatVND(Math.abs(total))}</dd>
          </div>
          {p.status === 'draft' && total < 0 && lines.some(isTransferIn) && (
            <p className="text-xs text-muted-foreground">
              Khi duyệt, {formatVND(Math.abs(total))} đ vào ví khách và hoá đơn về 0.
            </p>
          )}
        </dl>
      </section>

      <section className="space-y-2 rounded-2xl border border-border/80 bg-card p-5">
        <label htmlFor="invoice-note" className="block text-sm font-semibold tracking-tight text-foreground">
          Ghi chú cho khách
        </label>
        <textarea
          id="invoice-note"
          rows={3}
          maxLength={1000}
          placeholder="Nội dung này được in trên hoá đơn gửi khách"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          className="w-full rounded-lg border border-border/80 bg-background px-3 py-2 text-sm text-foreground focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary/30"
        />
      </section>
    </div>
  )
}
