'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { toast } from 'sonner'
import { DateField } from '@/components/date-field'
import { FormDialog } from '@/components/form-dialog'
import { EmptyState } from '@/components/list/empty-state'
import { PageHeader } from '@/components/list/page-header'
import { SummaryStrip } from '@/components/list/summary-strip'
import { OptionSelect } from '@/components/option-select'
import { RowDeleteButton, RowEditButton, RowExtrasMenu } from '@/components/row-actions'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { MoneyInput } from '@/components/ui/money-input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Textarea } from '@/components/ui/textarea'
import { useConfirm } from '@/components/use-confirm'
import { formatDateVN, todayVN } from '@/domain/dates'
import { formatVND } from '@/domain/money'
import type { ActionResult } from '@/lib/action-result'
import { AttachmentPhotos, FileUpload } from '@/modules/platform/ui'
import { FINANCE_CASH_KIND_LABELS, FINANCE_CASH_ORPHAN_NOTE, type FinanceCashKind } from '../domain/finance-cash'
import { addFinanceCashEntryAction, deleteFinanceCashEntryAction } from '../server/finance-cash/actions'
import type { FinanceCashRow } from '../server/finance-cash/service'

export type FinanceCashAttachment = { id: string; name: string; contentType: string }

const METHOD_OPTIONS = [
  { value: 'cash', label: 'Tiền mặt (trừ Quỹ kế toán)' },
  { value: 'transfer', label: 'Chuyển khoản (hoàn lại Quỹ kế toán)' },
] as const

function EntryForm({ kind, onClose }: { kind: 'topup' | 'withdraw'; onClose: () => void }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [occurredOn, setOccurredOn] = useState(todayVN())
  const [amount, setAmount] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const submit = () =>
    start(async () => {
      const r = await addFinanceCashEntryAction({ kind, amount: Number(amount || 0), occurredOn, note })
      if (!r.ok) return setError(r.error)
      toast.success(kind === 'topup' ? 'Đã nạp tiền vào sổ' : 'Đã rút tiền khỏi sổ')
      onClose()
      router.refresh()
    })
  return (
    <div className="space-y-4">
      <DateField id="fc-date" label="Ngày" value={occurredOn} onValueChange={setOccurredOn} />
      <div className="space-y-1.5">
        <Label htmlFor="fc-amount">Số tiền (₫)</Label>
        <MoneyInput id="fc-amount" value={amount} onValueChange={setAmount} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="fc-note">Ghi chú</Label>
        <Textarea
          id="fc-note"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={kind === 'topup' ? 'Nhận tiền từ ai, nguồn nào' : 'Rút đi đâu, vì sao'}
        />
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex justify-end">
        <Button disabled={pending || !Number(amount)} onClick={submit}>
          {kind === 'topup' ? 'Nạp tiền' : 'Rút tiền'}
        </Button>
      </div>
    </div>
  )
}

const KIND_TONE: Record<FinanceCashKind, string> = {
  topup: 'text-emerald-700',
  withdraw: 'text-foreground',
  payment: 'text-foreground',
  advance: 'text-foreground',
}

