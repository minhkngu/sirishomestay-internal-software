'use client'

import { OptionSelect } from '@/components/option-select'
import { PaperclipIcon as Paperclip } from '@phosphor-icons/react/ssr'
import { RowRemoveButton } from '@/components/row-actions'
import { buttonVariants } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { MoneyInput } from '@/components/ui/money-input'
import { Textarea } from '@/components/ui/textarea'
import { formatVND } from '@/domain/money'
import { cn } from '@/lib/utils'
import {
  canAdjustAmount,
  comparablePrice,
  groupOf,
  LINE_GROUP_LABELS,
  oldPriceOf,
  REFUND_KIND_LABELS,
  REFUND_KINDS,
  type RefundKind,
} from '../domain/payment-request'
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
  const manual = line.type.startsWith('manual_')
  const refund = line.type === 'manual_refund'
  const advance = line.type === 'advance'
  const id = (name: string) => `${line.key}-${name}`
  const sources = {
    incident: options.incidents,
    maintenance: options.logs,
    purchase: options.purchases,
    advance: options.advances,
    manual_repair: [],
    manual_advance: [],
    manual_refund: [],
    manual_other: [],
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
            {refund && (
              <Field id={id('refund-kind')} label="Lý do hoàn tiền">
                <OptionSelect
                  id={id('refund-kind')}
                  ariaLabel="Lý do hoàn tiền"
                  value={line.refundKind}
                  onValueChange={(value) => onChange({ refundKind: value as RefundKind })}
                  options={REFUND_KINDS.map((kind) => ({ value: kind, label: REFUND_KIND_LABELS[kind] }))}
                  placeholder="Chọn lý do"
                />
              </Field>
            )}
            <Field id={id('title')} label={refund ? 'Nội dung hoàn' : 'Nội dung chi'}>
              <Input
                id={id('title')}
                value={line.title}
                placeholder={refund ? 'Vd. Phòng 301, khách Nguyễn Văn A' : undefined}
                onChange={(e) => onChange({ title: e.target.value })}
              />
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
        <>
          <div className="sm:col-span-2">
            <Field id={id('note')} label={refund ? 'Ghi chú của khoản này' : 'Ghi chú của khoản này (không bắt buộc)'}>
              <Textarea
                id={id('note')}
                value={line.note}
                maxLength={500}
                placeholder={refund ? 'Vd. Khách chuyển nhầm ngày 18/12, đã đối chiếu sao kê' : undefined}
                onChange={(e) => onChange({ note: e.target.value })}
              />
            </Field>
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <p className="text-xs font-medium">{refund ? 'Hình ảnh (bắt buộc)' : 'Hình ảnh (không bắt buộc)'}</p>
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <input
                id={id('photos')}
                type="file"
                accept="image/*"
                multiple
                className="peer sr-only"
                onChange={(e) => {
                  onChange({ photos: [...line.photos, ...Array.from(e.target.files ?? [])] })
                  e.target.value = ''
                }}
              />
              <label
                htmlFor={id('photos')}
                className={cn(
                  buttonVariants({ variant: 'outline', size: 'sm' }),
                  'cursor-pointer peer-focus-visible:ring-3 peer-focus-visible:ring-ring/50',
                )}
              >
                <Paperclip /> Thêm ảnh
              </label>
              {line.savedPhotos > 0 && (
                <span className="text-xs text-muted-foreground">Đã có {line.savedPhotos} ảnh trên phiếu</span>
              )}
            </div>
            {line.photos.length > 0 && (
              <ul className="flex flex-wrap gap-1">
                {line.photos.map((photo, index) => (
                  <li
                    key={`${photo.name}-${index}`}
                    className="inline-flex max-w-full items-center gap-0.5 rounded-md bg-muted py-0.5 pr-0.5 pl-2 text-xs font-medium"
                  >
                    <span className="truncate">{photo.name}</span>
                    <RowRemoveButton
                      label={`Bỏ ảnh ${photo.name}`}
                      onClick={() => onChange({ photos: line.photos.filter((_, i) => i !== index) })}
                    />
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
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
