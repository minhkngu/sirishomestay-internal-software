'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import {
  HandCoinsIcon as HandCoins,
  PaperclipIcon as Paperclip,
  ShoppingCartIcon as ShoppingCart,
  WrenchIcon as Wrench,
} from '@phosphor-icons/react/ssr'
import { useInRouteModal } from '@/components/route-modal-context'
import { Button, buttonVariants } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { VN_BANKS } from '@/domain/banks'
import { formatVND } from '@/domain/money'
import { cn } from '@/lib/utils'
import { uploadOne } from '@/modules/platform/ui'
import { createPaymentRequestAction, updatePaymentRequestAction } from '../actions'
import {
  groupOf,
  LINE_GROUP_LABELS,
  LINE_GROUPS,
  type LineGroup,
  type Payee,
  type RequestData,
} from '../domain/payment-request'
import type { RequestFormData } from '../server/requests/sources'
import { LineCard } from './line-card'
import { BANK_LIST_ID, PayeeFields } from './payee-fields'
import { applyPicked, mergePayee, sourceRow, type DraftLine, type SourceRow } from './pick-lines'
import { SourceField } from './source-field'

const GROUP_ICONS: Record<LineGroup, typeof Wrench> = {
  repair: Wrench,
  purchase: ShoppingCart,
  reimbursement: HandCoins,
}

const PICK_PLACEHOLDERS: Record<LineGroup, string> = {
  repair: 'Chọn sự cố, lần bảo trì',
  purchase: 'Chọn lô mua hàng',
  reimbursement: 'Chọn khoản đã ứng',
}

export type EditingRequest = {
  id: string
  revision: number
  /** Phiếu đã duyệt: lưu xong phải duyệt lại. */
  status?: string
  note: string
  data: RequestData
}

const noPayee: Payee = { name: '', phone: '', bankName: '', bankAccount: '', bankAccountName: '' }

/** Giá khoản gốc được gắn vào sau, từ danh sách khoản chọn được. */
const toDraft = (editing: EditingRequest): DraftLine[] =>
  editing.data.lines.map((l, index) => ({
    key: l.sourceId ? `${l.type}:${l.sourceId}` : `saved-${index}`,
    type: l.type,
    sourceId: l.sourceId,
    facilityId: l.facilityId ?? '',
    title: l.title,
    amount: String(l.amount),
    purchaseKind: l.purchaseKind ?? 'payment',
    sourcePrice: null,
    reason: l.adjustment?.reason ?? '',
    saved: { index, amount: l.amount, adjustment: l.adjustment ?? null },
  }))