function EditPaymentForm({
  row,
  attachments,
  onChangeMethodToTransfer,
  onClose,
}: {
  row: FinanceCashRow
  attachments: FinanceCashAttachment[]
  onChangeMethodToTransfer?: (requestId: string) => Promise<ActionResult<unknown>>
  onClose: () => void
}) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [method, setMethod] = useState<'cash' | 'transfer'>('cash')
  const [error, setError] = useState('')
  const images = attachments.filter((a) => a.contentType.startsWith('image/'))
  const documents = attachments.filter((a) => !a.contentType.startsWith('image/'))

  const save = () => {
    if (method === 'cash') {
      toast.success('Đã cập nhật chứng từ')
      onClose()
      router.refresh()
      return
    }
    if (!row.requestId || !onChangeMethodToTransfer) return
    start(async () => {
      setError('')
      const r = await onChangeMethodToTransfer(row.requestId!)
      if (!r.ok) return setError(r.error)
      toast.success('Đã đổi sang chuyển khoản và hoàn tiền về Quỹ kế toán')
      onClose()
      router.refresh()
    })
  }

  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="fc-edit-method">Phương thức chi</Label>
        <OptionSelect
          id="fc-edit-method"
          ariaLabel="Phương thức chi"
          value={method}
          onValueChange={(v) => setMethod(v === 'transfer' ? 'transfer' : 'cash')}
          options={[...METHOD_OPTIONS]}
        />
        {method === 'transfer' && (
          <p className="text-xs text-muted-foreground">
            Đổi sang chuyển khoản sẽ hoàn {formatVND(row.amount)} ₫ lại Quỹ kế toán.
          </p>
        )}
      </div>

      {row.requestId && (
        <div className="space-y-2">
          <Label>Hình ảnh &amp; chứng từ</Label>
          {images.length > 0 && <AttachmentPhotos photos={images} onDeleted={() => router.refresh()} />}
          {documents.map((d) => (
            <a
              key={d.id}
              href={`/api/files/${d.id}`}
              target="_blank"
              rel="noreferrer"
              className="block text-[13px] font-medium text-primary underline-offset-2 hover:underline"
            >
              {d.name || 'Tệp đính kèm'}
            </a>
          ))}
          {attachments.length === 0 && <p className="text-xs text-muted-foreground">Chưa có chứng từ đính kèm.</p>}
          <FileUpload
            ownerType="payment_request"
            ownerId={row.requestId}
            accept="image/*,application/pdf"
            multiple
            variant="outline"
            size="sm"
            label="Thêm ảnh / chứng từ"
          />
        </div>
      )}

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onClose}>
          Đóng
        </Button>
        <Button type="button" disabled={pending} onClick={save}>
          {method === 'transfer' ? 'Lưu & đổi sang chuyển khoản' : 'Xong'}
        </Button>
      </div>
    </div>
  )
}

