'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import {
  ArrowUUpLeftIcon as ArrowUUpLeft,
  HandCoinsIcon as HandCoins,
  MoneyIcon as Money,
  NotePencilIcon as NotePencil,
  PlusIcon as Plus,
  ShoppingCartIcon as ShoppingCart,
  WrenchIcon as Wrench,
} from '@phosphor-icons/react/ssr'
import { useInRouteModal } from '@/components/route-modal-context'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { MoneyInput } from '@/components/ui/money-input'
import { Textarea } from '@/components/ui/textarea'
import { VN_BANKS } from '@/domain/banks'
import { formatVND } from '@/domain/money'
import { cn } from '@/lib/utils'
import type { EmployeeOption } from '@/modules/hr'
import { SalaryAdvanceDialog } from '@/modules/hr-payroll/ui'
import { uploadOne } from '@/modules/platform/ui'
import { announcePaymentRequestAction, createPaymentRequestAction, updatePaymentRequestAction } from '../actions'
import {
  canBeLump,
  canReduceTotal,
  groupOf,
  LINE_GROUP_LABELS,
  LINE_GROUPS,
  refundContent,
  type LineGroup,
  type LineType,
  type Payee,
  type RequestData,
} from '../domain/payment-request'
import type { RequestFormData } from '../server/requests/sources'
import { LineCard } from './line-card'
import { BANK_LIST_ID, PayeeFields } from './payee-fields'
import { applyPicked, manualLineReady, mergePayee, sourceRow, type DraftLine, type SourceRow } from './pick-lines'
import { SourceField } from './source-field'

const GROUP_ICONS: Record<LineGroup, typeof Wrench> = {
  repair: Wrench,
  purchase: ShoppingCart,
  reimbursement: HandCoins,
  refund: ArrowUUpLeft,
  other: NotePencil,
}

type ManualType = Extract<LineType, `manual_${string}`>

/** Loại chỉ nhập tay, không có danh sách khoản gốc để chọn; giá trị là loại khoản nhập tay của nhóm. */
const MANUAL_ONLY: Partial<Record<LineGroup, ManualType>> = {
  refund: 'manual_refund',
  other: 'manual_other',
}

const PICK_PLACEHOLDERS: Record<LineGroup, string> = {
  repair: 'Chọn sự cố, lần bảo trì',
  purchase: 'Chọn lô mua hàng',
  reimbursement: 'Chọn khoản đã ứng',
  refund: '',
  other: '',
}

export type EditingRequest = {
  id: string
  revision: number
  note: string
  data: RequestData
}

const noPayee: Payee = { name: '', phone: '', bankName: '', bankAccount: '', bankAccountName: '' }

/** Giá khoản gốc được gắn vào sau, từ danh sách khoản chọn được. */
const toDraft = (editing: EditingRequest, linePhotos: Record<string, number>): DraftLine[] =>
  editing.data.lines.map((l, index) => ({
    key: l.sourceId ? `${l.type}:${l.sourceId}` : `saved-${index}`,
    type: l.type,
    sourceId: l.sourceId,
    facilityId: l.facilityId ?? '',
    title: l.refundKind ? refundContent(l.refundKind, l.title) : l.title,
    amount: String(l.amount),
    purchaseKind: l.purchaseKind ?? 'payment',
    refundKind: l.refundKind ?? '',
    lineId: l.id,
    note: l.note ?? '',
    photos: [],
    savedPhotos: l.id ? (linePhotos[l.id] ?? 0) : 0,
    sourcePrice: null,
    reason: l.adjustment?.reason ?? '',
    date: l.date ?? null,
    saved: { index, amount: l.amount, adjustment: l.adjustment ?? null },
  }))