/** Form lập và sửa một đợt thanh toán: chọn loại, rồi chọn khoản ở ô liên kết của loại đó. */
export function RequestForm({
  options,
  editing,
  onDone,
}: {
  options: RequestFormData
  editing?: EditingRequest
  onDone?: () => void
}) {
  const router = useRouter()
  const inModal = useInRouteModal()
  const groups: LineGroup[] = options.manages ? [...LINE_GROUPS] : ['reimbursement']
  const [lines, setLines] = useState<DraftLine[]>(() => {
    if (!editing) return []
    const prices = new Map(
      [
        ...options.incidents.map((o) => sourceRow('incident', o)),
        ...options.logs.map((o) => sourceRow('maintenance', o)),
        ...options.purchases.map((o) => sourceRow('purchase', o)),
      ].map((row) => [row.key, row.option.amount || null]),
    )
    return toDraft(editing).map((l) => ({ ...l, sourcePrice: prices.get(l.key) ?? null }))
  })
  /** Loại đang mở ô chọn. */
  const [group, setGroup] = useState<LineGroup | null>(() => {
    if (groups.length === 1) return groups[0]
    return editing?.data.lines.length ? groupOf(editing.data.lines[0].type) : null
  })
  const [note, setNote] = useState(editing?.note ?? '')
  const [file, setFile] = useState<File | null>(null)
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

  const addManual = (type: 'manual_repair' | 'manual_advance') => {
    if (type === 'manual_advance' && options.myPayee) {
      const mine = options.myPayee
      setPayee((current) => mergePayee(current, mine))
    }
    setLines((current) => [
      ...current,
      {
        key: crypto.randomUUID(),
        type,
        sourceId: null,
        facilityId: options.facilities.length === 1 ? options.facilities[0].id : '',
        title: '',
        amount: '',
        sourcePrice: null,
        reason: '',
        purchaseKind: 'payment',
      },
    ])
  }

  const total = lines.reduce((sum, l) => sum + Number(l.amount || 0), 0)
  /** Mỗi phiếu một loại: đã có khoản thì khoá hai loại còn lại. */
  const locked = lines.length > 0 ? groupOf(lines[0].type) : null

  const submit = () =>
    start(async () => {
      setError('')
      const payload = {
        note,
        lines: lines.map((l) => ({
          reason: l.reason,
          savedIndex: l.saved?.index,
          type: l.type,
          sourceId: l.sourceId,
          facilityId: l.facilityId || null,
          title: l.title,
          amount: l.amount ? Number(l.amount) : undefined,
          purchaseKind: l.purchaseKind,
          payee,
        })),
      }
      const result = editing
        ? await updatePaymentRequestAction({ id: editing.id, revision: editing.revision, ...payload })
        : await createPaymentRequestAction(payload)
      if (!result.ok) {
        setError(result.error)
        return
      }
      if (file) {
        // Phiếu đã gửi xong: tệp lỗi thì báo để đính kèm lại ở trang phiếu, không gửi lần hai.
        try {
          await uploadOne(file, 'payment_request', result.data.id)
        } catch (e) {
          toast.error(`Đã gửi phiếu nhưng chưa tải được chứng từ: ${e instanceof Error ? e.message : 'lỗi'}`)
        }
      }
      toast.success(editing ? 'Đã gửi lại phiếu' : 'Đã gửi duyệt')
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
          <div role="group" aria-label="Loại khoản chi" className="grid grid-cols-3 gap-2">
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
                  onClick={() => setGroup(item)}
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
          </div>
          {locked && (
            <p className="text-xs text-muted-foreground">Mỗi phiếu một loại. Bỏ hết khoản nếu muốn đổi loại.</p>
          )}
        </div>
      )}
      {group && (
        <SourceField
          key={group}
          label={LINE_GROUP_LABELS[group]}
          placeholder={PICK_PLACEHOLDERS[group]}
          rows={sources[group]}
          facilities={options.facilities}
          lines={lines.filter((l) => groupOf(l.type) === group)}
          payeeName={payee.name}
          onToggle={(key) => toggle(group, key)}
          onRemove={remove}
          onManual={
            group === 'purchase' ? undefined : () => addManual(group === 'repair' ? 'manual_repair' : 'manual_advance')
          }
        />
      )}

      {lines.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-sm font-semibold">Khoản trong đợt này</h3>
          <ul className="space-y-2">
            {lines.map((line) => (
              <LineCard
                key={line.key}
                line={line}
                options={options}
                onChange={(change) => patch(line.key, change)}
                onRemove={() => remove(line.key)}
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
          onChange={(change) => setPayee((current) => ({ ...current, ...change }))}
          onPickContact={fillContact}
        />
      )}
      <datalist id={BANK_LIST_ID}>
        {VN_BANKS.map((bank) => (
          <option key={bank.bin} value={bank.shortName} />
        ))}
      </datalist>

      <div className="space-y-1.5">
        <Label htmlFor="request-note">Ghi chú</Label>
        <Textarea id="request-note" value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
      <div className="flex min-w-0 items-center gap-2">
        {/* Ô chọn tệp của trình duyệt hiện chữ tiếng Anh nên ẩn đi, bấm qua nhãn. */}
        <input
          id="request-file"
          type="file"
          accept="image/*,application/pdf"
          className="peer sr-only"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
        />
        <label
          htmlFor="request-file"
          className={cn(
            buttonVariants({ variant: 'outline', size: 'sm' }),
            'shrink-0 cursor-pointer peer-focus-visible:ring-3 peer-focus-visible:ring-ring/50',
          )}
        >
          <Paperclip /> {editing ? 'Thêm chứng từ' : 'Đính kèm chứng từ'}
        </label>
        <span className="min-w-0 truncate text-xs text-muted-foreground">{file?.name ?? 'Ảnh hoặc PDF'}</span>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {editing?.status === 'approved' && (
        <p className="rounded-lg bg-muted/60 px-3 py-2 text-[13px] text-muted-foreground">
          Phiếu đã được duyệt. Lưu thay đổi sẽ huỷ lần duyệt cũ và gửi duyệt lại.
        </p>
      )}
      <div className="flex items-center justify-between gap-3 border-t border-border/60 pt-3">
        <p className="min-w-0 text-[13px] text-muted-foreground" aria-live="polite">
          {lines.length === 0 ? (
            'Chưa chọn khoản nào'
          ) : (
            <>
              {lines.length} khoản
              <span className="block text-base font-semibold text-foreground tabular-nums">{formatVND(total)} ₫</span>
            </>
          )}
        </p>
        <Button type="button" onClick={submit} disabled={pending || lines.length === 0}>
          {pending ? 'Đang gửi…' : editing ? 'Lưu và gửi lại' : 'Gửi duyệt'}
        </Button>
      </div>
    </div>
  )
}