/** Tab Quỹ kế toán: số dư, nạp, rút và các khoản chi phiếu thanh toán bằng tiền mặt. */
export function FinanceCashView({
  balance,
  totalIn,
  totalOut,
  rows,
  canManage,
  attachmentsByRequestId = {},
  onChangeMethodToTransfer,
  onReopenRequest,
}: {
  balance: number
  totalIn: number
  totalOut: number
  rows: FinanceCashRow[]
  canManage: boolean
  attachmentsByRequestId?: Record<string, FinanceCashAttachment[]>
  onChangeMethodToTransfer?: (requestId: string) => Promise<ActionResult<unknown>>
  onReopenRequest?: (requestId: string) => Promise<ActionResult<unknown>>
}) {
  const router = useRouter()
  const [dialog, setDialog] = useState<'topup' | 'withdraw' | null>(null)
  const [editing, setEditing] = useState<FinanceCashRow | null>(null)
  const { ask, dialog: confirmDialog } = useConfirm()
  const remove = (row: FinanceCashRow) =>
    ask({
      title: 'Xoá dòng này?',
      description: `${FINANCE_CASH_KIND_LABELS[row.kind]} ${formatVND(row.amount)} ₫ ngày ${formatDateVN(row.occurredOn)}.`,
      onConfirm: async () => {
        const r = await deleteFinanceCashEntryAction(row.id)
        if (!r.ok) return toast.error(r.error)
        toast.success('Đã xoá dòng')
        router.refresh()
      },
    })
  const reopen = (row: FinanceCashRow) => {
    if (!row.requestId || !onReopenRequest) return
    ask({
      title: 'Xoá khoản chi này?',
      description: `Hoàn ${formatVND(row.amount)} ₫ về Quỹ kế toán và đưa phiếu ${row.requestCode ?? ''} về trạng thái Chờ chi bên Đề nghị chi.`,
      onConfirm: async () => {
        const r = await onReopenRequest(row.requestId!)
        if (!r.ok) return toast.error(r.error)
        toast.success('Đã hoàn tiền về quỹ và mở lại phiếu bên Đề nghị chi')
        router.refresh()
      },
    })
  }
  /** Phiếu chi còn hiệu lực và chứng từ của dòng, dùng chung cho bảng và danh sách điện thoại. */
  const lineOf = (r: FinanceCashRow) => {
    const isActivePayment = r.kind === 'payment' && !!r.requestId && !r.note.startsWith(FINANCE_CASH_ORPHAN_NOTE)
    const files = isActivePayment && r.requestId ? (attachmentsByRequestId[r.requestId] ?? []) : []
    const images = files.filter((f) => f.contentType.startsWith('image/'))
    return { isActivePayment, images, docCount: files.length - images.length }
  }
  const codeLink = (r: FinanceCashRow) => (
    <Link
      prefetch={false}
      href={`/payments/${r.requestId}`}
      className="font-medium text-primary underline-offset-2 hover:underline"
    >
      {r.requestCode}
    </Link>
  )
  const advanceLink = (
    <Link
      prefetch={false}
      href="/approvals?tab=history&kind=advance"
      className="font-medium text-primary underline-offset-2 hover:underline"
    >
      Ứng lương
    </Link>
  )
  const rowActions = (r: FinanceCashRow, isActivePayment: boolean) => (
    <div className="flex justify-end gap-1">
      {canManage && isActivePayment && (
        <>
          <RowEditButton label="Sửa phương thức và hình ảnh" onClick={() => setEditing(r)} />
          <RowDeleteButton label="Xoá khoản chi" onClick={() => reopen(r)} />
        </>
      )}
      {canManage && (r.kind === 'topup' || r.kind === 'withdraw') && (
        <RowDeleteButton label="Xoá dòng" onClick={() => remove(r)} />
      )}
      <RowExtrasMenu mode="inline" />
    </div>
  )
  return (
    <div className="space-y-4">
      <PageHeader
        addMenu
        title="Quỹ kế toán"
        action={
          canManage ? (
            <>
              <Button variant="outline" onClick={() => setDialog('withdraw')}>
                Rút tiền
              </Button>
              <Button onClick={() => setDialog('topup')}>Nạp tiền</Button>
            </>
          ) : undefined
        }
      />
      <SummaryStrip
        items={[
          { label: 'Số dư hiện có', value: formatVND(balance), unit: '₫' },
          { label: 'Đã nạp', value: formatVND(totalIn), unit: '₫' },
          { label: 'Đã chi và rút', value: formatVND(totalOut), unit: '₫' },
        ]}
      />
      {rows.length === 0 ? (
        <EmptyState title="Chưa có giao dịch nào. Bấm Nạp tiền để bắt đầu ghi số dư." />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-border/80 bg-card">
          <div className="hidden overflow-x-auto lg:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Ngày</TableHead>
                  <TableHead>Loại</TableHead>
                  <TableHead>Mã phiếu</TableHead>
                  <TableHead>Nội dung</TableHead>
                  <TableHead>Chứng từ</TableHead>
                  <TableHead className="text-right">Nạp vào</TableHead>
                  <TableHead className="text-right">Chi ra</TableHead>
                  <TableHead className="text-right">Số dư sau</TableHead>
                  <TableHead aria-label="Thao tác" />
                </TableRow>
              </TableHeader>
              <TableBody className="tabular-nums">
                {rows.map((r) => {
                  const { isActivePayment, images, docCount } = lineOf(r)
                  return (
                    <TableRow key={r.id} data-record-id={r.id}>
                      <TableCell>{formatDateVN(r.occurredOn)}</TableCell>
                      <TableCell>{FINANCE_CASH_KIND_LABELS[r.kind]}</TableCell>
                      <TableCell className="whitespace-nowrap">
                        {isActivePayment ? (
                          codeLink(r)
                        ) : r.kind === 'advance' ? (
                          advanceLink
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell className="max-w-[320px] whitespace-normal text-muted-foreground">
                        {r.note || '—'}
                      </TableCell>
                      <TableCell>
                        {images.length > 0 ? (
                          <AttachmentPhotos photos={images} readOnly compact />
                        ) : docCount > 0 ? (
                          <span className="text-xs text-muted-foreground">{docCount} tệp</span>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell className={`text-right font-medium ${KIND_TONE[r.kind]}`}>
                        {r.kind === 'topup' ? (
                          `+${formatVND(r.amount)}`
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell className={`text-right font-medium ${KIND_TONE[r.kind]}`}>
                        {r.kind !== 'topup' ? (
                          `−${formatVND(r.amount)}`
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell className="text-right">{formatVND(r.balanceAfter)}</TableCell>
                      <TableCell className="text-right">{rowActions(r, isActivePayment)}</TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>
          {/* Dưới lg: mỗi giao dịch một dòng gọn, nội dung bên trái, tiền bên phải. */}
          <ul className="divide-y divide-border/60 lg:hidden">
            {rows.map((r) => {
              const { isActivePayment, images, docCount } = lineOf(r)
              const kind = FINANCE_CASH_KIND_LABELS[r.kind]
              return (
                <li key={r.id} data-record-id={r.id} className="flex items-center gap-2 py-2.5 pr-2 pl-4">
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="line-clamp-2 text-sm font-medium break-words">{r.note || kind}</p>
                    <p className="text-xs text-muted-foreground tabular-nums">
                      {formatDateVN(r.occurredOn)}
                      {/* Phiếu chi chỉ cần mã phiếu, không lặp lại chữ "Chi thanh toán". */}
                      {isActivePayment ? <> · {codeLink(r)}</> : r.note && ` · ${kind}`}
                    </p>
                    {images.length > 0 && <AttachmentPhotos photos={images} readOnly compact />}
                    {images.length === 0 && docCount > 0 && (
                      <p className="text-xs text-muted-foreground">{docCount} tệp</p>
                    )}
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-0.5 tabular-nums">
                    <p className={`text-sm font-semibold ${KIND_TONE[r.kind]}`}>
                      {r.kind === 'topup' ? '+' : '−'}
                      {formatVND(r.amount)} ₫
                    </p>
                    <p className="text-xs text-muted-foreground">Số dư {formatVND(r.balanceAfter)} ₫</p>
                  </div>
                  <div className="shrink-0">{rowActions(r, isActivePayment)}</div>
                </li>
              )
            })}
          </ul>
        </div>
      )}
      <FormDialog
        title={dialog === 'topup' ? 'Nạp tiền vào sổ' : 'Rút tiền khỏi sổ'}
        description={
          dialog === 'topup'
            ? 'Ghi khoản tiền mặt tài chính nhận về để dùng chi phiếu thanh toán.'
            : 'Ghi khoản tiền mặt lấy ra khỏi sổ, không được vượt số dư.'
        }
        size="sm"
        open={!!dialog}
        onOpenChange={(o) => !o && setDialog(null)}
      >
        {dialog && <EntryForm kind={dialog} onClose={() => setDialog(null)} />}
      </FormDialog>
      <FormDialog
        title={`Sửa khoản chi ${editing?.requestCode ?? ''}`}
        description="Chỉ sửa phương thức chi và hình ảnh chứng từ."
        size="sm"
        open={!!editing}
        onOpenChange={(o) => !o && setEditing(null)}
      >
        {editing && (
          <EditPaymentForm
            row={editing}
            attachments={editing.requestId ? (attachmentsByRequestId[editing.requestId] ?? []) : []}
            onChangeMethodToTransfer={onChangeMethodToTransfer}
            onClose={() => setEditing(null)}
          />
        )}
      </FormDialog>
      {confirmDialog}
    </div>
  )
}