/** Form lập và sửa một đợt thanh toán: chọn loại, rồi chọn khoản ở ô liên kết của loại đó. */
export function RequestForm({
  options,
  editing,
  linePhotos = {},
  advanceEmployees,
  onDone,
}: {
  /** Nhân viên để lập khoản ứng lương; chỉ truyền cho người có quyền Lương. */
  advanceEmployees?: EmployeeOption[]
  options: RequestFormData
  editing?: EditingRequest
  /** Số ảnh đã có theo mã khoản của phiếu đang sửa. */
  linePhotos?: Record<string, number>
  onDone?: () => void
}) {
  const router = useRouter()
  const inModal = useInRouteModal()
  const groups: LineGroup[] = [...LINE_GROUPS]
  const [lines, setLines] = useState<DraftLine[]>(() => {
    if (!editing) return []
    const prices = new Map(
      [
        ...options.incidents.map((o) => sourceRow('incident', o)),
        ...options.logs.map((o) => sourceRow('maintenance', o)),
        ...options.purchases.map((o) => sourceRow('purchase', o)),
      ].map((row) => [row.key, row.option.amount || null]),
    )
    return toDraft(editing, linePhotos).map((l) => ({ ...l, sourcePrice: prices.get(l.key) ?? null }))
  })
  /** Loại đang mở ô chọn. */
  /** Khoá các khoản nhập tay đang thu gọn thành dòng tóm tắt. */
  const [folded, setFolded] = useState<string[]>([])
  const [group, setGroup] = useState<LineGroup | null>(() => {
    if (groups.length === 1) return groups[0]
    return editing?.data.lines.length ? groupOf(editing.data.lines[0].type) : null
  })
  const [note, setNote] = useState(editing?.note ?? '')
  /** Phiếu chỉ có tổng (khoản sửa chữa, khác): nhập một tổng thay cho số tiền từng khoản. */
  const [lump, setLump] = useState(editing?.data.lumpSum !== undefined)
  const [internal, setInternal] = useState(editing?.data.internal === true)
  const [lumpTotal, setLumpTotal] = useState(editing?.data.lumpSum !== undefined ? String(editing.data.lumpSum) : '')
  /** Cộng thêm hoặc giảm trên tổng các khoản. */
  const [extraSign, setExtraSign] = useState((editing?.data.surcharge ?? 0) < 0 ? -1 : 1)
  const [extraText, setExtraText] = useState(String(Math.abs(editing?.data.surcharge ?? 0) || ''))
  const [extraNote, setExtraNote] = useState(editing?.data.surchargeNote ?? '')
  const [advancing, setAdvancing] = useState(false)
  const [error, setError] = useState('')
  const [pending, start] = useTransition()
  const [payee, setPayee] = useState<Payee>(() => ({ ...(editing?.data.lines[0]?.payee ?? noPayee) }))
  /** Liên hệ vừa tạo trong ô chọn: chờ danh sách tải lại rồi mới điền. */
  const [waiting, setWaiting] = useState<string | null>(null)

  const patch = (key: string, change: Partial<DraftLine>) =>
    setLines((current) => current.map((l) => (l.key === key ? { ...l, ...change } : l)))

  const fillContact = (contactId: string) => {
    const contact = options.contacts.find((c) => c.id === contactId)
    if (!contact) {
      setWaiting(contactId)
      return
    }
    const { name, phone, bankName, bankAccount, bankAccountName } = contact
    setPayee({ name, phone, bankName, bankAccount, bankAccountName })
  }
  if (waiting && options.contacts.some((c) => c.id === waiting)) {
    setWaiting(null)
    fillContact(waiting)
  }

  const sources: Record<LineGroup, SourceRow[]> = {
    repair: [
      ...options.incidents.map((option) => sourceRow('incident', option)),
      ...options.logs.map((option) => sourceRow('maintenance', option)),
    ],
    purchase: options.purchases.map((option) => sourceRow('purchase', option)),
    reimbursement: options.advances.map((option) => sourceRow('advance', option)),
    refund: [],
    other: [],
  }

  /** Hết khoản thì bỏ luôn người nhận, lần chọn sau điền lại từ đầu. */
  const keep = (next: DraftLine[]) => {
    setLines(next)
    if (next.length === 0) setPayee(noPayee)
  }
  const toggle = (of: LineGroup, key: string) => {
    const picked = lines.map((l) => l.key)
    const adding = !picked.includes(key)
    const row = sources[of].find((r) => r.key === key)
    if (adding && row) setPayee((current) => mergePayee(current, row.option.payee))
    keep(applyPicked(lines, sources[of], adding ? [...picked, key] : picked.filter((k) => k !== key)))
  }
  const remove = (key: string) => keep(lines.filter((l) => l.key !== key))

  const addManual = (type: ManualType) => {
    if (type === 'manual_advance' && options.myPayee) {
      const mine = options.myPayee
      setPayee((current) => mergePayee(current, mine))
    }
    // Thêm khoản mới thì các khoản nhập tay đã điền đủ tự thu gọn, chỉ còn khoản đang điền mở.
    setFolded((current) => [
      ...new Set([
        ...current,
        ...lines.filter((l) => l.type.startsWith('manual_') && manualLineReady(l, options.canCommon)).map((l) => l.key),
      ]),
    ])
    const key = crypto.randomUUID()
    setLines((current) => [
      ...current,
      {
        key,
        lineId: key,
        type,
        sourceId: null,
        facilityId: options.facilities.length === 1 ? options.facilities[0].id : '',
        title: '',
        amount: '',
        sourcePrice: null,
        reason: '',
        purchaseKind: 'payment',
        refundKind: '',
        note: '',
        photos: [],
        savedPhotos: 0,
      },
    ])
  }
  /** Chọn loại: loại chỉ nhập tay mở sẵn một khoản trống để điền ngay. */
  const choose = (item: LineGroup) => {
    setGroup(item)
    const manualType = MANUAL_ONLY[item]
    if (manualType && lines.length === 0) addManual(manualType)
  }

  const total = lines.reduce((sum, l) => sum + Number(l.amount || 0), 0)
  /** Chỉ nhập tổng dùng cho đợt toàn khoản sửa chữa hoặc khác, từ hai khoản (phiếu cũ đã bật vẫn tắt được). */
  const lumpAllowed = lines.length > 0 && lines.every((l) => canBeLump(l.type))
  const lumpOn = lump && lumpAllowed
  const toggleLump = (on: boolean) => {
    setLump(on)
    // Bật: lấy tổng đang cộng làm số ban đầu; tắt: bỏ các ô tiền để nhập lại từng khoản.
    if (on) setLumpTotal(total > 0 ? String(total) : lumpTotal)
    else setLines((current) => current.map((l) => ({ ...l, amount: '' })))
  }
  /** Mua hàng, hoàn ứng chỉ cộng thêm được. */
  const canReduce = lines.every((l) => canReduceTotal(l.type))
  const surcharge = (canReduce ? extraSign : 1) * Number(extraText || 0)
  /** Mỗi phiếu một loại: đã có khoản thì khoá hai loại còn lại. */
  const locked = lines.length > 0 ? groupOf(lines[0].type) : null

  const submit = () =>
    start(async () => {
      setError('')
      // Khoản nhập tay còn thiếu ô thì mở ra để thấy ngay ô cần điền.
      const unfinished = lines
        .filter((l) => l.type.startsWith('manual_') && !manualLineReady(l, options.canCommon))
        .map((l) => l.key)
      if (unfinished.length > 0) setFolded((current) => current.filter((k) => !unfinished.includes(k)))
      const noPhoto = lines.find((l) => l.type === 'manual_refund' && !l.photos.length && !l.savedPhotos)
      if (noPhoto) {
        setError(`${noPhoto.title || 'Khoản hoàn tiền'}: cần ít nhất một hình ảnh`)
        return
      }
      const payload = {
        note,
        ...(lumpOn ? { lumpSum: Number(lumpTotal) } : {}),
        ...(surcharge ? { surcharge, surchargeNote: extraNote } : {}),
        ...(options.canInternal || internal ? { internal } : {}),
        lines: lines.map((l) => ({
          reason: l.reason,
          savedIndex: l.saved?.index,
          type: l.type,
          sourceId: l.sourceId,
          facilityId: l.facilityId || null,
          title: l.title,
          amount: !lumpOn && l.amount ? Number(l.amount) : undefined,
          purchaseKind: l.purchaseKind,
          refundKind: l.refundKind || null,
          lineId: l.lineId,
          note: l.note,
          payee,
        })),
      }
      // Có ảnh phải tải lên thì để tin Telegram gửi sau, đủ ảnh đi kèm.
      const hasPhotos = lines.some((l) => l.photos.length > 0)
      const opts = { notify: !hasPhotos }
      const result = editing
        ? await updatePaymentRequestAction({ id: editing.id, revision: editing.revision, ...payload }, opts)
        : await createPaymentRequestAction(payload, opts)
      if (!result.ok) {
        setError(result.error)
        return
      }
      // Ảnh của từng khoản chỉ tải được sau khi có phiếu; khoản hoàn tiền khách thiếu ảnh thì phiếu chưa duyệt được.
      let failed = 0
      for (const l of lines) {
        for (const photo of l.photos) {
          try {
            await uploadOne(photo, 'payment_request', result.data.id, undefined, { lineId: l.lineId })
          } catch {
            failed += 1
          }
        }
      }
      const announced = hasPhotos ? await announcePaymentRequestAction(result.data.id) : null
      const approved = announced ? announced.ok && announced.data.approved : result.data.approved
      if (failed)
        toast.error(`Đã gửi phiếu nhưng ${failed} ảnh chưa tải được. Mở phiếu để thêm lại ảnh cho từng khoản.`)
      toast.success(approved ? 'Đã lưu phiếu, chờ chi' : editing ? 'Đã gửi lại phiếu' : 'Đã gửi duyệt')
      if (onDone) onDone()
      else if (inModal) router.back()
      else router.push(`/payments/${result.data.id}`)
      router.refresh()
    })

  return (
    <div className="space-y-4">
      {groups.length > 1 && (
        <div className="space-y-1.5">
          <p className="text-sm font-medium">Loại khoản chi</p>
          <div
            role="group"
            aria-label="Loại khoản chi"
            className={cn('grid grid-cols-3 gap-2', advanceEmployees ? 'sm:grid-cols-6' : 'sm:grid-cols-5')}
          >
            {groups.map((item) => {
              const count = lines.filter((l) => groupOf(l.type) === item).length
              const on = item === group
              const off = !on && !!locked && item !== locked
              const Icon = GROUP_ICONS[item]
              return (
                <button
                  key={item}
                  type="button"
                  aria-pressed={on}
                  disabled={off}
                  onClick={() => choose(item)}
                  className={cn(
                    'relative flex min-h-16 flex-col items-center justify-center gap-1 rounded-xl border px-2 py-2.5 text-[13px] font-medium transition-colors duration-150',
                    on
                      ? 'border-primary bg-primary/10 font-semibold text-primary'
                      : 'border-border/80 bg-card text-foreground/80 enabled:hover:bg-muted/60 enabled:hover:text-foreground',
                    off && 'cursor-not-allowed opacity-40',
                  )}
                >
                  <Icon className="size-5" weight={on ? 'fill' : 'regular'} />
                  {LINE_GROUP_LABELS[item]}
                  {count > 0 && (
                    <span className="absolute top-1.5 right-1.5 min-w-5 rounded-full bg-primary px-1.5 text-xs leading-5 font-semibold text-primary-foreground tabular-nums">
                      {count}
                    </span>
                  )}
                </button>
              )
            })}
            {advanceEmployees && (
              <button
                type="button"
                aria-haspopup="dialog"
                disabled={!!locked}
                onClick={() => setAdvancing(true)}
                className={cn(
                  'flex min-h-16 flex-col items-center justify-center gap-1 rounded-xl border border-border/80 bg-card px-2 py-2.5 text-[13px] font-medium text-foreground/80 transition-colors duration-150 enabled:hover:bg-muted/60 enabled:hover:text-foreground',
                  locked && 'cursor-not-allowed opacity-40',
                )}
              >
                <Money className="size-5" />
                Ứng lương
              </button>
            )}
          </div>
          {locked && (
            <p className="text-xs text-muted-foreground">Mỗi phiếu một loại. Bỏ hết khoản nếu muốn đổi loại.</p>
          )}
        </div>
      )}
      {group === 'reimbursement' && (
        <p className="text-xs text-muted-foreground">
          Phiếu này để hoàn tiền bạn đã chi hộ. Muốn xin ứng lương thì gửi ở{' '}
          <Link prefetch={false} href="/my-advances" className="font-medium text-primary underline underline-offset-2">
            Ứng lương của tôi
          </Link>
          .
        </p>
      )}
      {group && MANUAL_ONLY[group] && (
        <Button type="button" variant="outline" size="sm" onClick={() => addManual(MANUAL_ONLY[group]!)}>
          <Plus /> Thêm khoản {group === 'refund' ? 'hoàn tiền' : 'chi'}
        </Button>
      )}
      {group && !MANUAL_ONLY[group] && (
        <SourceField
          key={group}
          label={LINE_GROUP_LABELS[group]}
          placeholder={PICK_PLACEHOLDERS[group]}
          rows={sources[group]}
          facilities={options.facilities}
          lines={lines.filter((l) => groupOf(l.type) === group)}
          payeeName={payee.name}
          onToggle={(key) => toggle(group, key)}
          onManual={
            group === 'purchase' ? undefined : () => addManual(group === 'repair' ? 'manual_repair' : 'manual_advance')
          }
        />
      )}

      {lines.length > 0 && (
        <section className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">Khoản trong đợt này</h3>
            {lines.length > 1 && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-xs text-muted-foreground hover:text-destructive"
                onClick={() => keep([])}
              >
                Xoá hết
              </Button>
            )}
          </div>
          {(options.canInternal || internal) && (
            <label className="flex cursor-pointer items-start gap-2 text-[13px] font-medium">
              <Checkbox
                aria-label="Phiếu nội bộ"
                checked={internal}
                disabled={!options.canInternal}
                onCheckedChange={(checked) => setInternal(checked === true)}
                className="mt-0.5"
              />
              <span>
                Phiếu nội bộ
                <span className="block text-xs font-normal text-muted-foreground">
                  Chỉ quản trị viên và người có quyền Tài chính nội bộ thấy phiếu này.
                </span>
              </span>
            </label>
          )}
          {lumpAllowed && !lumpOn && lines.length < 2 && (
            <p className="text-xs text-muted-foreground">
              Thêm từ 2 khoản trở lên nếu muốn nhập một tổng tiền chung cho cả đợt.
            </p>
          )}
          {lumpAllowed && (lumpOn || lines.length >= 2) && (
            <label className="flex cursor-pointer items-center gap-2 text-[13px] font-medium">
              <Checkbox
                aria-label="Chỉ nhập tổng"
                checked={lumpOn}
                onCheckedChange={(checked) => toggleLump(checked === true)}
              />
              Chỉ nhập tổng, không nhập từng khoản
            </label>
          )}
          <ul className="space-y-2">
            {lines.map((line) => (
              <LineCard
                key={line.key}
                line={line}
                options={options}
                hideAmount={lumpOn}
                onChange={(change) => patch(line.key, change)}
                onRemove={() => remove(line.key)}
                folded={folded.includes(line.key)}
                onFoldChange={(next) =>
                  setFolded((current) => (next ? [...current, line.key] : current.filter((k) => k !== line.key)))
                }
              />
            ))}
          </ul>
        </section>
      )}
      {lines.length > 0 && (
        <PayeeFields
          payee={payee}
          options={options}
          advance={lines.some((l) => l.type === 'advance')}
          customer={lines.some((l) => l.type === 'manual_refund')}
          onChange={(change) => setPayee((current) => ({ ...current, ...change }))}
          onPickContact={fillContact}
        />
      )}
      {advancing && advanceEmployees && (
        <SalaryAdvanceDialog
          employees={advanceEmployees}
          onClose={() => setAdvancing(false)}
          onSaved={() => {
            toast.success('Đã lập khoản ứng lương, chờ chi')
            if (onDone) onDone()
            else if (inModal) router.back()
            else router.push('/payments')
          }}
        />
      )}
      <datalist id={BANK_LIST_ID}>
        {VN_BANKS.map((bank) => (
          <option key={bank.bin} value={bank.shortName} />
        ))}
      </datalist>

      {lines.length > 0 && (
        <>
          <div className="space-y-1.5">
            <Label htmlFor="request-surcharge">Cộng thêm hoặc giảm tổng</Label>
            <div className="flex flex-wrap items-center gap-2">
              <div role="group" aria-label="Cộng hay giảm" className="flex gap-1">
                {(
                  [
                    [1, '+ Cộng'],
                    [-1, '− Giảm'],
                  ] as const
                ).map(([sign, label]) => {
                  const on = (canReduce ? extraSign : 1) === sign
                  return (
                    <Button
                      key={sign}
                      type="button"
                      size="sm"
                      variant={on ? 'default' : 'outline'}
                      aria-pressed={on}
                      disabled={sign < 0 && !canReduce}
                      onClick={() => setExtraSign(sign)}
                    >
                      {label}
                    </Button>
                  )
                })}
              </div>
              <MoneyInput
                id="request-surcharge"
                placeholder="Số tiền"
                className="h-8 w-36 text-right tabular-nums"
                value={extraText}
                onValueChange={setExtraText}
              />
              <Input
                aria-label="Nội dung cộng, giảm"
                placeholder="Nội dung, vd. phí vận chuyển"
                className="h-8 min-w-48 flex-1"
                maxLength={200}
                value={extraNote}
                onChange={(e) => setExtraNote(e.target.value)}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="request-note">Ghi chú</Label>
            <Textarea id="request-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
        </>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {!editing && !options.selfApproves && (
        <p className="text-[13px] text-muted-foreground">
          Gửi xong phiếu chờ ở trang Duyệt. Muốn sửa thì sửa ở đó, trước khi được duyệt.
        </p>
      )}
      <div className="flex items-center justify-between gap-3 border-t border-border/60 pt-3">
        {lines.length > 0 && lumpOn ? (
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <Label htmlFor="request-lump-total" className="shrink-0 text-[13px] text-muted-foreground">
              Tổng ({lines.length} khoản)
            </Label>
            <div className="flex min-w-0 items-center gap-1.5">
              <MoneyInput
                id="request-lump-total"
                aria-label="Tổng số tiền"
                placeholder="Nhập tổng"
                className="h-9 w-36 text-right text-base font-semibold tabular-nums sm:w-44"
                value={lumpTotal}
                onValueChange={setLumpTotal}
              />
              <span className="text-base font-semibold text-muted-foreground">₫</span>
            </div>
            {!!surcharge && !!lumpTotal && (
              <span className="text-[13px] font-semibold tabular-nums">
                Phải chi {formatVND(Number(lumpTotal) + surcharge)} ₫
              </span>
            )}
          </div>
        ) : (
          <p className="min-w-0 text-[13px] text-muted-foreground" aria-live="polite">
            {lines.length === 0 ? (
              'Chưa chọn khoản nào'
            ) : (
              <>
                {lines.length} khoản
                <span className="block text-base font-semibold text-foreground tabular-nums">
                  {formatVND(total + surcharge)} ₫
                </span>
              </>
            )}
          </p>
        )}
        <Button
          className="shrink-0"
          type="button"
          onClick={submit}
          disabled={pending || lines.length === 0 || (lumpOn && !lumpTotal)}
        >
          {pending
            ? 'Đang gửi…'
            : options.selfApproves
              ? editing
                ? 'Lưu'
                : 'Lập phiếu'
              : editing
                ? 'Lưu và gửi lại'
                : 'Gửi duyệt'}
        </Button>
      </div>
    </div>
  )
}
