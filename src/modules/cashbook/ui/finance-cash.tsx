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
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { MoneyInput } from '@/components/ui/money-input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Textarea } from '@/components/ui/textarea'
import { useConfirm } from '@/components/use-confirm'
import { formatDateVN, todayVN } from '@/domain/dates'
import { formatVND } from '@/domain/money'
import { FINANCE_CASH_KIND_LABELS, FINANCE_CASH_ORPHAN_NOTE, type FinanceCashKind } from '../domain/finance-cash'
import { addFinanceCashEntryAction, deleteFinanceCashEntryAction } from '../server/finance-cash/actions'
import type { FinanceCashRow } from '../server/finance-cash/service'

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
}

/** Tab Tiền mặt của tài chính: số dư, nạp, rút và các khoản chi phiếu thanh toán bằng tiền mặt. */
export function FinanceCashView({
  balance,
  totalIn,
  totalOut,
  rows,
  canManage,
}: {
  balance: number
  totalIn: number
  totalOut: number
  rows: FinanceCashRow[]
  canManage: boolean
}) {
  const router = useRouter()
  const [dialog, setDialog] = useState<'topup' | 'withdraw' | null>(null)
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
  return (
    <div className="space-y-4">
      <PageHeader
        title="Tiền mặt"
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
        <div className="overflow-x-auto rounded-2xl border border-border/80 bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Ngày</TableHead>
                <TableHead>Loại</TableHead>
                <TableHead>Nội dung</TableHead>
                <TableHead className="text-right">Số tiền</TableHead>
                <TableHead className="text-right">Số dư sau</TableHead>
                {canManage && <TableHead aria-label="Thao tác" />}
              </TableRow>
            </TableHeader>
            <TableBody className="tabular-nums">
              {rows.map((r) => (
                <TableRow key={r.id}>
                  <TableCell>{formatDateVN(r.occurredOn)}</TableCell>
                  <TableCell>{FINANCE_CASH_KIND_LABELS[r.kind]}</TableCell>
                  <TableCell className="max-w-[320px] whitespace-normal text-muted-foreground">
                    {r.requestId && !r.note.startsWith(FINANCE_CASH_ORPHAN_NOTE) && (
                      <Link
                        href={`/payments/${r.requestId}`}
                        className="mr-2 font-medium text-primary underline-offset-2 hover:underline"
                      >
                        {r.requestCode}
                      </Link>
                    )}
                    {r.note}
                  </TableCell>
                  <TableCell className={`text-right font-medium ${KIND_TONE[r.kind]}`}>
                    {r.kind === 'topup' ? '+' : '−'}
                    {formatVND(r.amount)}
                  </TableCell>
                  <TableCell className="text-right">{formatVND(r.balanceAfter)}</TableCell>
                  {canManage && (
                    <TableCell className="text-right">
                      {r.kind !== 'payment' && (
                        <Button variant="ghost" size="sm" onClick={() => remove(r)}>
                          Xoá
                        </Button>
                      )}
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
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
      {confirmDialog}
    </div>
  )
}
