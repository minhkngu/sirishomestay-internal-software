'use client'

import { OptionSelect } from '@/components/option-select'
import { RowRemoveButton } from '@/components/row-actions'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { MoneyInput } from '@/components/ui/money-input'
import { formatVND } from '@/domain/money'
import { canAdjustAmount, comparablePrice, groupOf, LINE_GROUP_LABELS, oldPriceOf } from '../domain/payment-request'
import type { RequestFormData } from '../server/requests/sources'
import { LineSourceInfo } from './line-source-info'
import type { DraftLine } from './pick-lines'

function Field({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <Label htmlFor={id} className="text-xs">
        {label}
      </Label>
      {children}
    </div>
  )
}

/** Một khoản trong đợt: nội dung và số tiền. */
export function LineCard({
  line,
  options,
  onChange,
  onRemove,
}: {
  line: DraftLine
  options: RequestFormData
  onChange: (patch: Partial<DraftLine>) => void
  onRemove: () => void
}) {
  const manual = line.type === 'manual_repair' || line.type === 'manual_advance'
  const advance = line.type === 'advance'
  const id = (name: string) => `${line.key}-${name}`
  const sources = {
    incident: options.incidents,
    maintenance: options.logs,
    purchase: options.purchases,
    advance: options.advances,
    manual_repair: [],
    manual_advance: [],
  }
  const source = sources[line.type].find((s) => s.id === line.sourceId)
  const oldPrice =
    line.amount && canAdjustAmount(line.type)
      ? oldPriceOf(
          Number(line.amount),
          comparablePrice(line.type, line.purchaseKind, line.sourcePrice),
          line.saved ?? null,
        )
      : null

  return (
    <li className="space-y-3 rounded-xl border border-border/80 p-3">
      <div className="flex items-start justify-between gap-2">
        <p className="min-w-0 text-[13px] font-semibold">
          <span className="mr-1.5 rounded bg-muted px-1.5 py-0.5 text-xs font-medium text-muted-foreground">
            {LINE_GROUP_LABELS[groupOf(line.type)]}
          </span>
          {source ? <LineSourceInfo type={line.type} source={source} /> : line.title || 'Khoản nhập tay'}
        </p>
        <RowRemoveButton label={`Bỏ khoản ${line.title || 'nhập tay'}`} onClick={onRemove} />
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {manual && (
          <>
            <Field id={id('title')} label="Nội dung chi">
              <Input id={id('title')} value={line.title} onChange={(e) => onChange({ title: e.target.value })} />
            </Field>
            <Field id={id('facility')} label="Cơ sở">
              <OptionSelect
                id={id('facility')}
                ariaLabel="Cơ sở"
                value={line.facilityId}
                onValueChange={(facilityId) => onChange({ facilityId })}
                options={options.facilities.map((f) => ({ value: f.id, label: f.name }))}
                placeholder="Chọn cơ sở"
              />
            </Field>
          </>
        )}
        <Field id={id('amount')} label="Số tiền">
          <MoneyInput
            id={id('amount')}
            value={line.amount}
            disabled={advance}
            onValueChange={(amount) => onChange({ amount })}
          />
          {oldPrice !== null && (
            <p className="text-xs text-muted-foreground tabular-nums">
              Giá cũ: <s>{formatVND(oldPrice)} ₫</s>
            </p>
          )}
        </Field>
        {line.type === 'purchase' && (
          <Field id={id('purchase-kind')} label="Chi để">
            <OptionSelect
              id={id('purchase-kind')}
              ariaLabel="Chi để"
              value={line.purchaseKind}
              onValueChange={(value) => onChange({ purchaseKind: value as DraftLine['purchaseKind'] })}
              options={[
                { value: 'payment', label: 'Thanh toán' },
                { value: 'deposit', label: 'Đặt cọc' },
              ]}
            />
          </Field>
        )}
        {oldPrice !== null && (
          <div className="sm:col-span-2">
            <Field id={id('reason')} label="Lý do điều chỉnh giá">
              <Input
                id={id('reason')}
                value={line.reason}
                maxLength={500}
                onChange={(e) => onChange({ reason: e.target.value })}
              />
            </Field>
          </div>
        )}
      </div>
    </li>
  )
}
